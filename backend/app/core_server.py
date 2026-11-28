"""Private HTTPS entrance for the existing Soulseed service and database."""

import argparse
from getpass import getpass
import http.client
import json
import os
from pathlib import Path
import re
import socket
import sqlite3
import ssl
import sys
from urllib.parse import urlsplit

import uvicorn
from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .core_state import authenticate, connect, core_path, initialize, issue, owned_character, revoke, snapshot, verify_core
from .moments import MomentsReader, moments_router
from .persona import load_persona_profile

ANDROID_ORIGIN = "https://localhost"
PRODUCTION_IMAGE = (Path(__file__).resolve().parent.parent / ".core-production").is_file()
DEVELOPMENT_ID = re.compile(r"(?:^|[-_])(qa|test|mock|demo)(?:$|[-_])", re.IGNORECASE)


def https_origin(value: str) -> str:
    parsed = urlsplit(value)
    if (parsed.scheme != "https" or not parsed.hostname or parsed.username is not None
            or parsed.path not in {"", "/"} or parsed.query or parsed.fragment
            or any(ord(char) <= 32 for char in value)):
        raise ValueError("Set the HTTPS origin including its port, with no path or credentials")
    _ = parsed.port
    return "https://" + parsed.netloc.lower()


def create_server(path: Path, origin: str, *, lifespan=None) -> FastAPI:
    origin = https_origin(origin)
    host = urlsplit(origin).netloc
    app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None, redirect_slashes=False)
    app.add_middleware(CORSMiddleware, allow_origins=[ANDROID_ORIGIN],
                       allow_methods=["GET"], allow_headers=["Authorization"], max_age=300)

    @app.middleware("http")
    async def enforce_transport(request: Request, call_next):
        if (request.url.scheme != "https" or request.headers.get("host", "").lower() != host
                or request.headers.get("origin") not in {None, ANDROID_ORIGIN}):
            response = JSONResponse({"detail": "不允许的来源或传输方式"}, status_code=403)
        else:
            response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        response.headers["Strict-Transport-Security"] = "max-age=31536000"
        response.headers["X-Content-Type-Options"] = "nosniff"
        return response

    @app.exception_handler(sqlite3.Error)
    async def unavailable(_request: Request, _error: sqlite3.Error):
        return JSONResponse({"detail": "服务数据暂时无法读取"}, status_code=503)

    def principal(request: Request) -> dict:
        scheme, _, token = request.headers.get("authorization", "").partition(" ")
        session = authenticate(path, token) if scheme.lower() == "bearer" else None
        if not session:
            raise HTTPException(401, "服务端读取授权无效或已过期", headers={"WWW-Authenticate": "Bearer"})
        request.state.principal = session
        return session

    @app.get("/healthz")
    def health() -> dict:
        verify_core(path)
        return {"status": "ok"}

    @app.get("/api/auth/session")
    def session(user: dict = Depends(principal)) -> dict:
        return user

    @app.get("/api/characters/{character_id}/profile")
    def profile(character_id: str, user: dict = Depends(principal)) -> dict:
        if character_id != user["character_id"]:
            raise HTTPException(403, "当前授权无权访问该角色")
        with connect(path) as db:
            row = owned_character(db, user["user_id"], character_id)
            if not row:
                raise HTTPException(403, "当前授权无权访问该角色")
            name = (load_persona_profile().splitlines()[0].removeprefix("# ").removesuffix("人格资料")
                    if character_id == "big_fish" else character_id)
            return {"character_id": character_id, "name": name, "created_at": row["created_at"],
                    "current_activity": row["current_activity"], "updated_at": row["updated_at"]}

    app.include_router(moments_router(MomentsReader(path)), dependencies=[Depends(principal)])
    return app


def serve(args, path: Path) -> None:
    verify_core(path, integrity=True, production=PRODUCTION_IMAGE)
    origin = https_origin(args.origin)
    os.environ["SOULSEED_CORE_RUNTIME_DATABASE"] = str(path)
    from . import main as core

    if args.unified:
        from .core_unified import make_unified
        app = make_unified(path, origin, core, mock=args.isolated_mock, contact_enabled=args.contact)
    else:
        if args.isolated_mock or args.contact:
            raise ValueError("Isolated mock and Core contact require the unified account server")
        app = create_server(path, origin, lifespan=core.lifespan)
    config = uvicorn.Config(app, host=args.host, port=args.port,
                            ssl_certfile=args.cert, ssl_keyfile=args.key, ssl_version=ssl.PROTOCOL_TLS_SERVER,
                            proxy_headers=False, access_log=False, ws="none", limit_concurrency=64,
                            timeout_graceful_shutdown=15)
    config.load()
    config.ssl.minimum_version = ssl.TLSVersion.TLSv1_2
    uvicorn.Server(config).run()


def validate_production(args) -> None:
    if args.command in {"grant", "revoke"}:
        raise ValueError("Production uses account device sessions")
    if args.command in {"init", "add-account"} and any(
        DEVELOPMENT_ID.search(value) for value in (getattr(args, "owner", ""), getattr(args, "user", ""),
                                                   getattr(args, "role", ""))
    ):
        raise ValueError("Development account and role IDs are reserved")
    if args.command == "serve" and (not args.unified or args.isolated_mock or any(
        os.getenv(name, "").strip() for name in (
            "SOULSEED_MODEL_API_KEY", "SOULSEED_LOCAL_PAIRING_SECRET", "SOULSEED_CHAT_OPERATOR_SECRET",
        )
    ) or any(os.getenv(name, "").lower().strip() not in {"", "0", "false"} for name in (
        "SOULSEED_CORE_ISOLATED_MOCK", "SOULSEED_CORE_LIFE_BACKGROUND",
        "SOULSEED_CHAT_ASYNC_MOCK_ENABLED", "SOULSEED_CHAT_ASYNC_REAL_ENABLED",
    ))):
        raise ValueError("Production requires unified accounts with model, development and background settings disabled")


