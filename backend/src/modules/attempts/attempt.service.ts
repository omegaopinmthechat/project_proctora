import { AttemptRepository } from "./attempt.repository.js";
import { scoreAttempt } from "../quiz/scoring.js";
import type { Snapshot } from "../quiz/snapshot.js";
import {
  AttemptNotActiveError,
  AttemptExpiredError,
  AttemptNotSubmittedError,
  QuizValidationError,
} from "../quiz/quiz.errors.js";
import { NotFoundError } from "../../core/errors/index.js";
import type { ProctorEventType } from "./proctorRules.js";

type LoadedAttempt = NonNullable<Awaited<ReturnType<AttemptRepository["findByIdForUser"]>>>;

export class AttemptService {
  private attemptRepo = new AttemptRepository();
  private readonly timeoutSaveGraceMs = 5_000;

  async startAttempt(
    quizId: string,
    userId: string,
    body: { fullscreenSupported?: boolean; proctoringAcknowledged?: boolean } = {},
  ) {
    return this.attemptRepo.startOrResumeAttempt(quizId, userId, body);
  }

  /**
   * Lazy expiry per §4.9.
   * Returns true if this call transitioned an expired in_progress attempt to auto_submitted.
   */
  async finalizeIfExpired(
    attempt: {
      id: string;
      status: string;
      expiresAt: Date | null;
      quizVersion: { snapshot: unknown };
      answers: Array<{ questionId: string; selectedOptionIds: string[] }>;
    },
    now: Date,
  ): Promise<boolean> {
    if (attempt.status !== "in_progress" || !attempt.expiresAt) return false;
    const expiresAt = new Date(attempt.expiresAt);
    if (now < expiresAt) return false;

    const snapshot = attempt.quizVersion.snapshot as Snapshot;
    const savedAnswers = Object.fromEntries(
      attempt.answers.map((a) => [a.questionId, a.selectedOptionIds]),
    );
    const { score, maxScore, answers } = scoreAttempt(snapshot.questions, savedAnswers);

    return this.attemptRepo.finalizeAttemptIfInProgress(attempt.id, {
      status: "auto_submitted",
      submittedAt: expiresAt,
      score,
      maxScore,
      answers,
    });
  }

  async getAttempt(attemptId: string, userId: string) {
    const attempt = await this.attemptRepo.findByIdForUser(attemptId, userId);
    if (!attempt) throw new NotFoundError("Attempt not found");

    const now = new Date();
    const expiredNow = await this.finalizeIfExpired(attempt, now);
    if (expiredNow) {
      const updated = await this.attemptRepo.findByIdForUser(attemptId, userId);
      if (!updated) throw new NotFoundError("Attempt not found");
      return updated;
    }

    return attempt;
  }

  async autosaveAnswer(
    attemptId: string,
    questionId: string,
    userId: string,
    selectedOptionIds: string[],
  ) {
    const attempt = await this.attemptRepo.findByIdForUser(attemptId, userId);
    if (!attempt) throw new NotFoundError("Attempt not found");

    const now = new Date();
    if (
      attempt.status === "in_progress" &&
      attempt.expiresAt &&
      now.getTime() > attempt.expiresAt.getTime() + this.timeoutSaveGraceMs
    ) {
      await this.finalizeIfExpired(attempt, now);
      throw new AttemptExpiredError();
    }
    if (attempt.status !== "in_progress") {
      throw new AttemptNotActiveError();
    }

    const snapshot = attempt.quizVersion.snapshot as unknown as Snapshot;
    const question = snapshot.questions.find((q) => q.id === questionId);
    if (!question) {
      throw new QuizValidationError("Question not found in this attempt");
    }

    if (new Set(selectedOptionIds).size !== selectedOptionIds.length) {
      throw new QuizValidationError("Duplicate option ids are not allowed");
    }

    const validOptionIds = new Set(question.options.map((o) => o.id));
    if (selectedOptionIds.some((id) => !validOptionIds.has(id))) {
      throw new QuizValidationError("Selected option does not belong to this question");
    }

    if (question.type === "single_choice" && selectedOptionIds.length > 1) {
      throw new QuizValidationError("single_choice allows at most one selected option");
    }

    await this.attemptRepo.updateAnswer(attemptId, questionId, selectedOptionIds);
    return { questionId, selectedOptionIds, serverNow: new Date().toISOString() };
  }

