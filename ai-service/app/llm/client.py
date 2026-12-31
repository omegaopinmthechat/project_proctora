from __future__ import annotations

import logging
from typing import Any, TypeVar

from langchain.chat_models import init_chat_model
from pydantic import BaseModel, ValidationError

from app.config import Settings
from app.llm.budgets import assert_can_call_llm, assert_within_budget_after_call
from app.llm.prompts import (
    build_complete_options_messages,
    build_generate_questions_messages,
    build_lookup_answers_messages,
    build_summarize_results_messages,
    build_understand_messages,
)
from app.llm.usage import extract_usage_from_message, merge_usage
from app.schemas.plan import (
    CompleteOptionsOutput,
    GenerateQuestionsOutput,
    LookupAnswersOutput,
    SummarizeResultsOutput,
    TurnPlan,
)

logger = logging.getLogger("ai_service.llm")

SchemaT = TypeVar("SchemaT", bound=BaseModel)


class ModelRateLimitedError(Exception):
    """Gemini quota or rate-limit failure."""


class ModelCallError(Exception):
    """Gemini API failure or invalid structured output."""


def _is_rate_limit_exception(exc: Exception) -> bool:
    name = type(exc).__name__.lower()
    msg = str(exc).lower()
    return (
        "resourceexhausted" in name
        or "ratelimit" in name
        or "429" in msg
        or "quota" in msg
        or "rate limit" in msg
    )


def _is_service_unavailable_exception(exc: Exception) -> bool:
    status_code = getattr(exc, "status_code", None) or getattr(exc, "code", None)
    message = str(exc).lower()
    return (
        status_code == 503
        or "503 service unavailable" in message
        or "503 unavailable" in message
        or "high demand" in message
    )


