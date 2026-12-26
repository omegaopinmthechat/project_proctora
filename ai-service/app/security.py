import hmac

from fastapi import Request


class ServiceAuthError(Exception):
    """Raised when X-AI-Service-Secret is missing or invalid."""


class BearerTokenMissingError(Exception):
    """Raised when Authorization: Bearer <token> is missing or malformed."""


def verify_service_secret(request: Request, expected_secret: str) -> None:
    provided = request.headers.get("x-ai-service-secret", "")
    is_valid = bool(provided) and hmac.compare_digest(
        provided.encode("utf-8"),
        expected_secret.encode("utf-8"),
    )
    if not is_valid:
        raise ServiceAuthError("Invalid AI service secret")


def extract_bearer_token(request: Request) -> str:
    auth_header = request.headers.get("authorization", "").strip()
    if not auth_header.lower().startswith("bearer "):
        raise BearerTokenMissingError("Missing or invalid Bearer token")
    token = auth_header[7:].strip()
    if not token:
        raise BearerTokenMissingError("Empty Bearer token")
    return token
