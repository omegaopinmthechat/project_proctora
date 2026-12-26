from __future__ import annotations

import re
from typing import Any

from app.api_client.client import BackendApiClient
from app.api_client.endpoints import QuizDetail, QuizSummary
from app.api_client.errors import (
    AuthExpired,
    BackendUnavailable,
    NotFound,
    ValidationFailed,
)
from app.graph.nodes.create_flow import (
    _apply_edits,
    _apply_settings_patch,
    _build_draft_review_response,
)
from app.rules.quiz_rules import quiz_detail_to_draft
from app.schemas.plan import TurnPlan
from app.schemas.state import AgentState, Pending, QuizDraft
from app.templates import replies

_UUID_RE = re.compile(
    r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$",
    re.IGNORECASE,
)


def _norm_title(title: str) -> str:
    return re.sub(r"\s+", " ", title).strip().lower()


async def resolve_quiz(
    api_client: BackendApiClient,
    bearer_token: str,
    *,
    quiz_ref: str | None,
    known_refs: list[str],
    include_archived: bool = False,
) -> tuple[QuizSummary | None, list[QuizSummary], dict[str, str] | None]:
    """Resolve an examiner quiz reference cleanly across <= 3 pages of 50."""
    all_quizzes: list[QuizSummary] = []
    for page in range(1, 4):
        resp = await api_client.list_quizzes(
            bearer_token,
            page=page,
            page_size=50,
            include_archived=include_archived,
        )
        all_quizzes.extend(resp.data)
        if page >= resp.meta.page_count:
            break

    if not all_quizzes:
        return None, [], None

    if quiz_ref and (_UUID_RE.match(quiz_ref) or quiz_ref in known_refs):
        for q in all_quizzes:
            if q.id == quiz_ref:
                return q, [q], None

    if not quiz_ref or not _norm_title(quiz_ref):
        return None, all_quizzes[:10], None

    needle = _norm_title(quiz_ref)
    exact = [q for q in all_quizzes if _norm_title(q.title) == needle]
    if len(exact) == 1:
        return exact[0], exact, None
    if len(exact) > 1:
        return None, exact[:10], None

    contains = [q for q in all_quizzes if needle in _norm_title(q.title)]
    if len(contains) == 1:
        return contains[0], contains, None
    if len(contains) > 1:
        return None, contains[:10], None

    return None, all_quizzes[:10], None


def _quiz_list_dicts(items: list[QuizSummary]) -> list[dict[str, Any]]:
    return [{"id": q.id, "title": q.title, "status": q.status} for q in items[:10]]


