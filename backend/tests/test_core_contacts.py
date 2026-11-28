from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest
from fastapi import HTTPException

from app.core_accounts import login, provision, revoke_device, setup_accounts
from app.core_contacts import ContactPreferences, CoreContacts
from app.core_roles import CreateRole, create_role
from app.core_state import core_path, initialize
from app.db import Database
from app.life import LifeRepository, _iso
from app.ownership import character_scope
from app.repositories import ConversationRepository, MessageRepository


@pytest.mark.asyncio
async def test_core_contact_preserves_source_quiet_scope_and_shared_read_state(tmp_path):
    path = core_path(tmp_path)
    initialize(path, "owner")
    setup_accounts(path)
    provision(path, "owner", "a-long-password")
    provision(path, "outsider", "another-password")
    database = Database(str(path), environment="production")
    life = LifeRepository(database)
    contacts = CoreContacts(life, enabled=True)
    now = datetime.now(UTC)
    seeds = []
    for name in ("林愿", "星澄"):
        role = create_role(path, "owner", CreateRole(request_id=uuid4(), name=name, appearance="mist", traits=["gentle"],
                           interests=["reading"], space="greenhouse"), life)["character_id"]
        with character_scope(role):
            conversation = ConversationRepository(database).create()["id"]
            source = MessageRepository(database).add(conversation, "user", "【隔离材料】最近在读植物图鉴，改天聊聊。")
            with database.connection() as db:
                db.execute("UPDATE messages SET created_at=? WHERE id=?", (_iso(now - timedelta(hours=26)), source["id"]))
        seeds.append((role, conversation, source["id"]))
    (first, conversation, source), (second, _, _) = seeds
    assert not contacts.preferences(first)["allowed"]
    await contacts.tick(now=now)
    windows = login(path, "owner", "a-long-password", "Windows", "test")
    android = login(path, "owner", "a-long-password", "Android", "test")
    outsider = login(path, "outsider", "another-password", "Other", "test")
    assert contacts.inbox(windows)["unread"] == 0
    minute = (now.hour * 60 + now.minute + 8 * 60) % 1440
    quiet = ContactPreferences(allowed=True, notifications=True, quiet_start_minute=minute,
                               quiet_end_minute=(minute + 30) % 1440, interval_hours=48)
    contacts.set_preferences(second, quiet)
    contacts.set_preferences(first, quiet.model_copy(update={"quiet_start_minute": 0, "quiet_end_minute": 0}))
    await contacts.tick(now=now)
    await contacts.tick(now=now)
    inbox = contacts.inbox(windows)
    assert inbox["unread"] == contacts.inbox(android)["unread"] == 1
    notice = inbox["items"][0]
    assert notice["character_id"] == first and notice["conversation_id"] == conversation
    assert "隔离材料" in notice["content"]
    with database.connection() as db:
        row = db.execute("SELECT i.source_id,i.character_id,m.server_sequence FROM messages m "
                         "JOIN proactive_messages p ON p.id=m.id JOIN contact_intents i ON i.id=p.intent_id WHERE m.id=?",
                         (notice["id"],)).fetchone()
        assert tuple(row) == (source, first, 2)
        assert db.execute("SELECT count(*) FROM exploration_runs").fetchone()[0] == 0
        assert not contacts._due(db, first, now + timedelta(hours=47))
        assert contacts._due(db, first, now + timedelta(hours=48))
    with pytest.raises(HTTPException) as denied:
        contacts.open(outsider, notice["id"])
    assert denied.value.status_code == 404
    with ThreadPoolExecutor(max_workers=2) as pool:
        claims = list(pool.map(lambda _: contacts.claim(android, notice["id"]), range(2)))
    assert sum(bool(claim["native_id"]) for claim in claims) == 1
    contacts.read(android, notice["id"])
    assert contacts.inbox(windows)["unread"] == 0
    assert contacts.claim(windows, notice["id"])["native_id"] is None
    assert revoke_device(path, "owner", android["device_id"])
    with pytest.raises(HTTPException) as revoked:
        contacts.claim(android, notice["id"])
    assert revoked.value.status_code == 401
