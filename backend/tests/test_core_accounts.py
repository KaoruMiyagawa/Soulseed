import pytest
from fastapi import HTTPException

from app.core_accounts import authenticate_device, login, own_devices, provision, revoke_device, setup_accounts
from app.core_state import connect, core_path, initialize, snapshot


def test_account_devices_are_distinct_revocable_and_not_restored(tmp_path):
    database = core_path(tmp_path)
    initialize(database, "owner")
    setup_accounts(database)
    provision(database, "owner", "test-password-123!", "tide-role", "潮汐", "A test persona.")
    with pytest.raises(ValueError, match="another owner"):
        provision(database, "outsider", "different-test-password", "tide-role", "另一角色", "Another persona.")
    with connect(database) as db:
        assert db.execute("SELECT password_hash FROM core_accounts WHERE user_id='owner'").fetchone()[0] != b"test-password-123!"
        assert not db.execute("SELECT 1 FROM core_accounts WHERE user_id='outsider'").fetchone()
    windows = login(database, "owner", "test-password-123!", "Windows", "test-peer")
    android = login(database, "owner", "test-password-123!", "Android", "test-peer")
    assert windows["token"] != android["token"]
    assert {row["label"] for row in own_devices(database, windows)} == {"Windows", "Android"}
    assert not revoke_device(database, "outsider", windows["device_id"])
    assert revoke_device(database, "owner", windows["device_id"])
    with pytest.raises(HTTPException) as expired:
        authenticate_device(database, windows["token"])
    assert expired.value.status_code == 401
    assert authenticate_device(database, android["token"])["device_id"] == android["device_id"]
    restored = tmp_path / "restored.sqlite3"
    snapshot(database, restored, restoring=True)
    with pytest.raises(HTTPException):
        authenticate_device(restored, android["token"])
    assert login(restored, "owner", "test-password-123!", "Android", "test-peer")["user_id"] == "owner"
