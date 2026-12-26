from __future__ import annotations

import logging
import uuid
from typing import Any

import httpx
from pydantic import BaseModel, ValidationError

from app.api_client.endpoints import (
    AttemptListResponse,
    DeleteQuizResponse,
    QuizDetail,
    QuizDetailResponse,
    QuizListResponse,
    QuizStatsData,
    QuizStatsResponse,
)
from app.api_client.errors import (
    AuthExpired,
    BackendUnavailable,
    Conflict,
    NotFound,
    ValidationFailed,
)

PROCTORA_AI_NAMESPACE = uuid.UUID("7f3b9870-8c5a-4f3b-b8be-1d8392405a10")
logger = logging.getLogger("ai_service.api_client")


def build_idempotency_key(conversation_id: str, turn_id: str, action_name: str) -> str:
    return str(uuid.uuid5(PROCTORA_AI_NAMESPACE, f"{conversation_id}:{turn_id}:{action_name}"))


def _format_error_message(payload: Any, fallback: str) -> tuple[str, str | None, Any]:
    if not isinstance(payload, dict):
        return fallback, None, None
    err = payload.get("error")
    if not isinstance(err, dict):
        return fallback, None, None
    msg = str(err.get("message") or fallback)
    code = err.get("code")
    details = err.get("details")
    field_parts: list[str] = []
    if isinstance(details, list):
        for item in details:
            if isinstance(item, dict):
                path = item.get("path") or item.get("field")
                imsg = item.get("message")
                if path and imsg:
                    field_parts.append(f"{path}: {imsg}")
                elif imsg:
                    field_parts.append(str(imsg))
            elif item is not None:
                field_parts.append(str(item))
    elif isinstance(details, dict) and isinstance(details.get("fields"), dict):
        for path, imsg in details["fields"].items():
            field_parts.append(f"{path}: {imsg}")
    if field_parts:
        msg = f"{msg} ({'; '.join(field_parts)})"
    return msg, str(code) if code is not None else None, details