def make_manage_flow_node(
    *,
    api_client: BackendApiClient,
    bearer_token: str,
) -> Any:
    async def manage_flow(state: AgentState) -> dict[str, Any]:
        plan = TurnPlan.model_validate(state.get("plan") or {})
        intent = plan.intent
        turn_id = state.get("turn_id", "turn")
        known_refs = list(state.get("quiz_refs") or [])

        try:
            if intent == "list_quizzes":
                resp = await api_client.list_quizzes(
                    bearer_token,
                    page=1,
                    page_size=10,
                    include_archived=False,
                )
                if not resp.data:
                    return {
                        "phase": "idle",
                        "reply": "You don't have any quizzes yet. Would you like to create one?",
                        "ui": [
                            replies.quick_replies_block([("Create a quiz", "text", "create_quiz")])
                        ],
                    }
                new_refs = list(dict.fromkeys([*known_refs, *(q.id for q in resp.data)]))
                return {
                    "phase": "idle",
                    "quiz_refs": new_refs,
                    "reply": f"Here are your quizzes ({resp.meta.total} total):",
                    "ui": [replies.quiz_list_block(_quiz_list_dicts(resp.data))],
                }

            ref_text = plan.quiz_ref
            draft_state = QuizDraft.model_validate(state.get("draft") or {})
            if not ref_text and state.get("mode") == "edit" and draft_state.quiz_id:
                ref_text = draft_state.quiz_id

            include_archived = intent in ("show_quiz", "delete")
            resolved_summary, candidates, _ = await resolve_quiz(
                api_client,
                bearer_token,
                quiz_ref=ref_text,
                known_refs=known_refs,
                include_archived=include_archived,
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
                if ref_text:
                    # Distinguish unambiguous no-match vs ambiguous multi-match
                    needle = _norm_title(ref_text)
                    any_match = any(needle in _norm_title(q.title) for q in candidates)
                    msg = replies.PICK_QUIZ if any_match else replies.QUIZ_NOT_FOUND
                else:
                    msg = replies.PICK_QUIZ
                return {
                    "phase": f"pick:{intent}",
                    "quiz_refs": new_refs,
                    "reply": msg,
                    "ui": [replies.quiz_list_block(_quiz_list_dicts(candidates))],
                }

            quiz: QuizDetail = await api_client.get_quiz(bearer_token, resolved_summary.id)
            new_refs = list(dict.fromkeys([*known_refs, quiz.id]))

            if intent == "show_quiz":
                draft_view = quiz_detail_to_draft(quiz)
                coding_note = (
                    f"\nAlso has {len(quiz.codingQuestions)} coding question(s) "
                    "(managed in the quiz builder)."
                    if quiz.codingQuestions
                    else ""
                )
                return {
                    "phase": "idle",
                    "quiz_refs": new_refs,
                    "reply": f"{quiz.title} ({quiz.status}, rev {quiz.revision}).{coding_note}",
                    "ui": [
                        replies.quiz_preview_block(draft_view),
                        replies.link_block(
                            "Open in quiz builder",
                            f"/dashboard/quizzes/{quiz.id}/edit",
                        ),
                    ],
                }

            if intent == "edit_quiz":
                edit_draft = quiz_detail_to_draft(quiz)
                edit_draft.coding_preserved = bool(quiz.codingQuestions)
                coding_prefix = ""
                if quiz.codingQuestions or quiz.timingMode == "per_section":
                    coding_prefix = (
                        f"Loaded \"{quiz.title}\" ({len(quiz.codingQuestions)} coding question(s) "
                        "and section timing will be preserved unchanged).\n\n"
                    )
                    if (
                        quiz.timingMode == "per_section"
                        and plan.settings is not None
                        and (
                            plan.settings.timed is not None
                            or plan.settings.duration_seconds is not None
                        )
                    ):
                        return {
                            "phase": "questions",
                            "mode": "edit",
                            "draft": edit_draft.model_dump(),
                            "quiz_refs": new_refs,
                            "reply": (
                                "I can read quizzes with per-section coding timing, "
                                "but I cannot change timing on per-section quizzes."
                            ),
                            "ui": [],
                        }

                if plan.settings is not None:
                    edit_draft, err_msg = _apply_settings_patch(edit_draft, plan.settings)
                    if err_msg:
                        return {
                            "phase": "questions",
                            "mode": "edit",
                            "draft": edit_draft.model_dump(),
                            "quiz_refs": new_refs,
                            "reply": err_msg,
                            "ui": [],
                        }
                if plan.edits:
                    edit_draft, err_msg = _apply_edits(edit_draft, plan.edits)
                    if err_msg:
                        return {
                            "phase": "questions",
                            "mode": "edit",
                            "draft": edit_draft.model_dump(),
                            "quiz_refs": new_refs,
                            "reply": err_msg,
                            "ui": [],
                        }

                if plan.settings is not None or plan.edits:
                    res = _build_draft_review_response(
                        edit_draft,
                        "edit",
                        turn_id,
                        prefix=coding_prefix,
                    )
                    res["quiz_refs"] = new_refs
                    return res

                return {
                    "phase": "questions",
                    "mode": "edit",
                    "draft": edit_draft.model_dump(),
                    "pending": None,
                    "quiz_refs": new_refs,
                    "reply": (
                        f"{coding_prefix}Loaded \"{quiz.title}\" for editing. "
                        "Tell me what settings or MCQ questions you want to change."
                    ),
                    "ui": [
                        replies.quiz_preview_block(edit_draft),
                        replies.link_block(
                            "Open in quiz builder",
                            f"/dashboard/quizzes/{quiz.id}/edit",
                        ),
                    ],
                }

            if intent in ("publish", "unpublish", "archive", "delete"):
                confirm_text_map = {
                    "publish": replies.CONFIRM_PUBLISH.format(title=quiz.title),
                    "unpublish": replies.CONFIRM_UNPUBLISH.format(title=quiz.title),
                    "archive": replies.CONFIRM_ARCHIVE.format(title=quiz.title),
                    "delete": replies.CONFIRM_DELETE.format(title=quiz.title),
                }
                summary_text = confirm_text_map[intent]
                pending = Pending(
                    id=f"{intent}:{quiz.id}:{turn_id}",
                    kind=intent,
                    summary=summary_text,
                    ref={
                        "quiz_id": quiz.id,
                        "title": quiz.title,
                        "revision": quiz.revision,
                    },
                )
                return {
                    "phase": "review",
                    "pending": pending.model_dump(),
                    "quiz_refs": new_refs,
                    "reply": summary_text,
                    "ui": [replies.confirm_block(summary_text, pending.id)],
                }

        except AuthExpired as exc:
            return {"error": {"code": "AUTH_EXPIRED", "message": exc.message}}
        except NotFound:
            return {"reply": replies.QUIZ_NOT_FOUND, "ui": []}
        except ValidationFailed as exc:
            return {
                "reply": replies.BACKEND_ERROR.format(message=exc.message),
                "ui": [],
            }
        except BackendUnavailable as exc:
            return {"error": {"code": "BACKEND_UNAVAILABLE", "message": exc.message}}

        return {"reply": replies.HELP, "ui": replies.greeting_blocks()}

    return manage_flow
