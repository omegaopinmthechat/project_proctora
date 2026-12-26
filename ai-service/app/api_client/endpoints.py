from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict


class ApiOption(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: str
    text: str
    isCorrect: bool


class ApiQuestion(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: str
    position: int
    type: Literal["single_choice", "multi_choice"]
    prompt: str
    options: list[ApiOption]
    points: int


class ApiCodingQuestionSummary(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: str
    position: int | None = None
    title: str | None = None


class QuizCounts(BaseModel):
    model_config = ConfigDict(extra="ignore")

    questions: int
    codingQuestions: int = 0
    attempts: int = 0


class PaginationMeta(BaseModel):
    model_config = ConfigDict(extra="ignore")

    page: int
    pageSize: int
    total: int
    totalPages: int | None = None

    @property
    def page_count(self) -> int:
        if self.totalPages is not None:
            return self.totalPages
        if self.pageSize <= 0:
            return 0
        return (self.total + self.pageSize - 1) // self.pageSize


class QuizSummary(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: str
    title: str
    description: str | None = None
    topic: str | None = None
    difficulty: Literal["easy", "medium", "hard"] | None = None
    status: Literal["draft", "published", "unpublished", "archived"]
    durationSeconds: int | None = None
    opensAt: str | None = None
    closesAt: str | None = None
    maxAttempts: int | None = None
    shuffleQuestions: bool = False
    shuffleOptions: bool = False
    resultDisplay: Literal["score_and_answers", "score_only"] = "score_and_answers"
    shareSlug: str | None = None
    listedPublicly: bool = False
    proctoringEnabled: bool = False
    maxViolations: int | None = None
    checkMultiScreen: bool = False
    checkVirtualMachine: bool = False
    requireNewTab: bool = False
    consoleLockdown: bool = False
    sectionMode: str = "free"
    sectionOrder: str | None = None
    timingMode: str = "single"
    revision: int
    publishedRevision: int | None = None
    currentVersionNumber: int | None = None
    hasUnpublishedChanges: bool = False
    updatedAt: str | None = None
    _count: QuizCounts | None = None


class QuizDetail(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: str
    title: str
    description: str | None = None
    topic: str | None = None
    subtopics: list[str] = []
    difficulty: Literal["easy", "medium", "hard"] | None = None
    status: Literal["draft", "published", "unpublished", "archived"]
    durationSeconds: int | None = None
    opensAt: str | None = None
    closesAt: str | None = None
    maxAttempts: int | None = None
    shuffleQuestions: bool = False
    shuffleOptions: bool = False
    resultDisplay: Literal["score_and_answers", "score_only"] = "score_and_answers"
    shareSlug: str | None = None
    listedPublicly: bool = False
    allowedEmailDomains: list[str] = []
    allowedEmails: list[str] = []
    proctoringEnabled: bool = False
    maxViolations: int | None = None
    checkMultiScreen: bool = False
    checkVirtualMachine: bool = False
    requireNewTab: bool = False
    consoleLockdown: bool = False
    sectionMode: str = "free"
    sectionOrder: str | None = None
    timingMode: str = "single"
    mcqDurationSeconds: int | None = None
    codingDurationSeconds: int | None = None
    revision: int
    publishedRevision: int | None = None
    currentVersionNumber: int | None = None
    hasUnpublishedChanges: bool = False
    questions: list[ApiQuestion] = []
    codingQuestions: list[ApiCodingQuestionSummary] = []


class QuizListResponse(BaseModel):
    model_config = ConfigDict(extra="ignore")

    data: list[QuizSummary]
    meta: PaginationMeta


class QuizDetailResponse(BaseModel):
    model_config = ConfigDict(extra="ignore")

    data: QuizDetail


class DeleteQuizData(BaseModel):
    model_config = ConfigDict(extra="ignore")

    deleted: bool


class DeleteQuizResponse(BaseModel):
    model_config = ConfigDict(extra="ignore")

    data: DeleteQuizData


class PerQuestionStat(BaseModel):
    model_config = ConfigDict(extra="ignore")

    questionId: str
    position: int
    prompt: str
    answeredCount: int
    correctCount: int
    correctRate: float
    optionCounts: dict[str, int] = {}


class CodingPerQuestionStat(BaseModel):
    model_config = ConfigDict(extra="ignore")

    codingQuestionId: str
    title: str
    attempted: int
    averageEarned: float
    total: int


class QuizStatsData(BaseModel):
    model_config = ConfigDict(extra="ignore")

    versionNumber: int | None = None
    attemptCount: int
    submittedCount: int
    averageScore: float | None = None
    perQuestion: list[PerQuestionStat] = []
    codingPerQuestion: list[CodingPerQuestionStat] = []


class QuizStatsResponse(BaseModel):
    model_config = ConfigDict(extra="ignore")

    data: QuizStatsData


class AttemptUser(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: str
    username: str | None = None
    email: str


class CreatorAttemptSummary(BaseModel):
    model_config = ConfigDict(extra="ignore")

    attemptId: str
    user: AttemptUser
    attemptNumber: int
    status: str
    score: float | None = None
    maxScore: float | None = None
    sections: dict[str, Any] = {}
    startedAt: str
    submittedAt: str | None = None
    proctorFlagged: bool = False
    violationCount: int = 0


class AttemptListResponse(BaseModel):
    model_config = ConfigDict(extra="ignore")

    data: list[CreatorAttemptSummary]
    meta: PaginationMeta