class BackendApiClient:
    def __init__(
        self,
        base_url: str,
        timeout_ms: int = 15000,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self._base_url = base_url.rstrip("/")
        self._timeout = httpx.Timeout(timeout_ms / 1000.0)
        self._transport = transport

    async def _request[T: BaseModel](
        self,
        method: str,
        path: str,
        *,
        bearer_token: str,
        model: type[T],
        params: dict[str, Any] | None = None,
        json_body: dict[str, Any] | None = None,
        extra_headers: dict[str, str] | None = None,
    ) -> T:
        headers: dict[str, str] = {
            "Authorization": f"Bearer {bearer_token}",
            "Accept": "application/json",
        }
        if extra_headers:
            headers.update(extra_headers)

        last_transport_exc: Exception | None = None
        response: httpx.Response | None = None

        async with httpx.AsyncClient(
            base_url=self._base_url,
            timeout=self._timeout,
            transport=self._transport,
        ) as client:
            for attempt in range(2):
                try:
                    response = await client.request(
                        method,
                        path,
                        params=params,
                        json=json_body,
                        headers=headers,
                    )
                except (httpx.TransportError, httpx.TimeoutException) as exc:
                    last_transport_exc = exc
                    if attempt == 0:
                        continue
                    raise BackendUnavailable(
                        "Quiz backend request failed due to network error",
                        code="BACKEND_UNAVAILABLE",
                    ) from exc

                if (response.status_code >= 500 or response.status_code == 429) and attempt == 0:
                    continue
                break

        if response is None:
            raise BackendUnavailable(
                "Quiz backend request produced no response",
                code="BACKEND_UNAVAILABLE",
            ) from last_transport_exc

        try:
            payload = response.json()
        except ValueError as exc:
            raise BackendUnavailable(
                f"Backend returned non-JSON status {response.status_code}",
                status_code=response.status_code,
                code="BACKEND_UNAVAILABLE",
            ) from exc

        status_code = response.status_code
        if status_code == 401:
            msg, code, _ = _format_error_message(payload, "Authentication expired")
            raise AuthExpired(msg, status_code=401, code=code or "AUTH_EXPIRED")

        if status_code == 404:
            msg, code, _ = _format_error_message(payload, "Not found")
            raise NotFound(msg, status_code=404, code=code or "NOT_FOUND")

        if status_code == 409:
            msg, code, details = _format_error_message(payload, "Revision conflict")
            current_rev = (
                details.get("currentRevision")
                if isinstance(details, dict)
                else None
            )
            raise Conflict(
                msg,
                current_revision=current_rev if isinstance(current_rev, int) else None,
                code=code or "REVISION_CONFLICT",
            )

        if 400 <= status_code < 500:
            msg, code, details = _format_error_message(payload, f"Request failed ({status_code})")
            raise ValidationFailed(
                msg,
                status_code=status_code,
                code=code or "VALIDATION_ERROR",
                details=details,
            )

        if status_code >= 500:
            msg, code, _ = _format_error_message(payload, f"Backend error ({status_code})")
            raise BackendUnavailable(
                msg,
                status_code=status_code,
                code=code or "BACKEND_UNAVAILABLE",
            )

        try:
            return model.model_validate(payload)
        except ValidationError as exc:
            fields = [
                ".".join(str(part) for part in error.get("loc", ()))
                for error in exc.errors(include_input=False)
            ]
            logger.warning(
                "backend response shape mismatch method=%s path=%s status=%d fields=%s",
                method,
                path,
                status_code,
                ",".join(fields[:12]),
            )
            raise BackendUnavailable(
                f"Unexpected response shape from backend API ({method} {path})",
                status_code=status_code,
                code="BACKEND_UNAVAILABLE",
            ) from exc

    async def list_quizzes(
        self,
        bearer_token: str,
        *,
        page: int = 1,
        page_size: int = 10,
        status_filter: str | None = None,
        include_archived: bool = False,
    ) -> QuizListResponse:
        params: dict[str, Any] = {
            "page": page,
            "pageSize": page_size,
            "includeArchived": str(include_archived).lower(),
        }
        if status_filter is not None:
            params["status"] = status_filter
        return await self._request(
            "GET",
            "/api/quizzes",
            bearer_token=bearer_token,
            model=QuizListResponse,
            params=params,
        )

    async def get_quiz(self, bearer_token: str, quiz_id: str) -> QuizDetail:
        resp = await self._request(
            "GET",
            f"/api/quizzes/{quiz_id}",
            bearer_token=bearer_token,
            model=QuizDetailResponse,
        )
        return resp.data

    async def create_quiz(
        self,
        bearer_token: str,
        body: dict[str, Any],
        *,
        conversation_id: str,
        turn_id: str,
    ) -> QuizDetail:
        idem = build_idempotency_key(conversation_id, turn_id, "create_quiz")
        resp = await self._request(
            "POST",
            "/api/quizzes",
            bearer_token=bearer_token,
            model=QuizDetailResponse,
            json_body=body,
            extra_headers={"Idempotency-Key": idem},
        )
        return resp.data

    async def patch_quiz(
        self,
        bearer_token: str,
        quiz_id: str,
        revision: int,
        patch_fields: dict[str, Any],
    ) -> QuizDetail:
        resp = await self._request(
            "PATCH",
            f"/api/quizzes/{quiz_id}",
            bearer_token=bearer_token,
            model=QuizDetailResponse,
            json_body={"revision": revision, **patch_fields},
        )
        return resp.data

    async def delete_quiz(self, bearer_token: str, quiz_id: str, revision: int) -> bool:
        resp = await self._request(
            "DELETE",
            f"/api/quizzes/{quiz_id}",
            bearer_token=bearer_token,
            model=DeleteQuizResponse,
            json_body={"revision": revision},
        )
        return resp.data.deleted

    async def add_questions(
        self,
        bearer_token: str,
        quiz_id: str,
        revision: int,
        questions: list[dict[str, Any]],
    ) -> QuizDetail:
        resp = await self._request(
            "POST",
            f"/api/quizzes/{quiz_id}/questions",
            bearer_token=bearer_token,
            model=QuizDetailResponse,
            json_body={"revision": revision, "questions": questions},
        )
        return resp.data

    async def patch_question(
        self,
        bearer_token: str,
        quiz_id: str,
        question_id: str,
        revision: int,
        patch_fields: dict[str, Any],
    ) -> QuizDetail:
        resp = await self._request(
            "PATCH",
            f"/api/quizzes/{quiz_id}/questions/{question_id}",
            bearer_token=bearer_token,
            model=QuizDetailResponse,
            json_body={"revision": revision, **patch_fields},
        )
        return resp.data

    async def delete_question(
        self,
        bearer_token: str,
        quiz_id: str,
        question_id: str,
        revision: int,
    ) -> QuizDetail:
        resp = await self._request(
            "DELETE",
            f"/api/quizzes/{quiz_id}/questions/{question_id}",
            bearer_token=bearer_token,
            model=QuizDetailResponse,
            json_body={"revision": revision},
        )
        return resp.data

    async def reorder_questions(
        self,
        bearer_token: str,
        quiz_id: str,
        revision: int,
        question_ids: list[str],
    ) -> QuizDetail:
        resp = await self._request(
            "PUT",
            f"/api/quizzes/{quiz_id}/questions/order",
            bearer_token=bearer_token,
            model=QuizDetailResponse,
            json_body={"revision": revision, "questionIds": question_ids},
        )
        return resp.data

    async def publish_quiz(
        self,
        bearer_token: str,
        quiz_id: str,
        revision: int,
        *,
        conversation_id: str,
        turn_id: str,
    ) -> QuizDetail:
        idem = build_idempotency_key(conversation_id, turn_id, f"publish:{quiz_id}")
        resp = await self._request(
            "POST",
            f"/api/quizzes/{quiz_id}/publish",
            bearer_token=bearer_token,
            model=QuizDetailResponse,
            json_body={"revision": revision},
            extra_headers={"Idempotency-Key": idem},
        )
        return resp.data

    async def unpublish_quiz(self, bearer_token: str, quiz_id: str, revision: int) -> QuizDetail:
        resp = await self._request(
            "POST",
            f"/api/quizzes/{quiz_id}/unpublish",
            bearer_token=bearer_token,
            model=QuizDetailResponse,
            json_body={"revision": revision},
        )
        return resp.data

    async def archive_quiz(self, bearer_token: str, quiz_id: str, revision: int) -> QuizDetail:
        resp = await self._request(
            "POST",
            f"/api/quizzes/{quiz_id}/archive",
            bearer_token=bearer_token,
            model=QuizDetailResponse,
            json_body={"revision": revision},
        )
        return resp.data

    async def get_stats(
        self,
        bearer_token: str,
        quiz_id: str,
        *,
        version_number: int | None = None,
    ) -> QuizStatsData:
        params = {"versionNumber": version_number} if version_number is not None else None
        resp = await self._request(
            "GET",
            f"/api/quizzes/{quiz_id}/stats",
            bearer_token=bearer_token,
            model=QuizStatsResponse,
            params=params,
        )
        return resp.data

    async def list_attempts(
        self,
        bearer_token: str,
        quiz_id: str,
        *,
        page: int = 1,
        page_size: int = 20,
        version_number: int | None = None,
    ) -> AttemptListResponse:
        params: dict[str, Any] = {"page": page, "pageSize": page_size}
        if version_number is not None:
            params["versionNumber"] = version_number
        return await self._request(
            "GET",
            f"/api/quizzes/{quiz_id}/attempts",
            bearer_token=bearer_token,
            model=AttemptListResponse,
            params=params,
        )
