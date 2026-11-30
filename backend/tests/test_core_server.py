from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient

from app.config import get_settings
from app.core_server import create_server
from app.core_state import authenticate, connect, core_path, initialize, issue, revoke, snapshot


def test_core_runtime_honors_explicit_model_settings_and_keeps_desktop_secrets_off(tmp_path, monkeypatch):
    path = core_path(tmp_path)
    monkeypatch.setenv("SOULSEED_CORE_RUNTIME_DATABASE", str(path))
    monkeypatch.setenv("SOULSEED_MODEL_ENABLED", "true")
    monkeypatch.setenv("SOULSEED_MODEL_API_KEY", "authorized-core-model-key")
    monkeypatch.setenv("SOULSEED_MODEL_NAME", "gpt-4o-mini")
    monkeypatch.setenv("SOULSEED_LOCAL_PAIRING_SECRET", "x" * 48)
    monkeypatch.setenv("SOULSEED_EXPLORATION_ENABLED", "true")
    get_settings.cache_clear()
    try:
        settings = get_settings()
        assert settings.database_path == str(path)
        assert settings.model_enabled is True
        assert settings.model_api_key == "authorized-core-model-key"
        assert settings.model_name == "gpt-4o-mini"
        assert settings.local_pairing_secret is None
        assert not settings.exploration_enabled
    finally:
        get_settings.cache_clear()


def test_server_read_grant_is_distinct_scoped_and_expiring(tmp_path):
    path = core_path(tmp_path)
    initialize(path, "owner-a")
    grant = issue(path, "owner-a", "big_fish", "Android", 1)
    auth = {"Authorization": "Bearer " + grant["token"], "Origin": "https://localhost"}
    with connect(path, write=True) as db:
        db.execute("INSERT INTO users VALUES('owner-b', ?)", (datetime.now(UTC).isoformat(),))
        db.execute("INSERT INTO characters VALUES('other', 'owner-b', 'owned', ?)", (datetime.now(UTC).isoformat(),))
    with pytest.raises(ValueError, match="no access"):
        issue(path, "owner-b", "big_fish", "Android", 1)

    client = TestClient(create_server(path, "https://core.test"), base_url="https://core.test")
    assert client.get("/healthz").json() == {"status": "ok"}
    assert client.get("/api/characters/big_fish/profile", headers={"X-Soulseed-Desktop-Token": grant["token"]}).status_code == 401
    assert client.get("/api/characters/big_fish/moments").status_code == 401
    session = client.get("/api/auth/session", headers=auth)
    assert session.json()["user_id"] == "owner-a"
    assert session.headers["access-control-allow-origin"] == "https://localhost"
    assert session.headers["cache-control"] == "no-store"
    assert client.get("/api/characters/big_fish/profile", headers=auth).json()["name"] == "大肥鱼"
    assert client.get("/api/characters/big_fish/moments", headers=auth).json()["moments"] == []
    assert client.get("/api/characters/other/profile", headers=auth).status_code == 403
    assert client.get("/api/characters/other/moments", headers=auth).status_code == 403
    assert client.get("http://core.test/healthz").status_code == 403
    assert client.get("https://different.test/healthz").status_code == 403
    assert client.get("/healthz", headers={"Origin": "https://other.test"}).status_code == 403
    assert client.get("/api/desktop/model", headers=auth).status_code == 404
    assert client.post("/api/conversations", headers=auth).status_code == 404

    with connect(path, write=True) as db:
        db.execute("UPDATE core_read_grants SET expires_at=? WHERE id=?",
                   (datetime(2000, 1, 1, tzinfo=UTC).isoformat(), grant["id"]))
    assert client.get("/api/auth/session", headers=auth).status_code == 401
    assert revoke(path, grant["id"])


