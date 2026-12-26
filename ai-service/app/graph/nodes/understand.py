from __future__ import annotations

import re
from typing import Any

from app.llm.budgets import TurnBudgetExceededError
from app.llm.client import GeminiLlmClient, ModelCallError, ModelRateLimitedError
from app.schemas.plan import ALLOWED_INTENTS, QuestionInput, SettingsPatch, TurnPlan
from app.schemas.state import AgentState, QuizDraft


def _recover_explicit_details(message: str, plan: Any) -> Any:
    """Recover common, explicit quiz details if structured model extraction omitted them."""
    settings = plan.settings.model_dump() if plan.settings is not None else {}

    title_match = re.search(
        r"\btitle\s*(?:(?:should|will)\s+be\s+|is\s+|:\s*)?(.+?)"
        r"(?=\s*,?\s*(?:and\s+)?(?:fully\s+proctored|proctoring|timed\b|untimed\b|"
        r"proctored\b|questions?\s+(?:are|:)|q(?:uestion)?\s*1\b|"
        r"first\s+question\b|\d+\s*[.)]))",
        message,
        flags=re.IGNORECASE,
    )
    if title_match and not settings.get("title"):
        title = title_match.group(1).strip().strip("\\\"' ,.;")
        if title:
            settings["title"] = title

    explicitly_untimed = re.search(r"\buntimed\b", message, flags=re.IGNORECASE)
    duration_match = re.search(
        r"\b(\d+)\s*(minutes?|mins?|hours?|hrs?)\b",
        message,
        flags=re.IGNORECASE,
    )
    if explicitly_untimed:
        settings["timed"] = False
        settings["duration_seconds"] = None
    elif duration_match:
        amount = int(duration_match.group(1))
        unit = duration_match.group(2).lower()
        settings["timed"] = True
        settings["duration_seconds"] = amount * (
            3600 if unit.startswith(("hour", "hr")) else 60
        )
    elif settings.get("timed") is None and re.search(
        r"\btimed\b|time\s+limit", message, flags=re.IGNORECASE
    ):
        settings["timed"] = True

    proctoring_requested = re.search(
        r"fully\s+proctored|\bproctored\b|\bproctoring\b|"
        r"all\s+(?:the\s+)?(?:proctoring\s+)?(?:checks|tick\s+boxes)",
        message,
        flags=re.IGNORECASE,
    )
    if proctoring_requested:
        settings.update(
            {
                "proctoring_enabled": True,
                "check_multi_screen": True,
                "check_virtual_machine": True,
                "require_new_tab": True,
                "console_lockdown": True,
            }
        )
        if re.search(
            r"(?:dual|duel|double|multi(?:ple)?)[ -]?screen.{0,50}"
            r"(?:turned?\s+)?(?:off|disabled|false)|"
            r"(?:turn|set|keep).{0,40}(?:dual|duel|double|multi(?:ple)?)[ -]?screen.{0,30}"
            r"(?:off|disabled|false)",
            message,
            flags=re.IGNORECASE,
        ):
            settings["check_multi_screen"] = False

    questions = plan.questions
    if not questions:
        extra_options_match = re.search(
            r"\b(\d+)\s+other\s+wrong\s+options?\b",
            message,
            flags=re.IGNORECASE,
        )
        extra_options = int(extra_options_match.group(1)) if extra_options_match else None

        numbered_questions: list[QuestionInput] = []
        questions_section = re.search(
            r"\bquestions?\s+(?:are|:)\s*(.+)$",
            message,
            flags=re.IGNORECASE | re.DOTALL,
        )
        if questions_section:
            numbered_text = questions_section.group(1).strip()
            markers = list(re.finditer(r"(?:^|\s)(\d{1,2})\s*[.)]\s*", numbered_text))
            for marker_index, marker in enumerate(markers):
                body_start = marker.end()
                body_end = (
                    markers[marker_index + 1].start()
                    if marker_index + 1 < len(markers)
                    else len(numbered_text)
                )
                body = numbered_text[body_start:body_end].strip().rstrip(" ,.;")
                body = re.sub(r"\s+and\s+for\s+both\b.*$", "", body, flags=re.IGNORECASE)
                qa_match = re.match(
                    r"(?P<prompt>.+?)\s*(?:=|(?:the\s+)?correct\s+option(?:\s+is)?|"
                    r"(?:the\s+)?correct\s+answer(?:\s+is)?|correct\s+is|answer\s+is)\s*"
                    r"(?P<answer>.+)$",
                    body,
                    flags=re.IGNORECASE,
                )
                if not qa_match:
                    continue
                prompt = (
                    qa_match.group("prompt")
                    .strip()
                    .strip(" ,.;")
                    .replace(r"\*", "*")
                )
                answer = re.sub(
                    r"\s*(?:,?\s*)?correct(?:\s+option|\s+answer)?\b.*$",
                    "",
                    qa_match.group("answer"),
                    flags=re.IGNORECASE,
                ).strip().strip(" ,.;")
                if prompt and answer:
                    numbered_questions.append(
                        QuestionInput(
                            prompt=prompt,
                            correct_texts=[answer],
                            correct_known=True,
                            type="single_choice",
                            total_options=(extra_options + 1)
                            if extra_options is not None and 1 <= extra_options <= 11
                            else None,
                        )
                    )

        if numbered_questions:
            questions = numbered_questions

    if not questions:
        question_match = re.search(
            r"\bq(?:uestion)?\s*1\s*(?:will\s+be|is|:)\s*(.+?)\s+"
            r"(?:and\s+)?the\s+correct\s+option\s+is\s+(.+?)\s+"
            r"(?:and\s+)?(?:the\s+)?(?:rest|remaining|other)\s+"
            r"(?:of\s+the\s+)?(\d+)\s+options?\b",
            message,
            flags=re.IGNORECASE,
        )
        if question_match:
            prompt = question_match.group(1).strip().strip(" ,.;")
            correct = question_match.group(2).strip().strip("\\\"' ,.;")
            extra_options = int(question_match.group(3))
            if prompt and correct and 1 <= extra_options <= 11:
                questions = [
                    QuestionInput(
                        prompt=prompt,
                        correct_texts=[correct],
                        correct_known=True,
                        type="single_choice",
                        total_options=extra_options + 1,
                    )
                ]

    updates: dict[str, Any] = {}
    if settings:
        updates["settings"] = SettingsPatch(**settings)
    if questions:
        updates["questions"] = questions
    return plan.model_copy(update=updates) if updates else plan


