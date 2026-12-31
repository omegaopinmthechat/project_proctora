from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field


class Action(BaseModel):
    model_config = ConfigDict(extra="forbid")

    kind: Literal["confirm", "cancel", "select", "text"]
    value: str | None = None


class QuickReplyOption(BaseModel):
    model_config = ConfigDict(extra="forbid")

    label: str
    action: Action


class QuickRepliesBlock(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: Literal["quick_replies"] = "quick_replies"
    options: list[QuickReplyOption]


class ConfirmBlock(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: Literal["confirm"] = "confirm"
    summary: str
    confirm: Action
    cancel: Action


class PreviewOption(BaseModel):
    model_config = ConfigDict(extra="forbid")

    text: str
    correct: bool
    ai: bool = False


class PreviewQuestion(BaseModel):
    model_config = ConfigDict(extra="forbid")

    n: int
    prompt: str
    kind: Literal["single", "multi"]
    options: list[PreviewOption]
    points: int | None = None


class QuizPreviewBlock(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: Literal["quiz_preview"] = "quiz_preview"
    title: str
    summary: list[str]
    questions: list[PreviewQuestion]


class QuizListItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str
    title: str
    status: str
    action: Action


class QuizListBlock(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: Literal["quiz_list"] = "quiz_list"
    items: list[QuizListItem]


class LinkBlock(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: Literal["link"] = "link"
    label: str
    path: str


class QuizShareBlock(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: Literal["quiz_share"] = "quiz_share"
    quizId: str
    title: str
    sharePath: str


UiBlock = Annotated[
    QuickRepliesBlock
    | ConfirmBlock
    | QuizPreviewBlock
    | QuizListBlock
    | LinkBlock
    | QuizShareBlock,
    Field(discriminator="type"),
]
