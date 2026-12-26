from typing import Literal, TypedDict

from pydantic import BaseModel, ConfigDict, Field


class OptionDraft(BaseModel):
    model_config = ConfigDict(extra="forbid")

    text: str
    ai: bool = False


class QuestionDraft(BaseModel):
    model_config = ConfigDict(extra="forbid")

    server_id: str | None = None
    prompt: str
    type: Literal["single_choice", "multi_choice"] | None = None
    options: list[OptionDraft] = Field(default_factory=list)
    correct: list[int] = Field(default_factory=list)
    total_options: int | None = None
    points: int | None = None


class QuizDraft(BaseModel):
    model_config = ConfigDict(extra="forbid")

    quiz_id: str | None = None
    revision: int | None = None
    title: str | None = None
    description: str | None = None
    topic: str | None = None
    subtopics: list[str] = Field(default_factory=list)
    difficulty: Literal["easy", "medium", "hard"] | None = None
    timed: bool | None = None
    duration_seconds: int | None = None
    opens_at: str | None = None
    closes_at: str | None = None
    max_attempts: int | None = None
    shuffle_questions: bool | None = None
    shuffle_options: bool | None = None
    result_display: Literal["score_and_answers", "score_only"] | None = None
    listed_publicly: bool | None = None
    allowed_domains: list[str] = Field(default_factory=list)
    allowed_emails: list[str] = Field(default_factory=list)
    proctoring: dict = Field(default_factory=dict)
    questions: list[QuestionDraft] = Field(default_factory=list)
    coding_preserved: bool = False


class Pending(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str
    kind: Literal[
        "save_draft",
        "apply_changes",
        "publish",
        "unpublish",
        "archive",
        "delete",
        "discard_draft",
    ]
    summary: str
    ref: dict = Field(default_factory=dict)


class PersistedState(BaseModel):
    model_config = ConfigDict(extra="forbid")

    phase: str = "idle"
    mode: Literal["create", "edit", "none"] = "none"
    draft: QuizDraft = Field(default_factory=QuizDraft)
    pending: Pending | None = None
    recent: list[dict[str, str]] = Field(default_factory=list)
    quiz_refs: list[str] = Field(default_factory=list)
    pending_questions: list[dict] = Field(default_factory=list)


class AgentState(TypedDict):
    # persisted across turns
    phase: str
    mode: Literal["create", "edit", "none"]
    draft: dict
    pending: dict | None
    recent: list[dict]
    quiz_refs: list[str]
    pending_questions: list[dict]
    # per turn (cleared at start and dropped on persist_state)
    turn_id: str
    conversation_id: str
    user_message: str | None
    action: dict | None
    plan: dict | None
    reply: str
    ui: list[dict]
    usage: dict
    error: dict | None
