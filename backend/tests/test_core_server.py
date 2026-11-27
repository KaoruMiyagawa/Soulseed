from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient

from app.config import get_settings
from app.core_server import create_server
from app.core_state import authenticate, connect, core_path, initialize, issue, revoke, snapshot


def test_core_runtime_forces_model_and_desktop_credentials_off(tmp_path, monkeypatch):
    path = core_path(tmp_path)
    monkeypatch.setenv("SOULSEED_CORE_RUNTIME_DATABASE", str(path))
    monkeypatch.setenv("SOULSEED_MODEL_ENABLED", "true")
    monkeypatch.setenv("SOULSEED_MODEL_API_KEY", "synthetic-unused-model-key")
    monkeypatch.setenv("SOULSEED_LOCAL_PAIRING_SECRET", "x" * 48)
    monkeypatch.setenv("SOULSEED_CHAT_ASYNC_REAL_ENABLED", "true")
    monkeypatch.setenv("SOULSEED_EXPLORATION_ENABLED", "true")
    get_settings.cache_clear()
    try:
        settings = get_settings()
        assert settings.database_path == str(path)
        assert settings.model_api_key is None and settings.local_pairing_secret is None
        assert not (settings.model_enabled or settings.exploration_enabled or settings.chat_async_real_enabled)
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
