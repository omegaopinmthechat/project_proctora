import asyncio
import json
import os
import sys
from pathlib import Path
from typing import Any
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

os.environ.setdefault("AI_SERVICE_SECRET", "dev-ai-service-secret-change-in-production-min32chars")
os.environ.setdefault("NODE_API_URL", "http://localhost:5000")

from fastapi.testclient import TestClient  # noqa: E402

from app.config import get_settings  # noqa: E402
from app.main import app  # noqa: E402
from app.schemas.plan import TurnPlan  # noqa: E402


async def fake_understand(self: Any, **kwargs: Any) -> tuple[TurnPlan, dict[str, int]]:
    msg = (kwargs.get("user_message") or "").lower()
    usage = dict(kwargs.get("usage") or {})
    new_usage = {
        "inputTokens": int(usage.get("inputTokens", 0)) + 100,
        "outputTokens": int(usage.get("outputTokens", 0)) + 20,
        "thinkingTokens": int(usage.get("thinkingTokens", 0)) + 10,
        "totalTokens": int(usage.get("totalTokens", 0)) + 130,
        "llmCalls": int(usage.get("llmCalls", 0)) + 1,
    }
    if "hi" in msg:
        return TurnPlan(intent="greeting"), new_usage
    if "help" in msg:
        return TurnPlan(intent="help"), new_usage
    return TurnPlan(intent="off_topic"), new_usage


def main() -> None:
    settings = get_settings()
    client = TestClient(app)
    headers = {
        "X-AI-Service-Secret": settings.ai_service_secret,
        "Authorization": "Bearer super-secret-jwt-should-never-appear",
    }

    base_limits = {
        "maxMessageChars": 4000,
        "maxQuestionsPerTurn": 10,
        "maxLlmCalls": 3,
        "turnTokenCap": 4000,
    }

    # 1. Button action and bare "yes" with no pending must make 0 LLM calls.
    with patch("app.llm.client.GeminiLlmClient.understand", new=fake_understand):
        r1 = client.post(
            "/v1/turn",
            headers=headers,
            json={
                "conversationId": "c1",
                "turnId": "t1",
                "state": None,
                "message": "yes",
                "action": None,
                "limits": base_limits,
                "serverNow": "2026-12-26T00:00:00Z",
            },
        )
        assert r1.status_code == 200, r1.text
        d1 = r1.json()
        assert d1["usage"]["llmCalls"] == 0
        assert "waiting for confirmation" in d1["reply"].lower()

        # 2. Greeting + state cleanliness check
        r2 = client.post(
            "/v1/turn",
            headers=headers,
            json={
                "conversationId": "c1",
                "turnId": "t2",
                "state": d1["state"],
                "message": "hi",
                "action": None,
                "limits": base_limits,
                "serverNow": "2026-12-26T00:00:01Z",
            },
        )
        assert r2.status_code == 200, r2.text
        d2 = r2.json()
        assert d2["usage"]["llmCalls"] == 1
        assert "Proctora" in d2["reply"]
        serialized = json.dumps(d2["state"])
        assert "super-secret-jwt-should-never-appear" not in serialized
        assert len(serialized.encode("utf-8")) < 65536

        # 3. Button action text=create_quiz -> 0 LLM calls
        r3 = client.post(
            "/v1/turn",
            headers=headers,
            json={
                "conversationId": "c1",
                "turnId": "t3",
                "state": d2["state"],
                "message": None,
                "action": {"kind": "text", "value": "create_quiz"},
                "limits": base_limits,
                "serverNow": "2026-12-26T00:00:02Z",
            },
        )
        assert r3.status_code == 200, r3.text
        d3 = r3.json()
        assert d3["usage"]["llmCalls"] == 0
        assert d3["state"]["mode"] == "create"

        # 4. Pending confirmation is cleared by non-confirm text ("weather today")
        state_with_pending = dict(d3["state"])
        state_with_pending["pending"] = {
            "id": "p1",
            "kind": "discard_draft",
            "summary": "Discard?",
            "ref": {},
        }
        r4 = client.post(
            "/v1/turn",
            headers=headers,
            json={
                "conversationId": "c1",
                "turnId": "t4",
                "state": state_with_pending,
                "message": "what is the weather today",
                "action": None,
                "limits": base_limits,
                "serverNow": "2026-12-26T00:00:03Z",
            },
        )
        assert r4.status_code == 200, r4.text
        d4 = r4.json()
        assert d4["state"]["pending"] is None
        assert "only help with building and managing quizzes" in d4["reply"]

    assert asyncio.iscoroutinefunction(fake_understand)
    print("AQ8_CHECKS_OK")


if __name__ == "__main__":
    main()
