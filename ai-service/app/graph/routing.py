from __future__ import annotations

from typing import Literal

from app.graph.nodes.guard import is_bare_no, is_bare_yes
from app.schemas.state import AgentState

_CREATE_INTENTS = frozenset(
    {
        "create_quiz",
        "give_settings",
        "give_questions",
        "edit_draft",
        "regenerate_options",
    }
)
_MANAGE_INTENTS = frozenset(
    {
        "list_quizzes",
        "show_quiz",
        "edit_quiz",
        "publish",
        "unpublish",
        "archive",
        "delete",
    }
)
_CANNED_INTENTS = frozenset({"greeting", "help", "off_topic"})


def route_after_guard(
    state: AgentState,
) -> Literal["respond", "handle_action", "respond_canned", "understand"]:
    if state.get("error") or state.get("reply"):
        return "respond"
    if state.get("action") is not None:
        return "handle_action"
    msg = state.get("user_message")
    if is_bare_yes(msg) or is_bare_no(msg):
        if state.get("pending") is not None or state.get("pending_questions"):
            return "handle_action"
        return "respond_canned"
    return "understand"


def route_intent(
    state: AgentState,
) -> Literal["respond", "respond_canned", "create_flow", "manage_flow", "results_flow"]:
    if state.get("error") or state.get("reply"):
        return "respond"
    plan = state.get("plan") or {}
    intent = str(plan.get("intent", "off_topic"))
    if intent == "off_topic" and state.get("pending_questions"):
        return "create_flow"
    if intent in _CANNED_INTENTS:
        return "respond_canned"
    if intent in _CREATE_INTENTS:
        return "create_flow"
    if intent in _MANAGE_INTENTS:
        return "manage_flow"
    if intent == "results":
        return "results_flow"
    return "respond_canned"


def route_after_action(
    state: AgentState,
) -> Literal["respond", "respond_canned", "create_flow", "manage_flow", "results_flow"]:
    if state.get("reply") or state.get("error"):
        return "respond"
    if state.get("plan"):
        return route_intent(state)
    return "respond"
