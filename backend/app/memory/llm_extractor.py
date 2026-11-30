"""Lightweight asynchronous LLM memory extraction for Soulseed."""

from __future__ import annotations

import json
import logging
import re
from typing import Any

from ..ownership import character_scope
from .models import (
    EvidenceType,
    MemoryActorType,
    MemoryCreate,
    MemoryItem,
    MemoryType,
    MemoryUpdate,
    SourceRole,
    normalize_canonical_key,
)
from .repositories import DuplicateMemoryError
from .service import MemoryService

logger = logging.getLogger("soulseed.memory.llm")

_KIND_TO_TYPE: dict[str, MemoryType] = {
    "user_preference": MemoryType.USER_PREFERENCE,
    "user_fact": MemoryType.USER_PREFERENCE,
    "relationship": MemoryType.RELATIONSHIP,
    "goal": MemoryType.GOAL,
    "shared_moment": MemoryType.EVENT,
    "event": MemoryType.EVENT,
    "self_interest": MemoryType.GROWTH,
    "self_opinion": MemoryType.GROWTH,
    "growth": MemoryType.GROWTH,
}

_EXTRACTION_SYSTEM_PROMPT = """你负责为数字个体“大肥鱼”整理长期记忆。
请阅读最近的一段对话以及已有记忆列表，只提炼真正值得长期记住的新信息或明确变化。

可提取的类别 (kind):
- user_fact: 关于用户的长期事实、喜好、习惯、背景
- goal: 用户的计划或目标
- relationship: 你与用户之间或用户重要人际关系的变化
- shared_moment: 你们共同经历的值得记住的事
- self_interest: 大肥鱼自己萌生的新兴趣、好奇心或以后想了解的话题（以“[兴趣] ”开头）
- self_opinion: 大肥鱼形成或更新的个人看法、感受（以“[观点] ”开头）

规则:
1. 普通寒暄、客套、一次性琐碎问答不要记录，没有值得记的就返回 {"items": []}。
2. 已有记忆中意思基本相同的不要重复添加。
3. 如果某条已有记忆发生了明确变化，使用 action="update" 并填写对应的 target_id；如果不确定或只是随口一提，不要强制覆盖，可保留不确定性或暂不更新。
4. 只输出合法 JSON，不要输出任何解释或多余文字。格式:
{"items": [{"action": "add"|"update", "target_id": "可选,update时必填", "kind": "...", "content": "简洁的一句话", "importance": 0.5-0.95}]}"""


def _parse_json_object(raw: str) -> dict[str, Any] | None:
    text = (raw or "").strip()
    if not text:
        return None
    fenced = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", text, re.DOTALL)
    if fenced:
        text = fenced.group(1)
    else:
        start, end = text.find("{"), text.rfind("}")
        if start != -1 and end > start:
            text = text[start : end + 1]
    try:
        data = json.loads(text)
    except json.JSONDecodeError:
        return None
    return data if isinstance(data, dict) else None


