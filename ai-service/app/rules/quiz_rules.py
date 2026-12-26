from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Any

from app.schemas.state import OptionDraft, QuestionDraft, QuizDraft

if TYPE_CHECKING:
    from app.api_client.endpoints import QuizDetail

# Mirrored verbatim from backend/src/modules/quiz/quiz.constants.ts
OPTIONS_MIN = 2
OPTIONS_MAX = 12
MULTI_MIN_OPTIONS = 3
SINGLE_CORRECT_COUNT = 1
DURATION_MIN_SECONDS = 60
DURATION_MAX_SECONDS = 28800

# Mirrored verbatim from backend/src/modules/attempts/proctor.constants.ts
MAX_VIOLATIONS_MIN = 1
MAX_VIOLATIONS_MAX = 10
DEFAULT_MAX_VIOLATIONS = 3

# Agent limits (AI_QUIZ_AGENT_SPEC.md section 5.4 & 6.3)
AI_MAX_DRAFT_QUESTIONS = 30
OPTION_MAX_CHARS = 300

PROCTOR_TOGGLE_KEYS = (
    "checkMultiScreen",
    "checkVirtualMachine",
    "requireNewTab",
    "consoleLockdown",
)
VALID_DIFFICULTIES = ("easy", "medium", "hard")
VALID_RESULT_DISPLAYS = ("score_and_answers", "score_only")

_FORBIDDEN_AI_OPTION_PATTERNS = (
    "all of the above",
    "none of the above",
    "both a and b",
    "both b and c",
    "both a & b",
    "all the above",
    "none the above",
)


