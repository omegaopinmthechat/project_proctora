import { QuizAnalyticsRepository, deriveAttemptFlags } from "./quiz.analytics.repository.js";
import { AttemptService } from "../attempts/attempt.service.js";
import type { Snapshot } from "./snapshot.js";
import { NotFoundError } from "../../core/errors/index.js";

function formatCreatorProctorFields(a: {
  proctorMode: string | null;
  violationCount: number;
  maxViolations: number | null;
  proctorFlagged: boolean;
  terminationReason: string | null;
  flagDismissedAt: Date | null;
  vmVerdict: string | null;
  flagsReviewedAt: Date | null;
  events: Array<{ type: string }>;
}) {
  return {
    proctorMode: a.proctorMode,
    violationCount: a.violationCount,
    maxViolations: a.maxViolations,
    proctorFlagged: a.proctorFlagged,
    terminationReason: a.terminationReason,
    flagDismissedAt: a.flagDismissedAt?.toISOString() ?? null,
    vmVerdict: a.vmVerdict,
    flagsReviewedAt: a.flagsReviewedAt?.toISOString() ?? null,
    flags: deriveAttemptFlags(a),
  };
}

export class QuizAnalyticsService {
  private repository = new QuizAnalyticsRepository();
  private attemptService = new AttemptService();

  private async lazyFinalizeQuizAttempts(quizId: string) {
    const now = new Date();
    const expired = await this.repository.findExpiredActiveAttemptsForQuiz(quizId, now);
    for (const attempt of expired) {
      await this.attemptService.finalizeIfExpired(attempt, now);
    }
  }

  async listQuizAttempts(
    quizId: string,
    ownerId: string,
    options: { page: number; pageSize: number; versionNumber?: number },
  ) {
    const quiz = await this.repository.findQuizForOwner(quizId, ownerId);
    if (!quiz) throw new NotFoundError("Quiz not found");

    await this.lazyFinalizeQuizAttempts(quizId);

    const targetVersionNumber = options.versionNumber ?? quiz.currentVersionNumber;
    let quizVersionId: string | undefined;
    if (targetVersionNumber !== null) {
      const version = await this.repository.findQuizVersion(quizId, targetVersionNumber);
      if (!version) throw new NotFoundError("Quiz version not found");
      quizVersionId = version.id;
    }

    const { attempts, total } = await this.repository.listQuizAttempts(quizId, {
      page: options.page,
      pageSize: options.pageSize,
      quizVersionId,
    });
    const data = attempts.map((a) => {
      const snap = a.quizVersion?.snapshot as unknown as Snapshot | undefined;
      const hasMcq = (snap?.questions?.length ?? 0) > 0;
      const hasCoding = (snap?.codingQuestions?.length ?? 0) > 0;
      const sections = {
        ...(hasMcq
          ? { mcq: { score: a.mcqScore ?? null, max: a.mcqMaxScore ?? null } }
          : {}),
        ...(hasCoding
          ? { coding: { score: a.codingScore ?? null, max: a.codingMaxScore ?? null } }
          : {}),
      };

      return {
        attemptId: a.id,
        user: a.user,
        attemptNumber: a.attemptNumber,
        status: a.status,
        score: a.score,
        maxScore: a.maxScore,
        sections,
        startedAt: a.startedAt.toISOString(),
        submittedAt: a.submittedAt?.toISOString() ?? null,
        ...formatCreatorProctorFields(a),
      };
    });

    return { attempts: data, total };
  }

