from __future__ import annotations

import json
import re
from typing import Any

from app.api_client.client import BackendApiClient
from app.api_client.endpoints import CreatorAttemptSummary, QuizStatsData
from app.api_client.errors import (
    AuthExpired,
    BackendUnavailable,
    NotFound,
    ValidationFailed,
)
from app.graph.nodes.manage_flow import resolve_quiz
from app.llm.budgets import TurnBudgetExceededError
from app.llm.client import GeminiLlmClient, ModelCallError, ModelRateLimitedError
from app.schemas.plan import TurnPlan
from app.schemas.state import AgentState, QuizDraft
from app.templates import replies

_NUM_RE = re.compile(r"\d+(?:\.\d+)?")


def _add_number_variants(allowed: set[str], value: float | int) -> None:
    if isinstance(value, bool):
        return
    allowed.add(str(value))
    if isinstance(value, float):
        allowed.add(str(int(round(value))))
        allowed.add(f"{value:.1f}")
        allowed.add(f"{value:.2f}")
        allowed.add(f"{round(value, 1):g}")
        allowed.add(f"{round(value, 2):g}")


def _build_anonymous_facts(
    quiz_title: str,
    stats: QuizStatsData,
) -> tuple[dict[str, Any], set[str]]:
    allowed_numbers: set[str] = set()
    _add_number_variants(allowed_numbers, stats.attemptCount)
    _add_number_variants(allowed_numbers, stats.submittedCount)
    if stats.versionNumber is not None:
        _add_number_variants(allowed_numbers, stats.versionNumber)
    if stats.averageScore is not None:
        _add_number_variants(allowed_numbers, stats.averageScore)

    per_q_facts: list[dict[str, Any]] = []
    for idx, pq in enumerate(stats.perQuestion, start=1):
        pct = round(pq.correctRate * 100.0, 1)
        _add_number_variants(allowed_numbers, idx)
        _add_number_variants(allowed_numbers, pq.answeredCount)
        _add_number_variants(allowed_numbers, pq.correctCount)
        _add_number_variants(allowed_numbers, pct)
        per_q_facts.append(
            {
                "q": idx,
                "prompt": pq.prompt[:80],
                "answered": pq.answeredCount,
                "correct": pq.correctCount,
                "correctPct": pct,
            }
        )

    by_rate = sorted(per_q_facts, key=lambda item: float(item["correctPct"]))
    hardest_three = by_rate[:3]
    easiest_three = list(reversed(by_rate[-3:])) if by_rate else []

    facts = {
        "quizTitle": quiz_title,
        "version": stats.versionNumber,
        "attemptCount": stats.attemptCount,
        "submittedCount": stats.submittedCount,
        "averageScore": stats.averageScore,
        "questionCount": len(per_q_facts),
        "hardest": hardest_three,
        "easiest": easiest_three,
    }
    _add_number_variants(allowed_numbers, len(per_q_facts))
    return facts, allowed_numbers


def _all_numbers_grounded(text: str, allowed_numbers: set[str]) -> bool:
    for match in _NUM_RE.findall(text):
        normalized = match.rstrip(".")
        if normalized not in allowed_numbers:
            try:
                as_float = float(normalized)
                if str(int(as_float)) in allowed_numbers and as_float.is_integer():
                    continue
            except ValueError:
                pass
            return False
    return True


def _format_canned_table(facts: dict[str, Any], stats: QuizStatsData) -> str:
    avg_str = f"{stats.averageScore:.2f}" if stats.averageScore is not None else "N/A"
    lines = [
        f"Results for \"{facts['quizTitle']}\" (v{stats.versionNumber or 1}):",
        (
            f"- Attempts: {stats.attemptCount} | Submitted: {stats.submittedCount} "
            f"| Avg score: {avg_str}"
        ),
    ]
    if stats.perQuestion:
        lines.append("")
        lines.append("Per-question accuracy:")
        for idx, pq in enumerate(stats.perQuestion, start=1):
            pct = pq.correctRate * 100.0
            lines.append(
                f"Q{idx}. {pq.prompt[:60]} — {pq.correctCount}/{stats.submittedCount} "
                f"correct ({pct:.1f}%)"
            )
    if facts["hardest"] and len(stats.perQuestion) >= 3:
        hard_labels = ", ".join(f"Q{h['q']} ({h['correctPct']}%)" for h in facts["hardest"])
        easy_labels = ", ".join(f"Q{e['q']} ({e['correctPct']}%)" for e in facts["easiest"])
        lines.append(f"\nHardest: {hard_labels}")
        lines.append(f"Easiest: {easy_labels}")
    return "\n".join(lines)


