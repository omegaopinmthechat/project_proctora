import { apiRequest, apiRequestWithMeta, generateIdempotencyKey } from "./api";
import type {
  ActiveExamResponse,
  AttemptHistoryItem,
  AttemptResult,
  AuthUser,
  CreatorAttemptDetail,
  CreatorAttemptSummary,
  DeviceReport,
  GrantAttemptResult,
  PageMeta,
  ProctorEventResponse,
  ProctorEventType,
  ProctorReviewAction,
  QuizDetail,
  QuizStats,
  QuizStatus,
  QuizSummary,
  TakerAttempt,
  TakerQuizInfo,
  TakerQuizSummary,
} from "./types";

// ── Auth & Notifications & Consent ─────────────────────────────────────────

export const authApi = {
  me(skipAuthRedirect = false) {
    return apiRequest<{ user: AuthUser }>("/api/auth/me", { skipAuthRedirect });
  },
  login(body: { email: string; password: string }) {
    return apiRequest<{ user: AuthUser; accessToken: string }>("/api/auth/login", {
      method: "POST",
      body,
      auth: false,
    });
  },
  signup(body: {
    email: string;
    password: string;
    confirmPassword: string;
    username: string;
    occupation: string;
  }) {
    return apiRequest<{ status: string; email: string }>("/api/auth/signup", {
      method: "POST",
      body,
      auth: false,
    });
  },
  verifyCode(body: { email: string; code: string }) {
    return apiRequest<{ user: AuthUser; accessToken: string }>("/api/auth/verify-code", {
      method: "POST",
      body,
      auth: false,
    });
  },
  resendCode(body: { email: string }) {
    return apiRequest<{ status: string }>("/api/auth/resend-code", {
      method: "POST",
      body,
      auth: false,
    });
  },
  forgotPassword(body: { email: string }) {
    return apiRequest<{ status: "code_sent" }>("/api/auth/forgot-password", {
      method: "POST",
      body,
      auth: false,
    });
  },
  resetPassword(body: {
    email: string;
    code: string;
    newPassword: string;
    confirmPassword: string;
  }) {
    return apiRequest<{ status: "password_reset" }>("/api/auth/reset-password", {
      method: "POST",
      body,
      auth: false,
    });
  },
  logout() {
    return apiRequest<{ ok: boolean }>("/api/auth/logout", {
      method: "POST",
      auth: false,
      skipAuthRedirect: true,
    });
  },
};

export const notificationApi = {
  subscribe() {
    return apiRequest<{ status: "subscribed" | "already_subscribed" }>(
      "/api/notifications/subscribe",
      { method: "POST" },
    );
  },
};

export const consentApi = {
  get() {
    return apiRequest<{
      status: "PENDING" | "ACCEPTED" | "REJECTED" | "PARTIAL";
      preferences?: { necessary: boolean; analytics: boolean; marketing: boolean };
    }>("/api/consent", { auth: false });
  },
  save(preferences: { necessary: boolean; analytics: boolean; marketing: boolean }) {
    return apiRequest<{
      status: "PENDING" | "ACCEPTED" | "REJECTED" | "PARTIAL";
    }>("/api/consent", {
      method: "POST",
      body: preferences,
      auth: false,
    });
  },
};

// ── Creator Quiz API ───────────────────────────────────────────────────────

