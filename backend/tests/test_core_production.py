from argparse import Namespace

import pytest

from app.core_backups import retained_snapshots, rotate_snapshot, verify_recent_snapshot
from app.core_server import validate_production
from app.core_state import core_path, initialize, snapshot, verify_core


def test_production_rejects_mock_legacy_and_development_ids(monkeypatch):
    for key in ("SOULSEED_MODEL_API_KEY", "SOULSEED_LOCAL_PAIRING_SECRET", "SOULSEED_CHAT_OPERATOR_SECRET",
                "SOULSEED_CORE_ISOLATED_MOCK", "SOULSEED_CORE_LIFE_BACKGROUND", "SOULSEED_CHAT_ASYNC_MOCK_ENABLED",
                "SOULSEED_CHAT_ASYNC_REAL_ENABLED"):
        monkeypatch.delenv(key, raising=False)
    serve = Namespace(command="serve", unified=True, isolated_mock=False)
    validate_production(serve)
    with monkeypatch.context() as override:
        override.setenv("SOULSEED_MODEL_ENABLED", "true")
        override.setenv("SOULSEED_MODEL_API_KEY", "authorized-key")
        validate_production(serve)
    for flag in ("SOULSEED_CORE_ISOLATED_MOCK", "SOULSEED_CHAT_ASYNC_MOCK_ENABLED", "SOULSEED_LOCAL_PAIRING_SECRET"):
        with monkeypatch.context() as override:
            override.setenv(flag, "true")
            with pytest.raises(ValueError, match="disabled"):
                validate_production(serve)
    for args in (Namespace(command="serve", unified=True, isolated_mock=True),
                 Namespace(command="serve", unified=False, isolated_mock=False)):
        with pytest.raises(ValueError, match="disabled"):
            validate_production(args)
    with pytest.raises(ValueError, match="reserved"):
        validate_production(Namespace(command="add-account", user="reef-qa", role="tide"))


def test_production_snapshots_retain_verified_copies_and_reject_development(tmp_path):
    data = tmp_path / "data"
    backups = tmp_path / "backups"
    restore = tmp_path / "restore"
    for directory in (data, backups, restore):
        directory.mkdir()
    with pytest.raises(ValueError, match="No recent"):
        verify_recent_snapshot(backups)
    dev = core_path(restore)
    initialize(dev, "owner")
    restored = restore / "new.sqlite3"
    with pytest.raises(ValueError, match="production image"):
        snapshot(dev, restored, production=True, restoring=True)
    assert not restored.exists()

    production = core_path(data)
    initialize(production, "owner", production=True)
    unrelated = backups / "manual.sqlite3"
    unrelated.touch()
    first = rotate_snapshot(production, backups, 2, production=True)
    second = rotate_snapshot(production, backups, 2, production=True)
    third = rotate_snapshot(production, backups, 2, production=True)
    assert not first.exists() and unrelated.exists()
    assert retained_snapshots(backups) == [second, third]
    verify_recent_snapshot(backups)
    snapshot(third, restored, production=True, restoring=True)
    verify_core(restored, integrity=True, production=True)
