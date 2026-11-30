"""Direct memory read, edit, and delete endpoints."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from .models import MemoryActorType, MemoryItem, MemoryUpdate
from .repositories import MemoryNotFoundError
from .service import MemoryService


class DirectMemoryUpdate(BaseModel):
    content: str = Field(min_length=1, max_length=500)


def _serialize(item: MemoryItem) -> dict:
    return {
        "id": item.id,
        "memory_type": item.memory_type.value,
        "content": item.content,
        "importance": item.importance,
        "confidence": item.confidence,
        "status": item.status.value,
        "created_at": item.created_at,
        "updated_at": item.updated_at,
    }


def create_memory_router(memory_service: MemoryService, *, prefix: str = "/memories") -> APIRouter:
    router = APIRouter(prefix=prefix, tags=["memories"])

    @router.get("")
    def list_memories(limit: int = 50, offset: int = 0) -> list[dict]:
        bounded_limit = max(1, min(200, limit))
        bounded_offset = max(0, offset)
        return [_serialize(item) for item in memory_service.list_memories(limit=bounded_limit, offset=bounded_offset)]

    @router.patch("/{memory_id}")
    def update_memory(memory_id: str, body: DirectMemoryUpdate) -> dict:
        content = " ".join(body.content.strip().split())
        if not content:
            raise HTTPException(422, "记忆内容不能为空")
        try:
            updated = memory_service.update_memory(
                memory_id,
                MemoryUpdate(content=content),
                actor_type=MemoryActorType.USER,
            )
        except MemoryNotFoundError as exc:
            raise HTTPException(404, "未找到该记忆") from exc
        return _serialize(updated)

    @router.delete("/{memory_id}")
    def delete_memory(memory_id: str) -> dict:
        try:
            memory_service.soft_delete_memory(memory_id, actor_type=MemoryActorType.USER)
        except MemoryNotFoundError as exc:
            raise HTTPException(404, "未找到该记忆") from exc
        return {"deleted": True, "id": memory_id}

    return router
