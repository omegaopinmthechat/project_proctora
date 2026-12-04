import { QuizRepository } from "./quiz.repository.js";
import { isValidDomainEntry, normalizeDomains, normalizeEmails } from "./access.js";
import { assertRevision } from "../../core/utils/revision.js";
import { NotFoundError } from "../../core/errors/index.js";
import { QuizValidationError, RevisionConflictError } from "./quiz.errors.js";
import { MAX_VIOLATIONS_MIN, MAX_VIOLATIONS_MAX } from "../attempts/proctor.constants.js";
import { validateQuestionSemantics } from "./quiz.schema.js";

function validateAllowedEmailDomains(domains: string[]): void {
  for (const domain of domains) {
    if (!isValidDomainEntry(domain)) {
      const msg = `Invalid email domain or wildcard pattern: "${domain}"`;
      throw new QuizValidationError(msg, [
        { path: "allowedEmailDomains", message: msg },
      ]);
    }
  }
}

function resolveProctorSettings(
  inputEnabled: boolean | undefined,
  inputMax: number | undefined,
  current: { proctoringEnabled: boolean; maxViolations: number | null } | null,
): { proctoringEnabled?: boolean; maxViolations?: number | null } {
  // On PATCH with neither field present, leave existing proctoring settings untouched.
  if (current !== null && inputEnabled === undefined && inputMax === undefined) {
    return {};
  }

  const effectiveEnabled = inputEnabled ?? current?.proctoringEnabled ?? false;

  if (!effectiveEnabled) {
    if (inputMax !== undefined) {
      throw new QuizValidationError("maxViolations must be absent when proctoringEnabled is false", [
        { path: "maxViolations", message: "maxViolations must be absent when proctoringEnabled is false" },
      ]);
    }
    return { proctoringEnabled: false, maxViolations: null };
  }

  const effectiveMax = inputMax !== undefined ? inputMax : (current?.maxViolations ?? null);
  if (effectiveMax === null) {
    throw new QuizValidationError("maxViolations is required when proctoringEnabled is true", [
      { path: "maxViolations", message: "maxViolations is required when proctoringEnabled is true" },
    ]);
  }
  if (!Number.isInteger(effectiveMax) || effectiveMax < MAX_VIOLATIONS_MIN || effectiveMax > MAX_VIOLATIONS_MAX) {
    const msg = `maxViolations must be between ${MAX_VIOLATIONS_MIN} and ${MAX_VIOLATIONS_MAX}`;
    throw new QuizValidationError(msg, [{ path: "maxViolations", message: msg }]);
  }

  return {
    ...(current === null || inputEnabled !== undefined ? { proctoringEnabled: true } : {}),
    ...(current === null || inputMax !== undefined ? { maxViolations: effectiveMax } : {}),
  };
}

export class QuizService {
  private repository = new QuizRepository();

  async createQuiz(
    ownerId: string,
    data: {
      title: string;
      description?: string | null;
      topic?: string | null;
      subtopics?: string[];
      difficulty?: "easy" | "medium" | "hard" | null;
      timed: boolean;
      durationSeconds?: number | null;
      opensAt?: string | null;
      closesAt?: string | null;
      maxAttempts?: number | null;
      shuffleQuestions?: boolean;
      shuffleOptions?: boolean;
      resultDisplay?: "score_and_answers" | "score_only";
      listedPublicly?: boolean;
      allowedEmailDomains?: string[];
      allowedEmails?: string[];
      proctoringEnabled?: boolean;
      maxViolations?: number;
    },
    questions: Array<{
      type: "single_choice" | "multi_choice";
      prompt: string;
      options: Array<{ text: string; isCorrect: boolean }>;
      points?: number;
    }>,
    idempotencyCreate?: {
      key: string;
      route: string;
      requestHash: string;
      responseStatus: number;
      responseBody: unknown;
    },
  ) {
    // Normalize & validate access fields
    const allowedEmailDomains = normalizeDomains(data.allowedEmailDomains ?? []);
    validateAllowedEmailDomains(allowedEmailDomains);
    const allowedEmails = normalizeEmails(data.allowedEmails ?? []);
    const proctorSettings = resolveProctorSettings(data.proctoringEnabled, data.maxViolations, null);

    const quizData = {
      ownerId,
      title: data.title,
      description: data.description,
      topic: data.topic,
      subtopics: data.subtopics ?? [],
      difficulty: data.difficulty,
      durationSeconds: data.timed ? data.durationSeconds! : null,
      opensAt: data.opensAt ? new Date(data.opensAt) : null,
      closesAt: data.closesAt ? new Date(data.closesAt) : null,
      maxAttempts: data.maxAttempts,
      shuffleQuestions: data.shuffleQuestions ?? false,
      shuffleOptions: data.shuffleOptions ?? false,
      resultDisplay: data.resultDisplay ?? "score_and_answers",
      listedPublicly: data.listedPublicly ?? false,
      allowedEmailDomains,
      allowedEmails,
      proctoringEnabled: proctorSettings.proctoringEnabled ?? false,
      maxViolations: proctorSettings.maxViolations ?? null,
    };

    // Generate option ids
    const questionsWithIds = questions.map((q) => ({
      ...q,
      points: q.points ?? 1,
      options: q.options.map((opt) => ({
        ...opt,
        id: crypto.randomUUID(),
      })),
    }));

    return this.repository.createQuizWithQuestions(
      quizData,
      questionsWithIds,
      idempotencyCreate
        ? {
            userId: ownerId,
            key: idempotencyCreate.key,
            route: idempotencyCreate.route,
            requestHash: idempotencyCreate.requestHash,
            responseStatus: idempotencyCreate.responseStatus,
            responseBody: idempotencyCreate.responseBody as object,
          }
        : undefined,
    );
  }