  async getQuizAttemptDetail(quizId: string, attemptId: string, ownerId: string) {
    const quiz = await this.repository.findQuizForOwner(quizId, ownerId);
    if (!quiz) throw new NotFoundError("Quiz not found");

    let attempt = await this.repository.findQuizAttemptDetail(quizId, attemptId);
    if (!attempt) throw new NotFoundError("Attempt not found");

    const now = new Date();
    const expiredNow = await this.attemptService.finalizeIfExpired(attempt, now);
    if (expiredNow) {
      attempt = await this.repository.findQuizAttemptDetail(quizId, attemptId);
      if (!attempt) throw new NotFoundError("Attempt not found");
    }

    const snapshot = attempt.quizVersion.snapshot as unknown as Snapshot;
    const answersByQuestionId = new Map(
      attempt.answers.map((a) => [a.questionId, a]),
    );

    const questionOrder = Array.isArray(attempt.questionOrder)
      ? (attempt.questionOrder as string[])
      : snapshot.questions.map((q) => q.id);
    const optionOrders =
      attempt.optionOrders && typeof attempt.optionOrders === "object"
        ? (attempt.optionOrders as Record<string, string[]>)
        : {};
    const questionById = new Map(snapshot.questions.map((q) => [q.id, q]));

    // Owner always sees full question/answer breakdown and proctor events (§4.11 / O6)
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
          .map((o) => ({ id: o.id, text: o.text, isCorrect: o.isCorrect }));

        return {
          id: q.id,
          position: q.position,
          type: q.type,
          prompt: q.prompt,
          points: q.points,
          pointsAwarded:
            attempt.status === "in_progress" ? null : (answer?.pointsAwarded ?? 0),
          isCorrect:
            attempt.status === "in_progress" ? null : (answer?.isCorrect ?? false),
          selectedOptionIds: answer?.selectedOptionIds ?? [],
          correctOptionIds,
          options,
        };
      });

    const submitJobs =
      (snapshot.codingQuestions?.length ?? 0) > 0
        ? await this.repository.findSubmitJobsForAttempt(attempt.id)
        : [];
    const sortedCoding = [...(snapshot.codingQuestions ?? [])].sort(
      (a, b) => a.position - b.position,
    );

    const hasMcq = snapshot.questions.length > 0;
    const hasCoding = sortedCoding.length > 0;
    const mcqMaxFallback = snapshot.questions.reduce((s, q) => s + q.points, 0);
    const codingMaxFallback = sortedCoding.reduce(
      (s, cq) => s + cq.tests.reduce((ts, t) => ts + t.weight, 0),
      0,
    );
    const sections = {
      ...(hasMcq
        ? {
            mcq: {
              score: attempt.mcqScore ?? null,
              max: attempt.mcqMaxScore ?? (attempt.status === "in_progress" ? mcqMaxFallback : null),
            },
          }
        : {}),
      ...(hasCoding
        ? {
            coding: {
              score: attempt.codingScore ?? null,
              max:
                attempt.codingMaxScore ??
                (attempt.status === "in_progress" ? codingMaxFallback : null),
            },
          }
        : {}),
    };

    const codingQuestions = sortedCoding.map((cq) => {
      const cqSubmissions = submitJobs.filter((j) => j.codingQuestionId === cq.id);
      const total = cq.tests.reduce((acc, t) => acc + t.weight, 0);
      const bestEarned = cqSubmissions.reduce((best, j) => {
        if (j.status === "completed" && typeof j.earnedWeight === "number") {
          return Math.max(best, j.earnedWeight);
        }
        return best;
      }, 0);

      return {
        id: cq.id,
        position: cq.position,
        title: cq.title,
        points: total,
        earned: attempt.status === "in_progress" ? null : bestEarned,
        submissions: cqSubmissions.map((j) => {
          const parsedResult = j.result as {
            compile?: { ok: boolean; output: string };
            tests?: Array<{ index: number; verdict: string; timeMs: number }>;
          } | null;
          const rawTests = parsedResult?.tests ?? [];
          const timeMs = rawTests.reduce((acc, t) => acc + (t.timeMs ?? 0), 0);
          return {
            jobId: j.id,
            status: j.status,
            language: j.language,
            code: j.code ?? "",
            earnedWeight: j.earnedWeight ?? 0,
            totalWeight: j.totalWeight ?? total,
            timeMs,
            compile: parsedResult?.compile ?? null,
            tests: rawTests.map((t) => ({
              index: t.index,
              verdict: t.verdict,
              timeMs: t.timeMs,
            })),
            createdAt: j.createdAt.toISOString(),
            completedAt: j.completedAt?.toISOString() ?? null,
          };
        }),
      };
    });

    const formattedEvents = attempt.events.map((e) => ({
      id: e.id,
      type: e.type,
      detail: e.detail,
      counted: e.counted,
      clientOccurredAt: e.clientOccurredAt?.toISOString() ?? null,
      createdAt: e.createdAt.toISOString(),
    }));

    return {
      attemptId: attempt.id,
      quizId: attempt.quizId,
      quizTitle: quiz.title,
      quizVersionId: attempt.quizVersionId,
      versionNumber: attempt.quizVersion.versionNumber,
      user: attempt.user,
      attemptNumber: attempt.attemptNumber,
      status: attempt.status,
      score: attempt.score,
      maxScore: attempt.maxScore,
      sections,
      startedAt: attempt.startedAt.toISOString(),
      expiresAt: attempt.expiresAt?.toISOString() ?? null,
      submittedAt: attempt.submittedAt?.toISOString() ?? null,
      ...formatCreatorProctorFields(attempt),
      deviceReport: attempt.deviceReport ?? null,
      resultDisplay: snapshot.settings.resultDisplay,
      questions,
      codingQuestions,
      events: formattedEvents,
      proctorEvents: formattedEvents,
    };
  }

  async reviewProctorAttempt(
    quizId: string,
    attemptId: string,
    ownerId: string,
    action: "dismiss_and_grant_attempt" | "mark_reviewed" = "dismiss_and_grant_attempt",
  ) {
    if (action === "mark_reviewed") {
      await this.repository.markAttemptFlagsReviewed(quizId, attemptId, ownerId);
    } else {
      await this.repository.dismissFlagAndGrantAttempt(quizId, attemptId, ownerId);
    }
    return this.getQuizAttemptDetail(quizId, attemptId, ownerId);
  }

  async grantFreshAttempt(quizId: string, attemptId: string, ownerId: string) {
    return this.repository.grantExtraAttemptForAutoSubmitted(quizId, attemptId, ownerId);
  }

  async getQuizStats(quizId: string, ownerId: string, requestedVersionNumber?: number) {
    const quiz = await this.repository.findQuizForOwner(quizId, ownerId);
    if (!quiz) throw new NotFoundError("Quiz not found");

    await this.lazyFinalizeQuizAttempts(quizId);

    const versionNumber = requestedVersionNumber ?? quiz.currentVersionNumber;
    if (versionNumber === null) {
      return {
        versionNumber: null,
        attemptCount: 0,
        submittedCount: 0,
        averageScore: null,
        perQuestion: [],
        codingPerQuestion: [],
      };
    }

    const version = await this.repository.findQuizVersion(quizId, versionNumber);
    if (!version) throw new NotFoundError("Quiz version not found");

    const snapshot = version.snapshot as unknown as Snapshot;
    const attempts = await this.repository.listAttemptsForVersionStats(version.id);

    const attemptCount = attempts.length;
    const finalizedAttempts = attempts.filter((a) => a.status !== "in_progress");
    const submittedCount = finalizedAttempts.length;

    const totalScore = finalizedAttempts.reduce((sum, a) => sum + (a.score ?? 0), 0);
    const averageScore =
      submittedCount > 0 ? Number((totalScore / submittedCount).toFixed(2)) : null;

    const sortedQuestions = [...snapshot.questions].sort((a, b) => a.position - b.position);

    const perQuestion = sortedQuestions.map((q) => {
      const optionCounts: Record<string, number> = {};
      for (const opt of q.options) {
        optionCounts[opt.id] = 0;
      }

      let answeredCount = 0;
      let correctCount = 0;

      for (const attempt of finalizedAttempts) {
        const answer = attempt.answers.find((a) => a.questionId === q.id);
        if (answer && answer.selectedOptionIds.length > 0) {
          answeredCount += 1;
          for (const optId of answer.selectedOptionIds) {
            if (optId in optionCounts) {
              optionCounts[optId] += 1;
            }
          }
        }
        if (answer?.isCorrect === true) {
          correctCount += 1;
        }
      }

      const correctRate =
        submittedCount > 0 ? Number((correctCount / submittedCount).toFixed(4)) : 0;

      return {
        questionId: q.id,
        position: q.position,
        prompt: q.prompt,
        answeredCount,
        correctCount,
        correctRate,
        optionCounts,
      };
    });

    const sortedCoding = [...(snapshot.codingQuestions ?? [])].sort(
      (a, b) => a.position - b.position,
    );
    const finalizedIds = finalizedAttempts.map((a) => a.id);
    const completedSubmitJobs =
      sortedCoding.length > 0 && finalizedIds.length > 0
        ? await this.repository.findCompletedSubmitJobsForAttempts(finalizedIds)
        : [];

    const codingPerQuestion = sortedCoding.map((cq) => {
      const total = cq.tests.reduce((acc, t) => acc + t.weight, 0);
      let attempted = 0;
      let earnedSum = 0;

      for (const a of finalizedAttempts) {
        const qJobs = completedSubmitJobs.filter(
          (j) => j.attemptId === a.id && j.codingQuestionId === cq.id,
        );
        if (qJobs.length > 0) {
          attempted += 1;
          const best = qJobs.reduce(
            (m, j) => Math.max(m, j.earnedWeight ?? 0),
            0,
          );
          earnedSum += Math.min(total, Math.max(0, best));
        }
      }

      const averageEarned =
        submittedCount > 0 ? Number((earnedSum / submittedCount).toFixed(2)) : 0;

      return {
        codingQuestionId: cq.id,
        title: cq.title,
        attempted,
        averageEarned,
        total,
      };
    });

    return {
      versionNumber: version.versionNumber,
      attemptCount,
      submittedCount,
      averageScore,
      perQuestion,
      codingPerQuestion,
    };
  }
}
