import { prisma } from "../../config/database.js";
import { NotFoundError } from "../../core/errors/index.js";
import {
  AttemptNotAutoSubmittedError,
  ProctorReviewAlreadyDoneError,
  ProctorReviewNotApplicableError,
} from "./quiz.errors.js";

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
    options: { page: number; pageSize: number },
  ) {
    const [attempts, total] = await Promise.all([
      prisma.attempt.findMany({
        where: { quizId },
        skip: (options.page - 1) * options.pageSize,
        take: options.pageSize,
        orderBy: { startedAt: "desc" },
        select: {
          id: true,
          attemptNumber: true,
          status: true,
          score: true,
          maxScore: true,
          startedAt: true,
          submittedAt: true,
          proctorMode: true,
          violationCount: true,
          maxViolations: true,
          proctorFlagged: true,
          terminationReason: true,
          flagDismissedAt: true,
          user: {
            select: {
              id: true,
              username: true,
              email: true,
            },
          },
        },
      }),
      prisma.attempt.count({ where: { quizId } }),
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
