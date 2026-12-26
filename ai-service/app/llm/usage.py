from __future__ import annotations

from typing import Any

from app.schemas.api import UsageMetrics


def estimate_tokens(text: str) -> int:
    """Estimate token count locally without making API calls (chars // 4)."""
    if not text:
        return 0
    return max(1, (len(text) + 3) // 4)


def extract_usage_from_message(raw_message: Any) -> dict[str, int]:
    """Extract input, output, thinking, and total token counts from an AIMessage."""
    meta = getattr(raw_message, "usage_metadata", None)
    if not isinstance(meta, dict):
        response_meta = getattr(raw_message, "response_metadata", None)
        if isinstance(response_meta, dict):
            meta = response_meta.get("usage_metadata")
    if not isinstance(meta, dict):
        return {
            "inputTokens": 0,
            "outputTokens": 0,
            "thinkingTokens": 0,
            "totalTokens": 0,
        }

    input_tokens = int(meta.get("input_tokens") or meta.get("prompt_token_count") or 0)
    output_tokens = int(meta.get("output_tokens") or meta.get("candidates_token_count") or 0)

    output_details = meta.get("output_token_details")
    thinking_tokens = 0
    if isinstance(output_details, dict):
        thinking_tokens = int(
            output_details.get("reasoning")
            or output_details.get("thinking")
            or 0
        )
    if thinking_tokens == 0 and "thoughts_token_count" in meta:
        thinking_tokens = int(meta.get("thoughts_token_count") or 0)

    total_tokens = int(
        meta.get("total_tokens")
        or meta.get("total_token_count")
        or (input_tokens + output_tokens + thinking_tokens)
    )
    return {
        "inputTokens": input_tokens,
        "outputTokens": output_tokens,
        "thinkingTokens": thinking_tokens,
        "totalTokens": total_tokens,
    }


def merge_usage(current: dict[str, Any] | UsageMetrics, delta: dict[str, int]) -> dict[str, int]:
    base = current.model_dump() if isinstance(current, UsageMetrics) else dict(current)
    return {
        "inputTokens": int(base.get("inputTokens", 0)) + delta.get("inputTokens", 0),
        "outputTokens": int(base.get("outputTokens", 0)) + delta.get("outputTokens", 0),
        "thinkingTokens": int(base.get("thinkingTokens", 0)) + delta.get("thinkingTokens", 0),
        "totalTokens": int(base.get("totalTokens", 0)) + delta.get("totalTokens", 0),
        "llmCalls": int(base.get("llmCalls", 0)) + delta.get("llmCalls", 1),
    }
