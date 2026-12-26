import os
import sys
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

os.environ.setdefault("AI_SERVICE_SECRET", "dev-ai-service-secret-change-in-production-min32chars")
os.environ.setdefault("NODE_API_URL", "http://localhost:5000")

from app.config import Settings  # noqa: E402
from app.llm.budgets import (  # noqa: E402
    TurnBudgetExceededError,
    assert_can_call_llm,
    assert_within_budget_after_call,
)
from app.llm.client import GeminiLlmClient  # noqa: E402
from app.llm.prompts import (  # noqa: E402
    build_complete_options_messages,
    build_summarize_results_messages,
    build_understand_messages,
)
from app.llm.usage import estimate_tokens, extract_usage_from_message, merge_usage  # noqa: E402
from app.schemas.plan import (  # noqa: E402
    CompleteOptionsOutput,
    SummarizeResultsOutput,
    TurnPlan,
)


def main() -> None:
    settings = Settings(
        AI_SERVICE_SECRET="dev-ai-service-secret-change-in-production-min32chars",
        NODE_API_URL="http://localhost:5000",
        GOOGLE_API_KEY="dummy-local-key-for-schema-check",
    )
    client = GeminiLlmClient(settings)

    # Verify real LangChain init_chat_model + with_structured_output wiring for all 3 schemas
    for schema, budget in [
        (TurnPlan, 1024),
        (CompleteOptionsOutput, 512),
        (SummarizeResultsOutput, 320),
    ]:
        runnable = client._build_runnable(schema, budget)
        assert runnable is not None

    # Measure prompt token sizes (target <= 400 tokens for understand)
    u_msgs = build_understand_messages(
        phase="settings",
        mode="create",
        question_count=0,
        missing_summary="title, timing",
        recent_messages=[{"role": "assistant", "content": "What should the quiz be called?"}],
        user_message="Call it OS Quiz and make it 30 minutes timed.",
    )
    u_text = "\n".join(text for _, text in u_msgs)
    u_tokens = estimate_tokens(u_text)
    assert u_tokens <= 400, f"understand prompt too large: {u_tokens} tokens"

    c_msgs = build_complete_options_messages(
        [{"q": 1, "need": 3, "prompt": "Capital of France?", "correct": ["Paris"], "wrong": []}]
    )
    c_tokens = estimate_tokens("\n".join(text for _, text in c_msgs))

    s_msgs = build_summarize_results_messages(
        '{"attemptCount":10,"submittedCount":9,"averageScore":7.5}'
    )
    s_tokens = estimate_tokens("\n".join(text for _, text in s_msgs))

    # Verify usage extraction & budget caps
    fake_ai_msg = SimpleNamespace(
        usage_metadata={
            "input_tokens": 180,
            "output_tokens": 60,
            "total_tokens": 340,
            "output_token_details": {"reasoning": 100},
        }
    )
    delta = extract_usage_from_message(fake_ai_msg)
    assert delta["inputTokens"] == 180
    assert delta["outputTokens"] == 60
    assert delta["thinkingTokens"] == 100
    assert delta["totalTokens"] == 340

    merged = merge_usage({}, {**delta, "llmCalls": 1})
    assert merged["llmCalls"] == 1

    try:
        assert_can_call_llm({"llmCalls": 3, "totalTokens": 100}, max_calls=3, token_cap=5000)
        raise AssertionError("Expected TurnBudgetExceededError for max_calls")
    except TurnBudgetExceededError:
        pass

    try:
        assert_within_budget_after_call({"totalTokens": 4001}, token_cap=4000)
        raise AssertionError("Expected TurnBudgetExceededError for token_cap")
    except TurnBudgetExceededError:
        pass

    print(
        f"AQ7_CHECKS_OK understand_est={u_tokens} "
        f"complete_est={c_tokens} summarize_est={s_tokens}"
    )


if __name__ == "__main__":
    main()