def normalize_whitespace(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


def validate_option_text_unique(texts: list[str]) -> bool:
    normalized = [normalize_whitespace(t).lower() for t in texts]
    return all(bool(t) for t in normalized) and len(set(normalized)) == len(normalized)


def is_forbidden_ai_option(text: str) -> bool:
    norm = normalize_whitespace(text).lower().rstrip(".")
    return norm in _FORBIDDEN_AI_OPTION_PATTERNS


def validate_question(question: QuestionDraft, index: int) -> list[str]:
    errors: list[str] = []
    q_num = index + 1
    prompt = normalize_whitespace(question.prompt)
    if not prompt:
        errors.append(f"Question {q_num}: prompt cannot be empty.")

    opt_count = len(question.options)
    if opt_count < OPTIONS_MIN or opt_count > OPTIONS_MAX:
        errors.append(
            f"Question {q_num}: must have between {OPTIONS_MIN} and {OPTIONS_MAX} options "
            f"(got {opt_count})."
        )
        return errors

    texts = [normalize_whitespace(opt.text) for opt in question.options]
    if any(not t for t in texts):
        errors.append(f"Question {q_num}: option text cannot be empty.")
    if any(len(t) > OPTION_MAX_CHARS for t in texts):
        errors.append(
            f"Question {q_num}: option text cannot exceed {OPTION_MAX_CHARS} characters."
        )
    if not validate_option_text_unique(texts):
        errors.append(f"Question {q_num}: all option texts must be unique.")

    if question.type is None:
        errors.append(f"Question {q_num}: question type (single or multi-choice) is not set.")
        return errors

    valid_correct = sorted({idx for idx in question.correct if 0 <= idx < opt_count})
    if len(valid_correct) != len(question.correct):
        errors.append(f"Question {q_num}: correct option index out of range.")
        return errors

    if question.type == "single_choice":
        if len(valid_correct) != SINGLE_CORRECT_COUNT:
            errors.append(
                f"Question {q_num}: single-choice questions must have exactly 1 correct option."
            )
    elif question.type == "multi_choice":
        if opt_count < MULTI_MIN_OPTIONS:
            errors.append(
                f"Question {q_num}: multi-choice questions need at least "
                f"{MULTI_MIN_OPTIONS} options."
            )
        if len(valid_correct) < 1 or len(valid_correct) > opt_count - 1:
            errors.append(
                f"Question {q_num}: multi-choice questions must have between 1 and "
                f"{opt_count - 1} correct options."
            )

    if question.points is not None and (question.points < 1 or question.points > 100):
        errors.append(f"Question {q_num}: points must be between 1 and 100.")

    return errors


def validate_proctoring(proctoring: dict[str, Any]) -> list[str]:
    if not proctoring:
        return []
    errors: list[str] = []
    enabled = bool(proctoring.get("proctoringEnabled", False))
    if not enabled:
        for key in PROCTOR_TOGGLE_KEYS:
            if proctoring.get(key) is True:
                errors.append(
                    f"Proctoring toggle '{key}' cannot be enabled when proctoring is off."
                )
        return errors

    max_v = proctoring.get("maxViolations")
    if max_v is None or not isinstance(max_v, int) or isinstance(max_v, bool):
        errors.append(
            f"maxViolations is required ({MAX_VIOLATIONS_MIN}-{MAX_VIOLATIONS_MAX}) "
            "when proctoring is enabled."
        )
    elif max_v < MAX_VIOLATIONS_MIN or max_v > MAX_VIOLATIONS_MAX:
        errors.append(
            f"maxViolations must be between {MAX_VIOLATIONS_MIN} and {MAX_VIOLATIONS_MAX}."
        )
    return errors


def validate_timing(draft: QuizDraft) -> list[str]:
    errors: list[str] = []
    if draft.timed is None:
        errors.append("Specify whether the quiz is timed or untimed.")
    elif draft.timed:
        sec = draft.duration_seconds
        if sec is None:
            errors.append("Duration in seconds is required when the quiz is timed.")
        elif sec < DURATION_MIN_SECONDS or sec > DURATION_MAX_SECONDS:
            errors.append(
                f"Timed duration must be between {DURATION_MIN_SECONDS // 60} minute and "
                f"{DURATION_MAX_SECONDS // 3600} hours."
            )
    return errors


def validate_quiz_draft(draft: QuizDraft) -> list[str]:
    errors: list[str] = []
    title = normalize_whitespace(draft.title or "")
    if not title:
        errors.append("Quiz title is required.")
    if draft.difficulty is not None and draft.difficulty not in VALID_DIFFICULTIES:
        errors.append("Difficulty must be one of easy, medium, or hard.")
    if draft.result_display is not None and draft.result_display not in VALID_RESULT_DISPLAYS:
        errors.append("resultDisplay must be score_and_answers or score_only.")
    if draft.max_attempts is not None and draft.max_attempts < 1:
        errors.append("Max attempts must be at least 1.")

    errors.extend(validate_timing(draft))
    errors.extend(validate_proctoring(draft.proctoring))

    if len(draft.questions) > AI_MAX_DRAFT_QUESTIONS:
        errors.append(f"A draft cannot contain more than {AI_MAX_DRAFT_QUESTIONS} questions.")

    for idx, q in enumerate(draft.questions):
        errors.extend(validate_question(q, idx))

    return errors


def to_question_payload(question: QuestionDraft) -> dict[str, Any]:
    correct_set = set(question.correct)
    return {
        "type": question.type or "single_choice",
        "prompt": normalize_whitespace(question.prompt),
        "options": [
            {
                "text": normalize_whitespace(opt.text),
                "isCorrect": idx in correct_set,
            }
            for idx, opt in enumerate(question.options)
        ],
        "points": question.points if question.points is not None else 1,
    }


def _proctor_payload_from_dict(proctoring: dict[str, Any]) -> dict[str, Any]:
    if not proctoring:
        return {}
    enabled = bool(proctoring.get("proctoringEnabled", False))
    out: dict[str, Any] = {"proctoringEnabled": enabled}
    if enabled:
        out["maxViolations"] = proctoring.get("maxViolations", DEFAULT_MAX_VIOLATIONS)
        for key in PROCTOR_TOGGLE_KEYS:
            if key in proctoring:
                out[key] = bool(proctoring[key])
    else:
        for key in PROCTOR_TOGGLE_KEYS:
            out[key] = False
    return out


def to_create_body(draft: QuizDraft) -> dict[str, Any]:
    timed = bool(draft.timed)
    body: dict[str, Any] = {
        "title": normalize_whitespace(draft.title or ""),
        "timed": timed,
        "questions": [to_question_payload(q) for q in draft.questions],
    }
    if timed and draft.duration_seconds is not None:
        body["durationSeconds"] = draft.duration_seconds
    if draft.description is not None:
        body["description"] = draft.description
    if draft.topic is not None:
        body["topic"] = draft.topic
    if draft.subtopics:
        body["subtopics"] = draft.subtopics
    if draft.difficulty is not None:
        body["difficulty"] = draft.difficulty
    if draft.opens_at is not None:
        body["opensAt"] = draft.opens_at
    if draft.closes_at is not None:
        body["closesAt"] = draft.closes_at
    if draft.max_attempts is not None:
        body["maxAttempts"] = draft.max_attempts
    if draft.shuffle_questions is not None:
        body["shuffleQuestions"] = draft.shuffle_questions
    if draft.shuffle_options is not None:
        body["shuffleOptions"] = draft.shuffle_options
    if draft.result_display is not None:
        body["resultDisplay"] = draft.result_display
    if draft.listed_publicly is not None:
        body["listedPublicly"] = draft.listed_publicly
    if draft.allowed_domains:
        body["allowedEmailDomains"] = draft.allowed_domains
    if draft.allowed_emails:
        body["allowedEmails"] = draft.allowed_emails
    body.update(_proctor_payload_from_dict(draft.proctoring))
    return body


def quiz_detail_to_draft(quiz: QuizDetail) -> QuizDraft:
    sorted_questions = sorted(quiz.questions, key=lambda q: q.position)
    questions = [
        QuestionDraft(
            server_id=q.id,
            prompt=q.prompt,
            type=q.type,
            options=[OptionDraft(text=opt.text, ai=False) for opt in q.options],
            correct=[idx for idx, opt in enumerate(q.options) if opt.isCorrect],
            total_options=len(q.options),
            points=q.points,
        )
        for q in sorted_questions
    ]
    proctoring: dict[str, Any] = {
        "proctoringEnabled": quiz.proctoringEnabled,
        "checkMultiScreen": quiz.checkMultiScreen,
        "checkVirtualMachine": quiz.checkVirtualMachine,
        "requireNewTab": quiz.requireNewTab,
        "consoleLockdown": quiz.consoleLockdown,
    }
    if quiz.maxViolations is not None:
        proctoring["maxViolations"] = quiz.maxViolations

    return QuizDraft(
        quiz_id=quiz.id,
        revision=quiz.revision,
        title=quiz.title,
        description=quiz.description,
        topic=quiz.topic,
        subtopics=list(quiz.subtopics),
        difficulty=quiz.difficulty,
        timed=quiz.durationSeconds is not None,
        duration_seconds=quiz.durationSeconds,
        opens_at=quiz.opensAt,
        closes_at=quiz.closesAt,
        max_attempts=quiz.maxAttempts,
        shuffle_questions=quiz.shuffleQuestions,
        shuffle_options=quiz.shuffleOptions,
        result_display=quiz.resultDisplay,
        listed_publicly=quiz.listedPublicly,
        allowed_domains=list(quiz.allowedEmailDomains),
        allowed_emails=list(quiz.allowedEmails),
        proctoring=proctoring,
        questions=questions,
    )


@dataclass
class QuizDiff:
    quiz_patch: dict[str, Any] = field(default_factory=dict)
    delete_question_ids: list[str] = field(default_factory=list)
    patch_questions: list[tuple[str, dict[str, Any]]] = field(default_factory=list)
    add_questions: list[dict[str, Any]] = field(default_factory=list)
    desired_slots: list[str | int] = field(default_factory=list)
    needs_reorder: bool = False

    def is_empty(self) -> bool:
        return not (
            self.quiz_patch
            or self.delete_question_ids
            or self.patch_questions
            or self.add_questions
            or self.needs_reorder
        )


def compute_quiz_diff(draft: QuizDraft, server_quiz: QuizDetail) -> QuizDiff:
    diff = QuizDiff()
    patch: dict[str, Any] = {}

    if normalize_whitespace(draft.title or "") != server_quiz.title:
        patch["title"] = normalize_whitespace(draft.title or "")
    if draft.description != server_quiz.description:
        patch["description"] = draft.description
    if draft.topic != server_quiz.topic:
        patch["topic"] = draft.topic
    if list(draft.subtopics) != list(server_quiz.subtopics):
        patch["subtopics"] = list(draft.subtopics)
    if draft.difficulty != server_quiz.difficulty:
        patch["difficulty"] = draft.difficulty

    server_timed = server_quiz.durationSeconds is not None
    draft_timed = bool(draft.timed)
    # Never alter per_section timing or coding settings on coding quizzes.
    if server_quiz.timingMode != "per_section":
        if draft_timed != server_timed:
            patch["timed"] = draft_timed
            patch["durationSeconds"] = draft.duration_seconds if draft_timed else None
        elif draft_timed and draft.duration_seconds != server_quiz.durationSeconds:
            patch["timed"] = True
            patch["durationSeconds"] = draft.duration_seconds

    if draft.opens_at != server_quiz.opensAt:
        patch["opensAt"] = draft.opens_at
    if draft.closes_at != server_quiz.closesAt:
        patch["closesAt"] = draft.closes_at
    if draft.max_attempts != server_quiz.maxAttempts:
        patch["maxAttempts"] = draft.max_attempts
    if (
        draft.shuffle_questions is not None
        and draft.shuffle_questions != server_quiz.shuffleQuestions
    ):
        patch["shuffleQuestions"] = draft.shuffle_questions
    if draft.shuffle_options is not None and draft.shuffle_options != server_quiz.shuffleOptions:
        patch["shuffleOptions"] = draft.shuffle_options
    if draft.result_display is not None and draft.result_display != server_quiz.resultDisplay:
        patch["resultDisplay"] = draft.result_display
    if draft.listed_publicly is not None and draft.listed_publicly != server_quiz.listedPublicly:
        patch["listedPublicly"] = draft.listed_publicly
    if list(draft.allowed_domains) != list(server_quiz.allowedEmailDomains):
        patch["allowedEmailDomains"] = list(draft.allowed_domains)
    if list(draft.allowed_emails) != list(server_quiz.allowedEmails):
        patch["allowedEmailDomains"] = patch.get(
            "allowedEmailDomains",
            list(draft.allowed_domains),
        )
        patch["allowedEmails"] = list(draft.allowed_emails)

    if draft.proctoring:
        proctor_payload = _proctor_payload_from_dict(draft.proctoring)
        server_proctor = {
            "proctoringEnabled": server_quiz.proctoringEnabled,
            "maxViolations": server_quiz.maxViolations,
            "checkMultiScreen": server_quiz.checkMultiScreen,
            "checkVirtualMachine": server_quiz.checkVirtualMachine,
            "requireNewTab": server_quiz.requireNewTab,
            "consoleLockdown": server_quiz.consoleLockdown,
        }
        if any(proctor_payload.get(k) != server_proctor.get(k) for k in proctor_payload):
            patch.update(proctor_payload)

    diff.quiz_patch = patch

    server_sorted = sorted(server_quiz.questions, key=lambda q: q.position)
    server_by_id = {q.id: q for q in server_sorted}
    kept_ids = {q.server_id for q in draft.questions if q.server_id is not None}

    diff.delete_question_ids = [q.id for q in server_sorted if q.id not in kept_ids]

    add_index = 0
    for q in draft.questions:
        if q.server_id and q.server_id in server_by_id:
            diff.desired_slots.append(q.server_id)
            sq = server_by_id[q.server_id]
            desired_payload = to_question_payload(q)
            sq_options = [{"text": o.text, "isCorrect": o.isCorrect} for o in sq.options]
            q_patch: dict[str, Any] = {}
            if desired_payload["prompt"] != sq.prompt:
                q_patch["prompt"] = desired_payload["prompt"]
            if desired_payload["type"] != sq.type:
                q_patch["type"] = desired_payload["type"]
            if desired_payload["points"] != sq.points:
                q_patch["points"] = desired_payload["points"]
            if desired_payload["options"] != sq_options:
                q_patch["options"] = desired_payload["options"]
            if q_patch:
                diff.patch_questions.append((sq.id, q_patch))
        else:
            diff.desired_slots.append(add_index)
            diff.add_questions.append(to_question_payload(q))
            add_index += 1

    remaining_server_ids = [q.id for q in server_sorted if q.id in kept_ids]
    appended_sequence: list[str | int] = [*remaining_server_ids, *range(add_index)]
    diff.needs_reorder = bool(diff.desired_slots) and diff.desired_slots != appended_sequence
    return diff
