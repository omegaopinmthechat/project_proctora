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
  sectionMode?: "free" | "sequential";
  sectionOrder?: "mcq_first" | "coding_first" | null;
  timingMode?: "single" | "per_section";
  mcqDurationSeconds?: number | null;
  codingDurationSeconds?: number | null;
}

export interface CreateCodingTestData {
  position: number;
  input: string;
  expectedOutput: string;
  isSample: boolean;
  weight: number;
}

export interface CreateCodingQuestionData {
  title: string;
  statement: string;
  inputFormat: string;
  outputFormat: string;
  constraints: string | null;
  timeLimitMs: number;
  memoryLimitMb: number;
  starterCode?: { python?: string; java?: string; cpp?: string } | null;
  referenceSolution?: { language: "python" | "java" | "cpp"; code: string } | null;
  tests: CreateCodingTestData[];
}

export const QUIZ_CREATOR_INCLUDE = {
  questions: { orderBy: { position: "asc" as const } },
  codingQuestions: {
    orderBy: { position: "asc" as const },
    include: { tests: { orderBy: { position: "asc" as const } } },
  },
} satisfies Prisma.QuizInclude;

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
    codingQuestions: CreateCodingQuestionData[] = [],
  ) {
    const slug = generateSlug();
    const questionsWithPositions = questions.map((q, idx) => ({
      ...q,
      position: idx,
    }));
    const codingWithPositions = codingQuestions.map((cq, idx) => ({
      title: cq.title,
      statement: cq.statement,
      inputFormat: cq.inputFormat,
      outputFormat: cq.outputFormat,
      constraints: cq.constraints,
      timeLimitMs: cq.timeLimitMs,
      memoryLimitMb: cq.memoryLimitMb,
      position: idx,
      ...(cq.starterCode !== undefined
        ? { starterCode: cq.starterCode as unknown as Prisma.InputJsonValue }
        : {}),
      ...(cq.referenceSolution !== undefined
        ? { referenceSolution: cq.referenceSolution as unknown as Prisma.InputJsonValue }
        : {}),
      tests: {
        create: cq.tests.map((t, tidx) => ({
          position: tidx,
          input: t.input,
          expectedOutput: t.expectedOutput,
          isSample: t.isSample,
          weight: t.weight,
        })),
      },
    }));

    return prisma.$transaction(async (tx) => {
      const quiz = await tx.quiz.create({
        data: {
          ...data,
          shareSlug: slug,
          questions: { create: questionsWithPositions },
          ...(codingWithPositions.length > 0
            ? { codingQuestions: { create: codingWithPositions } }
            : {}),
        },
        include: QUIZ_CREATOR_INCLUDE,
      });

      if (idempotencyCreate) {
        // Update the response body with the actual quiz
        await tx.idempotencyKey.create({
          data: {
            ...idempotencyCreate,
            responseBody: { data: quiz },
          },
        });
      }

      return quiz;
    });
  }

  async findById(id: string) {
    return prisma.quiz.findUnique({
      where: { id, deleted: false },
      include: QUIZ_CREATOR_INCLUDE,
    });
  }

  async findByIdForOwner(id: string, ownerId: string) {
    return prisma.quiz.findFirst({
      where: { id, ownerId, deleted: false },
      include: QUIZ_CREATOR_INCLUDE,
    });
  }

  async findQrMetaForOwner(id: string, ownerId: string) {
    return prisma.quiz.findFirst({
      where: { id, ownerId, deleted: false },
      select: {
        id: true,
        title: true,
        shareSlug: true,
        status: true,
      },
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
          sectionMode: true,
          sectionOrder: true,
          timingMode: true,
          mcqDurationSeconds: true,
          codingDurationSeconds: true,
          revision: true,
          publishedRevision: true,
          currentVersionNumber: true,
          createdAt: true,
          updatedAt: true,
          _count: { select: { questions: true, codingQuestions: true, attempts: true } },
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
      include: QUIZ_CREATOR_INCLUDE,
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
        include: QUIZ_CREATOR_INCLUDE,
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
        include: QUIZ_CREATOR_INCLUDE,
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
        include: QUIZ_CREATOR_INCLUDE,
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
        include: QUIZ_CREATOR_INCLUDE,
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
        include: QUIZ_CREATOR_INCLUDE,
      });
    });
  }

  async findCodingQuestionById(quizId: string, cqId: string) {
    return prisma.codingQuestion.findFirst({
      where: { id: cqId, quizId },
      include: { tests: { orderBy: { position: "asc" } } },
    });
  }

  async addCodingQuestions(
    quizId: string,
    ownerId: string,
    codingQuestions: CreateCodingQuestionData[],
    revision: number,
  ) {
    return prisma.$transaction(async (tx) => {
      const existingCount = await tx.codingQuestion.count({ where: { quizId } });
      for (let idx = 0; idx < codingQuestions.length; idx++) {
        const cq = codingQuestions[idx];
        await tx.codingQuestion.create({
          data: {
            quizId,
            position: existingCount + idx,
            title: cq.title,
            statement: cq.statement,
            inputFormat: cq.inputFormat,
            outputFormat: cq.outputFormat,
            constraints: cq.constraints,
            timeLimitMs: cq.timeLimitMs,
            memoryLimitMb: cq.memoryLimitMb,
            ...(cq.starterCode !== undefined
              ? { starterCode: cq.starterCode as unknown as Prisma.InputJsonValue }
              : {}),
            ...(cq.referenceSolution !== undefined
              ? { referenceSolution: cq.referenceSolution as unknown as Prisma.InputJsonValue }
              : {}),
            tests: {
              create: cq.tests.map((t, tidx) => ({
                position: tidx,
                input: t.input,
                expectedOutput: t.expectedOutput,
                isSample: t.isSample,
                weight: t.weight,
              })),
            },
          },
        });
      }

      return tx.quiz.update({
        where: { id: quizId, ownerId, deleted: false, revision },
        data: { revision: { increment: 1 } },
        include: QUIZ_CREATOR_INCLUDE,
      });
    });
  }

  async updateCodingQuestion(
    quizId: string,
    cqId: string,
    ownerId: string,
    data: Partial<CreateCodingQuestionData>,
    revision: number,
  ) {
    return prisma.$transaction(async (tx) => {
      const updateFields: Prisma.CodingQuestionUpdateInput = {};
      if (data.title !== undefined) updateFields.title = data.title;
      if (data.statement !== undefined) updateFields.statement = data.statement;
      if (data.inputFormat !== undefined) updateFields.inputFormat = data.inputFormat;
      if (data.outputFormat !== undefined) updateFields.outputFormat = data.outputFormat;
      if (data.constraints !== undefined) updateFields.constraints = data.constraints;
      if (data.timeLimitMs !== undefined) updateFields.timeLimitMs = data.timeLimitMs;
      if (data.memoryLimitMb !== undefined) updateFields.memoryLimitMb = data.memoryLimitMb;
      if (data.starterCode !== undefined) {
        updateFields.starterCode = data.starterCode as unknown as Prisma.InputJsonValue;
      }
      if (data.referenceSolution !== undefined) {
        updateFields.referenceSolution = data.referenceSolution as unknown as Prisma.InputJsonValue;
      }

      if (data.tests !== undefined) {
        await tx.codingTestCase.deleteMany({ where: { codingQuestionId: cqId } });
        if (data.tests.length > 0) {
          await tx.codingTestCase.createMany({
            data: data.tests.map((t, tidx) => ({
              codingQuestionId: cqId,
              position: tidx,
              input: t.input,
              expectedOutput: t.expectedOutput,
              isSample: t.isSample,
              weight: t.weight,
            })),
          });
        }
      }

      if (Object.keys(updateFields).length > 0) {
        await tx.codingQuestion.update({
          where: { id: cqId, quizId },
          data: updateFields,
        });
      }

      return tx.quiz.update({
        where: { id: quizId, ownerId, deleted: false, revision },
        data: { revision: { increment: 1 } },
        include: QUIZ_CREATOR_INCLUDE,
      });
    });
  }

  async deleteCodingQuestion(
    quizId: string,
    cqId: string,
    ownerId: string,
    revision: number,
  ) {
    return prisma.$transaction(async (tx) => {
      await tx.codingQuestion.delete({ where: { id: cqId, quizId } });
      const remaining = await tx.codingQuestion.findMany({
        where: { quizId },
        orderBy: { position: "asc" },
        select: { id: true },
      });
      for (let i = 0; i < remaining.length; i++) {
        await tx.codingQuestion.update({
          where: { id: remaining[i].id },
          data: { position: i },
        });
      }
      return tx.quiz.update({
        where: { id: quizId, ownerId, deleted: false, revision },
        data: { revision: { increment: 1 } },
        include: QUIZ_CREATOR_INCLUDE,
      });
    });
  }

  async getCodingQuestionIds(quizId: string): Promise<string[]> {
    const rows = await prisma.codingQuestion.findMany({
      where: { quizId },
      select: { id: true },
    });
    return rows.map((r) => r.id);
  }

  async reorderCodingQuestions(
    quizId: string,
    ownerId: string,
    ids: string[],
    revision: number,
  ) {
    return prisma.$transaction(async (tx) => {
      for (let i = 0; i < ids.length; i++) {
        await tx.codingQuestion.update({
          where: { id: ids[i], quizId },
          data: { position: i },
        });
      }

      return tx.quiz.update({
        where: { id: quizId, ownerId, deleted: false, revision },
        data: { revision: { increment: 1 } },
        include: QUIZ_CREATOR_INCLUDE,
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
        durationSeconds: true,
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
      },
    });
  }
}