  async getQuiz(id: string, ownerId: string) {
    const quiz = await this.repository.findByIdForOwner(id, ownerId);
    if (!quiz) throw new NotFoundError("Quiz not found");
    return quiz;
  }

  async listQuizzes(
    ownerId: string,
    options: {
      page: number;
      pageSize: number;
      status?: "draft" | "published" | "unpublished" | "archived";
      includeArchived: boolean;
    },
  ) {
    return this.repository.listForOwner(ownerId, options);
  }

  async updateQuiz(
    id: string,
    ownerId: string,
    data: {
      revision: number;
      title?: string;
      description?: string | null;
      topic?: string | null;
      subtopics?: string[];
      difficulty?: "easy" | "medium" | "hard" | null;
      timed?: boolean;
      durationSeconds?: number | null;
      opensAt?: string | null;
      closesAt?: string | null;
      maxAttempts?: number | null;
      shuffleQuestions?: boolean;
      shuffleOptions?: boolean;
      resultDisplay?: "score_and_answers" | "score_only";
      listedPublicly?: boolean;
      allowedEmailDomains?: string[];
      allowedEmails?: string[];
      proctoringEnabled?: boolean;
      maxViolations?: number;
    },
  ) {
    const current = await this.repository.getUpdateState(id, ownerId);
    if (!current) throw new NotFoundError("Quiz not found");
    assertRevision(current.revision, data.revision);

    const proctorUpdate = resolveProctorSettings(
      data.proctoringEnabled,
      data.maxViolations,
      current,
    );

    const updateData: any = { ...proctorUpdate };
    if (data.title !== undefined) updateData.title = data.title;
    if (data.description !== undefined) updateData.description = data.description;
    if (data.topic !== undefined) updateData.topic = data.topic;
    if (data.subtopics !== undefined) updateData.subtopics = data.subtopics;
    if (data.difficulty !== undefined) updateData.difficulty = data.difficulty;
    if (data.maxAttempts !== undefined) updateData.maxAttempts = data.maxAttempts;
    if (data.shuffleQuestions !== undefined) updateData.shuffleQuestions = data.shuffleQuestions;
    if (data.shuffleOptions !== undefined) updateData.shuffleOptions = data.shuffleOptions;
    if (data.resultDisplay !== undefined) updateData.resultDisplay = data.resultDisplay;
    if (data.listedPublicly !== undefined) updateData.listedPublicly = data.listedPublicly;

    // Handle timing
    if (data.timed !== undefined || data.durationSeconds !== undefined) {
      const timed = data.timed ?? (data.durationSeconds !== undefined ? true : undefined);
      if (timed === true) {
        updateData.durationSeconds = data.durationSeconds;
      } else if (timed === false) {
        updateData.durationSeconds = null;
      }
    }

    // Handle window
    if (data.opensAt !== undefined) updateData.opensAt = data.opensAt ? new Date(data.opensAt) : null;
    if (data.closesAt !== undefined) updateData.closesAt = data.closesAt ? new Date(data.closesAt) : null;

    // Normalize & validate access fields if present
    if (data.allowedEmailDomains !== undefined) {
      const normalized = normalizeDomains(data.allowedEmailDomains);
      validateAllowedEmailDomains(normalized);
      updateData.allowedEmailDomains = normalized;
    }
    if (data.allowedEmails !== undefined) {
      updateData.allowedEmails = normalizeEmails(data.allowedEmails);
    }

    try {
      return await this.repository.updateQuiz(id, ownerId, updateData, data.revision);
    } catch (error) {
      if (error instanceof Error && error.message.includes("Record to update not found")) {
        throw new RevisionConflictError(current.revision);
      }
      throw error;
    }
  }

