"""HTTPS account, owned-character and asynchronous chat entry point."""

from contextlib import asynccontextmanager
from copy import copy
from pathlib import Path
import sqlite3
from urllib.parse import urlsplit

import httpx
from fastapi import APIRouter, Depends, FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from . import core_accounts
from .chat_reply_worker import ChatReplyWorker, ReplyQueue
from .core_server import ANDROID_ORIGIN, https_origin
from .core_state import connect, owned_character, verify_core
from .model_adapter import OpenAICompatibleAdapter
from .model_budget import ModelBudgetService
from .moments import MomentsReader, moments_router
from .ownership import character_scope

ORIGINS = [ANDROID_ORIGIN, "http://tauri.localhost", "https://tauri.localhost"]
MOCK_LABEL = "隔离模型替身"


class Login(BaseModel):
    user: str = Field(min_length=1, max_length=64, pattern=r"^[a-zA-Z0-9][a-zA-Z0-9_-]*$")
    password: str = Field(min_length=1, max_length=256, repr=False)
    device: str = Field(min_length=1, max_length=64)


class IsolatedMockBudget(ModelBudgetService):
    def _window(self, db, day):
        # Only this socket-free mock can initialize a new budget window.
        # Existing windows keep their policy and history gate.
        db.execute("INSERT OR IGNORE INTO model_budget_windows(day,policy_json,history_ready) VALUES(?,?,1)",
                   (day, self.policy))
        return super()._window(db, day)


def _mock_worker(path: Path, core) -> ChatReplyWorker:
    def completion(request: httpx.Request) -> httpx.Response:
        # MockTransport never opens a socket. The payload still goes through
        # the existing adapter, strict budget, and reply lease.
        return httpx.Response(200, json={"choices": [{"message": {"content":
            f"【{MOCK_LABEL}】我收到这条跨端验收消息了。"}, "finish_reason": "stop"}],
            "usage": {"prompt_tokens": 0, "completion_tokens": 0}})

    def persona(character: str) -> str:
        with connect(path) as db:
            row = db.execute("SELECT persona FROM core_role_profiles WHERE character_id=?", (character,)).fetchone()
        if not row:
            raise RuntimeError("Role is missing its provisioned persona")
        return row["persona"]

    budget = IsolatedMockBudget(core.database, global_limit=48, source_limits={"chat": 48})
    chat = copy(core.chat)
    chat.model = OpenAICompatibleAdapter(core.settings.model_copy(update={
        "model_enabled": True, "model_api_key": "isolated-mock-only", "model_name": "soulseed-core-isolated-mock",
        "model_base_url": "http://127.0.0.1:9/v1", "model_trust_env": False,
    }), strict_budget=True, budget_service=budget, budget_transport=httpx.MockTransport(completion))
    chat.persona_resolver = persona
    return ChatReplyWorker(ReplyQueue(core.database, max_messages=100, max_output_tokens=256), chat)


