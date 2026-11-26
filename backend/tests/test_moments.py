from datetime import UTC, datetime, timedelta
from pathlib import Path

from fastapi.testclient import TestClient
import pytest

from app.db import Database
from app.exploration_repository import ExplorationRepository
from app.life import LifeRepository
from app.memory.models import MemoryCreate
from app.memory.repositories import MemoryRepository
from app.moments import MomentsReader
from app.ownership import character_scope
from app.repositories import ConversationRepository, MessageRepository
from scripts.preview_moments import ORIGIN, create_app


@pytest.fixture
def database(tmp_path):
    db = Database(str(tmp_path / "moments.db"))
    db.initialize()
    return db


def read(db, **subject):
    return MomentsReader(db.path).read(**({"user_id": "local", "character_id": "big_fish"} | subject))["moments"]


def test_only_completed_autonomous_runs_and_cited_reads(database):
    repo = ExplorationRepository(database, LifeRepository(database))

    def run(key, mode="autonomous"):
        item, _ = repo.create(character_id="big_fish", requested_topic=None, idempotency_key=key, trigger_mode=mode)
        repo.activate(item["id"], "big_fish")
        repo.set_topic(item["id"], "big_fish", key)
        return item["id"]

    def finish(run_id):
        timestamp = datetime.now(UTC).isoformat()
        source = repo.add_evidence(
            run_id, "big_fish", tool_name="read_webpage", outcome="success", page_relevance="relevant",
            source_url=f"https://example.com/{run_id}", title="Fixture site", excerpt="Cited passage", retrieved_at=timestamp,
        )
        repo.add_evidence(run_id, "big_fish", tool_name="search_web", outcome="success",
                          source_url="https://example.com/search-only", excerpt="Search only")
        return repo.complete(run_id, "big_fish", summary="Existing summary", unanswered=[], claims=[
            {"text": "Cited finding", "kind": "sourced", "source_ids": [source["id"]]},
            {"text": "An inference", "kind": "inference", "source_ids": [source["id"]]},
            {"text": "Missing citation", "kind": "sourced", "source_ids": ["unrelated-run"]},
        ])

    completed = finish(run("Autonomous"))
    finish(run("Manual", "manual"))
    run("Active")
    repo.terminate(run("Failed"), "big_fish", "failed", error_code="test_failure")
    raw_before = Path(database.path).read_bytes()
    record, = read(database)
    assert record["record_id"] == completed["id"]
    assert record["life_event_id"] == completed["life_event_id"]
    assert record["time"] == completed["ended_at"]
    assert [claim["text"] for claim in record["claims"]] == ["Cited finding"]
    assert [source["excerpt"] for source in record["sources"]] == ["Cited passage"]
    assert raw_before == Path(database.path).read_bytes()


def test_joint_completion_requires_saved_valid_record_and_same_conversation(database):
    conversations = ConversationRepository(database)
    messages = MessageRepository(database)
    memories = MemoryRepository(database)
    conversation = conversations.create()["id"]
    unrelated = conversations.create()["id"]
    messages.add(conversation, "user", "我们来讨论星空读书卡片的标题。")
    messages.add(conversation, "assistant", "星空读书卡片可以用三行标题。")
    assert read(database) == []
    phrase = "我们一起定稿了星空读书卡片"

    def save(conversation_id, key, *, expires=None):
        message = messages.add(conversation_id, "user", phrase)
        item = memories.create(MemoryCreate("relationship", phrase, key, expires_at=expires))
        memories.add_source(item.id, message["id"], "user", "explicit_fact", phrase)
        return item, message

    save(unrelated, "same-topic-elsewhere")
    matched, message = save(conversation, "confirmed")
    save(conversation, "expired", expires=(datetime.now(UTC) - timedelta(days=1)).isoformat())
    record, = read(database)
    assert record["record_id"] == matched.id
    assert record["conversation_id"] == conversation
    assert record["message_id"] == message["id"]
    assert record["confirmation"] == phrase
    assert record["time"] == message["created_at"]

    with database.atomic() as db:
        db.execute("INSERT INTO users VALUES ('other-user', datetime('now'))")
        db.execute("INSERT INTO characters VALUES ('other-character', 'other-user', 'owned', datetime('now'))")
    with character_scope("other-character"):
        assert read(database, user_id="other-user", character_id="other-character") == []
    with pytest.raises(PermissionError):
        read(database, user_id="other-user")
    with pytest.raises(PermissionError):
        read(database, character_id="other-character")


def test_loopback_authentication_is_one_use_and_read_only(database, tmp_path):
    dist = tmp_path / "dist"
    (dist / "assets").mkdir(parents=True)
    (dist / "icons").mkdir()
    (dist / "index.html").write_text('<html lang="zh-CN" data-moments-mode="demo"></html>', encoding="utf-8")
    secret = "local-test-authorization"
    app = create_app(database.path, dist, secret)
    with TestClient(app, base_url=ORIGIN, client=("127.0.0.1", 50000)) as client:
        path = "/api/characters/big_fish/moments"
        local_login = "/api/moments-local/session"
        header = {"origin": ORIGIN, "x-soulseed-moments-access": secret}
        assert client.get(path).status_code == 401
        assert client.post(local_login, headers={**header, "origin": "http://invalid.invalid"}).status_code == 403
        assert client.get(path, headers={"host": "invalid.invalid"}).status_code == 403
        assert client.post(local_login, headers=header).status_code == 204
        assert client.post(local_login, headers=header).status_code == 401
        assert client.get("/api/auth/session").json() == {"user_id": "local", "character_id": "big_fish"}
        response = client.get(path)
        assert response.status_code == 200 and response.json()["moments"] == []
        assert response.headers["cache-control"] == "no-store"
        assert client.get("/api/characters/other/moments").status_code == 403
        assert client.post(path).status_code == 405
        assert client.get("/mobile-preview/sw.js").status_code == 404
        assert client.get("/mobile-preview/manifest.webmanifest").status_code == 404
        home = client.get("/mobile-preview/").text
        assert 'data-moments-mode="real"' in home and secret not in home


def test_existing_api_session_also_guards_moments():
    from app.main import app, settings

    with TestClient(app, base_url="http://127.0.0.1:8001", client=("127.0.0.1", 50001)) as client:
        path = "/api/characters/big_fish/moments"
        assert client.get(path).status_code == 401
        assert client.post("/api/auth/session", json={"secret": settings.local_pairing_secret}).status_code == 200
        response = client.get(path)
        assert response.status_code == 200
        assert response.json()["character_id"] == "big_fish"
        assert response.headers["cache-control"] == "no-store"
        assert client.get("/api/characters/other/moments").status_code == 403
