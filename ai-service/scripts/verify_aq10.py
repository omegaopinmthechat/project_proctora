import os
import sys
from pathlib import Path
from typing import Any
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

os.environ.setdefault("AI_SERVICE_SECRET", "dev-ai-service-secret-change-in-production-min32chars")
os.environ.setdefault("NODE_API_URL", "http://localhost:5000")

from fastapi.testclient import TestClient  # noqa: E402

from app.api_client.endpoints import PaginationMeta, QuizDetail, QuizListResponse  # noqa: E402
from app.api_client.errors import Conflict, ValidationFailed  # noqa: E402
from app.config import get_settings  # noqa: E402
from app.main import app  # noqa: E402
from app.schemas.plan import SettingsPatch, TurnPlan  # noqa: E402


def _make_quiz(quiz_id: str, title: str, rev: int = 1, coding: bool = False) -> dict[str, Any]:
    return {
        "id": quiz_id,
        "title": title,
        "status": "draft",
        "durationSeconds": 1800,
        "revision": rev,
        "timingMode": "per_section" if coding else "single",
        "questions": [
            {
                "id": "q-orig-1",
                "position": 0,
                "type": "single_choice",
                "prompt": "Original?",
                "options": [
                    {"id": "o1", "text": "Yes", "isCorrect": True},
                    {"id": "o2", "text": "No", "isCorrect": False},
                ],
                "points": 1,
            }
        ],
        "codingQuestions": [{"id": "cq-1", "position": 0, "title": "Two Sum"}] if coding else [],
    }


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

    patch_calls: list[dict[str, Any]] = []
    publish_calls: list[str] = []
    conflict_mode = {"once": True}
    renamed_title = {"value": "OS Quiz"}
    fail_second_step = {"on": False}

    async def fake_understand(self: Any, **kwargs: Any) -> tuple[TurnPlan, dict[str, int]]:
        msg = kwargs.get("user_message") or ""
        usage = dict(kwargs.get("usage") or {})
        u = {**usage, "llmCalls": int(usage.get("llmCalls", 0)) + 1, "totalTokens": 150}
        if msg == "publish Ambiguous":
            return TurnPlan(intent="publish", quiz_ref="Quiz"), u
        if msg == "delete NoneMatch":
            return TurnPlan(intent="delete", quiz_ref="NonExistentXYZ"), u
        if msg == "rename OS to OS Midterm":
            return (
                TurnPlan(
                    intent="edit_quiz",
                    quiz_ref="OS Quiz",
                    settings=SettingsPatch(title="OS Midterm"),
                ),
                u,
            )
        if msg == "set timed 10m":
            return (
                TurnPlan(
                    intent="edit_quiz",
                    quiz_ref="Coding Quiz",
                    settings=SettingsPatch(timed=True, duration_seconds=600),
                ),
                u,
            )
        return TurnPlan(intent="publish", quiz_ref="OS Midterm"), u

    async def fake_list(self: Any, token: str, **kwargs: Any) -> QuizListResponse:
        return QuizListResponse.model_validate(
            {
                "data": [
                    _make_quiz("q1", renamed_title["value"], rev=2),
                    _make_quiz("q2", "Coding Quiz", rev=3, coding=True),
                ],
                "meta": PaginationMeta(page=1, pageSize=50, total=2, totalPages=1),
            }
        )

    async def fake_get(self: Any, token: str, qid: str) -> QuizDetail:
        if qid == "q2":
            return QuizDetail.model_validate(_make_quiz("q2", "Coding Quiz", rev=3, coding=True))
        rev = 3 if not conflict_mode["once"] else 2
        return QuizDetail.model_validate(_make_quiz("q1", renamed_title["value"], rev=rev))

    async def fake_patch_quiz(
        self: Any, token: str, qid: str, rev: int, fields: dict[str, Any]
    ) -> QuizDetail:
        if conflict_mode["once"]:
            conflict_mode["once"] = False
            raise Conflict("stale rev", current_revision=3)
        patch_calls.append({"qid": qid, "rev": rev, "fields": fields})
        renamed_title["value"] = str(fields.get("title", renamed_title["value"]))
        updated = _make_quiz(qid, renamed_title["value"], rev=rev + 1)
        return QuizDetail.model_validate(updated)

    async def fake_delete_question(
        self: Any, token: str, qid: str, question_id: str, rev: int
    ) -> QuizDetail:
        if fail_second_step["on"]:
            raise ValidationFailed("Cannot delete locked question", status_code=422)
        return QuizDetail.model_validate(_make_quiz(qid, renamed_title["value"], rev=rev + 1))

    async def fake_publish(
        self: Any, token: str, qid: str, rev: int, **kwargs: Any
    ) -> QuizDetail:
        publish_calls.append(qid)
        pub = {**_make_quiz(qid, "OS Midterm", rev=rev + 1), "status": "published"}
        return QuizDetail.model_validate(pub)

    with (
        patch("app.llm.client.GeminiLlmClient.understand", new=fake_understand),
        patch("app.api_client.client.BackendApiClient.list_quizzes", new=fake_list),
        patch("app.api_client.client.BackendApiClient.get_quiz", new=fake_get),
        patch("app.api_client.client.BackendApiClient.patch_quiz", new=fake_patch_quiz),
        patch(
            "app.api_client.client.BackendApiClient.delete_question",
            new=fake_delete_question,
        ),
        patch("app.api_client.client.BackendApiClient.publish_quiz", new=fake_publish),
    ):
        # 1. Ambiguous ("Quiz" matches both) -> quiz_list pick prompt
        r1 = client.post(
            "/v1/turn",
            headers=headers,
            json={
                "conversationId": "c10",
                "turnId": "t1",
                "state": None,
                "message": "publish Ambiguous",
                "action": None,
                "limits": limits,
                "serverNow": "2026-12-26T00:00:00Z",
            },
        )
        d1 = r1.json()
        assert d1["ui"][0]["type"] == "quiz_list"
        assert len(d1["ui"][0]["items"]) == 2
        assert "which quiz" in d1["reply"].lower()

        # 2. Not found -> QUIZ_NOT_FOUND + list
        r2 = client.post(
            "/v1/turn",
            headers=headers,
            json={
                "conversationId": "c10",
                "turnId": "t2",
                "state": d1["state"],
                "message": "delete NoneMatch",
                "action": None,
                "limits": limits,
                "serverNow": "2026-12-26T00:00:01Z",
            },
        )
        assert "couldn't find that quiz" in r2.json()["reply"].lower()

        # 3. Coding quiz timing edit rejected safely
        r3 = client.post(
            "/v1/turn",
            headers=headers,
            json={
                "conversationId": "c10",
                "turnId": "t3",
                "state": r2.json()["state"],
                "message": "set timed 10m",
                "action": None,
                "limits": limits,
                "serverNow": "2026-12-26T00:00:02Z",
            },
        )
        assert "per-section" in r3.json()["reply"].lower()

        # 4. Edit OS Quiz -> preview + confirm pending -> 409 re-read once -> success!
        r4 = client.post(
            "/v1/turn",
            headers=headers,
            json={
                "conversationId": "c10",
                "turnId": "t4",
                "state": r3.json()["state"],
                "message": "rename OS to OS Midterm",
                "action": None,
                "limits": limits,
                "serverNow": "2026-12-26T00:00:03Z",
            },
        )
        d4 = r4.json()
        assert d4["state"]["pending"]["kind"] == "apply_changes"
        assert patch_calls == []

        r5 = client.post(
            "/v1/turn",
            headers=headers,
            json={
                "conversationId": "c10",
                "turnId": "t5",
                "state": d4["state"],
                "message": "yes",
                "action": None,
                "limits": limits,
                "serverNow": "2026-12-26T00:00:04Z",
            },
        )
        d5 = r5.json()
        assert len(patch_calls) == 1
        assert patch_calls[0]["rev"] == 3  # re-read revision after 409!
        assert patch_calls[0]["fields"] == {"title": "OS Midterm"}
        assert "Updated: OS Midterm" in d5["reply"]

        # 5. Publish confirmation check
        r6 = client.post(
            "/v1/turn",
            headers=headers,
            json={
                "conversationId": "c10",
                "turnId": "t6",
                "state": d5["state"],
                "message": "publish OS Midterm",
                "action": None,
                "limits": limits,
                "serverNow": "2026-12-26T00:00:05Z",
            },
        )
        assert publish_calls == []
        assert r6.json()["state"]["pending"]["kind"] == "publish"

        # Confirm via button action -> 0 LLM calls -> publishes!
        r7 = client.post(
            "/v1/turn",
            headers=headers,
            json={
                "conversationId": "c10",
                "turnId": "t7",
                "state": r6.json()["state"],
                "message": None,
                "action": {"kind": "confirm", "value": r6.json()["state"]["pending"]["id"]},
                "limits": limits,
                "serverNow": "2026-12-26T00:00:06Z",
            },
        )
        assert r7.json()["usage"]["llmCalls"] == 0
        assert publish_calls == ["q1"]
        assert "Published" in r7.json()["reply"]

        # 6. Partial failure simulation: patch succeeds, delete_question fails -> PARTIAL
        from app.api_client.client import BackendApiClient
        from app.graph.nodes.action import _execute_pending
        from app.schemas.state import Pending

        fail_second_step["on"] = True
        renamed_title["value"] = "OS Midterm"
        draft_partial = {
            "quiz_id": "q1",
            "revision": 3,
            "title": "OS Midterm Updated",
            "timed": True,
            "duration_seconds": 1800,
            "questions": [
                {
                    "server_id": "q-new-dummy",
                    "prompt": "Keep me?",
                    "type": "single_choice",
                    "options": [{"text": "Yes", "ai": False}, {"text": "No", "ai": False}],
                    "correct": [0],
                }
            ],
        }
        partial_res = await_res = None
        import asyncio

        partial_res = asyncio.run(
            _execute_pending(
                {"draft": draft_partial, "conversation_id": "c10", "turn_id": "t8"},  # type: ignore[arg-type]
                Pending(id="apply:t8", kind="apply_changes", summary="Apply?"),
                api_client=BackendApiClient("http://localhost:5000"),
                bearer_token="jwt-token",
            )
        )
        assert "some changes were applied and some weren't" in partial_res["reply"].lower()
        _ = await_res

    print("AQ10_CHECKS_OK")


if __name__ == "__main__":
    main()
