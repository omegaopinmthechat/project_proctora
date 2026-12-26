from __future__ import annotations

from typing import Any


class ApiClientError(Exception):
    def __init__(
        self,
        message: str,
        *,
        status_code: int | None = None,
        code: str | None = None,
        details: Any = None,
    ) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.code = code
        self.details = details


class AuthExpired(ApiClientError):
    """401 from backend API — Node returns 401 so browser refreshes token and retries."""


class ValidationFailed(ApiClientError):
    """400 or 422 from backend API carrying exact backend wording / field messages."""


class Conflict(ApiClientError):
    """409 REVISION_CONFLICT or state conflict."""

    def __init__(
        self,
        message: str,
        *,
        current_revision: int | None = None,
        code: str = "REVISION_CONFLICT",
    ) -> None:
        super().__init__(message, status_code=409, code=code)
        self.current_revision = current_revision


class NotFound(ApiClientError):
    """404 from backend API."""


class BackendUnavailable(ApiClientError):
    """5xx, network timeout, or unexpected non-JSON response."""
