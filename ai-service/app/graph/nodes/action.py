from __future__ import annotations

from typing import Any

from app.api_client.client import BackendApiClient
from app.api_client.endpoints import QuizDetail
from app.api_client.errors import (
    ApiClientError,
    AuthExpired,
    BackendUnavailable,
    Conflict,
    NotFound,
    ValidationFailed,
)
from app.graph.nodes.guard import is_bare_no, is_bare_yes
from app.rules.quiz_rules import (
    compute_quiz_diff,
    quiz_detail_to_draft,
    to_create_body,
    validate_quiz_draft,
)
from app.schemas.state import AgentState, Pending, QuizDraft
from app.templates import replies


def make_handle_action_node(
    *,
    api_client: BackendApiClient | None = None,
    bearer_token: str = "",
) -> Any:
    async def handle_action(state: AgentState) -> dict[str, Any]:
        action = state.get("action")
        pending_raw = state.get("pending")
        pending = Pending.model_validate(pending_raw) if pending_raw else None
        msg = state.get("user_message")
        pending_qs = list(state.get("pending_questions") or [])

        if action is None:
            if pending is None:
                if pending_qs and (is_bare_yes(msg) or is_bare_no(msg)):
                    return {
                        "plan": {
                            "intent": "give_questions",
                            "multi_confirm": is_bare_yes(msg),
                        }
                    }
                return {"reply": replies.NEED_YES_NO, "ui": replies.greeting_blocks()}
            if is_bare_no(msg):
                return {"pending": None, "reply": replies.CANCELLED, "ui": []}
            if is_bare_yes(msg):
                return await _execute_pending(
                    state,
                    pending,
                    api_client=api_client,
                    bearer_token=bearer_token,
                )
            return {"reply": replies.NEED_YES_NO, "ui": []}

        kind = action.get("kind")
        value = action.get("value")

        if kind == "cancel":
            return {"pending": None, "reply": replies.CANCELLED, "ui": []}

        if kind == "confirm":
            if pending is None or (value is not None and value != pending.id):
                return {"pending": None, "reply": replies.NEED_YES_NO, "ui": []}
            return await _execute_pending(
                state,
                pending,
                api_client=api_client,
                bearer_token=bearer_token,
            )

        if kind == "text":
            if value == "create_quiz":
                return {"pending": None, "plan": {"intent": "create_quiz"}}
            if value == "list_quizzes":
                return {"pending": None, "plan": {"intent": "list_quizzes"}}
            if value == "untimed":
                return {
                    "pending": None,
                    "plan": {"intent": "give_settings", "settings": {"timed": False}},
                }
            if value == "extras_info":
                return {
                    "pending": None,
                    "reply": (
                        "You can tell me a description, topic, difficulty (easy/medium/hard), "
                        "attempt limit, shuffle preference, or result display — or send questions."
                    ),
                    "ui": [],
                }
            if value == "extras_proctor":
                return {
                    "pending": None,
                    "reply": (
                        "Tell me if you want proctoring on, max violations (1-10), "
                        "multi-screen/VM check, new-tab requirement, or console lockdown — "
                        "or send questions."
                    ),
                    "ui": [],
                }
            if isinstance(value, str) and value.startswith("publish:"):
                qid = value.split(":", 1)[1]
                return {
                    "pending": None,
                    "plan": {"intent": "publish", "quiz_ref": qid},
                    "quiz_refs": list(dict.fromkeys([*(state.get("quiz_refs") or []), qid])),
                }
            if value == "save_draft":
                pending_obj = Pending(
                    id=f"save:{state.get('turn_id', '')}",
                    kind="save_draft",
                    summary=replies.CONFIRM_SAVE,
                )
                return {
                    "pending": pending_obj.model_dump(),
                    "reply": replies.CONFIRM_SAVE,
                    "ui": [replies.confirm_block(pending_obj.summary, pending_obj.id)],
                }
            return {"pending": None, "reply": replies.HELP, "ui": replies.greeting_blocks()}

        if kind == "select":
            quiz_refs = set(state.get("quiz_refs") or [])
            if not isinstance(value, str) or value not in quiz_refs:
                return {"reply": replies.QUIZ_NOT_FOUND, "ui": []}
            phase = str(state.get("phase", ""))
            intent_hint = phase.split(":", 1)[1] if phase.startswith("pick:") else "show_quiz"
            return {"pending": None, "plan": {"intent": intent_hint, "quiz_ref": value}}

        return {"pending": None, "reply": replies.NEED_YES_NO, "ui": []}

    return handle_action


