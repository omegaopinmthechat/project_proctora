from __future__ import annotations

import json
from typing import Any

from app.schemas.state import AgentState, PersistedState

AI_MAX_STATE_BYTES = 65536
_MAX_RECENT_CHARS = 600


def _clip(text: str) -> str:
    cleaned = text.strip()
    if len(cleaned) <= _MAX_RECENT_CHARS:
        return cleaned
    return cleaned[: _MAX_RECENT_CHARS - 3] + "..."


def make_persist_state_node(*, recent_messages_kept: int) -> Any:
    def persist_state(state: AgentState) -> dict[str, Any]:
        recent = list(state.get("recent") or [])
        user_msg = state.get("user_message")
        action = state.get("action")
        reply = (state.get("reply") or "").strip()

        if not state.get("error"):
            if user_msg:
                recent.append({"role": "user", "content": _clip(user_msg)})
            elif isinstance(action, dict):
                kind = str(action.get("kind", "action"))
                val = str(action.get("value", "")).strip()
                label = f"[{kind}: {val}]" if val else f"[{kind}]"
                recent.append({"role": "user", "content": _clip(label)})
            if reply:
                recent.append({"role": "assistant", "content": _clip(reply)})

        recent = recent[-recent_messages_kept:]

        quiz_refs = list(dict.fromkeys(state.get("quiz_refs") or []))[-50:]

        persisted_raw = {
            "phase": state.get("phase", "idle"),
            "mode": state.get("mode", "none"),
            "draft": state.get("draft") or {},
            "pending": state.get("pending"),
            "recent": recent,
            "quiz_refs": quiz_refs,
            "pending_questions": list(state.get("pending_questions") or []),
        }
        PersistedState.model_validate(persisted_raw)

        while (
            len(json.dumps(persisted_raw, separators=(",", ":")).encode("utf-8"))
            > AI_MAX_STATE_BYTES
            and recent
        ):
            recent = recent[1:]
            persisted_raw["recent"] = recent

        return {
            "recent": recent,
            "quiz_refs": quiz_refs,
        }

    return persist_state


def state_to_persisted(state: dict[str, Any]) -> PersistedState:
    return PersistedState.model_validate(
        {
            "phase": state.get("phase", "idle"),
            "mode": state.get("mode", "none"),
            "draft": state.get("draft") or {},
            "pending": state.get("pending"),
            "recent": state.get("recent") or [],
            "quiz_refs": state.get("quiz_refs") or [],
            "pending_questions": state.get("pending_questions") or [],
        }
    )
