import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

os.environ.setdefault("AI_SERVICE_SECRET", "dev-ai-service-secret-change-in-production-min32chars")
os.environ.setdefault("NODE_API_URL", "http://localhost:5000")

from fastapi.testclient import TestClient  # noqa: E402

from app.config import get_settings  # noqa: E402
from app.main import app  # noqa: E402


def main() -> None:
    settings = get_settings()
    client = TestClient(app)

    r_health = client.get("/health")
    assert r_health.status_code == 200, r_health.text
    assert r_health.json() == {"status": "ok"}

    valid_payload = {
        "conversationId": "11111111-1111-4111-8111-111111111111",
        "turnId": "22222222-2222-4222-8222-222222222222",
        "state": None,
        "message": "yes",
        "action": None,
        "limits": {
            "maxMessageChars": 4000,
            "maxQuestionsPerTurn": 10,
            "maxLlmCalls": 3,
            "turnTokenCap": 4000,
        },
        "serverNow": "2026-12-26T00:00:00.000Z",
    }

    r_no_secret = client.post("/v1/turn", json=valid_payload)
    assert r_no_secret.status_code == 401
    assert r_no_secret.json()["error"]["code"] == "INVALID_REQUEST"

    r_bad_secret = client.post(
        "/v1/turn",
        json=valid_payload,
        headers={"X-AI-Service-Secret": "wrong-secret"},
    )
    assert r_bad_secret.status_code == 401
    assert r_bad_secret.json()["error"]["code"] == "INVALID_REQUEST"

    r_no_bearer = client.post(
        "/v1/turn",
        json=valid_payload,
        headers={"X-AI-Service-Secret": settings.ai_service_secret},
    )
    assert r_no_bearer.status_code == 401
    assert r_no_bearer.json()["error"]["code"] == "AUTH_EXPIRED"

    r_bad_body = client.post(
        "/v1/turn",
        json={"conversationId": "abc"},
        headers={
            "X-AI-Service-Secret": settings.ai_service_secret,
            "Authorization": "Bearer dummy-token",
        },
    )
    assert r_bad_body.status_code == 400
    assert r_bad_body.json()["error"]["code"] == "INVALID_REQUEST"

    r_ok = client.post(
        "/v1/turn",
        json=valid_payload,
        headers={
            "X-AI-Service-Secret": settings.ai_service_secret,
            "Authorization": "Bearer dummy-token",
        },
    )
    assert r_ok.status_code == 200, r_ok.text
    assert r_ok.json()["status"] == "ok"

    print("AQ5_SMOKE_CHECKS_OK")


if __name__ == "__main__":
    main()
