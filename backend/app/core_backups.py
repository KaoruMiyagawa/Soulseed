"""Run bounded, consistent backups of one standalone Core volume."""

from datetime import UTC, datetime
import os
from pathlib import Path
import re
import time

from .core_state import snapshot

SNAPSHOT_NAME = re.compile(r"core-\d{8}T\d{12}Z\.sqlite3", re.ASCII)


def retained_snapshots(directory: Path) -> list[Path]:
    return sorted(item for item in directory.iterdir()
                  if SNAPSHOT_NAME.fullmatch(item.name) and not item.is_symlink() and item.is_file())


def verify_recent_snapshot(directory: Path) -> None:
    snapshots = retained_snapshots(directory)
    if not snapshots or time.time() - snapshots[-1].stat().st_mtime > 26 * 3600:
        raise ValueError("No recent validated Core backup")


def rotate_snapshot(source: Path, directory: Path, keep: int, *, production: bool) -> Path:
    target = directory / datetime.now(UTC).strftime("core-%Y%m%dT%H%M%S%fZ.sqlite3")
    snapshot(source, target, production=production)
    for previous in retained_snapshots(directory)[:-keep]:
        previous.unlink()
    return target


def run_backups(source: Path, directory: Path, *, interval: int, keep: int, production: bool) -> None:
    import fcntl

    if not 1 <= interval <= 604800 or not 1 <= keep <= 31:
        raise ValueError("Backup interval or retention is out of bounds")
    directory = directory.resolve(strict=True)
    if directory.samefile(source.parent):
        raise ValueError("Use a separate backup directory")
    fd = os.open(directory / ".core-backup.lock", os.O_CREAT | os.O_NOFOLLOW | os.O_RDWR, 0o600)
    with os.fdopen(fd, "r+") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        while True:
            existing = retained_snapshots(directory)
            wait = min(interval, interval - (time.time() - existing[-1].stat().st_mtime)) if existing else 0
            if wait > 0:
                time.sleep(wait)
            else:
                target = rotate_snapshot(source, directory, keep, production=production)
                print(f"Core backup verified: {target.name}", flush=True)
