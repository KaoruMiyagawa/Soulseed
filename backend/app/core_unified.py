"""HTTPS account, owned-character and asynchronous chat entry point."""

import asyncio
from contextlib import asynccontextmanager
from copy import copy
from datetime import timedelta
from pathlib import Path
import sqlite3
from urllib.parse import urlsplit

from fastapi import APIRouter, Depends, FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from . import core_accounts, core_roles
from .chat_reply_worker import ChatReplyWorker, ReplyQueue
from .contact_scheduler import ContactScheduler
from .core_contacts import ContactPreferences, CoreContacts
from .core_server import ANDROID_ORIGIN, https_origin
from .core_state import connect, owned_character, verify_core
from .memory import create_memory_router
from .model_adapter import OpenAICompatibleAdapter
from .moments import MomentsReader, moments_router
from .ownership import character_scope
from .release import RELEASE

ORIGINS = [ANDROID_ORIGIN, "http://tauri.localhost", "https://tauri.localhost"]


class Login(BaseModel):
    user: str = Field(min_length=1, max_length=64, pattern=r"^[a-zA-Z0-9][a-zA-Z0-9_-]*$")
    password: str = Field(min_length=1, max_length=256, repr=False)
    device: str = Field(min_length=1, max_length=64)


def _real_model_ready(settings) -> bool:
    return bool(
        getattr(settings, "model_enabled", False)
        and (getattr(settings, "model_api_key", None) or "").strip()
        and (getattr(settings, "model_name", None) or "").strip()
    )


def _make_real_worker(path: Path, core) -> ChatReplyWorker:
    chat = copy(core.chat)
    chat.model = OpenAICompatibleAdapter(core.settings)
    chat.persona_resolver = lambda character: core_roles.persona_for(path, character)
    queue = ReplyQueue(
        core.database,
        max_messages=core.settings.chat_async_max_messages,
        max_attempts=core.settings.chat_async_max_attempts,
        max_output_tokens=core.settings.model_max_output_tokens,
    )
    return ChatReplyWorker(queue, chat)


def make_unified(path: Path, origin: str, core, *, mock: bool = False, contact_enabled: bool = False) -> FastAPI:
    host = urlsplit(https_origin(origin)).netloc
    contacts = CoreContacts(core.life_repository, enabled=contact_enabled)
    real_enabled = not mock and _real_model_ready(getattr(core, "settings", None))

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        with connect(path) as db:
            db.execute("SELECT 1 FROM core_role_seeds LIMIT 1")
            db.execute("SELECT 1 FROM core_contact_notices LIMIT 1")
        async with core.lifespan(app, standalone_accounts=True):
            worker = None
            if mock:
                from .core_mock import make_mock_worker
                worker = make_mock_worker(path, core)
            elif real_enabled:
                worker = _make_real_worker(path, core)
            app.state.chat_worker = worker
            if worker:
                worker.start()
            stop = asyncio.Event()
            scheduled = (asyncio.create_task(ContactScheduler(contacts, interval=timedelta(minutes=30)).run_forever(stop))
                         if contacts.enabled else None)
            try:
                yield
            finally:
                if scheduled:
                    stop.set()
                    await scheduled
                if worker:
                    await worker.drain()

    app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None, redirect_slashes=False)
    app.add_middleware(CORSMiddleware, allow_origins=ORIGINS, allow_methods=["GET", "POST", "PATCH", "DELETE"],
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
        response.headers["X-Content-Type-Options"] = "nosniff"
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
        worker = getattr(app.state, "chat_worker", None)
        mode = "isolated_mock" if mock else ("real" if real_enabled and worker and worker.accepting else "off")
        return {**core_accounts.login(path, body.user, body.password, body.device,
                                      request.client.host if request.client else "unknown"),
                "reply_mode": mode}

    @app.get("/api/account/session")
    def session(account: dict = Depends(principal)):
        return account

    @app.get("/api/health")
    def chat_health(_account: dict = Depends(principal)):
        worker = getattr(app.state, "chat_worker", None)
        mode = "mock" if mock else ("real" if real_enabled and worker and worker.accepting else "disabled")
        return {"chat_reply_mode": mode, **RELEASE}

    @app.get("/api/account/devices")
    def devices(account: dict = Depends(principal)):
        return core_accounts.own_devices(path, account)

    @app.delete("/api/account/devices/{device_id}")
    def revoke(device_id: str, account: dict = Depends(principal)):
        if not core_accounts.revoke_device(path, account["user_id"], device_id):
            raise HTTPException(404, "设备会话不存在")
        return {"revoked": True}

    @app.get("/api/account/contact/inbox")
    def contact_inbox(account: dict = Depends(principal)):
        return contacts.inbox(account)

    @app.get("/api/account/contact/notices/{message_id}")
    def open_notice(message_id: str, account: dict = Depends(principal)):
        return contacts.open(account, message_id)

    @app.post("/api/account/contact/notices/{message_id}/claim")
    def claim_notice(message_id: str, account: dict = Depends(principal)):
        return contacts.claim(account, message_id)

    @app.post("/api/account/contact/notices/{message_id}/read")
    def read_notice(message_id: str, account: dict = Depends(principal)):
        return contacts.read(account, message_id)

    @app.get("/api/characters")
    def roles(account: dict = Depends(principal)):
        return core_roles.list_roles(path, account["user_id"])

    @app.post("/api/characters", status_code=201)
    def create_role(body: core_roles.CreateRole, account: dict = Depends(principal)):
        return core_roles.create_role(path, account["user_id"], body, core.life_repository)

    role = APIRouter(prefix="/api/characters/{character_id}", dependencies=[Depends(scoped)])

    @role.get("/profile")
    def profile(character_id: str, request: Request):
        return core_roles.profile(path, request.state.principal["user_id"], character_id, core.life_repository)

    @role.get("/contact/preferences")
    def get_contact_preferences(character_id: str):
        return contacts.preferences(character_id)

    @role.post("/contact/preferences")
    def save_contact_preferences(character_id: str, body: ContactPreferences):
        return contacts.set_preferences(character_id, body)

    role.add_api_route("/conversations", core.list_conversations, methods=["GET"])
    role.add_api_route("/conversations", core.create_conversation, methods=["POST"], status_code=201)
    role.add_api_route("/conversations/{conversation_id}/messages", core.get_message_feed, methods=["GET"])
    role.add_api_route("/conversations/{conversation_id}/user-messages", core.save_user_message,
                       methods=["POST"], status_code=201)
    role.add_api_route("/conversations/{conversation_id}/user-messages/{client_message_id}",
                       core.get_user_message_submission, methods=["GET"])
    if getattr(core, "memory_service", None) is not None:
        role.include_router(create_memory_router(core.memory_service))
    app.include_router(role)
    app.include_router(moments_router(MomentsReader(path)), dependencies=[Depends(scoped)])
    return app