  async autoSubmitWithFinalAnswers(
    attemptId: string,
    userId: string,
    selectedAnswers: Record<string, string[]>,
  ) {
    const attempt = await this.attemptRepo.findByIdForUser(attemptId, userId);
    if (!attempt) throw new NotFoundError("Attempt not found");
    if (attempt.status !== "in_progress") return this.buildResult(attempt);
    if (!attempt.expiresAt || Date.now() < attempt.expiresAt.getTime() - 2_000) {
      throw new QuizValidationError("Attempt has not reached its time limit");
    }

    const snapshot = attempt.quizVersion.snapshot as unknown as Snapshot;
    const questionById = new Map(snapshot.questions.map((question) => [question.id, question]));
    for (const [questionId, selectedOptionIds] of Object.entries(selectedAnswers)) {
      const question = questionById.get(questionId);
      if (!question) throw new QuizValidationError("Question not found in this attempt");
      if (new Set(selectedOptionIds).size !== selectedOptionIds.length) {
        throw new QuizValidationError("Duplicate option ids are not allowed");
      }
      const validOptionIds = new Set(question.options.map((option) => option.id));
      if (selectedOptionIds.some((id) => !validOptionIds.has(id))) {
        throw new QuizValidationError("Selected option does not belong to this question");
      }
      if (question.type === "single_choice" && selectedOptionIds.length > 1) {
        throw new QuizValidationError("single_choice allows at most one selected option");
      }
    }

    const savedAnswers = Object.fromEntries(
      snapshot.questions.map((question) => [question.id, selectedAnswers[question.id] ?? []]),
    );
    const scored = scoreAttempt(snapshot.questions, savedAnswers);
    await this.attemptRepo.saveAnswersAndFinalizeExpired(attemptId, userId, selectedAnswers, scored);

    const updated = await this.attemptRepo.findByIdForUser(attemptId, userId);
    if (!updated) throw new NotFoundError("Attempt not found");
    return this.buildResult(updated);
  }

  async submitAttempt(attemptId: string, userId: string) {
    const attempt = await this.getAttempt(attemptId, userId);
    if (attempt.status !== "in_progress") {
      // Idempotent — already submitted or auto_submitted
      return this.buildResult(attempt);
    }

    const now = new Date();
    const snapshot = attempt.quizVersion.snapshot as unknown as Snapshot;
    const savedAnswers = Object.fromEntries(
      attempt.answers.map((a) => [a.questionId, a.selectedOptionIds]),
    );
    const { score, maxScore, answers } = scoreAttempt(snapshot.questions, savedAnswers);

    await this.attemptRepo.finalizeAttemptIfInProgress(attempt.id, {
      status: "submitted",
      submittedAt: now,
      score,
      maxScore,
      answers,
    });

    const updated = await this.attemptRepo.findByIdForUser(attemptId, userId);
    if (!updated) throw new NotFoundError("Attempt not found");
    return this.buildResult(updated);
  }

  async getAttemptResult(attemptId: string, userId: string) {
    const attempt = await this.getAttempt(attemptId, userId);
    if (attempt.status === "in_progress") {
      throw new AttemptNotSubmittedError();
    }
    return this.buildResult(attempt);
  }

  async listUserAttempts(userId: string, options: { page: number; pageSize: number }) {
    const now = new Date();
    const activeAttempts = await this.attemptRepo.findActiveAttemptsForUser(userId);
    for (const active of activeAttempts) {
      await this.finalizeIfExpired(active, now);
    }

    return this.attemptRepo.listUserAttempts(userId, options);
  }

  async addProctorEvent(
    attemptId: string,
    userId: string,
    input: {
      eventId?: string;
      type: ProctorEventType;
      detail?: string;
      clientOccurredAt?: Date;
    },
  ) {
    return this.attemptRepo.recordProctorEvent(attemptId, userId, input);
  }

