"""Socket-free reply worker for isolated development acceptance."""

from copy import copy
from pathlib import Path

import httpx

from .chat_reply_worker import ChatReplyWorker, ReplyQueue
from .core_state import connect
from .model_adapter import OpenAICompatibleAdapter
from .model_budget import ModelBudgetService

MOCK_LABEL = "隔离模型替身"


class IsolatedMockBudget(ModelBudgetService):
    def _window(self, db, day):
        # Only this socket-free mock can initialize a new budget window.
        # Existing windows keep their policy and history gate.
        db.execute("INSERT OR IGNORE INTO model_budget_windows(day,policy_json,history_ready) VALUES(?,?,1)",
                   (day, self.policy))
        return super()._window(db, day)


def make_mock_worker(path: Path, core) -> ChatReplyWorker:
    def completion(request: httpx.Request) -> httpx.Response:
        # MockTransport never opens a socket. The payload still goes through
        # the existing adapter, strict budget, and reply lease.
        return httpx.Response(200, json={"choices": [{"message": {"content":
            f"【{MOCK_LABEL}】我收到这条跨端验收消息了。"}, "finish_reason": "stop"}],
            "usage": {"prompt_tokens": 0, "completion_tokens": 0}})

    def persona(character: str) -> str:
        with connect(path) as db:
            row = db.execute("SELECT persona FROM core_role_profiles WHERE character_id=?", (character,)).fetchone()
        if not row:
            raise RuntimeError("Role is missing its provisioned persona")
        return row["persona"]

    budget = IsolatedMockBudget(core.database, global_limit=48, source_limits={"chat": 48})
    chat = copy(core.chat)
    chat.model = OpenAICompatibleAdapter(core.settings.model_copy(update={
        "model_enabled": True, "model_api_key": "isolated-mock-only", "model_name": "soulseed-core-isolated-mock",
        "model_base_url": "http://127.0.0.1:9/v1", "model_trust_env": False,
    }), strict_budget=True, budget_service=budget, budget_transport=httpx.MockTransport(completion))
    chat.persona_resolver = persona
    return ChatReplyWorker(ReplyQueue(core.database, max_messages=100, max_output_tokens=256), chat)
