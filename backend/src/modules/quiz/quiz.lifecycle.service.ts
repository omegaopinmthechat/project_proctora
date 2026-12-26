import type { Prisma } from "../../generated/prisma/client.js";
import { QuizRepository } from "./quiz.repository.js";
import { buildSnapshot } from "./snapshot.js";
import { resolveSectionSettings } from "./sectionConfig.js";
import { NoCodingTestsError } from "../coding/coding.errors.js";
import {
  MEMORY_LIMIT_MB_MAX,
  MEMORY_LIMIT_MB_MIN,
  TIME_LIMIT_MS_MAX,
  TIME_LIMIT_MS_MIN,
} from "../coding/coding.constants.js";
import { NotFoundError } from "../../core/errors/index.js";
import {
  NothingToPublishError,
  InvalidStatusTransitionError,
  RevisionConflictError,
  QuizValidationError,
} from "./quiz.errors.js";
import {
  DURATION_MIN_SECONDS,
  DURATION_MAX_SECONDS,
} from "./quiz.constants.js";
import { validateQuestionSemantics } from "./quiz.schema.js";
import { assertRevision } from "../../core/utils/revision.js";

function withUnpublishedChanges<T extends { publishedRevision: number | null; revision: number }>(
  quiz: T,
): T & { hasUnpublishedChanges: boolean } {
  return {
    ...quiz,
    hasUnpublishedChanges: quiz.publishedRevision !== null && quiz.revision > quiz.publishedRevision,
  };
}

function isP2025(error: unknown): boolean {
  return (
    (typeof error === "object" && error !== null && "code" in error && (error as { code?: string }).code === "P2025") ||
    (error instanceof Error && error.message.includes("Record to update not found"))
  );
}

export class QuizLifecycleService {
  private repository = new QuizRepository();

  private validateForPublish(quiz: {
    durationSeconds: number | null;
    opensAt: Date | null;
    closesAt: Date | null;
    sectionMode: "free" | "sequential";
    sectionOrder: "mcq_first" | "coding_first" | null;
    timingMode: "single" | "per_section";
    mcqDurationSeconds: number | null;
    codingDurationSeconds: number | null;
    questions: Array<{
      id: string;
      type: string;
      prompt: string;
      points: number;
      options: unknown;
    }>;
    codingQuestions: Array<{
      id: string;
      title: string;
      statement: string;
      inputFormat: string;
      outputFormat: string;
      timeLimitMs: number;
      memoryLimitMb: number;
      tests: Array<{
        id: string;
        weight: number;
      }>;
    }>;
  }) {
    resolveSectionSettings(
      {},
      {
        sectionMode: quiz.sectionMode,
        sectionOrder: quiz.sectionOrder,
        timingMode: quiz.timingMode,
        durationSeconds: quiz.durationSeconds,
        mcqDurationSeconds: quiz.mcqDurationSeconds,
        codingDurationSeconds: quiz.codingDurationSeconds,
      },
      { mcqCount: quiz.questions.length, codingCount: quiz.codingQuestions.length },
    );

    if (quiz.timingMode === "single" && quiz.durationSeconds !== null) {
      if (
        !Number.isInteger(quiz.durationSeconds) ||
        quiz.durationSeconds < DURATION_MIN_SECONDS ||
        quiz.durationSeconds > DURATION_MAX_SECONDS
      ) {
        throw new QuizValidationError(
          `durationSeconds must be between ${DURATION_MIN_SECONDS} and ${DURATION_MAX_SECONDS}`,
        );
      }
    }

    if (quiz.opensAt && quiz.closesAt && quiz.closesAt <= quiz.opensAt) {
      throw new QuizValidationError("closesAt must be after opensAt");
    }

    if (quiz.questions.length === 0 && quiz.codingQuestions.length === 0) {
      throw new QuizValidationError("Quiz must have at least one question to publish");
    }

    for (const cq of quiz.codingQuestions) {
      if (!cq.title || cq.title.trim().length === 0) {
        throw new QuizValidationError(`Coding question ${cq.id} title cannot be empty`);
      }
      if (!cq.statement || cq.statement.trim().length === 0) {
        throw new QuizValidationError(`Coding question ${cq.id} statement cannot be empty`);
      }
      if (!cq.inputFormat || cq.inputFormat.trim().length === 0) {
        throw new QuizValidationError(`Coding question ${cq.id} inputFormat cannot be empty`);
      }
      if (!cq.outputFormat || cq.outputFormat.trim().length === 0) {
        throw new QuizValidationError(`Coding question ${cq.id} outputFormat cannot be empty`);
      }
      if (
        !Number.isInteger(cq.timeLimitMs) ||
        cq.timeLimitMs < TIME_LIMIT_MS_MIN ||
        cq.timeLimitMs > TIME_LIMIT_MS_MAX
      ) {
        throw new QuizValidationError(
          `Coding question ${cq.id} timeLimitMs must be between ${TIME_LIMIT_MS_MIN} and ${TIME_LIMIT_MS_MAX}`,
        );
      }
      if (
        !Number.isInteger(cq.memoryLimitMb) ||
        cq.memoryLimitMb < MEMORY_LIMIT_MB_MIN ||
        cq.memoryLimitMb > MEMORY_LIMIT_MB_MAX
      ) {
        throw new QuizValidationError(
          `Coding question ${cq.id} memoryLimitMb must be between ${MEMORY_LIMIT_MB_MIN} and ${MEMORY_LIMIT_MB_MAX}`,
        );
      }
      if (cq.tests.length === 0) {
        throw new NoCodingTestsError(
          `Coding question "${cq.title}" must have at least one test case before publishing`,
          [{ path: `codingQuestions.${cq.id}.tests`, message: "At least one test case is required" }],
        );
      }
      for (const test of cq.tests) {
        if (!Number.isInteger(test.weight) || test.weight <= 0) {
          throw new QuizValidationError(`Coding question ${cq.id} test weights must be positive integers`);
        }
      }
    }

    for (const q of quiz.questions) {
      if (!q.prompt || q.prompt.trim().length === 0) {
        throw new QuizValidationError(`Question ${q.id} prompt cannot be empty`);
      }
      if (!Number.isInteger(q.points) || q.points <= 0) {
        throw new QuizValidationError(`Question ${q.id} points must be a positive integer`);
      }

      const options = q.options as Array<{ id?: string; text?: string; isCorrect?: boolean }>;
      if (
        !Array.isArray(options) ||
        options.some((o) => typeof o.text !== "string" || typeof o.isCorrect !== "boolean")
      ) {
        throw new QuizValidationError(`Question ${q.id} has invalid options`);
      }

      const semanticError = validateQuestionSemantics({
        type: q.type as "single_choice" | "multi_choice",
        options: options.map((o) => ({ text: o.text as string, isCorrect: o.isCorrect as boolean })),
      });
      if (semanticError) {
        throw new QuizValidationError(`Question ${q.id}: ${semanticError}`);
      }
    }
  }

