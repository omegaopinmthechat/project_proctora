import { AttemptRepository, assertActiveAttemptAccess } from "./attempt.repository.js";
import { scoreAttempt } from "../quiz/scoring.js";
import type { Snapshot } from "../quiz/snapshot.js";
import {
  AttemptNotActiveError,
  AttemptExpiredError,
  AttemptNotSubmittedError,
  QuizValidationError,
} from "../quiz/quiz.errors.js";
import {
  SectionLockedError,
  SectionNotAvailableError,
} from "../coding/coding.errors.js";
import { evaluateAttemptSections } from "./sectionTiming.js";
import type { CodeLanguage } from "../coding/coding.constants.js";
import { NotFoundError, UnauthorizedError } from "../../core/errors/index.js";
import type { ProctorEventType } from "./proctorRules.js";
import type { DeviceClassHeadersInput } from "./enforcement.rules.js";
import type { DeviceReportInput } from "./enforcement.schema.js";

type LoadedAttempt = NonNullable<Awaited<ReturnType<AttemptRepository["findByIdForUser"]>>>;

export class AttemptService {
  private attemptRepo = new AttemptRepository();
  private readonly timeoutSaveGraceMs = 5_000;

  async startAttempt(
    quizId: string,
    userId: string,
    body: {
      fullscreenSupported?: boolean;
      proctoringAcknowledged?: boolean;
      device?: DeviceReportInput;
    } = {},
    context: {
      sid?: string;
      examTabId?: string;
      headers?: DeviceClassHeadersInput;
    } = {},
  ) {
    const res = await this.attemptRepo.startOrResumeAttempt(quizId, userId, body, context);
    const synced = await this.syncSectionDeadlineIfNeeded(res.attempt, new Date());
    return { attempt: synced, resumed: res.resumed };
  }

  private async syncSectionDeadlineIfNeeded(attempt: LoadedAttempt, now: Date): Promise<LoadedAttempt> {
    if (attempt.status !== "in_progress") return attempt;
    const snapshot = attempt.quizVersion.snapshot as unknown as Snapshot;
    const evaluated = evaluateAttemptSections(snapshot, attempt, now);
    if (!evaluated.autoFinishNotice) return attempt;

    await this.attemptRepo.applySectionAutoFinishIfNeeded(
      attempt.id,
      evaluated.autoFinishNotice.firstSectionFinishedAt,
      evaluated.autoFinishNotice.updatedExpiresAt,
    );
    return {
      ...attempt,
      firstSectionFinishedAt: evaluated.autoFinishNotice.firstSectionFinishedAt,
      expiresAt: evaluated.autoFinishNotice.updatedExpiresAt,
    };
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

    return this.attemptRepo.finalizeAttemptTransactional(attempt.id, {
      status: "auto_submitted",
      submittedAt: expiresAt,
    });
  }

