from __future__ import annotations

from typing import Any

from app.schemas.state import AgentState
from app.templates import replies


def respond_canned(state: AgentState) -> dict[str, Any]:
    plan = state.get("plan") or {}
    intent = plan.get("intent")
    if intent == "greeting":
        return {"reply": replies.GREETING, "ui": replies.greeting_blocks()}
    if intent == "help":
        return {"reply": replies.HELP, "ui": replies.greeting_blocks()}
    if state.get("user_message") and not plan:
        return {"reply": replies.NEED_YES_NO, "ui": replies.greeting_blocks()}
    return {"reply": replies.OFF_TOPIC, "ui": []}


def respond_finalize(state: AgentState) -> dict[str, Any]:
    ui = list(state.get("ui") or [])[:3]
    reply = (state.get("reply") or "").strip()
    if not reply and not state.get("error"):
        reply = replies.HELP
    return {"reply": reply, "ui": ui}
