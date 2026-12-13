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
        checkMultiScreen: true,
        checkVirtualMachine: true,
        requireNewTab: true,
        consoleLockdown: true,
        sectionMode: true,
        sectionOrder: true,
        timingMode: true,
        mcqDurationSeconds: true,
        codingDurationSeconds: true,
        _count: { select: { questions: true, codingQuestions: true } },
        versions: {
          orderBy: { versionNumber: "desc" },
          take: 1,
          select: { snapshot: true },
        },
      },
    });
  }

  async listPublicQuizCandidates() {
    return prisma.quiz.findMany({
      where: {
        status: "published",
        listedPublicly: true,
        deleted: false,
      },
      orderBy: { createdAt: "desc" },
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
        shareSlug: true,
        allowedEmailDomains: true,
        allowedEmails: true,
        sectionMode: true,
        sectionOrder: true,
        timingMode: true,
        createdAt: true,
        _count: { select: { questions: true, codingQuestions: true } },
        versions: {
          orderBy: { versionNumber: "desc" },
          take: 1,
          select: { snapshot: true },
        },
      },
    });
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
