"""Serve the mobile UI and the authenticated Moments reader on loopback only."""

import argparse
from contextlib import asynccontextmanager
import hmac
from pathlib import Path
import secrets
import socket
import sys
from threading import Lock
import time
import webbrowser

from fastapi import FastAPI, Request
from fastapi.responses import HTMLResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
import uvicorn

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))
from app.moments import MomentsReader, moments_router

HOST = "127.0.0.1"
PORT = 4181
ORIGIN = f"http://{HOST}:{PORT}"
COOKIE = "soulseed_moments_local"
PRINCIPAL = {"user_id": "local", "character_id": "big_fish"}
LIFETIME = 3600


def create_app(database: Path, dist: Path, launch_key: str, *, launch: bool = False) -> FastAPI:
    reader = MomentsReader(database)
    index = (dist / "index.html").read_text(encoding="utf-8")
    if 'data-moments-mode="demo"' not in index:
        raise RuntimeError("请先运行 npm.cmd --prefix frontend run build:mobile")
    index = index.replace('data-moments-mode="demo"', 'data-moments-mode="real"', 1)
    index = index.replace('<link rel="manifest" href="./manifest.webmanifest" />', "")
    grant = secrets.token_urlsafe(32)
    cookie_until = 0.0
    key_until = time.monotonic() + 120
    lock = Lock()

    @asynccontextmanager
    async def lifespan(app):
        if launch:
            webbrowser.open(f"{ORIGIN}/mobile-preview/#access={launch_key}")
        yield

    app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)

    @app.middleware("http")
    async def local_only(request: Request, call_next):
        if (request.client is None or request.client.host != HOST or request.headers.get("host") != f"{HOST}:{PORT}"
                or request.headers.get("origin") not in (None, ORIGIN)
                or request.headers.get("sec-fetch-site") not in (None, "none", "same-origin")):
            return Response(status_code=403, headers={"Cache-Control": "no-store"})
        if request.url.path.startswith("/api/") and request.url.path != "/api/moments-local/session":
            supplied = request.cookies.get(COOKIE, "")
            if time.monotonic() >= cookie_until or not hmac.compare_digest(supplied.encode(), grant.encode()):
                return JSONResponse({"detail": "请从电脑终端打开真实经历预览"}, status_code=401,
                                    headers={"Cache-Control": "no-store"})
            request.state.principal = PRINCIPAL
        response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
            "img-src 'self' data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
        )
        return response

    @app.post("/api/moments-local/session")
    async def authorize(request: Request):
        nonlocal cookie_until, launch_key
        supplied = request.headers.get("x-soulseed-moments-access", "")
        with lock:
            if (request.headers.get("origin") != ORIGIN or not launch_key or time.monotonic() >= key_until
                    or not hmac.compare_digest(supplied.encode(), launch_key.encode())):
                return JSONResponse({"detail": "本地预览授权已失效"}, status_code=401)
            launch_key = ""
            cookie_until = time.monotonic() + LIFETIME
        response = Response(status_code=204)
        response.set_cookie(COOKIE, grant, max_age=LIFETIME, httponly=True, samesite="strict", path="/api/")
        return response

    @app.get("/api/auth/session")
    def session(request: Request):
        return request.state.principal

    app.include_router(moments_router(reader))

    @app.get("/mobile-preview/")
    def home():
        return HTMLResponse(index)

    @app.get("/mobile-preview/sw.js")
    @app.get("/mobile-preview/manifest.webmanifest")
    def no_offline_assets():
        return Response(status_code=404)

    app.mount("/mobile-preview/assets", StaticFiles(directory=dist / "assets"))
    app.mount("/mobile-preview/icons", StaticFiles(directory=dist / "icons"))
    return app


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--database", required=True, type=Path, help="现有 SQLite 数据库路径")
    args = parser.parse_args()
    database = args.database.resolve(strict=True)
    dist = ROOT / "frontend" / "dist-mobile"
    # Check the schema and ownership before opening the browser.
    MomentsReader(database).read(**PRINCIPAL)
    app = create_app(database, dist, secrets.token_urlsafe(32), launch=True)
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as listener:
        listener.bind((HOST, PORT))
        listener.listen()
        print(f"真实经历预览 {ORIGIN}/mobile-preview/ · 已请求在默认浏览器打开授权页面。", flush=True)
        uvicorn.Server(uvicorn.Config(
            app, host=HOST, port=PORT, proxy_headers=False, access_log=False, ws="none",
        )).run(sockets=[listener])


if __name__ == "__main__":
    main()