def test_restore_preserves_records_without_restoring_credentials_or_replacing_files(tmp_path):
    path = core_path(tmp_path)
    initialize(path, "owner-a")
    grant = issue(path, "owner-a", "big_fish", "Android", 1)
    with pytest.raises(FileExistsError):
        initialize(path, "owner-b")

    backup = tmp_path / "backup.sqlite3"
    snapshot(path, backup)
    with pytest.raises(FileExistsError):
        snapshot(path, backup)
    with pytest.raises(FileExistsError):
        snapshot(backup, path, restoring=True)
    restored = tmp_path / "restored.sqlite3"
    snapshot(backup, restored, restoring=True)
    assert authenticate(restored, grant["token"]) is None
    assert authenticate(path, grant["token"])["user_id"] == "owner-a"
    assert issue(restored, "owner-a", "big_fish", "Restored device", 1)["token"] != grant["token"]


def test_core_unified_enables_real_model_worker_and_long_conversation(tmp_path):
    from contextlib import asynccontextmanager
    from types import SimpleNamespace

    from app.chat_service import ChatService
    from app.config import Settings
    from app.core_accounts import provision, setup_accounts
    from app.core_unified import make_unified
    from app.db import Database
    from app.life import LifeRepository
    from app.message_delivery import MessageDeliveryRepository
    from app.repositories import ConversationRepository, MessageRepository

    path = core_path(tmp_path)
    initialize(path, "owner")
    setup_accounts(path)
    provision(path, "owner", "test-password-123!", "big_fish", "大肥鱼", "# 大肥鱼\n你是活泼好奇的大肥鱼。")

    database = Database(str(path), environment="production")
    database.initialize()
    settings = Settings(
        environment="production",
        database_path=str(path),
        model_enabled=True,
        model_api_key="authorized-test-key",
        model_name="test-real-model",
        model_base_url="http://127.0.0.1:11434/v1",
        model_request_log_path=str(tmp_path / "requests.jsonl"),
        chat_async_max_messages=2,
        _env_file=None,
    )
    conversations = ConversationRepository(database)
    messages = MessageRepository(database)
    life = LifeRepository(database)
    chat = ChatService(conversations, messages, model=None, system_prompt="fallback")

    @asynccontextmanager
    async def fake_lifespan(_app, standalone_accounts=False):
        yield

    core_stub = SimpleNamespace(
        database=database,
        settings=settings,
        life_repository=life,
        chat=chat,
        lifespan=fake_lifespan,
        list_conversations=lambda: [],
        create_conversation=lambda: {},
        get_message_feed=lambda conversation_id: {},
        save_user_message=lambda conversation_id: {},
        get_user_message_submission=lambda conversation_id, client_message_id: {},
    )
    app = make_unified(path, "https://core.test", core_stub, mock=False)
    with TestClient(app, base_url="https://core.test") as client:
        worker = app.state.chat_worker
        assert worker is not None and worker.accepting
        assert worker.chat.persona_resolver("big_fish").startswith("# 大肥鱼")

        login_resp = client.post(
            "/api/account/login",
            headers={"Origin": "https://localhost"},
            json={"user": "owner", "password": "test-password-123!", "device": "Phone"},
        )
        assert login_resp.status_code == 200
        login_data = login_resp.json()
        assert login_data["reply_mode"] == "real"

        health_resp = client.get(
            "/api/health",
            headers={"Authorization": "Bearer " + login_data["token"], "Origin": "https://localhost"},
        )
        assert health_resp.status_code == 200
        assert health_resp.json()["chat_reply_mode"] == "real"

        # Finished historical messages must not block new admissions in long conversations.
        conv_id = conversations.create()["id"]
        delivery = MessageDeliveryRepository(database)
        for index in range(3):
            delivery.submit(
                user_id="owner", character_id="big_fish", conversation_id=conv_id,
                client_message_id=f"done-{index}", client_stream_id="long-stream", client_sequence=index + 1,
                content=f"历史消息 {index}",
            )
            claim = worker.queue.claim()
            assert claim is not None
            worker.queue.interrupted(claim, "done_for_test")
        with database.atomic() as db:
            worker.admit(db, conv_id)
