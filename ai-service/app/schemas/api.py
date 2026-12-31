from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.schemas.state import PersistedState
from app.schemas.ui import Action, UiBlock


class TurnLimits(BaseModel):
    model_config = ConfigDict(extra="forbid")

    maxMessageChars: int = Field(..., ge=1)
    maxQuestionsPerTurn: int = Field(..., ge=1)
    maxLlmCalls: int = Field(..., ge=1)
    turnTokenCap: int = Field(..., ge=1)


class TurnRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    conversationId: str = Field(..., min_length=1)
    turnId: str = Field(..., min_length=1)
    state: PersistedState | None = None
    message: str | None = None
    action: Action | None = None
    limits: TurnLimits
    serverNow: str = Field(..., min_length=1)

    @model_validator(mode="after")
    def validate_xor_message_action(self) -> "TurnRequest":
        has_msg = self.message is not None
        has_act = self.action is not None
        if has_msg == has_act:
            raise ValueError("Provide exactly one of message or action")
        return self


class UsageMetrics(BaseModel):
    model_config = ConfigDict(extra="forbid")

    inputTokens: int = 0
    outputTokens: int = 0
    thinkingTokens: int = 0
    totalTokens: int = 0
    llmCalls: int = 0
    model: str | None = None


ErrorCode = Literal[
    "AUTH_EXPIRED",
    "MODEL_ERROR",
    "MODEL_RATE_LIMITED",
    "TURN_TOKEN_CAP",
    "BACKEND_UNAVAILABLE",
    "INVALID_REQUEST",
]


class TurnError(BaseModel):
    model_config = ConfigDict(extra="forbid")

    code: ErrorCode
    message: str


class TurnResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: Literal["ok", "error"]
    state: PersistedState | None = None
    reply: str = ""
    ui: list[UiBlock] = Field(default_factory=list, max_length=3)
    usage: UsageMetrics = Field(default_factory=UsageMetrics)
    error: TurnError | None = None
