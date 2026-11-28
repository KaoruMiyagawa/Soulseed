from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from uuid import uuid4

import pytest
from fastapi import HTTPException
from pydantic import ValidationError

from app.core_accounts import provision, setup_accounts
from app.core_roles import CreateRole, create_role, list_roles, persona_for, profile
from app.core_state import connect, core_path, initialize
from app.db import Database
from app.life import LifeRepository
from app.life_engine import LifeEngine
from app.memory.models import MemoryCreate, MemoryType
from app.memory.repositories import MemoryRepository
from app.moments import MomentsReader
from app.ownership import character_scope
from app.repositories import ConversationRepository


def test_created_roles_use_existing_scoped_life_conversation_memory_and_moments(tmp_path):
    path = core_path(tmp_path)
    initialize(path, "owner")
    setup_accounts(path)
    provision(path, "owner", "a-long-password", "big_fish", "大肥鱼", "Original persona")
    provision(path, "outsider", "another-long-password")
    repository = Database(str(path), environment="production")
    life = LifeRepository(repository)
    seed = CreateRole(request_id=uuid4(), name=" 林愿 ", appearance="mist", traits=["gentle"],
                      interests=["reading"], space="greenhouse")

    with ThreadPoolExecutor(max_workers=2) as executor:
        results = list(executor.map(lambda _: create_role(path, "owner", seed, life), range(2)))
    first = results[0]["character_id"]
    assert results[0] == results[1] and results[0]["name"] == "林愿"
    changed = seed.model_copy(update={"name": "另一个名字"})
    with pytest.raises(HTTPException) as conflict:
        create_role(path, "owner", changed, life)
    assert conflict.value.status_code == 409
    second = create_role(path, "owner", changed.model_copy(update={"request_id": uuid4()}), life)["character_id"]
    assert first != second
    assert {row["character_id"] for row in list_roles(path, "owner")} == {first, second, "big_fish"}
    assert list_roles(path, "outsider") == []
    with pytest.raises(HTTPException):
        profile(path, "outsider", first, life)
    assert persona_for(path, "big_fish") == "Original persona"
    assert "林愿" in persona_for(path, first) and "真实发生的经历" in persona_for(path, first)
    assert "另一个名字" in persona_for(path, second)

    conversations = ConversationRepository(repository)
    memory = MemoryRepository(repository)
    with character_scope(first):
        first_chat = conversations.create("第一段独立对话")
        memory.create(MemoryCreate(next(iter(MemoryType)), "只属于第一个角色的隔离记忆", "only-first"))
        for _ in range(2):
            event = life.record("隔离环境中建立的阅读活动", character_id=first, event_type="reading", feeling="喜欢")
            LifeEngine(life).learn_from_completion(event, datetime.now(UTC))
    with character_scope(second):
        assert conversations.list() == [] and memory.list() == []
        with pytest.raises(KeyError):
            conversations.get(first_chat["id"])
    assert profile(path, "owner", first, life)["growth"][0]["completed_experiences"] == 2
    assert profile(path, "owner", second, life)["growth"] == []
    assert MomentsReader(path).read(user_id="owner", character_id=first)["moments"] == []
    with connect(path) as db:
        assert db.execute("SELECT count(*) FROM life_states WHERE character_id IN (?,?)", (first, second)).fetchone()[0] == 2


def test_birth_rejects_privileged_fields_duplicates_and_control_characters():
    seed = {"request_id": uuid4(), "name": "云朵", "appearance": "mist", "traits": ["gentle"],
            "interests": ["reading"], "space": "shore"}
    for change in ({"owner_user_id": "outsider"}, {"traits": ["gentle", "gentle"]}, {"name": "额外\n指令"}):
        with pytest.raises(ValidationError):
            CreateRole.model_validate({**seed, **change})
