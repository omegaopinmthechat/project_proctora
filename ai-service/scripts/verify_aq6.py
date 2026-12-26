import asyncio
import json
import sys
from pathlib import Path

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.api_client.client import BackendApiClient  # noqa: E402
from app.api_client.endpoints import QuizDetail  # noqa: E402
from app.api_client.errors import AuthExpired, Conflict, ValidationFailed  # noqa: E402
from app.rules.quiz_rules import (  # noqa: E402
    compute_quiz_diff,
    quiz_detail_to_draft,
    to_create_body,
    validate_proctoring,
    validate_question,
    validate_quiz_draft,
)
from app.schemas.state import OptionDraft, QuestionDraft, QuizDraft  # noqa: E402


def verify_rules() -> None:
    q_ok_2 = QuestionDraft(
        prompt="Capital of France?",
        type="single_choice",
        options=[OptionDraft(text="Paris"), OptionDraft(text="Lyon")],
        correct=[0],
    )
    assert validate_question(q_ok_2, 0) == []

    q_bad_multi_2 = QuestionDraft(
        prompt="Pick two",
        type="multi_choice",
        options=[OptionDraft(text="A"), OptionDraft(text="B")],
        correct=[0],
    )
    assert validate_question(q_bad_multi_2, 0)

    q_ok_12 = QuestionDraft(
        prompt="12 options",
        type="single_choice",
        options=[OptionDraft(text=f"Opt {i}") for i in range(12)],
        correct=[5],
    )
    assert validate_question(q_ok_12, 0) == []

    q_bad_13 = QuestionDraft(
        prompt="13 options",
        type="single_choice",
        options=[OptionDraft(text=f"Opt {i}") for i in range(13)],
        correct=[0],
    )
    assert validate_question(q_bad_13, 0)

    q_dup = QuestionDraft(
        prompt="Dup",
        type="single_choice",
        options=[OptionDraft(text="Same"), OptionDraft(text="  same  ")],
        correct=[0],
    )
    assert validate_question(q_dup, 0)

    assert validate_proctoring({"proctoringEnabled": False, "consoleLockdown": True})
    assert validate_proctoring({"proctoringEnabled": True, "maxViolations": 0})
    assert validate_proctoring({"proctoringEnabled": True, "maxViolations": 3}) == []

    draft = QuizDraft(
        title="  OS Midterm  ",
        timed=True,
        duration_seconds=1800,
        questions=[q_ok_2],
    )
    assert validate_quiz_draft(draft) == []
    body = to_create_body(draft)
    assert body["title"] == "OS Midterm"
    assert body["timed"] is True
    assert body["durationSeconds"] == 1800
    assert len(body["questions"][0]["options"]) == 2

    server = QuizDetail.model_validate(
        {
            "id": "quiz-1",
            "title": "OS Midterm",
            "status": "draft",
            "durationSeconds": 1800,
            "revision": 2,
            "questions": [
                {
                    "id": "q-1",
                    "position": 0,
                    "type": "single_choice",
                    "prompt": "Capital of France?",
                    "options": [
                        {"id": "o1", "text": "Paris", "isCorrect": True},
                        {"id": "o2", "text": "Lyon", "isCorrect": False},
                    ],
                    "points": 1,
                }
            ],
        }
    )
    loaded = quiz_detail_to_draft(server)
    assert compute_quiz_diff(loaded, server).is_empty()
    loaded.title = "OS Final"
    loaded.questions.append(q_ok_12)
    diff = compute_quiz_diff(loaded, server)
    assert diff.quiz_patch == {"title": "OS Final"}
    assert len(diff.add_questions) == 1
    assert not diff.needs_reorder


async def verify_client() -> None:
    calls: list[tuple[str, str, dict[str, str]]] = []
    retry_once = {"count": 0}

    sample_quiz = {
        "id": "quiz-1",
        "title": "OS Quiz",
        "status": "draft",
        "durationSeconds": None,
        "revision": 1,
        "questions": [],
    }

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append((request.method, str(request.url.path), dict(request.headers)))
        if request.url.path == "/api/quizzes" and request.method == "POST":
            retry_once["count"] += 1
            if retry_once["count"] == 1:
                return httpx.Response(503, json={"error": {"message": "busy"}})
            assert "idempotency-key" in request.headers
            return httpx.Response(201, json={"data": sample_quiz})
        if request.url.path == "/api/quizzes/auth-err":
            return httpx.Response(401, json={"error": {"message": "expired"}})
        if request.url.path == "/api/quizzes/conflict":
            return httpx.Response(
                409,
                json={"error": {"code": "REVISION_CONFLICT", "details": {"currentRevision": 5}}},
            )
        if request.url.path == "/api/quizzes/val-err":
            return httpx.Response(
                422,
                json={
                    "error": {
                        "code": "VALIDATION_ERROR",
                        "message": "Invalid input",
                        "details": [{"path": "title", "message": "Required"}],
                    }
                },
            )
        return httpx.Response(200, json={"data": sample_quiz})

    transport = httpx.MockTransport(handler)
    client = BackendApiClient("http://localhost:5000", transport=transport)

    created = await client.create_quiz(
        "secret-user-jwt",
        {"title": "OS Quiz", "timed": False, "questions": []},
        conversation_id="conv-1",
        turn_id="turn-1",
    )
    assert created.id == "quiz-1"
    assert retry_once["count"] == 2
    assert calls[0][2]["authorization"] == "Bearer secret-user-jwt"

    for path, exc_type in [
        ("auth-err", AuthExpired),
        ("conflict", Conflict),
        ("val-err", ValidationFailed),
    ]:
        raised = False
        try:
            await client.get_quiz("secret-user-jwt", path)
        except exc_type as exc:
            raised = True
            if isinstance(exc, Conflict):
                assert exc.current_revision == 5
            if isinstance(exc, ValidationFailed):
                assert "title: Required" in exc.message
        assert raised, json.dumps({"path": path, "expected": exc_type.__name__})


def main() -> None:
    verify_rules()
    asyncio.run(verify_client())
    print("AQ6_CHECKS_OK")


if __name__ == "__main__":
    main()