  async deleteQuiz(id: string, ownerId: string, revision: number) {
    const currentRevision = await this.repository.getRevision(id, ownerId);
    if (!currentRevision) throw new NotFoundError("Quiz not found");
    assertRevision(currentRevision, revision);

    try {
      await this.repository.softDelete(id, ownerId, revision);
      return { deleted: true };
    } catch (error) {
      if (error instanceof Error && error.message.includes("Record to update not found")) {
        throw new RevisionConflictError(currentRevision);
      }
      throw error;
    }
  }

  async addQuestions(
    quizId: string,
    ownerId: string,
    data: {
      revision: number;
      questions: Array<{
        type: "single_choice" | "multi_choice";
        prompt: string;
        options: Array<{ text: string; isCorrect: boolean }>;
        points?: number;
      }>;
    },
  ) {
    const currentRevision = await this.repository.getRevision(quizId, ownerId);
    if (!currentRevision) throw new NotFoundError("Quiz not found");
    assertRevision(currentRevision, data.revision);

    const questionsWithIds = data.questions.map((q) => ({
      ...q,
      points: q.points ?? 1,
      options: q.options.map((opt) => ({
        ...opt,
        id: crypto.randomUUID(),
      })),
    }));

    try {
      return await this.repository.addQuestions(quizId, ownerId, questionsWithIds, data.revision);
    } catch (error) {
      if (error instanceof Error && error.message.includes("Record to update not found")) {
        throw new RevisionConflictError(currentRevision);
      }
      throw error;
    }
  }

  async updateQuestion(
    quizId: string,
    questionId: string,
    ownerId: string,
    data: {
      revision: number;
      prompt?: string;
      type?: "single_choice" | "multi_choice";
      options?: Array<{ text: string; isCorrect: boolean }>;
      points?: number;
    },
  ) {
    const currentRevision = await this.repository.getRevision(quizId, ownerId);
    if (!currentRevision) throw new NotFoundError("Quiz not found");
    assertRevision(currentRevision, data.revision);

    if (data.type !== undefined || data.options !== undefined) {
      const existing = await this.repository.findQuestionById(quizId, questionId);
      if (!existing) throw new NotFoundError("Question not found");
      const mergedType = (data.type ?? existing.type) as "single_choice" | "multi_choice";
      const mergedOptions = (data.options ?? existing.options) as Array<{
        text: string;
        isCorrect: boolean;
      }>;
      const semanticError = validateQuestionSemantics({
        type: mergedType,
        options: mergedOptions,
      });
      if (semanticError) {
        throw new QuizValidationError(semanticError, [
          { path: "options", message: semanticError },
        ]);
      }
    }

    const updateData: any = {};
    if (data.prompt !== undefined) updateData.prompt = data.prompt;
    if (data.type !== undefined) updateData.type = data.type;
    if (data.points !== undefined) updateData.points = data.points;
    if (data.options !== undefined) {
      updateData.options = data.options.map((opt) => ({
        ...opt,
        id: crypto.randomUUID(),
      }));
    }

    try {
      return await this.repository.updateQuestion(quizId, questionId, ownerId, updateData, data.revision);
    } catch (error) {
      if (error instanceof Error && error.message.includes("Record to update not found")) {
        throw new RevisionConflictError(currentRevision);
      }
      throw error;
    }
  }

  async deleteQuestion(
    quizId: string,
    questionId: string,
    ownerId: string,
    revision: number,
  ) {
    const currentRevision = await this.repository.getRevision(quizId, ownerId);
    if (!currentRevision) throw new NotFoundError("Quiz not found");
    assertRevision(currentRevision, revision);

    try {
      return await this.repository.deleteQuestion(quizId, questionId, ownerId, revision);
    } catch (error) {
      if (error instanceof Error && error.message.includes("Record to update not found")) {
        throw new RevisionConflictError(currentRevision);
      }
      throw error;
    }
  }

  async reorderQuestions(
    quizId: string,
    ownerId: string,
    data: { revision: number; questionIds: string[] },
  ) {
    const currentRevision = await this.repository.getRevision(quizId, ownerId);
    if (!currentRevision) throw new NotFoundError("Quiz not found");
    assertRevision(currentRevision, data.revision);

    try {
      return await this.repository.reorderQuestions(quizId, ownerId, data.questionIds, data.revision);
    } catch (error) {
      if (error instanceof Error && error.message.includes("Record to update not found")) {
        throw new RevisionConflictError(currentRevision);
      }
      throw error;
    }
  }
}
