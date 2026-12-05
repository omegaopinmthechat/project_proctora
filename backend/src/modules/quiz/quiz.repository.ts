import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../config/database.js";
import { randomBytes } from "crypto";

/** Generate a 22-char URL-safe base64 slug from 16 random bytes. */
export function generateSlug(): string {
  return randomBytes(16)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=/g, "")
    .slice(0, 22);
}

export interface CreateQuizData {
  ownerId: string;
  title: string;
  description?: string | null;
  topic?: string | null;
  subtopics?: string[];
  difficulty?: "easy" | "medium" | "hard" | null;
  durationSeconds: number | null;
  opensAt?: Date | null;
  closesAt?: Date | null;
  maxAttempts?: number | null;
  shuffleQuestions?: boolean;
  shuffleOptions?: boolean;
  resultDisplay?: "score_and_answers" | "score_only";
  listedPublicly?: boolean;
  allowedEmailDomains?: string[];
  allowedEmails?: string[];
  proctoringEnabled?: boolean;
  maxViolations?: number | null;
  checkMultiScreen?: boolean;
  checkVirtualMachine?: boolean;
  requireNewTab?: boolean;
  consoleLockdown?: boolean;
}

export interface CreateQuestionData {
  quizId: string;
  position: number;
  type: "single_choice" | "multi_choice";
  prompt: string;
  options: Array<{ id: string; text: string; isCorrect: boolean }>;
  points: number;
}

export class QuizRepository {
  async createQuizWithQuestions(
    data: CreateQuizData,
    questions: Array<Omit<CreateQuestionData, "quizId" | "position">>,
    idempotencyCreate?: Prisma.IdempotencyKeyCreateArgs["data"],
  ) {
    const slug = generateSlug();
    const questionsWithPositions = questions.map((q, idx) => ({
      ...q,
      position: idx,
    }));

    return prisma.$transaction(async (tx) => {
      const quiz = await tx.quiz.create({
        data: {
          ...data,
          shareSlug: slug,
          questions: { create: questionsWithPositions },
        },
        include: { questions: { orderBy: { position: "asc" } } },
      });

      if (idempotencyCreate) {
        // Update the response body with the actual quiz
        await tx.idempotencyKey.create({ 
          data: { 
            ...idempotencyCreate, 
            responseBody: { data: quiz } 
          } 
        });
      }

      return quiz;
    });
  }

  async findById(id: string) {
    return prisma.quiz.findUnique({
      where: { id, deleted: false },
      include: { questions: { orderBy: { position: "asc" } } },
    });
  }

  async findByIdForOwner(id: string, ownerId: string) {
    return prisma.quiz.findFirst({
      where: { id, ownerId, deleted: false },
      include: { questions: { orderBy: { position: "asc" } } },
    });
  }

  async listForOwner(
    ownerId: string,
    options: {
      page: number;
      pageSize: number;
      status?: "draft" | "published" | "unpublished" | "archived";
      includeArchived: boolean;
    },
  ) {
    const where: Prisma.QuizWhereInput = {
      ownerId,
      deleted: false,
    };
    if (options.status) {
      if (!options.includeArchived && options.status === "archived") {
        return { quizzes: [], total: 0 };
      }
      where.status = options.status;
    } else if (!options.includeArchived) {
      where.status = { not: "archived" };
    }

    const [quizzes, total] = await Promise.all([
      prisma.quiz.findMany({
        where,
        skip: (options.page - 1) * options.pageSize,
        take: options.pageSize,
        orderBy: { updatedAt: "desc" },
        select: {
          id: true,
          title: true,
          description: true,
          topic: true,
          difficulty: true,
          status: true,
          durationSeconds: true,
          opensAt: true,
          closesAt: true,
          maxAttempts: true,
          shuffleQuestions: true,
          shuffleOptions: true,
          resultDisplay: true,
          shareSlug: true,
          listedPublicly: true,
          proctoringEnabled: true,
          maxViolations: true,
          checkMultiScreen: true,
          checkVirtualMachine: true,
          requireNewTab: true,
          consoleLockdown: true,
          revision: true,
          publishedRevision: true,
          currentVersionNumber: true,
          createdAt: true,
          updatedAt: true,
          _count: { select: { questions: true, attempts: true } },
        },
      }),
      prisma.quiz.count({ where }),
    ]);

    return { quizzes, total };
  }

  async updateQuiz(
    id: string,
    ownerId: string,
    data: Prisma.QuizUpdateInput,
    revision: number,
  ) {
    return prisma.quiz.update({
      where: { id, ownerId, deleted: false, revision },
      data: { ...data, revision: { increment: 1 } },
      include: { questions: { orderBy: { position: "asc" } } },
    });
  }

