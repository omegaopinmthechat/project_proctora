import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../config/database.js";

export class QuizDiscoveryRepository {
  async getUserEmail(userId: string): Promise<string | null> {
    const user = await prisma.user.findUnique({
      where: { id: userId, deleted: false },
      select: { email: true },
    });
    return user?.email ?? null;
  }

  async findPublishedBySlug(slug: string) {
    return prisma.quiz.findFirst({
      where: {
        shareSlug: slug,
        status: "published",
        deleted: false,
      },
      select: {
        id: true,
        ownerId: true,
        title: true,
        description: true,
        topic: true,
        subtopics: true,
        difficulty: true,
        durationSeconds: true,
        opensAt: true,
        closesAt: true,
        maxAttempts: true,
        shuffleQuestions: true,
        shuffleOptions: true,
        resultDisplay: true,
        allowedEmailDomains: true,
        allowedEmails: true,
        proctoringEnabled: true,
        maxViolations: true,
        _count: { select: { questions: true } },
      },
    });
  }

  async listPublicQuizzes(
    viewerId: string,
    viewerEmail: string,
    options: { page: number; pageSize: number },
  ) {
    const email = viewerEmail.trim().toLowerCase();
    const domain = email.includes("@") ? (email.split("@").at(-1) ?? "") : "";

    const where: Prisma.QuizWhereInput = {
      status: "published",
      listedPublicly: true,
      deleted: false,
      OR: [
        { ownerId: viewerId },
        {
          AND: [
            { allowedEmailDomains: { isEmpty: true } },
            { allowedEmails: { isEmpty: true } },
          ],
        },
        ...(domain ? [{ allowedEmailDomains: { has: domain } }] : []),
        { allowedEmails: { has: email } },
      ],
    };

    const [quizzes, total] = await Promise.all([
      prisma.quiz.findMany({
        where,
        skip: (options.page - 1) * options.pageSize,
        take: options.pageSize,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          title: true,
          description: true,
          topic: true,
          subtopics: true,
          difficulty: true,
          durationSeconds: true,
          opensAt: true,
          closesAt: true,
          maxAttempts: true,
          shuffleQuestions: true,
          shuffleOptions: true,
          resultDisplay: true,
          shareSlug: true,
          createdAt: true,
          _count: { select: { questions: true } },
        },
      }),
      prisma.quiz.count({ where }),
    ]);

    return { quizzes, total };
  }

  async countUserAttempts(quizId: string, userId: string) {
    return prisma.attempt.count({
      where: {
        quizId,
        userId,
        status: { in: ["submitted", "auto_submitted"] },
      },
    });
  }

  async findUserAttemptGrant(quizId: string, userId: string) {
    return prisma.attemptGrant.findUnique({
      where: { quizId_userId: { quizId, userId } },
      select: { extraAttempts: true },
    });
  }

  async findActiveAttempt(quizId: string, userId: string) {
    return prisma.attempt.findFirst({
      where: {
        quizId,
        userId,
        status: "in_progress",
      },
      include: {
        quizVersion: true,
        answers: true,
      },
    });
  }
}