async def _apply_edit_diff(
    api_client: BackendApiClient,
    bearer_token: str,
    draft: QuizDraft,
) -> tuple[QuizDetail | None, list[str], str | None]:
    """Execute diff-based quiz edits (section 5.6); re-reads once on initial 409."""
    assert draft.quiz_id is not None

    for attempt in range(2):
        server_quiz = await api_client.get_quiz(bearer_token, draft.quiz_id)
        diff = compute_quiz_diff(draft, server_quiz)
        if diff.is_empty():
            return server_quiz, [], None

        rev = server_quiz.revision
        latest = server_quiz
        applied: list[str] = []

        try:
            if diff.quiz_patch:
                latest = await api_client.patch_quiz(
                    bearer_token,
                    draft.quiz_id,
                    rev,
                    diff.quiz_patch,
                )
                rev = latest.revision
                applied.append("quiz settings")

            for qid in diff.delete_question_ids:
                latest = await api_client.delete_question(bearer_token, draft.quiz_id, qid, rev)
                rev = latest.revision
            if diff.delete_question_ids:
                applied.append(f"deleted {len(diff.delete_question_ids)} question(s)")

            for qid, q_patch in diff.patch_questions:
                latest = await api_client.patch_question(
                    bearer_token,
                    draft.quiz_id,
                    qid,
                    rev,
                    q_patch,
                )
                rev = latest.revision
            if diff.patch_questions:
                applied.append(f"updated {len(diff.patch_questions)} question(s)")

            added_ids: list[str] = []
            if diff.add_questions:
                before_ids = {q.id for q in latest.questions}
                latest = await api_client.add_questions(
                    bearer_token,
                    draft.quiz_id,
                    rev,
                    diff.add_questions,
                )
                rev = latest.revision
                added_ids = [
                    q.id
                    for q in sorted(latest.questions, key=lambda item: item.position)
                    if q.id not in before_ids
                ]
                applied.append(f"added {len(diff.add_questions)} question(s)")

            if diff.needs_reorder:
                final_order: list[str] = []
                for slot in diff.desired_slots:
                    if isinstance(slot, str):
                        final_order.append(slot)
                    elif isinstance(slot, int) and 0 <= slot < len(added_ids):
                        final_order.append(added_ids[slot])
                if len(final_order) == len(latest.questions):
                    latest = await api_client.reorder_questions(
                        bearer_token,
                        draft.quiz_id,
                        rev,
                        final_order,
                    )
                    rev = latest.revision
                    applied.append("question order")

            return latest, applied, None

        except Conflict as exc:
            if attempt == 0 and not applied:
                continue
            refreshed = await api_client.get_quiz(bearer_token, draft.quiz_id)
            return refreshed, applied, exc.message
        except ValidationFailed as exc:
            if applied:
                refreshed = await api_client.get_quiz(bearer_token, draft.quiz_id)
                return refreshed, applied, exc.message
            raise

    return None, [], "Revision conflict persisted after retry."


