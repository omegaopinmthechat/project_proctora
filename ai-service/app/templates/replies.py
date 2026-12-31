from __future__ import annotations

from typing import Any

from app.schemas.state import QuizDraft

GREETING = "Hi! I can help you create and manage quizzes on Proctora."
HELP = (
    "I can create a quiz from your questions (I write the missing answer options), "
    "edit your quizzes, publish or archive them, and summarise results. "
    "Tell me what you'd like to do."
)
OFF_TOPIC = "I can only help with building and managing quizzes on Proctora."
ASK_TITLE = "What should the quiz be called?"
ASK_TIMING = "Should the quiz be timed? If yes, how long?"
OFFER_EXTRAS = "Anything else to set? Pick an option, or send your questions."
ASK_QUESTIONS = (
    "Send your questions. For each one include the question, the correct option(s), "
    "and any wrong options you want to write. If you give fewer than you want, "
    "tell me the total number of options and I'll write the rest."
)
ASK_TOTALS = "For these questions, how many options in total (2–12)? {list}"
ASK_CORRECT = "Which option is correct for: {list}"
ASK_MULTI = (
    "Question {n} has more than one correct option. "
    "Should students select all correct options (multi-choice)?"
)
PREVIEW_INTRO = "Here's your quiz. Options I wrote are highlighted — please check them."
CONFIRM_SAVE = "Save this as a draft?"
SAVED = "Saved as a draft: {title}."
CONFIRM_PUBLISH = 'Publish "{title}"? Students will be able to take it.'
PUBLISHED = "Published: {title}."
CONFIRM_UNPUBLISH = 'Unpublish "{title}"? Students will no longer see it.'
UNPUBLISHED = "Unpublished: {title}."
CONFIRM_ARCHIVE = 'Archive "{title}"?'
ARCHIVED = "Archived: {title}."
CONFIRM_DELETE = 'Delete "{title}"? This can\'t be undone from here.'
DELETED = "Deleted: {title}."
CONFIRM_APPLY = 'Save changes to "{title}"?'
APPLIED = "Updated: {title}."
CONFIRM_DISCARD = "Discard the current unsaved draft and start a new quiz?"
QUIZ_NOT_FOUND = "I couldn't find that quiz. Here are your quizzes."
PICK_QUIZ = "Which quiz do you mean?"
NEED_YES_NO = "There's nothing waiting for confirmation. What would you like to do?"
CANT_WRITE_QUESTIONS = (
    "I can't write questions yet. Send me your questions and I'll complete the options."
)
TOO_LONG = "That message is too long. Please send fewer questions at a time."
BACKEND_ERROR = "Something went wrong saving that: {message}. Nothing else was changed."
PARTIAL = "Some changes were applied and some weren't: {summary}."
CANCELLED = "Cancelled. What would you like to do next?"


def quick_replies_block(options: list[tuple[str, str, str | None]]) -> dict[str, Any]:
    return {
        "type": "quick_replies",
        "options": [
            {
                "label": label,
                "action": {
                    "kind": kind,
                    **({"value": value} if value is not None else {}),
                },
            }
            for label, kind, value in options
        ],
    }


def confirm_block(summary: str, pending_id: str) -> dict[str, Any]:
    return {
        "type": "confirm",
        "summary": summary,
        "confirm": {"kind": "confirm", "value": pending_id},
        "cancel": {"kind": "cancel", "value": pending_id},
    }


def link_block(label: str, path: str) -> dict[str, Any]:
    safe_path = path if path.startswith("/") else f"/{path}"
    return {
        "type": "link",
        "label": label,
        "path": safe_path,
    }


def quiz_share_block(quiz_id: str, title: str, share_slug: str) -> dict[str, Any]:
    safe_slug = share_slug.lstrip("/")
    return {
        "type": "quiz_share",
        "quizId": quiz_id,
        "title": title,
        "sharePath": f"/q/{safe_slug}",
    }


def quiz_list_block(items: list[dict[str, Any]]) -> dict[str, Any]:
    return {
        "type": "quiz_list",
        "items": [
            {
                "id": item["id"],
                "title": item["title"],
                "status": item["status"],
                "action": {"kind": "select", "value": item["id"]},
            }
            for item in items[:10]
        ],
    }


def quiz_preview_block(draft: QuizDraft) -> dict[str, Any]:
    summary_parts: list[str] = []
    if draft.timed is True and draft.duration_seconds:
        mins = draft.duration_seconds // 60
        rem = draft.duration_seconds % 60
        duration_label = f"{mins} min" if rem == 0 else f"{mins}m {rem}s"
        summary_parts.append(f"Timed ({duration_label})")
    elif draft.timed is False:
        summary_parts.append("Untimed")
    summary_parts.append(f"{len(draft.questions)} question(s)")
    if draft.difficulty:
        summary_parts.append(f"Difficulty: {draft.difficulty}")
    if draft.proctoring.get("proctoringEnabled"):
        mv = draft.proctoring.get("maxViolations", 3)
        summary_parts.append(f"Proctored (max {mv} violations)")

    preview_questions: list[dict[str, Any]] = []
    for idx, q in enumerate(draft.questions, start=1):
        correct_set = set(q.correct)
        preview_questions.append(
            {
                "n": idx,
                "prompt": q.prompt,
                "kind": "multi" if q.type == "multi_choice" else "single",
                "options": [
                    {
                        "text": opt.text,
                        "correct": opt_idx in correct_set,
                        "ai": opt.ai,
                    }
                    for opt_idx, opt in enumerate(q.options)
                ],
                **({"points": q.points} if q.points is not None else {}),
            }
        )

    return {
        "type": "quiz_preview",
        "title": draft.title or "Untitled Quiz",
        "summary": summary_parts,
        "questions": preview_questions,
    }


def greeting_blocks() -> list[dict[str, Any]]:
    return [
        quick_replies_block(
            [
                ("Create a quiz", "text", "create_quiz"),
                ("My quizzes", "text", "list_quizzes"),
            ]
        )
    ]