  async publishQuiz(
    id: string,
    ownerId: string,
    revision: number,
    versionNumber: number,
    snapshot: Prisma.InputJsonValue,
    idempotencyCreate?: {
      userId: string;
      key: string;
      route: string;
      requestHash: string;
    },
  ) {
    return prisma.$transaction(async (tx) => {
      const nextRevision = revision + 1;
      const quiz = await tx.quiz.update({
        where: { id, ownerId, deleted: false, revision },
        data: {
          status: "published",
          publishedRevision: nextRevision,
          currentVersionNumber: versionNumber,
          revision: { increment: 1 },
          versions: {
            create: {
              versionNumber,
              snapshot,
            },
          },
        },
        include: { questions: { orderBy: { position: "asc" } } },
      });

      const enriched = {
        ...quiz,
        hasUnpublishedChanges: false,
      };

      if (idempotencyCreate) {
        await tx.idempotencyKey.create({
          data: {
            ...idempotencyCreate,
            responseStatus: 200,
            responseBody: { data: enriched } as unknown as Prisma.InputJsonValue,
          },
        });
      }

      return enriched;
    });
  }

  async softDelete(id: string, ownerId: string, revision: number) {
    return prisma.quiz.update({
      where: { id, ownerId, deleted: false, revision },
      data: { deleted: true, revision: { increment: 1 } },
    });
  }

  async addQuestions(
    quizId: string,
    ownerId: string,
    questions: Array<Omit<CreateQuestionData, "quizId" | "position">>,
    revision: number,
  ) {
    return prisma.$transaction(async (tx) => {
      const existingCount = await tx.question.count({ where: { quizId } });
      const questionsWithPositions = questions.map((q, idx) => ({
        ...q,
        quizId,
        position: existingCount + idx,
      }));

      await tx.question.createMany({ data: questionsWithPositions });
      return tx.quiz.update({
        where: { id: quizId, ownerId, deleted: false, revision },
        data: { revision: { increment: 1 } },
        include: { questions: true },
      });
    });
  }

  async updateQuestion(
    quizId: string,
    questionId: string,
    ownerId: string,
    data: Prisma.QuestionUpdateInput,
    revision: number,
  ) {
    return prisma.$transaction(async (tx) => {
      await tx.question.update({
        where: { id: questionId, quizId },
        data,
      });
      return tx.quiz.update({
        where: { id: quizId, ownerId, deleted: false, revision },
        data: { revision: { increment: 1 } },
        include: { questions: true },
      });
    });
  }

  async deleteQuestion(
    quizId: string,
    questionId: string,
    ownerId: string,
    revision: number,
  ) {
    return prisma.$transaction(async (tx) => {
      await tx.question.delete({ where: { id: questionId, quizId } });
      // Re‑pack positions
      const remaining = await tx.question.findMany({
        where: { quizId },
        orderBy: { position: "asc" },
      });
      for (let i = 0; i < remaining.length; i++) {
        await tx.question.update({
          where: { id: remaining[i].id },
          data: { position: i },
        });
      }
      return tx.quiz.update({
        where: { id: quizId, ownerId, deleted: false, revision },
        data: { revision: { increment: 1 } },
        include: { questions: true },
      });
    });
  }

  async reorderQuestions(
    quizId: string,
    ownerId: string,
    questionIds: string[],
    revision: number,
  ) {
    return prisma.$transaction(async (tx) => {
      const existing = await tx.question.findMany({
        where: { quizId },
        select: { id: true },
      });
      const existingIds = new Set(existing.map((q) => q.id));
      if (
        questionIds.length !== existingIds.size ||
        !questionIds.every((id) => existingIds.has(id))
      ) {
        throw new Error("questionIds must be a permutation of current question ids");
      }

      for (let i = 0; i < questionIds.length; i++) {
        await tx.question.update({
          where: { id: questionIds[i], quizId },
          data: { position: i },
        });
      }

      return tx.quiz.update({
        where: { id: quizId, ownerId, deleted: false, revision },
        data: { revision: { increment: 1 } },
        include: { questions: true },
      });
    });
  }

  async getRevision(id: string, ownerId: string) {
    const quiz = await prisma.quiz.findFirst({
      where: { id, ownerId, deleted: false },
      select: { revision: true },
    });
    return quiz?.revision;
  }

  async findQuestionById(quizId: string, questionId: string) {
    return prisma.question.findFirst({
      where: { id: questionId, quizId },
      select: { id: true, type: true, options: true },
    });
  }

  async getUpdateState(id: string, ownerId: string) {
    return prisma.quiz.findFirst({
      where: { id, ownerId, deleted: false },
      select: {
        revision: true,
        proctoringEnabled: true,
        maxViolations: true,
        checkMultiScreen: true,
        checkVirtualMachine: true,
        requireNewTab: true,
        consoleLockdown: true,
      },
    });
  }
}
