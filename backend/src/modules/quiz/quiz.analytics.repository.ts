import { prisma } from "../../config/database.js";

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
}