export const quizCreatorApi = {
  list(params: {
    page?: number;
    pageSize?: number;
    status?: QuizStatus;
    includeArchived?: boolean;
  }): Promise<{ data: QuizSummary[]; meta: PageMeta }> {
    const qs = new URLSearchParams();
    if (params.page) qs.set("page", String(params.page));
    if (params.pageSize) qs.set("pageSize", String(params.pageSize));
    if (params.status) qs.set("status", params.status);
    if (params.includeArchived !== undefined) {
      qs.set("includeArchived", String(params.includeArchived));
    }
    return apiRequestWithMeta<QuizSummary[]>(`/api/quizzes?${qs.toString()}`);
  },

  get(quizId: string) {
    return apiRequest<QuizDetail>(`/api/quizzes/${quizId}`);
  },

  create(body: Record<string, unknown>, idempotencyKey = generateIdempotencyKey()) {
    return apiRequest<QuizDetail>("/api/quizzes", {
      method: "POST",
      body,
      headers: { "Idempotency-Key": idempotencyKey },
    });
  },

  update(quizId: string, body: Record<string, unknown>) {
    return apiRequest<QuizDetail>(`/api/quizzes/${quizId}`, {
      method: "PATCH",
      body,
    });
  },

  delete(quizId: string, revision: number) {
    return apiRequest<{ deleted: boolean }>(`/api/quizzes/${quizId}`, {
      method: "DELETE",
      body: { revision },
    });
  },

  addQuestions(
    quizId: string,
    revision: number,
    questions: Array<{
      type: "single_choice" | "multi_choice";
      prompt: string;
      options: Array<{ text: string; isCorrect: boolean }>;
      points?: number;
    }>,
  ) {
    return apiRequest<QuizDetail>(`/api/quizzes/${quizId}/questions`, {
      method: "POST",
      body: { revision, questions },
    });
  },

  updateQuestion(
    quizId: string,
    questionId: string,
    body: {
      revision: number;
      prompt?: string;
      type?: "single_choice" | "multi_choice";
      options?: Array<{ text: string; isCorrect: boolean }>;
      points?: number;
    },
  ) {
    return apiRequest<QuizDetail>(`/api/quizzes/${quizId}/questions/${questionId}`, {
      method: "PATCH",
      body,
    });
  },

  deleteQuestion(quizId: string, questionId: string, revision: number) {
    return apiRequest<QuizDetail>(`/api/quizzes/${quizId}/questions/${questionId}`, {
      method: "DELETE",
      body: { revision },
    });
  },

  reorderQuestions(quizId: string, revision: number, questionIds: string[]) {
    return apiRequest<QuizDetail>(`/api/quizzes/${quizId}/questions/order`, {
      method: "PUT",
      body: { revision, questionIds },
    });
  },

  publish(quizId: string, revision: number, idempotencyKey = generateIdempotencyKey()) {
    return apiRequest<QuizDetail>(`/api/quizzes/${quizId}/publish`, {
      method: "POST",
      body: { revision },
      headers: { "Idempotency-Key": idempotencyKey },
    });
  },

  unpublish(quizId: string, revision: number) {
    return apiRequest<QuizDetail>(`/api/quizzes/${quizId}/unpublish`, {
      method: "POST",
      body: { revision },
    });
  },

  archive(quizId: string, revision: number) {
    return apiRequest<QuizDetail>(`/api/quizzes/${quizId}/archive`, {
      method: "POST",
      body: { revision },
    });
  },

  listAttempts(quizId: string, page = 1, pageSize = 20, versionNumber?: number) {
    const qs = new URLSearchParams({
      page: String(page),
      pageSize: String(pageSize),
    });
    if (versionNumber !== undefined) {
      qs.set("versionNumber", String(versionNumber));
    }
    return apiRequestWithMeta<CreatorAttemptSummary[]>(
      `/api/quizzes/${quizId}/attempts?${qs.toString()}`,
    );
  },

  getAttemptDetail(quizId: string, attemptId: string) {
    return apiRequest<CreatorAttemptDetail>(`/api/quizzes/${quizId}/attempts/${attemptId}`);
  },

  reviewProctorAttempt(
    quizId: string,
    attemptId: string,
    action: ProctorReviewAction = "dismiss_and_grant_attempt",
  ) {
    return apiRequest<CreatorAttemptDetail>(
      `/api/quizzes/${quizId}/attempts/${attemptId}/proctor-review`,
      {
        method: "POST",
        body: { action },
      },
    );
  },

  grantFreshAttempt(quizId: string, attemptId: string) {
    return apiRequest<GrantAttemptResult>(
      `/api/quizzes/${quizId}/attempts/${attemptId}/grant-attempt`,
      {
        method: "POST",
      },
    );
  },

  getStats(quizId: string, versionNumber?: number) {
    const qs = versionNumber ? `?versionNumber=${versionNumber}` : "";
    return apiRequest<QuizStats>(`/api/quizzes/${quizId}/stats${qs}`);
  },
};

