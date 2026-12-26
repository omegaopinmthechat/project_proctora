from __future__ import annotations

import re
from typing import Any

from app.schemas.state import AgentState
from app.templates import replies

_CTRL_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")

_YES_TOKENS = frozenset(
    {
        "y",
        "yes",
        "yeah",
        "yep",
        "yup",
        "ok",
        "okay",
        "sure",
        "confirm",
        "confirmed",
        "proceed",
        "go ahead",
        "do it",
        "save it",
        "yes please",
    }
)
_NO_TOKENS = frozenset(
    {
        "n",
        "no",
        "nope",
        "nah",
        "cancel",
        "stop",
        "abort",
        "never mind",
        "nevermind",
        "dont",
        "don't",
        "do not",
    }
)


def strip_control_chars(text: str) -> str:
    return _CTRL_RE.sub("", text)


def _normalize_affirmative(text: str) -> str:
    return re.sub(r"[.!?,]+$", "", re.sub(r"\s+", " ", text).strip().lower())


def is_bare_yes(text: str | None) -> bool:
    if not text:
        return False
    return _normalize_affirmative(text) in _YES_TOKENS


def is_bare_no(text: str | None) -> bool:
    if not text:
        return False
    return _normalize_affirmative(text) in _NO_TOKENS


def make_guard_node(max_message_chars: int) -> Any:
    def guard_input(state: AgentState) -> dict[str, Any]:
        action = state.get("action")
        raw_msg = state.get("user_message")
        if action is not None:
            return {
                "user_message": None,
                "plan": None,
                "reply": "",
                "ui": [],
                "error": None,
            }

        cleaned = strip_control_chars(raw_msg or "").strip()
        if not cleaned:
            return {
                "user_message": None,
                "plan": None,
                "reply": replies.HELP,
                "ui": replies.greeting_blocks(),
                "error": None,
            }

        if len(cleaned) > max_message_chars:
            return {
                "user_message": cleaned[:max_message_chars],
                "plan": None,
                "reply": replies.TOO_LONG,
                "ui": [],
                "error": None,
            }

        return {
            "user_message": cleaned,
            "plan": None,
            "reply": "",
            "ui": [],
            "error": None,
        }

    return guard_input
