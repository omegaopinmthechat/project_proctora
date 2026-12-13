import { prisma } from "../../config/database.js";
import { NotFoundError } from "../../core/errors/index.js";
import {
  AttemptNotAutoSubmittedError,
  ProctorReviewAlreadyDoneError,
  ProctorReviewNotApplicableError,
} from "./quiz.errors.js";

export type AttemptFlag =
  | "vm_suspected"
  | "multi_screen"
  | "devtools"
  | "terminated_other_device";

export function deriveAttemptFlags(attempt: {
  vmVerdict: string | null;
  terminationReason: string | null;
  events: Array<{ type: string }>;
}): AttemptFlag[] {
  const flags: AttemptFlag[] = [];
  if (attempt.vmVerdict === "weak" || attempt.vmVerdict === "unknown") {
    flags.push("vm_suspected");
  }
  if (attempt.events.some((e) => e.type === "multi_screen_detected")) {
    flags.push("multi_screen");
  }
  if (attempt.events.some((e) => e.type === "devtools_detected")) {
    flags.push("devtools");
  }
  if (attempt.terminationReason === "terminated_from_other_device") {
    flags.push("terminated_other_device");
  }
  return flags;
}
export class QuizAnalyticsRepository {
  async findQuizForOwner(quizId: string, ownerId: string) {
    return prisma.quiz.findFirst({
      where: { id: quizId, ownerId, deleted: false },
      select: {
        id: true,
        title: true,
        currentVersionNumber: true,
      },
    });
  }

  async findExpiredActiveAttemptsForQuiz(quizId: string, now: Date) {
    return prisma.attempt.findMany({
      where: {
        quizId,
        status: "in_progress",
        expiresAt: { lte: now },
      },
      include: {
        quizVersion: true,
        answers: true,
      },
    });
  }

  async listQuizAttempts(
    quizId: string,
    options: { page: number; pageSize: number; quizVersionId?: string },
  ) {
    const where = {
      quizId,
      ...(options.quizVersionId ? { quizVersionId: options.quizVersionId } : {}),
    };

    const [attempts, total] = await Promise.all([
      prisma.attempt.findMany({
        where,
        skip: (options.page - 1) * options.pageSize,
        take: options.pageSize,
        orderBy: { startedAt: "desc" },
        select: {
          id: true,
          attemptNumber: true,
          status: true,
          score: true,
          maxScore: true,
          mcqScore: true,
          mcqMaxScore: true,
          codingScore: true,
          codingMaxScore: true,
          quizVersion: { select: { snapshot: true } },
          startedAt: true,
          submittedAt: true,
          proctorMode: true,
          violationCount: true,
          maxViolations: true,
          proctorFlagged: true,
          terminationReason: true,
          flagDismissedAt: true,
          vmVerdict: true,
          flagsReviewedAt: true,
          events: {
            where: {
              type: { in: ["multi_screen_detected", "devtools_detected"] },
            },
            select: { type: true },
          },
          user: {
            select: {
              id: true,
              username: true,
              email: true,
            },
          },
        },
      }),
      prisma.attempt.count({ where }),
    ]);

    return { attempts, total };
  }

  async findQuizAttemptDetail(quizId: string, attemptId: string) {
    return prisma.attempt.findFirst({
      where: { id: attemptId, quizId },
      include: {
        user: {
          select: {
            id: true,
            username: true,
            email: true,
          },
        },
        quizVersion: true,
        answers: true,
        events: {
          orderBy: { createdAt: "asc" },
        },
      },
    });
  }

  async findQuizVersion(quizId: string, versionNumber: number) {
    return prisma.quizVersion.findUnique({
      where: {
        quizId_versionNumber: {
          quizId,
          versionNumber,
        },
      },
    });
  }

  async listAttemptsForVersionStats(quizVersionId: string) {
    return prisma.attempt.findMany({
      where: { quizVersionId },
      select: {
        id: true,
        status: true,
        score: true,
        maxScore: true,
        answers: {
          select: {
            questionId: true,
            selectedOptionIds: true,
            isCorrect: true,
          },
        },
      },
    });
  }

