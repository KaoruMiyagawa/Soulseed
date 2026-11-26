"""Read-only projection of recorded experiences, with provenance for every entry."""

from contextlib import closing, nullcontext
from datetime import UTC, datetime
import hashlib
import json
from pathlib import Path
import sqlite3
from urllib.parse import urlsplit

from fastapi import APIRouter, HTTPException, Request

from .ownership import character_scope
from .repositories import MessageRepository
from .shared_experience import discussed_with_user, shared_completion


def _timestamp(value: str | None) -> datetime | None:
    try:
        parsed = datetime.fromisoformat(value)
        if parsed.tzinfo is not None:
            return parsed.astimezone(UTC)
    except (TypeError, ValueError, OverflowError):
        pass
    return None


def _time(value: str | None, now: datetime) -> str | None:
    parsed = _timestamp(value)
    return parsed.isoformat() if parsed and parsed <= now else None


def _public_url(value: str | None) -> str | None:
    try:
        url = urlsplit(value or "")
        if url.scheme in {"http", "https"} and url.hostname and not url.username and not url.password:
            return value
    except ValueError:
        pass
    return None


class _Snapshot:
    """Give the existing message repository the same read transaction as the feed."""

    def __init__(self, db: sqlite3.Connection):
        self.db = db

    def connection(self):
        return nullcontext(self.db)


class MomentsReader:
    def __init__(self, database_path: str | Path):
        self.path = Path(database_path).resolve()

    def read(self, *, user_id: str, character_id: str) -> dict:
        now = datetime.now(UTC)
        with closing(sqlite3.connect(self.path.as_uri() + "?mode=ro", uri=True, timeout=3)) as db:
            db.row_factory = sqlite3.Row
            db.execute("PRAGMA query_only=ON")
            db.execute("BEGIN")
            character = db.execute(
                "SELECT id FROM characters WHERE id=? AND owner_user_id=? AND ownership_status='owned'",
                (character_id, user_id),
            ).fetchone()
            if character is None:
                raise PermissionError("当前会话无权访问该角色")
            db.create_function("current_character", 0, lambda: character_id)
            with character_scope(character_id):
                records = [*self._explorations(db, character_id, now), *self._shared(db, character_id, now)]
            scope = hashlib.sha256(json.dumps([str(self.path), user_id, character_id]).encode()).hexdigest()
            return {
                "character_id": character["id"],
                "bookmark_scope": scope,
                "moments": sorted(records, key=lambda item: (item["time"], item["id"]), reverse=True),
            }

    @staticmethod
    def _explorations(db, character_id, now):
        runs = db.execute(
            """SELECT r.id, r.selected_topic, r.requested_topic, r.ended_at, r.claims_json, r.life_event_id
               FROM exploration_runs r
               JOIN life_events e ON e.id=r.life_event_id AND e.character_id=r.character_id
               WHERE r.character_id=? AND r.status='completed' AND r.trigger_mode='autonomous'
                 AND r.error_code IS NULL AND e.event_type='research'
                 AND e.status='completed' AND e.activity_status='completed'""", (character_id,),
        )
        for run in runs:
            time = _time(run["ended_at"], now)
            topic = (run["selected_topic"] or run["requested_topic"] or "").strip()
            if not time or not topic:
                continue
            evidence = {}
            for row in db.execute(
                """SELECT id, source_url, title, retrieved_at, excerpt
                   FROM exploration_evidence WHERE run_id=? AND character_id=? AND tool_name='read_webpage'
                     AND outcome='success' AND page_relevance='relevant' AND length(trim(excerpt))>0
                   ORDER BY sequence_no""", (run["id"], character_id),
            ):
                source_url = _public_url(row["source_url"])
                if source_url:
                    evidence[row["id"]] = {
                        "id": row["id"], "url": source_url, "title": row["title"] or source_url,
                        "time": _time(row["retrieved_at"], now), "excerpt": row["excerpt"],
                    }
            try:
                stored_claims = json.loads(run["claims_json"] or "[]")
            except (TypeError, ValueError):
                continue
            if not isinstance(stored_claims, list):
                continue
            claims = []
            for claim in stored_claims:
                if not isinstance(claim, dict) or claim.get("kind") != "sourced":
                    continue
                text, ids = claim.get("text"), claim.get("source_ids")
                if (isinstance(text, str) and text.strip() and isinstance(ids, list) and ids
                        and all(isinstance(key, str) and key in evidence for key in ids)):
                    claims.append({"text": text, "source_ids": list(dict.fromkeys(ids))})
            if claims:
                referenced = {key for claim in claims for key in claim["source_ids"]}
                yield {
                    "id": f"exploration:{run['id']}", "type": "exploration", "time": time, "title": topic,
                    "record_id": run["id"], "life_event_id": run["life_event_id"], "claims": claims,
                    "sources": [value for key, value in evidence.items() if key in referenced],
                }

    @staticmethod
    def _shared(db, character_id, now):
        messages = MessageRepository(_Snapshot(db))
        confirmations = db.execute(
            """SELECT i.id, i.content AS confirmed_content, i.expires_at, m.id AS message_id,
                      m.content AS confirmation, m.created_at, m.conversation_id
               FROM memory_items i
               JOIN memory_sources s ON s.memory_id=i.id AND s.character_id=i.character_id
               JOIN messages m ON m.id=s.message_id AND m.role='user'
               JOIN conversations c ON c.id=m.conversation_id AND c.character_id=i.character_id
               WHERE i.character_id=? AND i.memory_type='relationship' AND i.status='active'
                 AND s.source_role='user' AND s.evidence_type IN ('explicit_fact','correction')
               ORDER BY m.created_at DESC, m.id""", (character_id,),
        )
        seen = set()
        for row in confirmations:
            if row["id"] in seen:
                continue
            if row["expires_at"] is not None:
                expires = _timestamp(row["expires_at"])
                if expires is None or expires <= now:
                    continue
            topic = shared_completion(row["confirmed_content"])
            time = _time(row["created_at"], now)
            if not topic or not time or topic != shared_completion(row["confirmation"]):
                continue
            if not discussed_with_user(topic, messages.history_before(row["conversation_id"], row["message_id"])):
                continue
            seen.add(row["id"])
            yield {
                "id": f"shared:{row['id']}", "type": "shared", "time": time, "title": topic,
                "record_id": row["id"], "message_id": row["message_id"],
                "conversation_id": row["conversation_id"], "confirmation": row["confirmation"],
            }


def moments_router(reader: MomentsReader) -> APIRouter:
    router = APIRouter()

    @router.get("/api/characters/{character_id}/moments")
    def list_moments(character_id: str, request: Request) -> dict:
        principal = request.state.principal
        if character_id != principal["character_id"]:
            raise HTTPException(403, "当前会话无权访问该角色")
        try:
            return reader.read(user_id=principal["user_id"], character_id=character_id)
        except PermissionError as exc:
            raise HTTPException(403, str(exc)) from exc
        except sqlite3.Error as exc:
            raise HTTPException(503, "真实经历暂时无法读取") from exc

    return router