def _missing_summary(draft_dict: dict[str, Any], pending_questions: list[dict[str, Any]]) -> str:
    draft = QuizDraft.model_validate(draft_dict) if draft_dict else QuizDraft()
    missing: list[str] = []
    if not draft.title:
        missing.append("title")
    if draft.timed is None:
        missing.append("timing")
    elif draft.timed and draft.duration_seconds is None:
        missing.append("duration_seconds")
    if pending_questions:
        missing.append(f"pending_questions={len(pending_questions)}")
    return ",".join(missing) or "none"


def make_understand_node(
    llm_client: GeminiLlmClient,
    *,
    max_calls: int,
    token_cap: int,
) -> Any:
    async def understand_node(state: AgentState) -> dict[str, Any]:
        draft = state.get("draft") or {}
        q_count = len(draft.get("questions", []))
        missing = _missing_summary(draft, state.get("pending_questions") or [])

        try:
            plan, updated_usage = await llm_client.understand(
                phase=state.get("phase", "idle"),
                mode=state.get("mode", "none"),
                question_count=q_count,
                missing_summary=missing,
                recent_messages=state.get("recent") or [],
                user_message=state.get("user_message") or "",
                usage=state.get("usage") or {},
                max_calls=max_calls,
                token_cap=token_cap,
            )
        except ModelRateLimitedError as exc:
            return {
                "pending": None,
                "error": {"code": "MODEL_RATE_LIMITED", "message": str(exc)},
            }
        except ModelCallError as exc:
            fallback_plan = _recover_explicit_details(
                state.get("user_message") or "",
                TurnPlan(intent="create_quiz"),
            )
            fallback_settings = fallback_plan.settings
            if (
                fallback_settings is not None
                and fallback_settings.title
                and fallback_settings.timed is True
                and fallback_settings.duration_seconds is not None
                and fallback_settings.proctoring_enabled is True
                and bool(fallback_plan.questions)
            ):
                return {
                    "pending": None,
                    "plan": fallback_plan.model_dump(),
                    "usage": state.get("usage") or {},
                }
            return {
                "pending": None,
                "error": {"code": "MODEL_ERROR", "message": str(exc)},
            }
        except TurnBudgetExceededError as exc:
            return {
                "pending": None,
                "error": {"code": "TURN_TOKEN_CAP", "message": exc.message},
            }

        plan = _recover_explicit_details(state.get("user_message") or "", plan)
        plan_dict = plan.model_dump()
        if plan_dict.get("intent") not in ALLOWED_INTENTS:
            plan_dict["intent"] = "off_topic"

        # Non-confirm free text clears any stale pending confirmation (section 5.3).
        return {
            "pending": None,
            "plan": plan_dict,
            "usage": updated_usage,
        }

    return understand_node