def _format_student_attempts_table(
    quiz_title: str,
    student_ref: str,
    attempts: list[CreatorAttemptSummary],
) -> str:
    needle = student_ref.strip().lower()
    matched = [
        a
        for a in attempts
        if needle in (a.user.email or "").lower()
        or needle in (a.user.username or "").lower()
    ]
    if not matched:
        return f'No attempts found matching "{student_ref}" on "{quiz_title}".'

    lines = [f'Attempts matching "{student_ref}" on "{quiz_title}":']
    for a in matched[:15]:
        who = a.user.username or a.user.email
        score_txt = (
            f"{a.score}/{a.maxScore}"
            if a.score is not None and a.maxScore is not None
            else "in progress"
        )
        lines.append(
            f"- {who} ({a.user.email}) — Attempt #{a.attemptNumber}: "
            f"{a.status}, score {score_txt}, violations {a.violationCount}"
        )
    return "\n".join(lines)


def make_results_flow_node(
    *,
    api_client: BackendApiClient,
    llm_client: GeminiLlmClient,
    bearer_token: str,
    max_calls: int,
    token_cap: int,
) -> Any:
    async def results_flow(state: AgentState) -> dict[str, Any]:
        plan = TurnPlan.model_validate(state.get("plan") or {})
        known_refs = list(state.get("quiz_refs") or [])
        usage = dict(state.get("usage") or {})

        ref_text = plan.quiz_ref
        draft_state = QuizDraft.model_validate(state.get("draft") or {})
        if not ref_text and state.get("mode") == "edit" and draft_state.quiz_id:
            ref_text = draft_state.quiz_id

        try:
            resolved_summary, candidates, _ = await resolve_quiz(
                api_client,
                bearer_token,
                quiz_ref=ref_text,
                known_refs=known_refs,
                include_archived=True,
            )
            if resolved_summary is None:
                if not candidates:
                    return {
                        "reply": "You don't have any quizzes yet.",
                        "ui": [
                            replies.quick_replies_block([("Create a quiz", "text", "create_quiz")])
                        ],
                    }
                new_refs = list(dict.fromkeys([*known_refs, *(q.id for q in candidates)]))
                return {
                    "phase": "pick:results",
                    "quiz_refs": new_refs,
                    "reply": replies.PICK_QUIZ if ref_text else replies.PICK_QUIZ,
                    "ui": [
                        replies.quiz_list_block(
                            [
                                {"id": q.id, "title": q.title, "status": q.status}
                                for q in candidates
                            ]
                        )
                    ],
                }

            quiz_id = resolved_summary.id
            quiz_title = resolved_summary.title
            new_refs = list(dict.fromkeys([*known_refs, quiz_id]))
            result_link = replies.link_block(
                "View full results",
                f"/dashboard/quizzes/{quiz_id}/results",
            )

            # Individual student queries bypass the LLM completely (section 5.8).
            if plan.student_ref and plan.student_ref.strip():
                all_attempts: list[CreatorAttemptSummary] = []
                for page in range(1, 4):
                    att_resp = await api_client.list_attempts(
                        bearer_token,
                        quiz_id,
                        page=page,
                        page_size=50,
                    )
                    all_attempts.extend(att_resp.data)
                    if page >= att_resp.meta.page_count:
                        break
                reply_text = _format_student_attempts_table(
                    quiz_title,
                    plan.student_ref,
                    all_attempts,
                )
                return {
                    "phase": "idle",
                    "quiz_refs": new_refs,
                    "reply": reply_text,
                    "ui": [result_link],
                }

            stats = await api_client.get_stats(bearer_token, quiz_id)
            facts, allowed_numbers = _build_anonymous_facts(quiz_title, stats)
            canned_table = _format_canned_table(facts, stats)

            if not plan.summarize or stats.submittedCount == 0:
                return {
                    "phase": "idle",
                    "quiz_refs": new_refs,
                    "reply": canned_table,
                    "ui": [result_link],
                }

            try:
                summary_out, usage = await llm_client.summarize_results(
                    facts_json=json.dumps(facts, separators=(",", ":")),
                    usage=usage,
                    max_calls=max_calls,
                    token_cap=token_cap,
                )
            except ModelRateLimitedError as exc:
                return {
                    "usage": usage,
                    "error": {"code": "MODEL_RATE_LIMITED", "message": str(exc)},
                }
            except ModelCallError as exc:
                return {"usage": usage, "error": {"code": "MODEL_ERROR", "message": str(exc)}}
            except TurnBudgetExceededError as exc:
                return {"usage": usage, "error": {"code": "TURN_TOKEN_CAP", "message": exc.message}}

            llm_text = summary_out.text.strip()
            if not llm_text or not _all_numbers_grounded(llm_text, allowed_numbers):
                llm_text = canned_table

            return {
                "phase": "idle",
                "quiz_refs": new_refs,
                "usage": usage,
                "reply": llm_text,
                "ui": [result_link],
            }

        except AuthExpired as exc:
            return {"error": {"code": "AUTH_EXPIRED", "message": exc.message}}
        except NotFound:
            return {"reply": replies.QUIZ_NOT_FOUND, "ui": []}
        except ValidationFailed as exc:
            return {"reply": replies.BACKEND_ERROR.format(message=exc.message), "ui": []}
        except BackendUnavailable as exc:
            return {"error": {"code": "BACKEND_UNAVAILABLE", "message": exc.message}}

    return results_flow