  /**
   * Build taker-safe active attempt payload ordered by `questionOrder` / `optionOrders`.
   * NEVER includes `isCorrect` or `pointsAwarded`.
   */
  buildTakerAttempt(attempt: LoadedAttempt, resumed?: boolean) {
    const snapshot = attempt.quizVersion.snapshot as unknown as Snapshot;
    const questionOrder = Array.isArray(attempt.questionOrder)
      ? (attempt.questionOrder as string[])
      : snapshot.questions.map((q) => q.id);
    const optionOrders =
      attempt.optionOrders && typeof attempt.optionOrders === "object"
        ? (attempt.optionOrders as Record<string, string[]>)
        : {};

    const questionById = new Map(snapshot.questions.map((q) => [q.id, q]));
    const orderedQuestions = questionOrder
      .map((qId) => questionById.get(qId))
      .filter((q): q is NonNullable<typeof q> => Boolean(q))
      .map((q) => {
        const optById = new Map(q.options.map((o) => [o.id, o]));
        const optOrder = optionOrders[q.id] ?? q.options.map((o) => o.id);
        const orderedOptions = optOrder
          .map((oId) => optById.get(oId))
          .filter((o): o is NonNullable<typeof o> => Boolean(o))
          .map((o) => ({ id: o.id, text: o.text }));

        return {
          id: q.id,
          type: q.type,
          prompt: q.prompt,
          points: q.points,
          options: orderedOptions,
        };
      });

    const answers = Object.fromEntries(
      attempt.answers.map((a) => [a.questionId, a.selectedOptionIds]),
    );

    return {
      attemptId: attempt.id,
      quizId: attempt.quizId,
      title: attempt.quiz.title,
      status: attempt.status as "in_progress",
      startedAt: attempt.startedAt.toISOString(),
      expiresAt: attempt.expiresAt?.toISOString() ?? null,
      serverNow: new Date().toISOString(),
      ...(resumed !== undefined ? { resumed } : {}),
      proctor:
        attempt.proctorMode !== null && attempt.maxViolations !== null
          ? {
              mode: attempt.proctorMode,
              violationCount: attempt.violationCount,
              maxViolations: attempt.maxViolations,
            }
          : null,
      questions: orderedQuestions,
      answers,
    };
  }

  buildResult(attempt: LoadedAttempt) {
    const snapshot = attempt.quizVersion.snapshot as unknown as Snapshot;
    const answersByQuestionId = new Map(
      attempt.answers.map((a) => [a.questionId, a]),
    );

    const base = {
      attemptId: attempt.id,
      quizId: attempt.quizId,
      title: attempt.quiz.title,
      status: attempt.status as "submitted" | "auto_submitted",
      score: attempt.score ?? 0,
      maxScore: attempt.maxScore ?? 0,
      submittedAt: attempt.submittedAt!.toISOString(),
      resultDisplay: snapshot.settings.resultDisplay,
      terminationReason: attempt.terminationReason ?? null,
    };

    if (snapshot.settings.resultDisplay === "score_only") {
      return base;
    }

    const questionOrder = Array.isArray(attempt.questionOrder)
      ? (attempt.questionOrder as string[])
      : snapshot.questions.map((q) => q.id);
    const optionOrders =
      attempt.optionOrders && typeof attempt.optionOrders === "object"
        ? (attempt.optionOrders as Record<string, string[]>)
        : {};
    const questionById = new Map(snapshot.questions.map((q) => [q.id, q]));

    const questions = questionOrder
      .map((qId) => questionById.get(qId))
      .filter((q): q is NonNullable<typeof q> => Boolean(q))
      .map((q) => {
        const answer = answersByQuestionId.get(q.id);
        const correctOptionIds = q.options.filter((o) => o.isCorrect).map((o) => o.id);
        const optById = new Map(q.options.map((o) => [o.id, o]));
        const optOrder = optionOrders[q.id] ?? q.options.map((o) => o.id);
        const options = optOrder
          .map((oId) => optById.get(oId))
          .filter((o): o is NonNullable<typeof o> => Boolean(o))
          .map((o) => ({ id: o.id, text: o.text }));

        return {
          id: q.id,
          prompt: q.prompt,
          points: q.points,
          pointsAwarded: answer?.pointsAwarded ?? 0,
          isCorrect: answer?.isCorrect ?? false,
          selectedOptionIds: answer?.selectedOptionIds ?? [],
          correctOptionIds,
          options,
        };
      });

    return { ...base, questions };
  }
}
