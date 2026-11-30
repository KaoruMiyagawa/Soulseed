"""Tests for Stage 2: async LLM memory extraction, core self-context, and direct memory APIs."""

from __future__ import annotations

import asyncio
import json

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.chat_service import ChatService
from app.db import Database
from app.memory import (
    LLMMemoryExtractor,
    MemoryContextBuilder,
    MemoryRepository,
    MemoryRetriever,
    MemoryService,
    create_memory_router,
)
from app.repositories import ConversationRepository, MessageRepository


class SequencedModel:
    def __init__(self, responses: list[str]):
        self.responses = list(responses)
        self.calls: list[list[dict[str, str]]] = []

    async def reply(self, messages: list[dict[str, str]]) -> str:
        self.calls.append(messages)
        return self.responses.pop(0)


@pytest.mark.asyncio
async def test_async_llm_memory_extracts_updates_and_injects_core_self_context(tmp_path):
    db = Database(str(tmp_path / "memory.sqlite3"), environment="testing")
    db.initialize()
    conversations = ConversationRepository(db)
    messages = MessageRepository(db)
    memory_service = MemoryService(MemoryRepository(db))
    extractor = LLMMemoryExtractor(memory_service)

    model = SequencedModel([
        # Turn 1 assistant reply
        "鲸鱼迁徙听起来好壮观呀，我也好想查查它们是怎么认路的！",
        # Turn 1 async extraction JSON
        json.dumps({
            "items": [
                {"action": "add", "kind": "user_fact", "content": "用户最近在看海洋纪录片", "importance": 0.8},
                {"action": "add", "kind": "self_interest", "content": "[兴趣] 想了解鲸鱼迁徙如何导航", "importance": 0.85},
            ]
        }, ensure_ascii=False),
        # Turn 2 assistant reply (generic greeting with zero keyword overlap)
        "早安！我还在想着昨天聊到的鲸鱼呢。",
        # Turn 2 async extraction JSON (updates existing memory)
        json.dumps({"items": []}, ensure_ascii=False),
    ])

    chat = ChatService(
        conversations,
        messages,
        model,
        "你是大肥鱼。",
        memory_service=memory_service,
        memory_extractor=None,
        memory_retriever=MemoryRetriever(memory_service),
        memory_context_builder=MemoryContextBuilder(max_items=10),
        llm_memory_extractor=extractor,
    )

    conv_id = conversations.create()["id"]
    await chat.send(conv_id, "昨晚熬夜看完了蓝色星球，鲸鱼迁徙那段太震撼了")
    # Wait for background extraction task to complete.
    if chat._bg_memory_tasks:
        await asyncio.gather(*list(chat._bg_memory_tasks))

    stored = memory_service.list_memories(limit=20)
    contents = [item.content for item in stored]
    assert "用户最近在看海洋纪录片" in contents
    assert "[兴趣] 想了解鲸鱼迁徙如何导航" in contents

    # Turn 2: generic greeting without any matching keywords still carries core self-memories.
    await chat.send(conv_id, "早安呀")
    if chat._bg_memory_tasks:
        await asyncio.gather(*list(chat._bg_memory_tasks))

    turn2_prompt = "\n".join(msg["content"] for msg in model.calls[2])
    assert "海洋纪录片" in turn2_prompt
    assert "鲸鱼迁徙" in turn2_prompt

    # Explicit update via LLM extraction modifies existing memory in place.
    target = next(item for item in stored if "海洋纪录片" in item.content)
    update_model = SequencedModel([
        json.dumps({
            "items": [
                {"action": "update", "target_id": target.id, "kind": "user_fact",
                 "content": "用户已经改看天文纪录片了", "importance": 0.82},
            ]
        }, ensure_ascii=False),
    ])
    user_msg = messages.add(conv_id, "user", "我现在改看天文纪录片啦")
    assistant_msg = messages.add(conv_id, "assistant", "哇，从深海跳到宇宙啦！")
    updated = await extractor.extract_and_persist(
        model=update_model,
        character_id="big_fish",
        user_message=user_msg,
        assistant_message=assistant_msg,
        recent_turns=[{"role": "user", "content": user_msg["content"]}],
    )
    assert len(updated) == 1
    assert memory_service.get_memory(target.id).content == "用户已经改看天文纪录片了"


def test_direct_memory_api_list_update_and_delete(tmp_path):
    db = Database(str(tmp_path / "memory_api.sqlite3"), environment="testing")
    db.initialize()
    memory_service = MemoryService(MemoryRepository(db))
    from app.memory.models import MemoryCreate, MemoryType
    created = memory_service.create_memory(
        MemoryCreate(MemoryType.USER_PREFERENCE, "喜欢手冲咖啡", "user_preference:coffee", 0.8, 0.9)
    )

    app = FastAPI()
    app.include_router(create_memory_router(memory_service, prefix="/api/memories"))
    client = TestClient(app)

    listed = client.get("/api/memories")
    assert listed.status_code == 200
    assert [item["content"] for item in listed.json()] == ["喜欢手冲咖啡"]

    patched = client.patch(f"/api/memories/{created.id}", json={"content": "更喜欢喝乌龙茶"})
    assert patched.status_code == 200
    assert patched.json()["content"] == "更喜欢喝乌龙茶"

    deleted = client.delete(f"/api/memories/{created.id}")
    assert deleted.status_code == 200 and deleted.json()["deleted"] is True
    assert client.get("/api/memories").json() == []