  async findSubmitJobsForAttempt(attemptId: string) {
    return prisma.codeJob.findMany({
      where: { attemptId, kind: "submit" },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        codingQuestionId: true,
        status: true,
        language: true,
        code: true,
        result: true,
        earnedWeight: true,
        totalWeight: true,
        createdAt: true,
        completedAt: true,
      },
    });
  }

  async findCompletedSubmitJobsForAttempts(attemptIds: string[]) {
    if (attemptIds.length === 0) return [];
    return prisma.codeJob.findMany({
      where: {
        attemptId: { in: attemptIds },
        kind: "submit",
        status: "completed",
      },
      select: {
        attemptId: true,
        codingQuestionId: true,
        earnedWeight: true,
      },
    });
  }

  async dismissFlagAndGrantAttempt(quizId: string, attemptId: string, ownerId: string) {
    return prisma.$transaction(async (tx) => {
      const quiz = await tx.quiz.findFirst({
        where: { id: quizId, ownerId, deleted: false },
        select: { id: true, maxAttempts: true },
      });
      if (!quiz) {
        throw new NotFoundError("Quiz not found");
      }

      const locked = await tx.$queryRaw<
        Array<{
          id: string;
          userId: string;
          proctorFlagged: boolean;
          flagDismissedAt: Date | null;
        }>
      >`
        SELECT id, "userId", "proctorFlagged", "flagDismissedAt"
        FROM "Attempt"
        WHERE id = ${attemptId} AND "quizId" = ${quizId}
        FOR UPDATE
      `;
      if (locked.length === 0) {
        throw new NotFoundError("Attempt not found");
      }

      const target = locked[0];
      if (!target.proctorFlagged) {
        throw new ProctorReviewNotApplicableError();
      }
      if (target.flagDismissedAt !== null) {
        throw new ProctorReviewAlreadyDoneError();
      }

      const now = new Date();
      await tx.attempt.update({
        where: { id: attemptId },
        data: { flagDismissedAt: now },
      });

      if (quiz.maxAttempts !== null) {
        await tx.attemptGrant.upsert({
          where: { quizId_userId: { quizId, userId: target.userId } },
          create: { quizId, userId: target.userId, extraAttempts: 1 },
          update: { extraAttempts: { increment: 1 } },
        });
      }
    });
  }

  async markAttemptFlagsReviewed(quizId: string, attemptId: string, ownerId: string) {
    return prisma.$transaction(async (tx) => {
      const quiz = await tx.quiz.findFirst({
        where: { id: quizId, ownerId, deleted: false },
        select: { id: true },
      });
      if (!quiz) {
        throw new NotFoundError("Quiz not found");
      }

      const locked = await tx.$queryRaw<
        Array<{
          id: string;
          vmVerdict: string | null;
          terminationReason: string | null;
          flagsReviewedAt: Date | null;
        }>
      >`
        SELECT
          id,
          "vmVerdict"::text AS "vmVerdict",
          "terminationReason"::text AS "terminationReason",
          "flagsReviewedAt"
        FROM "Attempt"
        WHERE id = ${attemptId} AND "quizId" = ${quizId}
        FOR UPDATE
      `;
      if (locked.length === 0) {
        throw new NotFoundError("Attempt not found");
      }

      const target = locked[0];
      const enforcementEvents = await tx.proctorEvent.findMany({
        where: {
          attemptId,
          type: { in: ["multi_screen_detected", "devtools_detected"] },
        },
        select: { type: true },
      });

      const flags = deriveAttemptFlags({
        vmVerdict: target.vmVerdict,
        terminationReason: target.terminationReason,
        events: enforcementEvents,
      });
      if (flags.length === 0) {
        throw new ProctorReviewNotApplicableError();
      }
      if (target.flagsReviewedAt !== null) {
        throw new ProctorReviewAlreadyDoneError();
      }

      await tx.attempt.update({
        where: { id: attemptId },
        data: { flagsReviewedAt: new Date() },
      });
    });
  }

  async grantExtraAttemptForAutoSubmitted(
    quizId: string,
    attemptId: string,
    ownerId: string,
  ) {
    return prisma.$transaction(async (tx) => {
      const quiz = await tx.quiz.findFirst({
        where: { id: quizId, ownerId, deleted: false },
        select: { id: true, maxAttempts: true },
      });
      if (!quiz) {
        throw new NotFoundError("Quiz not found");
      }

      const locked = await tx.$queryRaw<
        Array<{
          id: string;
          userId: string;
          status: string;
        }>
      >`
        SELECT id, "userId", status::text AS status
        FROM "Attempt"
        WHERE id = ${attemptId} AND "quizId" = ${quizId}
        FOR UPDATE
      `;
      if (locked.length === 0) {
        throw new NotFoundError("Attempt not found");
      }

      const target = locked[0];
      if (target.status !== "auto_submitted") {
        throw new AttemptNotAutoSubmittedError();
      }

      let extraAttempts = 0;
      if (quiz.maxAttempts !== null) {
        const grant = await tx.attemptGrant.upsert({
          where: { quizId_userId: { quizId, userId: target.userId } },
          create: { quizId, userId: target.userId, extraAttempts: 1 },
          update: { extraAttempts: { increment: 1 } },
          select: { extraAttempts: true },
        });
        extraAttempts = grant.extraAttempts;
      }

      const attemptsUsed = await tx.attempt.count({
        where: {
          quizId,
          userId: target.userId,
          status: { in: ["submitted", "auto_submitted"] },
        },
      });

      const remainingAttempts =
        quiz.maxAttempts !== null
          ? Math.max(0, quiz.maxAttempts + extraAttempts - attemptsUsed)
          : null;

      return {
        attemptId: target.id,
        userId: target.userId,
        status: target.status as "auto_submitted",
        maxAttempts: quiz.maxAttempts,
        extraAttempts,
        attemptsUsed,
        remainingAttempts,
      };
    });
  }
}
