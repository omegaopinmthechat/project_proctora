from __future__ import annotations

from typing import Any

from app.llm.usage import estimate_tokens


class TurnBudgetExceededError(Exception):
    """Raised before or after an LLM call when call cap or token cap is exceeded."""

    def __init__(self, message: str) -> None:
        super().__init__(message)
        self.message = message


def assert_can_call_llm(
    usage: dict[str, Any],
    *,
    max_calls: int,
    token_cap: int,
    next_prompt_text: str = "",
) -> None:
    calls = int(usage.get("llmCalls", 0))
    if calls >= max_calls:
        raise TurnBudgetExceededError(
            f"Reached per-turn LLM call limit ({max_calls})."
        )
    used_tokens = int(usage.get("totalTokens", 0))
    if used_tokens >= token_cap:
        raise TurnBudgetExceededError(
            f"Reached per-turn token cap ({token_cap})."
        )
    projected = used_tokens + estimate_tokens(next_prompt_text)
    if used_tokens > 0 and projected > token_cap:
        raise TurnBudgetExceededError(
            f"Turn token cap ({token_cap}) would be exceeded."
        )


def assert_within_budget_after_call(usage: dict[str, Any], *, token_cap: int) -> None:
    used_tokens = int(usage.get("totalTokens", 0))
    if used_tokens > token_cap:
        raise TurnBudgetExceededError(
            f"Turn exceeded token cap ({used_tokens} > {token_cap})."
        )
