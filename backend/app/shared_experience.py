"""Read-time checks for an explicitly confirmed shared experience."""

import re


_SHARED = re.compile(
    r"(?:(?:我之前说错了|我说错了|更正一下|纠正一下)[，,:：]\s*)?"
    r"(?:我们|我和你)(?:刚才|之前)?一起(?:讨论完了|定稿了|整理完了|写完了)\s*([^，。！？；,!?;]{4,80})"
)
_TENTATIVE = re.compile(r"可能|好像|似乎|没能|没\s*有|并未|还没|不一定|打算|如果|假设|其实没有")


def shared_completion(text: str) -> str | None:
    match = _SHARED.fullmatch(text.strip().rstrip("。.!！"))
    if match is None or _TENTATIVE.search(text):
        return None
    return match[1].strip()


def discussed_with_user(topic: str, history: list[dict]) -> bool:
    from .memory.retriever import MemoryRetriever

    anchors = set(MemoryRetriever.extract_terms(topic))
    speakers = {item["role"] for item in history[-8:]
                if anchors.intersection(MemoryRetriever.extract_terms(item["content"]))}
    return {"user", "assistant"}.issubset(speakers)
