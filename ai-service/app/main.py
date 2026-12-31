import logging
import time
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, Request, status
from fastapi.responses import JSONResponse
from pydantic import ValidationError

from app.api_client.client import BackendApiClient
from app.config import get_settings
from app.graph.build import build_agent_graph
from app.graph.nodes.persist import AI_MAX_STATE_BYTES, state_to_persisted
from app.llm.client import GeminiLlmClient
from app.schemas.api import TurnError, TurnRequest, TurnResponse, UsageMetrics
from app.schemas.state import PersistedState
from app.security import (
    BearerTokenMissingError,
    ServiceAuthError,
    extract_bearer_token,
    verify_service_secret,
)

logger = logging.getLogger("ai_service")


def _configure_logging(level_name: str) -> None:
    logging.basicConfig(
        level=getattr(logging, level_name, logging.INFO),
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
    )


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    _configure_logging(settings.log_level)
    logger.info("ai_service startup complete (model=%s)", settings.gemini_model)
    yield


app = FastAPI(
    title="Proctora AI Quiz Agent Service",
    version="0.1.0",
    docs_url=None,
    redoc_url=None,
    openapi_url=None,
    lifespan=lifespan,
)


def _error_response(
    http_status: int,
    code: str,
    message: str,
    state: PersistedState | None = None,
    usage: UsageMetrics | None = None,
) -> JSONResponse:
    payload = TurnResponse(
        status="error",
        state=state,
        reply="",
        ui=[],
        usage=usage or UsageMetrics(),
        error=TurnError(code=code, message=message),  # type: ignore[arg-type]
    )
    return JSONResponse(status_code=http_status, content=payload.model_dump())


@app.get("/health")
async def health() -> dict[str, str]:
    get_settings()
    return {"status": "ok"}


@app.post("/v1/turn", response_model=TurnResponse)
async def handle_turn(request: Request) -> JSONResponse:
    started = time.perf_counter()
    settings = get_settings()

    try:
        verify_service_secret(request, settings.ai_service_secret)
    except ServiceAuthError:
        logger.warning("turn rejected: invalid service secret")
        return _error_response(
            status.HTTP_401_UNAUTHORIZED,
            "INVALID_REQUEST",
            "Unauthorized service request",
        )

    try:
        bearer_token = extract_bearer_token(request)
    except BearerTokenMissingError:
        logger.warning("turn rejected: missing bearer token")
        return _error_response(
            status.HTTP_401_UNAUTHORIZED,
            "AUTH_EXPIRED",
            "Missing or invalid authorization token",
        )

    try:
        raw_body = await request.json()
        turn_req = TurnRequest.model_validate(raw_body)
    except (ValueError, ValidationError):
        logger.warning("turn rejected: invalid request body")
        return _error_response(
            status.HTTP_400_BAD_REQUEST,
            "INVALID_REQUEST",
            "Invalid turn request",
        )

    prior_state = turn_req.state or PersistedState()
    initial_agent_state: dict[str, Any] = {
        "phase": prior_state.phase,
        "mode": prior_state.mode,
        "draft": prior_state.draft.model_dump(),
        "pending": prior_state.pending.model_dump() if prior_state.pending else None,
        "recent": list(prior_state.recent),
        "quiz_refs": list(prior_state.quiz_refs),
        "pending_questions": list(prior_state.pending_questions),
        "turn_id": turn_req.turnId,
        "conversation_id": turn_req.conversationId,
        "user_message": turn_req.message,
        "action": turn_req.action.model_dump() if turn_req.action else None,
        "plan": None,
        "reply": "",
        "ui": [],
        "usage": UsageMetrics().model_dump(),
        "error": None,
    }

    api_client = BackendApiClient(
        settings.node_api_url,
        timeout_ms=settings.node_api_timeout_ms,
    )
    llm_client = GeminiLlmClient(settings)
    graph = build_agent_graph(
        settings=settings,
        api_client=api_client,
        llm_client=llm_client,
        bearer_token=bearer_token,
        limits=turn_req.limits,
        server_now=turn_req.serverNow,
    )

    final_state = await graph.ainvoke(initial_agent_state)
    del bearer_token

    usage_metrics = UsageMetrics.model_validate(final_state.get("usage") or {})
    if not usage_metrics.model and llm_client.last_model:
        usage_metrics.model = llm_client.last_model
    elapsed_ms = int((time.perf_counter() - started) * 1000)
    err = final_state.get("error")
    if isinstance(err, dict):
        logger.info(
            "turn failed conversation=%s turn=%s code=%s tokens=%d ms=%d",
            turn_req.conversationId,
            turn_req.turnId,
            err.get("code"),
            usage_metrics.totalTokens,
            elapsed_ms,
        )
        return _error_response(
            status.HTTP_200_OK,
            str(err.get("code", "MODEL_ERROR")),
            str(err.get("message", "Turn failed")),
            state=prior_state,
            usage=usage_metrics,
        )

    persisted = state_to_persisted(final_state)
    persisted_bytes = len(persisted.model_dump_json().encode("utf-8"))
    if persisted_bytes > AI_MAX_STATE_BYTES:
        logger.warning(
            "turn state exceeded cap bytes=%d conversation=%s",
            persisted_bytes,
            turn_req.conversationId,
        )
        return _error_response(
            status.HTTP_200_OK,
            "INVALID_REQUEST",
            "Conversation state exceeded size limit.",
            state=prior_state,
            usage=usage_metrics,
        )

    logger.info(
        "turn ok conversation=%s turn=%s phase=%s calls=%d tokens=%d ms=%d",
        turn_req.conversationId,
        turn_req.turnId,
        persisted.phase,
        usage_metrics.llmCalls,
        usage_metrics.totalTokens,
        elapsed_ms,
    )
    response = TurnResponse(
        status="ok",
        state=persisted,
        reply=str(final_state.get("reply") or ""),
        ui=list(final_state.get("ui") or [])[:3],
        usage=usage_metrics,
    )
    return JSONResponse(status_code=status.HTTP_200_OK, content=response.model_dump())


def dev() -> None:
    """Run the local FastAPI development server with auto-reload."""
    import uvicorn

    uvicorn.run("app.main:app", host="0.0.0.0", port=8000, reload=True)
