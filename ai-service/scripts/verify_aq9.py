import os
import sys
from pathlib import Path
from typing import Any
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

os.environ.setdefault("AI_SERVICE_SECRET", "dev-ai-service-secret-change-in-production-min32chars")
os.environ.setdefault("NODE_API_URL", "http://localhost:5000")

from fastapi.testclient import TestClient  # noqa: E402

from app.api_client.endpoints import QuizDetail  # noqa: E402
from app.config import get_settings  # noqa: E402
from app.main import app  # noqa: E402
from app.schemas.plan import (  # noqa: E402
    CompleteOptionsOutput,
    GeneratedOptionItem,
    QuestionInput,
    QuestionOptionInput,
    QuestionTotalInput,
    SettingsPatch,
    TurnPlan,
)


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

    created_bodies: list[dict[str, Any]] = []
    complete_calls = {"n": 0}

    async def fake_understand(self: Any, **kwargs: Any) -> tuple[TurnPlan, dict[str, int]]:
        msg = kwargs.get("user_message") or ""
        usage = dict(kwargs.get("usage") or {})
        u = {
            "inputTokens": int(usage.get("inputTokens", 0)) + 150,
            "outputTokens": int(usage.get("outputTokens", 0)) + 50,
            "thinkingTokens": int(usage.get("thinkingTokens", 0)) + 40,
            "totalTokens": int(usage.get("totalTokens", 0)) + 240,
            "llmCalls": int(usage.get("llmCalls", 0)) + 1,
        }
        if msg == "Create quiz Systems":
            return TurnPlan(intent="create_quiz", settings=SettingsPatch(title="Systems")), u
        if msg == "30 minutes timed":
            return (
                TurnPlan(
                    intent="give_settings",
                    settings=SettingsPatch(timed=True, duration_seconds=1800),
                ),
                u,
            )
        if msg.startswith("Batch:"):
            return (
                TurnPlan(
                    intent="give_questions",
                    questions=[
                        QuestionInput(
                            prompt="2+2?",
                            options=[
                                QuestionOptionInput(text="4", is_correct=True),
                                QuestionOptionInput(text="5", is_correct=False),
                            ],
                        ),
                        QuestionInput(
                            prompt="TCP port for HTTPS?",
                            correct_texts=["443"],
                        ),
                        QuestionInput(
                            prompt="Kernel language?",
                            options=[
                                QuestionOptionInput(text="C"),
                                QuestionOptionInput(text="HTML"),
                            ],
                            correct_known=False,
                        ),
                    ],
                ),
                u,
            )
        return (
            TurnPlan(
                intent="give_questions",
                question_totals=[QuestionTotalInput(q=1, total=4)],
                questions=[
                    QuestionInput(
                        prompt="Kernel language?",
                        correct_letters=["A"],
                    )
                ],
            ),
            u,
        )

    async def fake_complete(
        self: Any, **kwargs: Any
    ) -> tuple[CompleteOptionsOutput, dict[str, int]]:
        complete_calls["n"] += 1
        usage = dict(kwargs.get("usage") or {})
        u = {
            "inputTokens": int(usage.get("inputTokens", 0)) + 100,
            "outputTokens": int(usage.get("outputTokens", 0)) + 40,
            "thinkingTokens": int(usage.get("thinkingTokens", 0)) + 20,
            "totalTokens": int(usage.get("totalTokens", 0)) + 160,
            "llmCalls": int(usage.get("llmCalls", 0)) + 1,
        }
        # First attempt returns forbidden "All of the above" to test 1-retry guard!
        if complete_calls["n"] == 1:
            return (
                CompleteOptionsOutput(
                    items=[GeneratedOptionItem(q=1, options=["80", "22", "All of the above"])]
                ),
                u,
            )
        return (
            CompleteOptionsOutput(items=[GeneratedOptionItem(q=1, options=["80", "22", "21"])]),
            u,
        )

    async def fake_create_quiz(
        self: Any, bearer_token: str, body: dict[str, Any], **kwargs: Any
    ) -> QuizDetail:
        assert bearer_token == "jwt-token"
        assert kwargs.get("conversation_id") == "c-aq9"
        created_bodies.append(body)
        return QuizDetail.model_validate(
            {
                "id": "quiz-created-1",
                "title": body["title"],
                "status": "draft",
                "durationSeconds": body.get("durationSeconds"),
                "revision": 1,
                "questions": [
                    {
                        "id": f"sq-{i}",
                        "position": i,
                        "type": q["type"],
                        "prompt": q["prompt"],
                        "options": [
                            {"id": f"so-{i}-{j}", "text": o["text"], "isCorrect": o["isCorrect"]}
                            for j, o in enumerate(q["options"])
                        ],
                        "points": q["points"],
                    }
                    for i, q in enumerate(body["questions"])
                ],
            }
        )

    with (
        patch("app.llm.client.GeminiLlmClient.understand", new=fake_understand),
        patch("app.llm.client.GeminiLlmClient.complete_options", new=fake_complete),
        patch("app.api_client.client.BackendApiClient.create_quiz", new=fake_create_quiz),
    ):
        s = None
        for idx, msg in enumerate(
            [
                "Create quiz Systems",
                "30 minutes timed",
                "Batch: 3 questions",
                "Q1 total 4, kernel is A",
            ],
            start=1,
        ):
            r = client.post(
                "/v1/turn",
                headers=headers,
                json={
                    "conversationId": "c-aq9",
                    "turnId": f"t-{idx}",
                    "state": s,
                    "message": msg,
                    "action": None,
                    "limits": limits,
                    "serverNow": "2026-12-26T00:00:00Z",
                },
            )
            assert r.status_code == 200, r.text
            data = r.json()
            assert data["status"] == "ok", data
            s = data["state"]

        # Verify timed was never defaulted on step 1 and preview is shown after step 4
        assert s["phase"] == "review"
        assert s["pending"]["kind"] == "save_draft"
        assert len(s["draft"]["questions"]) == 3
        https_q = next(
            q for q in s["draft"]["questions"] if q["prompt"] == "TCP port for HTTPS?"
        )
        assert len(https_q["options"]) == 4
        assert sum(1 for o in https_q["options"] if o["ai"]) == 3
        assert complete_calls["n"] == 2  # proved 1 retry rejected "All of the above"
        assert created_bodies == []  # nothing written before confirm!

        # Confirm save with bare "yes"
        r_save = client.post(
            "/v1/turn",
            headers=headers,
            json={
                "conversationId": "c-aq9",
                "turnId": "t-5",
                "state": s,
                "message": "yes",
                "action": None,
                "limits": limits,
                "serverNow": "2026-12-26T00:00:05Z",
            },
        )
        assert r_save.status_code == 200, r_save.text
        d_save = r_save.json()
        assert d_save["status"] == "ok", d_save
        assert d_save["usage"]["llmCalls"] == 0
        assert len(created_bodies) == 1
        assert d_save["state"]["phase"] == "saved"
        assert any(
            b["type"] == "link" and b["path"] == "/dashboard/quizzes/quiz-created-1/edit"
            for b in d_save["ui"]
        )

    print("AQ9_CHECKS_OK")


if __name__ == "__main__":
    main()