  private async loadAttemptWithLazyExpiry(attemptId: string, userId: string) {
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

  async getAttempt(
    attemptId: string,
    userId: string,
    context: { sid?: string; examTabId?: string } = {},
  ) {
    let attempt = await this.loadAttemptWithLazyExpiry(attemptId, userId);
    if (attempt.status === "in_progress") {
      assertActiveAttemptAccess(attempt, context);
      attempt = await this.syncSectionDeadlineIfNeeded(attempt, new Date());
    }
    return attempt;
  }

  async getActiveExamAttempt(userId: string, sid: string | undefined) {
    if (!sid) {
      throw new UnauthorizedError("Login session expired; please refresh your session");
    }

    const now = new Date();
    const attempt = await this.attemptRepo.findActiveNewTabAttemptForSession(userId, sid);
    if (!attempt) {
      return { active: null, serverNow: now.toISOString() };
    }

    if (attempt.expiresAt && now >= attempt.expiresAt) {
      await this.finalizeIfExpired(attempt, now);
      return { active: null, serverNow: new Date().toISOString() };
    }

    return {
      active: {
        attemptId: attempt.id,
        quizId: attempt.quizId,
        quizSlug: attempt.quiz.shareSlug,
        title: attempt.quiz.title,
        startedAt: attempt.startedAt.toISOString(),
        expiresAt: attempt.expiresAt?.toISOString() ?? null,
      },
      serverNow: now.toISOString(),
    };
  }

  async terminateAttempt(attemptId: string, userId: string, sid: string | undefined) {
    if (!sid) {
      throw new UnauthorizedError("Login session expired; please refresh your session");
    }
    return this.attemptRepo.terminateAttemptFromOtherDevice(attemptId, userId, sid);
  }

  async autosaveAnswer(
    attemptId: string,
    questionId: string,
    userId: string,
    selectedOptionIds: string[],
    context: { sid?: string; examTabId?: string } = {},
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
      throw new AttemptNotActiveError(
        attempt.terminationReason ? { terminationReason: attempt.terminationReason } : undefined,
      );
    }

    assertActiveAttemptAccess(attempt, context);

    const snapshot = attempt.quizVersion.snapshot as unknown as Snapshot;
    const evaluated = evaluateAttemptSections(snapshot, attempt, now);
    if (evaluated.autoFinishNotice) {
      await this.attemptRepo.applySectionAutoFinishIfNeeded(
        attempt.id,
        evaluated.autoFinishNotice.firstSectionFinishedAt,
        evaluated.autoFinishNotice.updatedExpiresAt,
      );
    }
    if (evaluated.locked.has("mcq")) {
      throw new SectionLockedError();
    }
    if (evaluated.unavailable.has("mcq")) {
      throw new SectionNotAvailableError();
    }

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

  private validateSelectedAnswersMap(
    snapshot: Snapshot,
    selectedAnswers: Record<string, string[]>,
  ) {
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
  }

  async autoSubmitWithFinalAnswers(
    attemptId: string,
    userId: string,
    selectedAnswers: Record<string, string[]>,
    context: { sid?: string; examTabId?: string } = {},
  ) {
    const attempt = await this.attemptRepo.findByIdForUser(attemptId, userId);
    if (!attempt) throw new NotFoundError("Attempt not found");
    if (attempt.status !== "in_progress") {
      if (attempt.terminationReason === "terminated_from_other_device") {
        throw new AttemptNotActiveError({ terminationReason: attempt.terminationReason });
      }
      return this.buildResultWithJobs(attempt);
    }
    assertActiveAttemptAccess(attempt, context);
    if (!attempt.expiresAt || Date.now() < attempt.expiresAt.getTime() - 2_000) {
      throw new QuizValidationError("Attempt has not reached its time limit");
    }

    const snapshot = attempt.quizVersion.snapshot as unknown as Snapshot;
    this.validateSelectedAnswersMap(snapshot, selectedAnswers);

    await this.attemptRepo.saveAnswersAndFinalizeExpired(attemptId, userId, selectedAnswers);

    const updated = await this.attemptRepo.findByIdForUser(attemptId, userId);
    if (!updated) throw new NotFoundError("Attempt not found");
    return this.buildResultWithJobs(updated);
  }

  async submitAttempt(
    attemptId: string,
    userId: string,
    selectedAnswers?: Record<string, string[]>,
    context: { sid?: string; examTabId?: string } = {},
  ) {
    const attempt = await this.attemptRepo.findByIdForUser(attemptId, userId);
    if (!attempt) throw new NotFoundError("Attempt not found");
    if (attempt.status !== "in_progress") {
      if (attempt.terminationReason === "terminated_from_other_device") {
        throw new AttemptNotActiveError({ terminationReason: attempt.terminationReason });
      }
      // Idempotent — already submitted or auto_submitted
      return this.buildResultWithJobs(attempt);
    }
    assertActiveAttemptAccess(attempt, context);

    const now = new Date();
    const pastGrace =
      attempt.expiresAt !== null &&
      now.getTime() > new Date(attempt.expiresAt).getTime() + this.timeoutSaveGraceMs;

    if (pastGrace) {
      await this.finalizeIfExpired(attempt, now);
      const updatedExpired = await this.attemptRepo.findByIdForUser(attemptId, userId);
      if (!updatedExpired) throw new NotFoundError("Attempt not found");
      return this.buildResultWithJobs(updatedExpired);
    }

    const answersToSave = selectedAnswers ?? {};
    const snapshot = attempt.quizVersion.snapshot as unknown as Snapshot;
    if (selectedAnswers) {
      this.validateSelectedAnswersMap(snapshot, answersToSave);
    }

    const isAutoSubmittedAtBoundary =
      attempt.expiresAt !== null && now >= new Date(attempt.expiresAt);

    await this.attemptRepo.saveAnswersAndFinalize(attempt.id, userId, answersToSave, {
      status: isAutoSubmittedAtBoundary ? "auto_submitted" : "submitted",
      submittedAt: isAutoSubmittedAtBoundary ? new Date(attempt.expiresAt!) : now,
    });

    const updated = await this.attemptRepo.findByIdForUser(attemptId, userId);
    if (!updated) throw new NotFoundError("Attempt not found");
    return this.buildResultWithJobs(updated);
  }

  async getAttemptResult(attemptId: string, userId: string) {
    const attempt = await this.loadAttemptWithLazyExpiry(attemptId, userId);
    if (attempt.status === "in_progress") {
      throw new AttemptNotSubmittedError();
    }
    return this.buildResultWithJobs(attempt);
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
    context: { sid?: string; examTabId?: string } = {},
  ) {
    return this.attemptRepo.recordProctorEvent(attemptId, userId, input, context);
  }

  async finishSection(
    attemptId: string,
    userId: string,
    section: "mcq" | "coding",
    context: { sid?: string; examTabId?: string } = {},
  ) {
    const attempt = await this.attemptRepo.finishFirstSection(
      attemptId,
      userId,
      section,
      context,
    );
    return this.buildTakerAttemptWithJobs(attempt);
  }

  async saveCodeDraft(
    attemptId: string,
    cqId: string,
    language: CodeLanguage,
    userId: string,
    code: string,
    context: { sid?: string; examTabId?: string } = {},
  ) {
    const attempt = await this.loadAttemptWithLazyExpiry(attemptId, userId);
    const now = new Date();
    if (attempt.status !== "in_progress") {
      if (attempt.terminationReason === "terminated_from_other_device") {
        throw new AttemptNotActiveError({ terminationReason: attempt.terminationReason });
      }
      if (attempt.status === "auto_submitted" && attempt.expiresAt && now >= attempt.expiresAt) {
        throw new AttemptExpiredError();
      }
      throw new AttemptNotActiveError(
        attempt.terminationReason ? { terminationReason: attempt.terminationReason } : undefined,
      );
    }

    assertActiveAttemptAccess(attempt, context);

    const snapshot = attempt.quizVersion.snapshot as unknown as Snapshot;
    const evaluated = evaluateAttemptSections(snapshot, attempt, now);
    if (evaluated.autoFinishNotice) {
      await this.attemptRepo.applySectionAutoFinishIfNeeded(
        attempt.id,
        evaluated.autoFinishNotice.firstSectionFinishedAt,
        evaluated.autoFinishNotice.updatedExpiresAt,
      );
    }

    if (evaluated.locked.has("coding")) {
      throw new SectionLockedError();
    }
    if (evaluated.unavailable.has("coding")) {
      throw new SectionNotAvailableError();
    }

    const codingQ = snapshot.codingQuestions?.find((c) => c.id === cqId);
    if (!codingQ) {
      throw new QuizValidationError("Coding question not found in this attempt");
    }

    const saved = await this.attemptRepo.upsertCodeDraft(attemptId, cqId, language, code);
    return { updatedAt: saved.updatedAt.toISOString() };
  }

  async buildTakerAttemptWithJobs(attempt: LoadedAttempt, resumed?: boolean) {
    const snapshot = attempt.quizVersion.snapshot as unknown as Snapshot;
    const hasCoding = (snapshot.codingQuestions?.length ?? 0) > 0;
    const codingJobs = hasCoding
      ? await this.attemptRepo.findCodingSubmitJobsForAttempt(attempt.id)
      : [];
    return this.buildTakerAttempt(attempt, resumed, codingJobs);
  }

  /**
   * Build taker-safe active attempt payload ordered by `questionOrder` / `optionOrders`.
   * NEVER includes `isCorrect`, `pointsAwarded`, hidden tests, or `referenceSolution`.
   */
  buildTakerAttempt(
    attempt: LoadedAttempt,
    resumed?: boolean,
    codingSubmitJobs: Array<{
      codingQuestionId: string;
      status: string;
      earnedWeight: number | null;
      totalWeight: number | null;
    }> = [],
  ) {
    const snapshot = attempt.quizVersion.snapshot as unknown as Snapshot;
    const now = new Date();
    const evaluated = evaluateAttemptSections(snapshot, attempt, now);
    const mcqAccessible = evaluated.accessible.has("mcq");
    const codingAccessible = evaluated.accessible.has("coding");

    const questionOrder = Array.isArray(attempt.questionOrder)
      ? (attempt.questionOrder as string[])
      : snapshot.questions.map((q) => q.id);
    const optionOrders =
      attempt.optionOrders && typeof attempt.optionOrders === "object"
        ? (attempt.optionOrders as Record<string, string[]>)
        : {};

    const questionById = new Map(snapshot.questions.map((q) => [q.id, q]));
    const orderedQuestions = mcqAccessible
      ? questionOrder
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
          })
      : [];