def healthcheck(args) -> None:
    origin = urlsplit(https_origin(args.origin))
    context = ssl.create_default_context(cafile=args.ca or None)
    with socket.create_connection(("127.0.0.1", args.port), timeout=3) as connection:
        with context.wrap_socket(connection, server_hostname=origin.hostname) as tls:
            tls.sendall(f"GET /healthz HTTP/1.1\r\nHost: {origin.netloc}\r\nConnection: close\r\n\r\n".encode("ascii"))
            response = http.client.HTTPResponse(tls)
            response.begin()
            if response.status != 200 or json.loads(response.read(256)) != {"status": "ok"}:
                raise RuntimeError("Core readiness check failed")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-dir", default=os.getenv("SOULSEED_CORE_DATA_DIR", "/data"))
    commands = parser.add_subparsers(dest="command", required=True)

    init = commands.add_parser("init")
    init.add_argument("--owner", required=True)
    grant = commands.add_parser("grant")
    grant.add_argument("--owner", required=True)
    grant.add_argument("--character", default="big_fish")
    grant.add_argument("--label", required=True)
    grant.add_argument("--hours", type=int, default=24)
    commands.add_parser("revoke").add_argument("--grant", required=True)
    commands.add_parser("backup").add_argument("file", type=Path)
    recurring = commands.add_parser("backup-loop")
    recurring.add_argument("--directory", type=Path, default=Path("/backups"))
    recurring.add_argument("--interval-seconds", type=int, default=86400)
    recurring.add_argument("--keep", type=int, default=7)
    commands.add_parser("backup-healthcheck").add_argument("--directory", type=Path, default=Path("/backups"))
    commands.add_parser("restore").add_argument("file", type=Path)
    commands.add_parser("setup-accounts")
    account = commands.add_parser("add-account")
    account.add_argument("--user", required=True)
    account.add_argument("--role", default="")
    account.add_argument("--name", default="")
    account.add_argument("--persona-file", type=Path)
    account.add_argument("--password-stdin", action="store_true")

    server = commands.add_parser("serve")
    server.add_argument("--unified", action="store_true", default=os.getenv("SOULSEED_CORE_UNIFIED") == "true")
    server.add_argument("--isolated-mock", action="store_true", default=os.getenv("SOULSEED_CORE_ISOLATED_MOCK") == "true")
    server.add_argument("--contact", action="store_true", default=os.getenv("SOULSEED_CORE_CONTACT_ENABLED") == "true")
    health = commands.add_parser("healthcheck")
    for command in (server, health):
        command.add_argument("--origin", default=os.getenv("SOULSEED_CORE_ORIGIN"),
                             required=not os.getenv("SOULSEED_CORE_ORIGIN"))
        command.add_argument("--port", type=int, default=os.getenv("SOULSEED_CORE_PORT", "8443"))
    server.add_argument("--host", default=os.getenv("SOULSEED_CORE_HOST", "127.0.0.1"))
    server.add_argument("--cert", default=os.getenv("SOULSEED_CORE_TLS_CERT"),
                        required=not os.getenv("SOULSEED_CORE_TLS_CERT"))
    server.add_argument("--key", default=os.getenv("SOULSEED_CORE_TLS_KEY"),
                        required=not os.getenv("SOULSEED_CORE_TLS_KEY"))
    health.add_argument("--ca", default=os.getenv("SOULSEED_CORE_TLS_CA"))
    args = parser.parse_args()

    try:
        if PRODUCTION_IMAGE:
            validate_production(args)
        if args.command == "healthcheck":
            healthcheck(args)
            return
        if args.command == "backup-healthcheck":
            from .core_backups import verify_recent_snapshot
            verify_recent_snapshot(args.directory)
            return
        path = core_path(args.data_dir)
        if args.command == "init":
            initialize(path, args.owner, production=PRODUCTION_IMAGE)
        elif args.command == "restore":
            snapshot(args.file.resolve(strict=True), path, restoring=True, production=PRODUCTION_IMAGE)
        else:
            verify_core(path, production=PRODUCTION_IMAGE)
            if args.command == "serve":
                serve(args, path)
            elif args.command == "grant":
                print(json.dumps(issue(path, args.owner, args.character, args.label, args.hours)))
            elif args.command == "revoke":
                if not revoke(path, args.grant):
                    raise ValueError("Grant not found")
            elif args.command == "backup":
                snapshot(path, args.file.absolute(), production=PRODUCTION_IMAGE)
            elif args.command == "backup-loop":
                from .core_backups import run_backups
                run_backups(path, args.directory, interval=args.interval_seconds, keep=args.keep,
                            production=PRODUCTION_IMAGE)
            elif args.command in ("setup-accounts", "add-account"):
                from . import core_accounts
                if args.command == "setup-accounts":
                    core_accounts.setup_accounts(path)
                else:
                    password = sys.stdin.readline(258).rstrip("\r\n") if args.password_stdin else getpass("Password: ")
                    persona = args.persona_file.read_text(encoding="utf-8") if args.persona_file else ""
                    core_accounts.provision(path, args.user, password, args.role, args.name, persona)
    except (OSError, sqlite3.Error, RuntimeError, ValueError) as exc:
        sys.exit(f"Core {args.command}: {exc}")


if __name__ == "__main__":
    main()