class GeminiLlmClient:
    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self.last_model: str | None = None

    def _budget_with_thinking(self, base_tokens: int, high_tokens: int) -> int:
        """Reserve enough output budget for Gemini thinking + JSON tokens."""
        if self._settings.gemini_thinking_level in ("medium", "high"):
            return max(base_tokens, high_tokens)
        return base_tokens

    def _build_runnable(
        self,
        schema: type[SchemaT],
        max_output_tokens: int,
        model_name: str | None = None,
    ) -> Any:
        api_key = self._settings.resolved_google_api_key()
        if not api_key:
            raise ModelCallError("GOOGLE_API_KEY is not configured in ai-service environment.")
        # No temperature/top_p/top_k passed (AI_QUIZ_AGENT_SPEC.md section 6.3).
        model = init_chat_model(
            model=model_name or self._settings.gemini_model,
            model_provider="google_genai",
            thinking_level=self._settings.gemini_thinking_level,
            max_output_tokens=max_output_tokens,
            api_key=api_key,
        )
        return model.with_structured_output(schema, method="json_schema", include_raw=True)

    async def _invoke_structured(
        self,
        *,
        schema: type[SchemaT],
        messages: list[tuple[str, str]],
        max_output_tokens: int,
        usage: dict[str, Any],
        max_calls: int,
        token_cap: int,
        call_name: str,
    ) -> tuple[SchemaT, dict[str, int]]:
        prompt_text = "\n".join(text for _role, text in messages)
        if self._settings.ai_rate_limit_enabled:
            assert_can_call_llm(
                usage,
                max_calls=max_calls,
                token_cap=token_cap,
                next_prompt_text=prompt_text,
            )

        models = [self._settings.gemini_model]
        fallback_model = self._settings.gemini_fallback_model
        if fallback_model and fallback_model != self._settings.gemini_model:
            models.append(fallback_model)

        result: Any = None
        active_model = models[0]
        for model_index, model_name in enumerate(models):
            runnable = self._build_runnable(schema, max_output_tokens, model_name)
            try:
                result = await runnable.ainvoke(messages)
                active_model = model_name
                break
            except Exception as exc:
                should_fallback = (
                    model_index == 0
                    and len(models) > 1
                    and _is_service_unavailable_exception(exc)
                )
                if should_fallback:
                    logger.warning(
                        "llm fallback call=%s primary=%s fallback=%s reason=service_unavailable",
                        call_name,
                        model_name,
                        models[1],
                    )
                    continue
                if _is_rate_limit_exception(exc):
                    logger.warning("llm rate_limited call=%s model=%s", call_name, model_name)
                    raise ModelRateLimitedError(
                        "Gemini model is temporarily rate-limited."
                    ) from exc
                logger.warning(
                    "llm error call=%s model=%s type=%s",
                    call_name,
                    model_name,
                    type(exc).__name__,
                )
                raise ModelCallError("Gemini model request failed.") from exc

        if not isinstance(result, dict):
            raise ModelCallError("Structured model output was malformed.")

        raw_msg = result.get("raw")
        self.last_model = active_model
        delta = extract_usage_from_message(raw_msg)
        delta["llmCalls"] = 1
        updated_usage = merge_usage(usage, delta)
        logger.info(
            "llm usage call=%s model=%s in=%d out=%d think=%d total=%d",
            call_name,
            active_model,
            delta["inputTokens"],
            delta["outputTokens"],
            delta["thinkingTokens"],
            delta["totalTokens"],
        )

        if self._settings.ai_rate_limit_enabled:
            assert_within_budget_after_call(updated_usage, token_cap=token_cap)

        parsing_error = result.get("parsing_error")
        parsed = result.get("parsed")
        if parsing_error is not None or parsed is None:
            raise ModelCallError("Model output did not conform to expected schema.")

        try:
            validated = parsed if isinstance(parsed, schema) else schema.model_validate(parsed)
        except ValidationError as exc:
            raise ModelCallError("Model output failed schema validation.") from exc

        return validated, updated_usage

    async def understand(
        self,
        *,
        phase: str,
        mode: str,
        question_count: int,
        missing_summary: str,
        recent_messages: list[dict[str, Any]],
        user_message: str,
        usage: dict[str, Any],
        max_calls: int,
        token_cap: int,
    ) -> tuple[TurnPlan, dict[str, int]]:
        messages = build_understand_messages(
            phase=phase,
            mode=mode,
            question_count=question_count,
            missing_summary=missing_summary,
            recent_messages=recent_messages,
            user_message=user_message,
        )
        return await self._invoke_structured(
            schema=TurnPlan,
            messages=messages,
            max_output_tokens=self._budget_with_thinking(4096, 8192),
            usage=usage,
            max_calls=max_calls,
            token_cap=token_cap,
            call_name="understand",
        )

    async def complete_options(
        self,
        *,
        items: list[dict[str, Any]],
        usage: dict[str, Any],
        max_calls: int,
        token_cap: int,
    ) -> tuple[CompleteOptionsOutput, dict[str, int]]:
        messages = build_complete_options_messages(items)
        total_need = sum(int(i.get("need", 0)) for i in items)
        # Gemini counts thinking tokens inside max_output_tokens; leave ample headroom.
        base_budget = min(4096, max(1536, total_need * 128 + 512))
        budget = min(8192, self._budget_with_thinking(base_budget, max(base_budget, 4096)))
        return await self._invoke_structured(
            schema=CompleteOptionsOutput,
            messages=messages,
            max_output_tokens=budget,
            usage=usage,
            max_calls=max_calls,
            token_cap=token_cap,
            call_name="complete_options",
        )

    async def summarize_results(
        self,
        *,
        facts_json: str,
        usage: dict[str, Any],
        max_calls: int,
        token_cap: int,
    ) -> tuple[SummarizeResultsOutput, dict[str, int]]:
        messages = build_summarize_results_messages(facts_json)
        return await self._invoke_structured(
            schema=SummarizeResultsOutput,
            messages=messages,
            max_output_tokens=self._budget_with_thinking(1024, 2048),
            usage=usage,
            max_calls=max_calls,
            token_cap=token_cap,
            call_name="summarize_results",
        )

    async def lookup_answers(
        self,
        *,
        items: list[dict[str, Any]],
        usage: dict[str, Any],
        max_calls: int,
        token_cap: int,
    ) -> tuple[LookupAnswersOutput, dict[str, int]]:
        messages = build_lookup_answers_messages(items)
        budget = min(4096, self._budget_with_thinking(1024, 4096))
        return await self._invoke_structured(
            schema=LookupAnswersOutput,
            messages=messages,
            max_output_tokens=budget,
            usage=usage,
            max_calls=max_calls,
            token_cap=token_cap,
            call_name="lookup_answers",
        )

    async def generate_questions(
        self,
        *,
        items: list[dict[str, Any]],
        usage: dict[str, Any],
        max_calls: int,
        token_cap: int,
    ) -> tuple[GenerateQuestionsOutput, dict[str, int]]:
        messages = build_generate_questions_messages(items)
        total_count = sum(int(i.get("count", 1)) for i in items)
        base_budget = min(4096, max(2048, total_count * 512 + 512))
        budget = min(8192, self._budget_with_thinking(base_budget, max(base_budget, 4096)))
        return await self._invoke_structured(
            schema=GenerateQuestionsOutput,
            messages=messages,
            max_output_tokens=budget,
            usage=usage,
            max_calls=max_calls,
            token_cap=token_cap,
            call_name="generate_questions",
        )
