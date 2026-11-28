"""Operator-provisioned accounts and independently revocable device sessions."""

from datetime import UTC, datetime, timedelta
from hashlib import scrypt, sha256
from hmac import compare_digest
from pathlib import Path
import re
import secrets
from threading import BoundedSemaphore

from fastapi import HTTPException

from .core_state import IDENTIFIER, connect, owned_character

SESSION_TOKEN = re.compile(r"ssm3_[A-Za-z0-9_-]{43}", re.ASCII)
_PASSWORD_SLOTS = BoundedSemaphore(2)


def setup_accounts(path: Path) -> None:
    with connect(path, write=True) as db:
        db.executescript("""
            BEGIN IMMEDIATE;
            CREATE TABLE IF NOT EXISTS core_accounts (
                user_id TEXT PRIMARY KEY REFERENCES users(id),
                salt BLOB NOT NULL, password_hash BLOB NOT NULL
            );
            CREATE TABLE IF NOT EXISTS core_role_profiles (
                character_id TEXT PRIMARY KEY REFERENCES characters(id),
                name TEXT NOT NULL, persona TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS core_role_seeds (
                character_id TEXT PRIMARY KEY REFERENCES core_role_profiles(character_id),
                owner_user_id TEXT NOT NULL REFERENCES core_accounts(user_id),
                request_id TEXT NOT NULL, seed_json TEXT NOT NULL,
                UNIQUE(owner_user_id, request_id)
            );
            CREATE TABLE IF NOT EXISTS core_devices (
                id TEXT PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE,
                user_id TEXT NOT NULL REFERENCES core_accounts(user_id),
                label TEXT NOT NULL, expires_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS core_login_limits (
                peer TEXT PRIMARY KEY, attempts INTEGER NOT NULL, expires_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS core_contact_preferences (
                character_id TEXT PRIMARY KEY REFERENCES core_role_profiles(character_id),
                notifications INTEGER NOT NULL CHECK(notifications IN (0,1)),
                interval_hours INTEGER NOT NULL CHECK(interval_hours IN (24,48,72))
            );
            CREATE TABLE IF NOT EXISTS core_contact_notices (
                message_id TEXT PRIMARY KEY REFERENCES proactive_messages(id) ON DELETE CASCADE,
                expires_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS core_contact_attempts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                device_id TEXT NOT NULL REFERENCES core_devices(id) ON DELETE CASCADE,
                message_id TEXT NOT NULL REFERENCES core_contact_notices(message_id) ON DELETE CASCADE,
                claimed_at TEXT NOT NULL,
                UNIQUE(device_id, message_id)
            );
            COMMIT;
        """)


def _password_digest(password: str, salt: bytes) -> bytes:
    return scrypt(password.encode("utf-8"), salt=salt, n=65536, r=8, p=1, maxmem=96 * 1024**2, dklen=32)


def provision(path: Path, user: str, password: str, role: str = "", name: str = "", persona: str = "") -> None:
    if (not IDENTIFIER.fullmatch(user) or user.lower() == "local" or not 12 <= len(password) <= 256
            or (role or name or persona) and (not IDENTIFIER.fullmatch(role) or not 1 <= len(name.strip()) <= 80
                                              or not 1 <= len(persona.strip()) <= 16_000)):
        raise ValueError("Invalid account, role, password length, or persona")
    salt = secrets.token_bytes(16)
    digest = _password_digest(password, salt)
    with connect(path, write=True) as db:
        db.execute("BEGIN IMMEDIATE")
        now = datetime.now(UTC).isoformat()
        db.execute("INSERT OR IGNORE INTO users VALUES(?,?)", (user, now))
        db.execute("INSERT INTO core_accounts VALUES(?,?,?)", (user, salt, digest))
        if not role:
            return
        known = db.execute("SELECT id FROM characters WHERE id=?", (role,)).fetchone()
        if not known:
            db.execute("INSERT INTO characters VALUES(?,?,'owned',?)", (role, user, now))
        elif not owned_character(db, user, role):
            raise ValueError("Role already belongs to another owner")
        db.execute("INSERT INTO core_role_profiles VALUES(?,?,?)", (role, name.strip(), persona.strip()))


def login(path: Path, user: str, password: str, device: str, peer: str) -> dict:
    now = datetime.now(UTC)
    at = now.isoformat()
    if not _PASSWORD_SLOTS.acquire(blocking=False):
        raise HTTPException(429, "登录请求过多，请稍后重试")
    try:
        with connect(path, write=True) as db:
            db.execute("BEGIN IMMEDIATE")
            db.execute("DELETE FROM core_login_limits WHERE expires_at<=?", (at,))
            limit = db.execute("SELECT attempts FROM core_login_limits WHERE peer=?", (peer,)).fetchone()
            if limit and limit["attempts"] >= 12:
                raise HTTPException(429, "登录请求过多，请稍后重试")
            db.execute("""INSERT INTO core_login_limits VALUES(?,1,?)
                          ON CONFLICT(peer) DO UPDATE SET attempts=attempts+1""",
                       (peer, (now + timedelta(minutes=5)).isoformat()))
            account = db.execute("SELECT salt,password_hash FROM core_accounts WHERE user_id=?", (user,)).fetchone()
        digest = _password_digest(password, account["salt"] if account else bytes(16))
        if not compare_digest(digest, account["password_hash"] if account else bytes(32)) or not account:
            raise HTTPException(401, "账号或密码不正确")
    finally:
        _PASSWORD_SLOTS.release()

    device_id = secrets.token_hex(16)
    token = "ssm3_" + secrets.token_urlsafe(32)
    expiry = (now + timedelta(days=7)).isoformat()
    with connect(path, write=True) as db:
        db.execute("DELETE FROM core_devices WHERE expires_at<=?", (at,))
        db.execute("INSERT INTO core_devices VALUES(?,?,?,?,?)", (device_id, sha256(token.encode()).hexdigest(),
                                                                 user, device.strip(), expiry))
    return {"token": token, "user_id": user, "device_id": device_id, "expires_at": expiry}


def authenticate_device(path: Path, token: str) -> dict:
    if SESSION_TOKEN.fullmatch(token):
        with connect(path) as db:
            row = db.execute("""SELECT user_id,id AS device_id,expires_at FROM core_devices
                               WHERE token_hash=? AND expires_at>?""",
                             (sha256(token.encode()).hexdigest(), datetime.now(UTC).isoformat())).fetchone()
        if row:
            return dict(row)
    raise HTTPException(401, "设备会话已过期或撤销", headers={"WWW-Authenticate": "Bearer"})


def own_devices(path: Path, principal: dict) -> list[dict]:
    with connect(path) as db:
        return [{**dict(row), "current": row["id"] == principal["device_id"]}
                for row in db.execute("""SELECT id,label,expires_at FROM core_devices
                                        WHERE user_id=? AND expires_at>? ORDER BY expires_at DESC""",
                                      (principal["user_id"], datetime.now(UTC).isoformat()))]


def revoke_device(path: Path, user: str, device: str) -> bool:
    with connect(path, write=True) as db:
        return db.execute("DELETE FROM core_devices WHERE id=? AND user_id=?", (device, user)).rowcount == 1