async def _execute_pending(
    state: AgentState,
    pending: Pending,
    *,
    api_client: BackendApiClient | None,
    bearer_token: str,
) -> dict[str, Any]:
    if pending.kind == "discard_draft":
        fresh = QuizDraft().model_dump()
        return {
            "phase": "settings",
            "mode": "create",
            "draft": fresh,
            "pending": None,
            "pending_questions": [],
            "reply": replies.ASK_TITLE,
            "ui": [],
        }

    if api_client is None or not bearer_token:
        return {"error": {"code": "AUTH_EXPIRED", "message": "Missing authorization token"}}

    try:
        if pending.kind == "save_draft":
            draft = QuizDraft.model_validate(state.get("draft") or {})
            errs = validate_quiz_draft(draft)
            if errs:
                return {"pending": None, "reply": "\n".join(f"- {e}" for e in errs), "ui": []}
            created = await api_client.create_quiz(
                bearer_token,
                to_create_body(draft),
                conversation_id=state.get("conversation_id", ""),
                turn_id=state.get("turn_id", ""),
            )
            draft.quiz_id = created.id
            draft.revision = created.revision
            for idx, sq in enumerate(sorted(created.questions, key=lambda q: q.position)):
                if idx < len(draft.questions):
                    draft.questions[idx].server_id = sq.id
            quiz_refs = list(dict.fromkeys([*(state.get("quiz_refs") or []), created.id]))
            return {
                "phase": "saved",
                "mode": "edit",
                "draft": draft.model_dump(),
                "pending": None,
                "quiz_refs": quiz_refs,
                "reply": replies.SAVED.format(title=created.title),
                "ui": [
                    replies.link_block(
                        "Open in quiz builder",
                        f"/dashboard/quizzes/{created.id}/edit",
                    ),
                    replies.quick_replies_block(
                        [
                            ("Publish quiz", "text", f"publish:{created.id}"),
                            ("Create another quiz", "text", "create_quiz"),
                        ]
                    ),
                ],
            }

        if pending.kind == "apply_changes":
            draft = QuizDraft.model_validate(state.get("draft") or {})
            if not draft.quiz_id:
                return {"pending": None, "reply": replies.QUIZ_NOT_FOUND, "ui": []}
            errs = validate_quiz_draft(draft)
            if errs:
                return {"pending": None, "reply": "\n".join(f"- {e}" for e in errs), "ui": []}

            latest, applied, partial_err = await _apply_edit_diff(api_client, bearer_token, draft)
            if latest is None:
                return {
                    "pending": None,
                    "reply": replies.BACKEND_ERROR.format(message=partial_err or "Conflict"),
                    "ui": [],
                }
            reloaded = quiz_detail_to_draft(latest)
            reloaded.coding_preserved = bool(latest.codingQuestions)
            if partial_err:
                summary = (
                    f"applied [{', '.join(applied)}], failed on: {partial_err}"
                    if applied
                    else partial_err
                )
                return {
                    "phase": "questions",
                    "mode": "edit",
                    "draft": reloaded.model_dump(),
                    "pending": None,
                    "reply": replies.PARTIAL.format(summary=summary),
                    "ui": [
                        replies.link_block(
                            "Open in quiz builder",
                            f"/dashboard/quizzes/{latest.id}/edit",
                        )
                    ],
                }
            return {
                "phase": "saved",
                "mode": "edit",
                "draft": reloaded.model_dump(),
                "pending": None,
                "reply": (
                    replies.APPLIED.format(title=latest.title)
                    if applied
                    else f'No changes were needed for "{latest.title}".'
                ),
                "ui": [
                    replies.link_block(
                        "Open in quiz builder",
                        f"/dashboard/quizzes/{latest.id}/edit",
                    )
                ],
            }

        quiz_id = str(pending.ref.get("quiz_id", ""))
        title = str(pending.ref.get("title", "Quiz"))
        rev = int(pending.ref.get("revision", 1))

        for attempt in range(2):
            try:
                if pending.kind == "publish":
                    res_q = await api_client.publish_quiz(
                        bearer_token,
                        quiz_id,
                        rev,
                        conversation_id=state.get("conversation_id", ""),
                        turn_id=state.get("turn_id", ""),
                    )
                    ui_blocks: list[dict[str, Any]] = []
                    if res_q.shareSlug:
                        ui_blocks.append(
                            replies.quiz_share_block(res_q.id, res_q.title, res_q.shareSlug)
                        )
                    ui_blocks.append(
                        replies.link_block(
                            "Open in quiz builder",
                            f"/dashboard/quizzes/{res_q.id}/edit",
                        )
                    )
                    return {
                        "phase": "saved",
                        "pending": None,
                        "reply": replies.PUBLISHED.format(title=res_q.title),
                        "ui": ui_blocks,
                    }

                if pending.kind == "unpublish":
                    res_q = await api_client.unpublish_quiz(bearer_token, quiz_id, rev)
                    return {
                        "phase": "saved",
                        "pending": None,
                        "reply": replies.UNPUBLISHED.format(title=res_q.title),
                        "ui": [],
                    }

                if pending.kind == "archive":
                    res_q = await api_client.archive_quiz(bearer_token, quiz_id, rev)
                    return {
                        "phase": "idle",
                        "pending": None,
                        "reply": replies.ARCHIVED.format(title=res_q.title),
                        "ui": [],
                    }

                if pending.kind == "delete":
                    await api_client.delete_quiz(bearer_token, quiz_id, rev)
                    draft_cur = QuizDraft.model_validate(state.get("draft") or {})
                    matches_deleted = draft_cur.quiz_id == quiz_id
                    new_draft = (
                        QuizDraft().model_dump() if matches_deleted else draft_cur.model_dump()
                    )
                    new_mode = "none" if matches_deleted else state.get("mode", "none")
                    return {
                        "phase": "idle",
                        "mode": new_mode,
                        "draft": new_draft,
                        "pending": None,
                        "reply": replies.DELETED.format(title=title),
                        "ui": [],
                    }
            except Conflict:
                if attempt == 0:
                    fresh_q = await api_client.get_quiz(bearer_token, quiz_id)
                    rev = fresh_q.revision
                    title = fresh_q.title
                    continue
                raise

    except AuthExpired as exc:
        return {"error": {"code": "AUTH_EXPIRED", "message": exc.message}}
    except NotFound:
        return {"pending": None, "reply": replies.QUIZ_NOT_FOUND, "ui": []}
    except (ValidationFailed, Conflict) as exc:
        return {
            "pending": None,
            "reply": replies.BACKEND_ERROR.format(message=exc.message),
            "ui": [],
        }
    except BackendUnavailable as exc:
        return {"error": {"code": "BACKEND_UNAVAILABLE", "message": exc.message}}
    except ApiClientError as exc:
        return {
            "pending": None,
            "reply": replies.BACKEND_ERROR.format(message=exc.message),
            "ui": [],
        }

    return {"pending": None, "reply": replies.HELP, "ui": []}
