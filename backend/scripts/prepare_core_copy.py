"""Prepare a new Core volume from an explicitly supplied desktop backup copy."""

import argparse
from datetime import UTC, datetime
from hashlib import sha256
from pathlib import Path
import sys
from tempfile import TemporaryDirectory

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.core_accounts import setup_accounts
from app.core_state import IDENTIFIER, connect, initialize, new_database, verify_core
from app.persona import load_persona_profile


def prepare(source: Path, destination: Path, owner: str) -> None:
    source = source.resolve(strict=True)
    destination = destination.absolute()
    if not IDENTIFIER.fullmatch(owner) or owner.lower() == "local":
        raise ValueError("Select a dedicated Core owner")
    if source.name == "soulseed-desktop.db" or source == destination or source.is_relative_to(Path.home() / "AppData"):
        raise ValueError("Provide an external backup copy, with a distinct backup filename")
    before = sha256(source.read_bytes()).digest()
    with TemporaryDirectory(dir=destination.parent) as directory:
        template = Path(directory) / "template.sqlite3"
        initialize(template, owner, production=True)
        setup_accounts(template)
        with new_database(destination) as target:
            with connect(source) as origin, connect(target, write=True) as db:
                origin.backup(db)
                db.execute("PRAGMA secure_delete=ON")
                if db.execute("SELECT id FROM characters WHERE id!='big_fish'").fetchone():
                    raise ValueError("Review multi-character ownership before importing this backup")
                db.execute("INSERT OR IGNORE INTO users VALUES(?,?)", (owner, datetime.now(UTC).isoformat()))
                tables = [r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")]
                for table in tables:
                    if table.startswith("desktop_") or table.startswith("auth_"):
                        db.execute(f'DELETE FROM "{table}"')
                for table in tables:
                    columns = {r[1] for r in db.execute(f'PRAGMA table_info("{table}")')}
                    for column in {"user_id", "owner_user_id"} & columns:
                        db.execute(f'UPDATE "{table}" SET "{column}"=? WHERE "{column}"=?', (owner, "local"))
                with connect(template) as reference:
                    for row in reference.execute("SELECT sql FROM sqlite_master WHERE type='table' AND name LIKE 'core_%'"):
                        db.execute(row[0])
                    instance = reference.execute("SELECT id FROM core_instance").fetchone()[0]
                db.execute("INSERT INTO core_instance VALUES(1,?)", (instance,))
                db.execute("INSERT INTO core_role_profiles VALUES('big_fish',?,?)", ("大肥鱼", load_persona_profile()))
                db.execute("DELETE FROM life_service_instances")
            with connect(target, write=True) as compact:
                compact.execute("VACUUM")
            verify_core(target, integrity=True, production=True)
    if sha256(source.read_bytes()).digest() != before:
        raise RuntimeError("Source backup changed while preparing the copy")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("backup", type=Path)
    parser.add_argument("destination", type=Path)
    parser.add_argument("--owner", required=True)
    args = parser.parse_args()
    prepare(args.backup, args.destination, args.owner)
