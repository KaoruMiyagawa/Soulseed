"""Initialize, authorize and back up a dedicated Soulseed Core volume."""

from contextlib import closing, contextmanager
from datetime import UTC, datetime, timedelta
from hashlib import sha256
import os
from pathlib import Path
import re
import secrets
import sqlite3
from tempfile import NamedTemporaryFile

from .db import Database, MIGRATIONS

DATABASE_NAME = "soulseed-core.sqlite3"
IDENTIFIER = re.compile(r"[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}", re.ASCII)
TOKEN = re.compile(r"ssm2_[a-zA-Z0-9_-]{43}", re.ASCII)


def core_path(directory: str | Path) -> Path:
    path = Path(directory).expanduser().resolve(strict=True) / DATABASE_NAME
    if path.is_symlink():
        raise ValueError("Core database must be a regular file inside its volume")
    return path


@contextmanager
def connect(path: Path, *, write: bool = False):
    mode = "rw" if write else "ro"
    with closing(sqlite3.connect(path.as_uri() + f"?mode={mode}", uri=True, timeout=5)) as db:
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys=ON")
        if not write:
            db.execute("PRAGMA query_only=ON")
        with db:
            yield db


def verify_core(path: Path, *, integrity: bool = False, production: bool = False) -> None:
    with connect(path) as db:
        instance = db.execute("SELECT id FROM core_instance WHERE singleton=1").fetchone()
        version = db.execute("SELECT MAX(version) FROM schema_migrations").fetchone()[0]
        if (not instance or version != max(MIGRATIONS)
                or integrity and (db.execute("PRAGMA quick_check").fetchone()[0] != "ok"
                                  or db.execute("PRAGMA foreign_key_check").fetchone())):
            raise ValueError("Invalid Core volume or incompatible schema version")
        if production and not db.execute(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name='core_production_volume'"
        ).fetchone():
            raise ValueError("Production requires a volume initialized by the production image")


@contextmanager
def new_database(destination: Path):
    if destination.exists() or destination.is_symlink():
        raise FileExistsError(f"Destination already exists: {destination.name}")
    with NamedTemporaryFile(dir=destination.parent, prefix=".core-", suffix=".sqlite3", delete=False) as file:
        temporary = Path(file.name)
    try:
        yield temporary
        # The target may have appeared while copying. Creation cannot replace it.
        os.link(temporary, destination)
    finally:
        temporary.unlink(missing_ok=True)


def initialize(path: Path, owner: str, *, production: bool = False) -> None:
    if not IDENTIFIER.fullmatch(owner) or owner.lower() == "local":
        raise ValueError("Use a server-side owner ID distinct from the desktop identity")
    with new_database(path) as temporary:
        # The exclusive temporary file is empty. The runtime opens published
        # volumes in production mode with the existing migration protections.
        Database(str(temporary), environment="core-initialization").initialize()
        with connect(temporary, write=True) as db:
            db.executescript("""
                CREATE TABLE core_instance (
                    singleton INTEGER PRIMARY KEY CHECK(singleton=1),
                    id TEXT NOT NULL
                );
                CREATE TABLE core_read_grants (
                    id TEXT PRIMARY KEY,
                    token_hash TEXT NOT NULL UNIQUE,
                    user_id TEXT NOT NULL REFERENCES users(id),
                    character_id TEXT NOT NULL REFERENCES characters(id),
                    label TEXT NOT NULL,
                    expires_at TEXT NOT NULL
                );
            """)
            db.execute("INSERT INTO core_instance VALUES(1, ?)", (secrets.token_hex(16),))
            if production:
                db.execute("CREATE TABLE core_production_volume (id INTEGER PRIMARY KEY CHECK(id=1))")
            db.execute("INSERT INTO users VALUES(?, ?)", (owner, datetime.now(UTC).isoformat()))
            db.execute("UPDATE characters SET owner_user_id=? WHERE id='big_fish' AND owner_user_id='local'", (owner,))
        verify_core(temporary, integrity=True, production=production)


def owned_character(db: sqlite3.Connection, user: str, character: str):
    return db.execute("""
        SELECT c.id, c.created_at, s.updated_at, e.event_type AS current_activity
        FROM characters c LEFT JOIN life_states s ON s.character_id=c.id
        LEFT JOIN life_events e ON e.id=s.current_activity_event_id
            AND e.character_id=c.id AND e.execution_status='running'
        WHERE c.id=? AND c.owner_user_id=? AND c.ownership_status='owned'
    """, (character, user)).fetchone()


def issue(path: Path, owner: str, character: str, label: str, hours: int) -> dict:
    if not 1 <= hours <= 168 or not 1 <= len(label.strip()) <= 64 or owner.lower() == "local":
        raise ValueError("Set a device label and a grant duration from 1 to 168 hours")
    grant_id, token = secrets.token_hex(12), "ssm2_" + secrets.token_urlsafe(32)
    expires = (datetime.now(UTC) + timedelta(hours=hours)).isoformat()
    with connect(path, write=True) as db:
        db.execute("BEGIN IMMEDIATE")
        if not owned_character(db, owner, character):
            raise ValueError("The server-side owner has no access to this character")
        db.execute("INSERT INTO core_read_grants VALUES(?, ?, ?, ?, ?, ?)", (
            grant_id, sha256(token.encode()).hexdigest(), owner, character, label.strip(), expires,
        ))
    return {"id": grant_id, "token": token, "expires_at": expires}


def revoke(path: Path, grant_id: str) -> bool:
    with connect(path, write=True) as db:
        return db.execute("DELETE FROM core_read_grants WHERE id=?", (grant_id,)).rowcount == 1


def authenticate(path: Path, token: str) -> dict | None:
    if not TOKEN.fullmatch(token):
        return None
    with connect(path) as db:
        row = db.execute("""
            SELECT g.user_id, g.character_id, g.expires_at
            FROM core_read_grants g JOIN characters c ON c.id=g.character_id
            WHERE g.token_hash=? AND g.expires_at>? AND c.owner_user_id=g.user_id
                AND c.ownership_status='owned'
        """, (sha256(token.encode()).hexdigest(), datetime.now(UTC).isoformat())).fetchone()
    return dict(row) if row else None


def snapshot(source: Path, destination: Path, *, restoring: bool = False, production: bool = False) -> None:
    verify_core(source, production=production)
    with new_database(destination) as temporary:
        with connect(source) as origin, connect(temporary, write=True) as target:
            origin.backup(target)
            if restoring:
                # A backup can predate a revocation. Restore records without reactivating old grants.
                target.execute("DELETE FROM core_read_grants")
                if target.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='core_devices'").fetchone():
                    target.execute("DELETE FROM core_devices")
                    target.execute("DELETE FROM core_login_limits")
        verify_core(temporary, integrity=True, production=production)
