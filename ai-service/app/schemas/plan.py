from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

ALLOWED_INTENTS = frozenset(
    {
        "greeting",
        "help",
        "off_topic",
        "create_quiz",
        "give_settings",
        "give_questions",
        "edit_draft",
        "regenerate_options",
        "list_quizzes",
        "show_quiz",
        "edit_quiz",
        "publish",
        "unpublish",
        "archive",
        "delete",
        "results",
    }
)


class SettingsPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str | None = None
    description: str | None = None
    topic: str | None = None
    subtopics: list[str] | None = None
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
    allowed_domains: list[str] | None = None
    allowed_emails: list[str] | None = None
    proctoring_enabled: bool | None = None
    max_violations: int | None = None
    check_multi_screen: bool | None = None
    check_virtual_machine: bool | None = None
    require_new_tab: bool | None = None
    console_lockdown: bool | None = None


class QuestionOptionInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    text: str
    is_correct: bool | None = None


class QuestionInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    prompt: str
    options: list[QuestionOptionInput] = Field(default_factory=list)
    correct_texts: list[str] = Field(default_factory=list)
    correct_letters: list[str] = Field(default_factory=list)
    correct_known: bool = True
    find_correct: bool = False
    type: Literal["single_choice", "multi_choice"] | None = None
    total_options: int | None = None
    points: int | None = None


class DraftEdit(BaseModel):
    model_config = ConfigDict(extra="forbid")

    op: Literal[
        "set_prompt",
        "replace_question",
        "set_option",
        "add_option",
        "remove_option",
        "set_correct",
        "set_type",
        "set_points",
        "remove_question",
        "move_question",
    ]
    q: int = Field(..., ge=1)
    opt: str | None = None
    value: str | int | list[str] | None = None


class QuestionTotalInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    q: int = Field(..., ge=1)
    total: int


class QuestionRequestInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    topic: str
    count: int = Field(1, ge=1, le=10)
    type: Literal["single_choice", "multi_choice"] | None = None
    correct_count: int | None = None
    total_options: int | None = None
    points: int | None = None
    use_web_search: bool = False


class TurnPlan(BaseModel):
    model_config = ConfigDict(extra="forbid")

    intent: Literal[
        "greeting",
        "help",
        "off_topic",
        "create_quiz",
        "give_settings",
        "give_questions",
        "edit_draft",
        "regenerate_options",
        "list_quizzes",
        "show_quiz",
        "edit_quiz",
        "publish",
        "unpublish",
        "archive",
        "delete",
        "results",
    ]
    quiz_ref: str | None = None
    settings: SettingsPatch | None = None
    questions: list[QuestionInput] | None = None
    question_requests: list[QuestionRequestInput] | None = None
    edits: list[DraftEdit] | None = None
    summarize: bool = False
    student_ref: str | None = None
    question_totals: list[QuestionTotalInput] | None = None
    multi_confirm: bool | None = None


class GeneratedOptionItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    q: int
    options: list[str]


class CompleteOptionsOutput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    items: list[GeneratedOptionItem]


class SummarizeResultsOutput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    text: str


class LookupAnswerItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    q: int
    found: bool
    correct_answer: str | None = None


class LookupAnswersOutput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    items: list[LookupAnswerItem]


class GeneratedQuestionItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    prompt: str
    type: Literal["single_choice", "multi_choice"]
    options: list[str]
    correct: list[int]


class GenerateQuestionsOutput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    questions: list[GeneratedQuestionItem]