class LLMMemoryExtractor:
    """Async post-turn memory distiller that reuses existing SQLite memory tables."""

    def __init__(self, memory_service: MemoryService, *, max_existing: int = 20, max_items_per_turn: int = 4):
        self.memory_service = memory_service
        self.max_existing = max_existing
        self.max_items_per_turn = max_items_per_turn

    def build_messages(
        self,
        recent_turns: list[dict[str, str]],
        existing: list[MemoryItem],
    ) -> list[dict[str, str]]:
        existing_lines = [
            f"- id={item.id} ({item.memory_type.value}): {item.content}"
            for item in existing[: self.max_existing]
        ]
        existing_block = "\n".join(existing_lines) if existing_lines else "（暂无已有记忆）"
        dialogue_lines = [
            f"{'用户' if turn.get('role') == 'user' else '大肥鱼'}: {(turn.get('content') or '').strip()}"
            for turn in recent_turns[-6:]
            if (turn.get("content") or "").strip()
        ]
        dialogue_block = "\n".join(dialogue_lines)
        user_prompt = f"【已有记忆】\n{existing_block}\n\n【最近对话】\n{dialogue_block}"
        return [
            {"role": "system", "content": _EXTRACTION_SYSTEM_PROMPT},
            {"role": "user", "content": user_prompt},
        ]

    async def extract_and_persist(
        self,
        *,
        model: Any,
        character_id: str,
        user_message: dict[str, Any],
        assistant_message: dict[str, Any],
        recent_turns: list[dict[str, str]],
    ) -> list[MemoryItem]:
        if model is None or not hasattr(model, "reply"):
            return []
        with character_scope(character_id):
            existing = self.memory_service.list_memories(limit=self.max_existing)
            existing_by_id = {item.id: item for item in existing}
        prompt_messages = self.build_messages(recent_turns, existing)
        try:
            raw = await model.reply(prompt_messages)
        except Exception as exc:
            logger.warning("llm_memory_extract_failed message_id=%s error=%s", user_message.get("id"), type(exc).__name__)
            return []
        payload = _parse_json_object(raw)
        if not payload or not isinstance(payload.get("items"), list):
            return []

        saved: list[MemoryItem] = []
        with character_scope(character_id):
            for entry in payload["items"][: self.max_items_per_turn]:
                if not isinstance(entry, dict):
                    continue
                content = " ".join(str(entry.get("content") or "").strip().split())
                if len(content) < 2 or len(content) > 400:
                    continue
                kind = str(entry.get("kind") or "").strip().lower()
                memory_type = _KIND_TO_TYPE.get(kind)
                if memory_type is None:
                    continue
                action = str(entry.get("action") or "add").strip().lower()
                try:
                    importance = float(entry.get("importance", 0.7))
                except (TypeError, ValueError):
                    importance = 0.7
                importance = max(0.3, min(0.95, importance))

                source_msg = assistant_message if kind in {"self_interest", "self_opinion"} else user_message
                source_role = SourceRole.ASSISTANT if source_msg is assistant_message else SourceRole.USER
                source_id = source_msg.get("id") or user_message.get("id")

                try:
                    if action == "update":
                        target_id = str(entry.get("target_id") or "").strip()
                        if target_id and target_id in existing_by_id:
                            updated = self.memory_service.update_memory(
                                target_id,
                                MemoryUpdate(content=content, importance=importance),
                                actor_type=MemoryActorType.SYSTEM_RULE,
                                source_message_id=source_id,
                            )
                            if source_id:
                                self._attach_source_safely(updated.id, source_id, source_role, content)
                            saved.append(updated)
                            continue
                    canonical_key = f"{memory_type.value}:{normalize_canonical_key(content)}"
                    try:
                        created = self.memory_service.create_memory(
                            MemoryCreate(
                                memory_type=memory_type,
                                content=content,
                                canonical_key=canonical_key,
                                importance=importance,
                                confidence=0.8,
                            ),
                            actor_type=MemoryActorType.SYSTEM_RULE,
                            source_message_id=source_id,
                            idempotency_key=f"llm_memory:{user_message.get('id')}:{canonical_key}",
                        )
                    except DuplicateMemoryError:
                        created = self.memory_service.repository.find_active_by_canonical_key(canonical_key)
                        if created is None:
                            continue
                    if source_id:
                        self._attach_source_safely(created.id, source_id, source_role, content)
                    saved.append(created)
                except Exception as exc:
                    logger.warning("llm_memory_persist_skipped error=%s", type(exc).__name__)
        return saved

    def _attach_source_safely(self, memory_id: str, message_id: str, role: SourceRole, excerpt: str) -> None:
        try:
            self.memory_service.add_source(memory_id, message_id, role, EvidenceType.SUMMARY, excerpt[:200])
        except DuplicateMemoryError:
            pass