// ── Taker Discovery & Attempts API ─────────────────────────────────────────

export const quizTakerApi = {
  listPublic(page = 1, pageSize = 20) {
    return apiRequestWithMeta<TakerQuizSummary[]>(
      `/api/quizzes/public?page=${page}&pageSize=${pageSize}`,
    );
  },
  getBySlug(slug: string) {
    return apiRequest<TakerQuizInfo>(`/api/quizzes/s/${encodeURIComponent(slug)}`);
  },
  startAttempt(
    quizId: string,
    body?: {
      fullscreenSupported: boolean;
      proctoringAcknowledged: boolean;
      device?: DeviceReport;
    },
  ) {
    return apiRequest<TakerAttempt>(`/api/quizzes/${quizId}/attempts`, {
      method: "POST",
      ...(body !== undefined ? { body } : {}),
    });
  },
  getActiveAttempt(skipAuthRedirect = false) {
    return apiRequest<ActiveExamResponse>("/api/attempts/active", {
      skipAuthRedirect,
    });
  },
  terminateAttempt(attemptId: string) {
    return apiRequest<{ terminated: boolean }>(`/api/attempts/${attemptId}/terminate`, {
      method: "POST",
      body: {},
    });
  },
  getAttempt(attemptId: string) {
    return apiRequest<TakerAttempt | AttemptResult>(`/api/attempts/${attemptId}`);
  },
  autosaveAnswer(attemptId: string, questionId: string, selectedOptionIds: string[]) {
    return apiRequest<{ questionId: string; selectedOptionIds: string[]; serverNow: string }>(
      `/api/attempts/${attemptId}/answers/${questionId}`,
      { method: "PUT", body: { selectedOptionIds } },
    );
  },
  submitAttempt(attemptId: string) {
    return apiRequest<AttemptResult>(`/api/attempts/${attemptId}/submit`, { method: "POST" });
  },
  autoSubmitAttempt(attemptId: string, answers: Record<string, string[]>) {
    return apiRequest<AttemptResult>(`/api/attempts/${attemptId}/auto-submit`, {
      method: "POST",
      body: { answers },
    });
  },
  getResult(attemptId: string) {
    return apiRequest<AttemptResult>(`/api/attempts/${attemptId}/result`);
  },
  listHistory(page = 1, pageSize = 20) {
    return apiRequestWithMeta<AttemptHistoryItem[]>(
      `/api/attempts?page=${page}&pageSize=${pageSize}`,
    );
  },
  recordEvent(
    attemptId: string,
    input:
      | ProctorEventType
      | {
          eventId?: string;
          type: ProctorEventType;
          detail?: string;
          clientOccurredAt?: string;
          keepalive?: boolean;
        },
    clientOccurredAt?: string,
  ) {
    const opts = typeof input === "string" ? { type: input, clientOccurredAt } : input;
    return apiRequest<ProctorEventResponse>(`/api/attempts/${attemptId}/events`, {
      method: "POST",
      keepalive: opts.keepalive,
      body: {
        ...(opts.eventId ? { eventId: opts.eventId } : {}),
        type: opts.type,
        ...(opts.detail !== undefined ? { detail: opts.detail } : {}),
        ...(opts.clientOccurredAt ? { clientOccurredAt: opts.clientOccurredAt } : {}),
      },
    });
  },
};