  async publishQuiz(
    quizId: string,
    ownerId: string,
    revision: number,
    idempotencyCreate?: {
      userId: string;
      key: string;
      route: string;
      requestHash: string;
    },
  ) {
    const quiz = await this.repository.findByIdForOwner(quizId, ownerId);
    if (!quiz) throw new NotFoundError("Quiz not found");

    // Check revision first
    assertRevision(quiz.revision, revision);

    // Validate status transition (O3 + §4.5 allow republish from published when revision > publishedRevision)
    const allowedFrom = ["draft", "unpublished", "published"];
    if (!allowedFrom.includes(quiz.status)) {
      throw new InvalidStatusTransitionError(quiz.status, "published");
    }

    // Check if already published with same revision (nothing changed since last publish)
    if (quiz.status === "published" && quiz.publishedRevision === quiz.revision) {
      throw new NothingToPublishError();
    }

    // Validate quiz & questions (§4.1, §4.2) -> 422 on failure
    this.validateForPublish(quiz);

    // Build snapshot with deterministic position order
    const sortedQuestions = [...quiz.questions].sort((a, b) => a.position - b.position);
    const sortedCoding = [...quiz.codingQuestions].sort((a, b) => a.position - b.position);
    const snapshot = buildSnapshot(quiz, sortedQuestions, sortedCoding);
    const versionNumber = (quiz.currentVersionNumber ?? 0) + 1;

    try {
      return await this.repository.publishQuiz(
        quizId,
        ownerId,
        revision,
        versionNumber,
        snapshot as unknown as Prisma.InputJsonValue,
        idempotencyCreate,
      );
    } catch (error) {
      if (isP2025(error)) {
        throw new RevisionConflictError(quiz.revision);
      }
      throw error;
    }
  }

  async unpublishQuiz(quizId: string, ownerId: string, revision: number) {
    const quiz = await this.repository.findByIdForOwner(quizId, ownerId);
    if (!quiz) throw new NotFoundError("Quiz not found");

    assertRevision(quiz.revision, revision);

    const allowedFrom = ["published", "archived"];
    if (!allowedFrom.includes(quiz.status)) {
      throw new InvalidStatusTransitionError(quiz.status, "unpublished");
    }

    try {
      const updated = await this.repository.updateQuiz(
        quizId,
        ownerId,
        { status: "unpublished" },
        revision,
      );
      return withUnpublishedChanges(updated);
    } catch (error) {
      if (isP2025(error)) {
        throw new RevisionConflictError(quiz.revision);
      }
      throw error;
    }
  }

  async archiveQuiz(quizId: string, ownerId: string, revision: number) {
    const quiz = await this.repository.findByIdForOwner(quizId, ownerId);
    if (!quiz) throw new NotFoundError("Quiz not found");

    assertRevision(quiz.revision, revision);

    const allowedFrom = ["published", "unpublished"];
    if (!allowedFrom.includes(quiz.status)) {
      throw new InvalidStatusTransitionError(quiz.status, "archived");
    }

    try {
      const updated = await this.repository.updateQuiz(
        quizId,
        ownerId,
        { status: "archived" },
        revision,
      );
      return withUnpublishedChanges(updated);
    } catch (error) {
      if (isP2025(error)) {
        throw new RevisionConflictError(quiz.revision);
      }
      throw error;
    }
  }

  async unarchiveQuiz(quizId: string, ownerId: string, revision: number) {
    const quiz = await this.repository.findByIdForOwner(quizId, ownerId);
    if (!quiz) throw new NotFoundError("Quiz not found");

    assertRevision(quiz.revision, revision);

    if (quiz.status !== "archived") {
      throw new InvalidStatusTransitionError(quiz.status, "unpublished");
    }

    try {
      const updated = await this.repository.updateQuiz(
        quizId,
        ownerId,
        { status: "unpublished" },
        revision,
      );
      return withUnpublishedChanges(updated);
    } catch (error) {
      if (isP2025(error)) {
        throw new RevisionConflictError(quiz.revision);
      }
      throw error;
    }
  }
}
