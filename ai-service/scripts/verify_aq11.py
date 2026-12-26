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

from app.api_client.endpoints import (  # noqa: E402
    AttemptListResponse,
    PaginationMeta,
    QuizListResponse,
    QuizStatsData,
)
from app.config import get_settings  # noqa: E402
from app.main import app  # noqa: E402
from app.schemas.plan import SummarizeResultsOutput, TurnPlan  # noqa: E402


def main() -> None:
    settings = get_settings()
    client = TestClient(app)
    headers = {
        "X-AI-Service-Secret": settings.ai_service_secret,
        "Authorization": "Bearer jwt-token",
    }
    limits = {
        "maxMessageChars": 4000,
        "maxQuestionsPerTurn": 10,
        "maxLlmCalls": 3,
        "turnTokenCap": 4000,
    }

    summarize_inputs: list[str] = []
    hallucinate = {"on": False}

    async def fake_understand(self: Any, **kwargs: Any) -> tuple[TurnPlan, dict[str, int]]:
        msg = kwargs.get("user_message") or ""
        usage = dict(kwargs.get("usage") or {})
        u = {**usage, "llmCalls": int(usage.get("llmCalls", 0)) + 1, "totalTokens": 120}
        if msg == "show stats":
            return TurnPlan(intent="results", quiz_ref="OS Quiz", summarize=False), u
        if msg == "how did Bob do":
            return TurnPlan(intent="results", quiz_ref="OS Quiz", student_ref="bob"), u
        return TurnPlan(intent="results", quiz_ref="OS Quiz", summarize=True), u

    async def fake_summarize(
        self: Any, *, facts_json: str, usage: dict[str, Any], **kwargs: Any
    ) -> tuple[SummarizeResultsOutput, dict[str, int]]:
        summarize_inputs.append(facts_json)
        u = {**usage, "llmCalls": int(usage.get("llmCalls", 0)) + 1, "totalTokens": 260}
        if hallucinate["on"]:
            return SummarizeResultsOutput(text="Average score jumped to 99.9% today!"), u
        return (
            SummarizeResultsOutput(
                text=(
                    "10 students started and 8 submitted with an average score of 6.5. "
                    "Q1 had 87.5% accuracy while Q2 was harder at 25.0%."
                )
            ),
            u,
        )

    async def fake_list(self: Any, token: str, **kwargs: Any) -> QuizListResponse:
        return QuizListResponse.model_validate(
            {
                "data": [{"id": "q1", "title": "OS Quiz", "status": "published", "revision": 2}],
                "meta": PaginationMeta(page=1, pageSize=50, total=1, totalPages=1),
            }
        )

    async def fake_stats(self: Any, token: str, qid: str, **kwargs: Any) -> QuizStatsData:
        return QuizStatsData.model_validate(
            {
                "versionNumber": 1,
                "attemptCount": 10,
                "submittedCount": 8,
                "averageScore": 6.5,
                "perQuestion": [
                    {
                        "questionId": "secret-q1-id",
                        "position": 0,
                        "prompt": "What is a mutex?",
                        "answeredCount": 8,
                        "correctCount": 7,
                        "correctRate": 0.875,
                    },
                    {
                        "questionId": "secret-q2-id",
                        "position": 1,
                        "prompt": "Page fault handler?",
                        "answeredCount": 8,
                        "correctCount": 2,
                        "correctRate": 0.25,
                    },
                ],
            }
        )

    async def fake_attempts(self: Any, token: str, qid: str, **kwargs: Any) -> AttemptListResponse:
        return AttemptListResponse.model_validate(
            {
                "data": [
                    {
                        "attemptId": "a1",
                        "user": {"id": "u1", "username": "Bob", "email": "bob@uni.edu"},
                        "attemptNumber": 1,
                        "status": "submitted",
                        "score": 8.0,
                        "maxScore": 10.0,
                        "startedAt": "2026-12-26T00:00:00Z",
                    }
                ],
                "meta": PaginationMeta(page=1, pageSize=50, total=1, totalPages=1),
            }
        )

    with (
        patch("app.llm.client.GeminiLlmClient.understand", new=fake_understand),
        patch("app.llm.client.GeminiLlmClient.summarize_results", new=fake_summarize),
        patch("app.api_client.client.BackendApiClient.list_quizzes", new=fake_list),
        patch("app.api_client.client.BackendApiClient.get_stats", new=fake_stats),
        patch("app.api_client.client.BackendApiClient.list_attempts", new=fake_attempts),
    ):
        # 1. Numbers-only -> canned table, only understand call (no summarize call)
        r1 = client.post(
            "/v1/turn",
            headers=headers,
            json={
                "conversationId": "c11",
                "turnId": "t1",
                "state": None,
                "message": "show stats",
                "action": None,
                "limits": limits,
                "serverNow": "2026-12-26T00:00:00Z",
            },
        )
        d1 = r1.json()
        assert d1["usage"]["llmCalls"] == 1
        assert len(summarize_inputs) == 0
        assert "87.5%" in d1["reply"]

        # 2. Student query -> canned from API data, no summarize LLM call, no PII to LLM
        r2 = client.post(
            "/v1/turn",
            headers=headers,
            json={
                "conversationId": "c11",
                "turnId": "t2",
                "state": d1["state"],
                "message": "how did Bob do",
                "action": None,
                "limits": limits,
                "serverNow": "2026-12-26T00:00:01Z",
            },
        )
        d2 = r2.json()
        assert d2["usage"]["llmCalls"] == 1
        assert len(summarize_inputs) == 0
        assert "bob@uni.edu" in d2["reply"]

        # 3. Summarize valid -> LLM output kept, zero PII/IDs in facts JSON
        r3 = client.post(
            "/v1/turn",
            headers=headers,
            json={
                "conversationId": "c11",
                "turnId": "t3",
                "state": d2["state"],
                "message": "summarise results",
                "action": None,
                "limits": limits,
                "serverNow": "2026-12-26T00:00:02Z",
            },
        )
        d3 = r3.json()
        assert d3["usage"]["llmCalls"] == 2
        facts_str = summarize_inputs[0]
        assert "bob" not in facts_str.lower()
        assert "secret-q1-id" not in facts_str
        assert json.loads(facts_str)["submittedCount"] == 8
        assert "87.5%" in d3["reply"]

        # 4. Hallucinated figure -> replaced by canned table!
        hallucinate["on"] = True
        r4 = client.post(
            "/v1/turn",
            headers=headers,
            json={
                "conversationId": "c11",
                "turnId": "t4",
                "state": d3["state"],
                "message": "summarise results",
                "action": None,
                "limits": limits,
                "serverNow": "2026-12-26T00:00:03Z",
            },
        )
        d4 = r4.json()
        assert "99.9%" not in d4["reply"]
        assert "Per-question accuracy:" in d4["reply"]

    print("AQ11_CHECKS_OK")


if __name__ == "__main__":
    main()