def make_unified(path: Path, origin: str, core, *, mock: bool = False) -> FastAPI:
    host = urlsplit(https_origin(origin)).netloc

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        with connect(path) as db:
            db.execute("SELECT 1 FROM core_accounts LIMIT 1")
        async with core.lifespan(app, standalone_accounts=True):
            worker = _mock_worker(path, core) if mock else None
            app.state.chat_worker = worker
            if worker:
                worker.start()
            try:
                yield
            finally:
                if worker:
                    await worker.drain()

    app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None, redirect_slashes=False)
    app.add_middleware(CORSMiddleware, allow_origins=ORIGINS, allow_methods=["GET", "POST", "DELETE"],
                       allow_headers=["Authorization", "Content-Type"], max_age=300)

    @app.middleware("http")
    async def secure(request: Request, call_next):
        origin_header = request.headers.get("origin")
        if (request.url.scheme != "https" or request.headers.get("host", "").lower() != host
                or (origin_header is not None and origin_header not in ORIGINS)):
            response = JSONResponse({"detail": "不允许的传输方式或来源"}, status_code=403)
        elif request.method == "POST" and (not (length := request.headers.get("content-length", "")).isascii()
                                             or not length.isdecimal() or len(length) > 5 or int(length) > 32_768):
            response = JSONResponse({"detail": "请求体过大或未声明大小"}, status_code=413)
        else:
            response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        response.headers["Strict-Transport-Security"] = "max-age=31536000"
        return response

    @app.exception_handler(RequestValidationError)
    async def bad_request(_request, _error):
        return JSONResponse({"detail": "请求参数无效"}, status_code=422)

    @app.exception_handler(sqlite3.Error)
    async def storage_unavailable(_request, _error):
        return JSONResponse({"detail": "服务数据暂时不可用"}, status_code=503)

    def principal(request: Request) -> dict:
        scheme, _, token = request.headers.get("authorization", "").partition(" ")
        return core_accounts.authenticate_device(path, token if scheme.lower() == "bearer" else "")

    async def scoped(request: Request, character_id: str, account: dict = Depends(principal)):
        with connect(path) as db:
            if (not owned_character(db, account["user_id"], character_id)
                    or not db.execute("SELECT 1 FROM core_role_profiles WHERE character_id=?", (character_id,)).fetchone()):
                raise HTTPException(403, "当前账号无权访问该角色")
        request.state.principal = {**account, "character_id": character_id}
        with character_scope(character_id):
            yield

    @app.get("/healthz")
    def health():
        verify_core(path)
        return {"status": "ok"}

    @app.post("/api/account/login")
    def login(body: Login, request: Request):
        if not body.device.strip():
            raise HTTPException(422, "请输入设备名称")
        return {**core_accounts.login(path, body.user, body.password, body.device,
                                      request.client.host if request.client else "unknown"),
                "reply_mode": "isolated_mock" if mock else "off"}

    @app.get("/api/account/session")
    def session(account: dict = Depends(principal)):
        return account

    @app.get("/api/health")
    def chat_health(_account: dict = Depends(principal)):
        return {"chat_reply_mode": "mock" if mock else "disabled"}

    @app.get("/api/account/devices")
    def devices(account: dict = Depends(principal)):
        return core_accounts.own_devices(path, account)

    @app.delete("/api/account/devices/{device_id}")
    def revoke(device_id: str, account: dict = Depends(principal)):
        if not core_accounts.revoke_device(path, account["user_id"], device_id):
            raise HTTPException(404, "设备会话不存在")
        return {"revoked": True}

    @app.get("/api/characters")
    def roles(account: dict = Depends(principal)):
        with connect(path) as db:
            return [dict(row) for row in db.execute("""SELECT c.id AS character_id, p.name
                       FROM characters c JOIN core_role_profiles p ON c.id=p.character_id
                       WHERE c.owner_user_id=? AND c.ownership_status='owned' ORDER BY c.created_at,c.id""",
                       (account["user_id"],))]

    role = APIRouter(prefix="/api/characters/{character_id}", dependencies=[Depends(scoped)])

    @role.get("/profile")
    def profile(character_id: str, request: Request):
        with connect(path) as db:
            row = owned_character(db, request.state.principal["user_id"], character_id)
            identity = db.execute("SELECT name FROM core_role_profiles WHERE character_id=?", (character_id,)).fetchone()
            if not row or not identity:
                raise HTTPException(404, "没有可查看的角色资料")
            return {"character_id": character_id, "name": identity["name"], "created_at": row["created_at"],
                    "current_activity": row["current_activity"], "updated_at": row["updated_at"]}

    role.add_api_route("/conversations", core.list_conversations, methods=["GET"])
    role.add_api_route("/conversations", core.create_conversation, methods=["POST"], status_code=201)
    role.add_api_route("/conversations/{conversation_id}/messages", core.get_message_feed, methods=["GET"])
    role.add_api_route("/conversations/{conversation_id}/user-messages", core.save_user_message,
                       methods=["POST"], status_code=201)
    role.add_api_route("/conversations/{conversation_id}/user-messages/{client_message_id}",
                       core.get_user_message_submission, methods=["GET"])
    app.include_router(role)
    app.include_router(moments_router(MomentsReader(path)), dependencies=[Depends(scoped)])
    return app