    const answers = mcqAccessible
      ? Object.fromEntries(attempt.answers.map((a) => [a.questionId, a.selectedOptionIds]))
      : {};

    const snapshotCoding = [...(snapshot.codingQuestions ?? [])].sort(
      (a, b) => a.position - b.position,
    );
    const codingQuestions = codingAccessible
      ? snapshotCoding.map((cq) => ({
          id: cq.id,
          title: cq.title,
          statement: cq.statement,
          inputFormat: cq.inputFormat,
          outputFormat: cq.outputFormat,
          constraints: cq.constraints,
          timeLimitMs: cq.timeLimitMs,
          memoryLimitMb: cq.memoryLimitMb,
          points: cq.tests.reduce((acc, t) => acc + t.weight, 0),
          starterCode: cq.starterCode ?? {},
          sampleTests: [...cq.tests]
            .filter((t) => t.isSample)
            .sort((a, b) => a.position - b.position)
            .map((t) => ({ input: t.input, expectedOutput: t.expectedOutput })),
        }))
      : [];

    const accessibleCodingIds = new Set(codingQuestions.map((c) => c.id));
    const drafts: Record<string, Record<string, string>> = {};
    if (codingAccessible && Array.isArray(attempt.codeDrafts)) {
      for (const draft of attempt.codeDrafts) {
        if (!accessibleCodingIds.has(draft.codingQuestionId)) continue;
        if (!drafts[draft.codingQuestionId]) {
          drafts[draft.codingQuestionId] = {};
        }
        drafts[draft.codingQuestionId][draft.language] = draft.code;
      }
    }

    const codingProgress: Record<
      string,
      { bestEarned: number; total: number; submissions: number }
    > = {};
    if (codingAccessible) {
      for (const cq of snapshotCoding) {
        const total = cq.tests.reduce((acc, t) => acc + t.weight, 0);
        const qJobs = codingSubmitJobs.filter((j) => j.codingQuestionId === cq.id);
        const bestEarned = qJobs.reduce((best, j) => {
          if (j.status === "completed" && typeof j.earnedWeight === "number") {
            return Math.max(best, j.earnedWeight);
          }
          return best;
        }, 0);
        codingProgress[cq.id] = {
          bestEarned,
          total,
          submissions: qJobs.length,
        };
      }
    }

    return {
      attemptId: attempt.id,
      quizId: attempt.quizId,
      title: attempt.quiz.title,
      status: attempt.status as "in_progress",
      startedAt: attempt.startedAt.toISOString(),
      expiresAt: attempt.expiresAt?.toISOString() ?? null,
      serverNow: now.toISOString(),
      ...(resumed !== undefined ? { resumed } : {}),
      proctor:
        attempt.proctorMode !== null && attempt.maxViolations !== null
          ? {
              mode: attempt.proctorMode,
              violationCount: attempt.violationCount,
              maxViolations: attempt.maxViolations,
            }
          : null,
      enforcement:
        attempt.proctorMode !== null && attempt.maxViolations !== null
          ? {
              deviceClass: attempt.deviceClass ?? "desktop",
              checkMultiScreen: attempt.checkMultiScreen,
              checkVirtualMachine: attempt.checkVirtualMachine,
              requireNewTab: attempt.requireNewTab,
              consoleLockdown: attempt.consoleLockdown,
            }
          : null,
      sections: evaluated.sections,
      questions: orderedQuestions,
      answers,
      codingQuestions,
      drafts,
      codingProgress,
    };
  }

  async buildResultWithJobs(attempt: LoadedAttempt) {
    const snapshot = attempt.quizVersion.snapshot as unknown as Snapshot;
    const hasCoding = (snapshot.codingQuestions?.length ?? 0) > 0;
    const codingJobs =
      hasCoding && snapshot.settings.resultDisplay === "score_and_answers"
        ? await this.attemptRepo.findCodingSubmitJobsForAttempt(attempt.id)
        : [];
    return this.buildResult(attempt, codingJobs);
  }

  buildResult(
    attempt: LoadedAttempt,
    codingSubmitJobs: Array<{
      codingQuestionId: string;
      status: string;
      language: CodeLanguage;
      code: string | null;
      result: unknown;
      earnedWeight: number | null;
      totalWeight: number | null;
    }> = [],
  ) {
    const snapshot = attempt.quizVersion.snapshot as unknown as Snapshot;
    const answersByQuestionId = new Map(
      attempt.answers.map((a) => [a.questionId, a]),
    );

    const hasMcq = snapshot.questions.length > 0;
    const hasCoding = (snapshot.codingQuestions?.length ?? 0) > 0;
    const sections = {
      ...(hasMcq
        ? {
            mcq: {
              score: attempt.mcqScore ?? attempt.score ?? 0,
              max: attempt.mcqMaxScore ?? attempt.maxScore ?? 0,
            },
          }
        : {}),
      ...(hasCoding
        ? {
            coding: {
              score: attempt.codingScore ?? 0,
              max:
                attempt.codingMaxScore ??
                snapshot.codingQuestions.reduce(
                  (sum, cq) => sum + cq.tests.reduce((tSum, t) => tSum + t.weight, 0),
                  0,
                ),
            },
          }
        : {}),
    };

    const savedQuestionCount = attempt.answers.length;
    const answeredQuestionCount = attempt.answers.filter(
      (a) => a.selectedOptionIds.length > 0,
    ).length;

    const base = {
      attemptId: attempt.id,
      quizId: attempt.quizId,
      title: attempt.quiz.title,
      status: attempt.status as "submitted" | "auto_submitted",
      score: attempt.score ?? 0,
      maxScore: attempt.maxScore ?? 0,
      sections,
      submittedAt: attempt.submittedAt!.toISOString(),
      resultDisplay: snapshot.settings.resultDisplay,
      terminationReason: attempt.terminationReason ?? null,
      persistence: {
        saved: true as const,
        verifiedInDb: true as const,
        attemptStatus: attempt.status as "submitted" | "auto_submitted",
        savedQuestionCount,
        answeredQuestionCount,
        totalMcqQuestions: snapshot.questions.length,
        savedAt: attempt.submittedAt!.toISOString(),
        message:
          snapshot.questions.length > 0
            ? `Database save verified: ${answeredQuestionCount} of ${snapshot.questions.length} MCQ answers persisted.`
            : "Database submission verified.",
      },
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

    const sortedCoding = [...(snapshot.codingQuestions ?? [])].sort(
      (a, b) => a.position - b.position,
    );
    const codingQuestions = sortedCoding.map((cq) => {
      const points = cq.tests.reduce((acc, t) => acc + t.weight, 0);
      const completed = codingSubmitJobs.filter(
        (j) => j.codingQuestionId === cq.id && j.status === "completed",
      );

      let bestJob: (typeof completed)[number] | undefined;
      for (const job of completed) {
        if (!bestJob || (job.earnedWeight ?? 0) > (bestJob.earnedWeight ?? 0)) {
          bestJob = job;
        }
      }

      const rawTests =
        ((bestJob?.result as { tests?: Array<{ index: number; verdict: string }> } | null)
          ?.tests) ?? [];

      return {
        id: cq.id,
        title: cq.title,
        points,
        earned: bestJob ? (bestJob.earnedWeight ?? 0) : 0,
        ...(bestJob
          ? {
              bestSubmission: {
                language: bestJob.language,
                code: bestJob.code ?? "",
                tests: rawTests.map((t) => ({ index: t.index, verdict: t.verdict })),
              },
            }
          : {}),
      };
    });

    return { ...base, questions, codingQuestions };
  }
}
