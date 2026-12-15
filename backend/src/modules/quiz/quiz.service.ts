import { QuizRepository, type CreateCodingQuestionData } from "./quiz.repository.js";
import { isValidDomainEntry, normalizeDomains, normalizeEmails } from "./access.js";
import { assertRevision } from "../../core/utils/revision.js";
import { NotFoundError } from "../../core/errors/index.js";
import { QuizValidationError, RevisionConflictError } from "./quiz.errors.js";
import { MAX_VIOLATIONS_MIN, MAX_VIOLATIONS_MAX } from "../attempts/proctor.constants.js";
import { validateQuestionSemantics } from "./quiz.schema.js";
import { resolveSectionSettings } from "./sectionConfig.js";
import { env } from "../../config/env.js";
import type { CodingQuestionInput, PatchCodingQuestionInput } from "../coding/coding.schema.js";
import { generateQuizQrPng, sanitizeQrFilename } from "./quiz.qr.js";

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

const ENFORCEMENT_TOGGLE_KEYS = [
  "checkMultiScreen",
  "checkVirtualMachine",
  "requireNewTab",
  "consoleLockdown",
] as const;

type EnforcementToggleKey = (typeof ENFORCEMENT_TOGGLE_KEYS)[number];
type EnforcementToggles = Partial<Record<EnforcementToggleKey, boolean>>;

function resolveProctorSettings(
  inputEnabled: boolean | undefined,
  inputMax: number | undefined,
  inputToggles: EnforcementToggles,
  current: { proctoringEnabled: boolean; maxViolations: number | null } | null,
): {
  proctoringEnabled?: boolean;
  maxViolations?: number | null;
} & EnforcementToggles {
  const hasToggleInput = ENFORCEMENT_TOGGLE_KEYS.some((key) => inputToggles[key] !== undefined);

  // On PATCH with none of these fields present, leave existing proctoring settings untouched.
  if (current !== null && inputEnabled === undefined && inputMax === undefined && !hasToggleInput) {
    return {};
  }

  const effectiveEnabled = inputEnabled ?? current?.proctoringEnabled ?? false;

  if (!effectiveEnabled) {
    if (inputMax !== undefined) {
      throw new QuizValidationError("maxViolations must be absent when proctoringEnabled is false", [
        { path: "maxViolations", message: "maxViolations must be absent when proctoringEnabled is false" },
      ]);
    }
    for (const key of ENFORCEMENT_TOGGLE_KEYS) {
      if (inputToggles[key] === true) {
        const msg = `${key} cannot be true when proctoringEnabled is false`;
        throw new QuizValidationError(msg, [{ path: key, message: msg }]);
      }
    }
    return {
      proctoringEnabled: false,
      maxViolations: null,
      checkMultiScreen: false,
      checkVirtualMachine: false,
      requireNewTab: false,
      consoleLockdown: false,
    };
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

  const resolvedToggles: EnforcementToggles = {};
  for (const key of ENFORCEMENT_TOGGLE_KEYS) {
    if (current === null) {
      resolvedToggles[key] = inputToggles[key] ?? false;
    } else if (inputToggles[key] !== undefined) {
      resolvedToggles[key] = inputToggles[key];
    }
  }

  return {
    ...(current === null || inputEnabled !== undefined ? { proctoringEnabled: true } : {}),
    ...(current === null || inputMax !== undefined ? { maxViolations: effectiveMax } : {}),
    ...resolvedToggles,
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
      checkMultiScreen?: boolean;
      checkVirtualMachine?: boolean;
      requireNewTab?: boolean;
      consoleLockdown?: boolean;
      sectionMode?: "free" | "sequential";
      sectionOrder?: "mcq_first" | "coding_first" | null;
      timingMode?: "single" | "per_section";
      mcqDurationSeconds?: number | null;
      codingDurationSeconds?: number | null;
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
    codingQuestions: CodingQuestionInput[] = [],
  ) {
    // Normalize & validate access fields
    const allowedEmailDomains = normalizeDomains(data.allowedEmailDomains ?? []);
    validateAllowedEmailDomains(allowedEmailDomains);
    const allowedEmails = normalizeEmails(data.allowedEmails ?? []);
    const proctorSettings = resolveProctorSettings(
      data.proctoringEnabled,
      data.maxViolations,
      {
        checkMultiScreen: data.checkMultiScreen,
        checkVirtualMachine: data.checkVirtualMachine,
        requireNewTab: data.requireNewTab,
        consoleLockdown: data.consoleLockdown,
      },
      null,
    );
    const sectionSettings = resolveSectionSettings(
      {
        sectionMode: data.sectionMode,
        sectionOrder: data.sectionOrder,
        timingMode: data.timingMode,
        timed: data.timed,
        durationSeconds: data.durationSeconds,
        mcqDurationSeconds: data.mcqDurationSeconds,
        codingDurationSeconds: data.codingDurationSeconds,
      },
      null,
      { mcqCount: questions.length, codingCount: codingQuestions.length },
    );

    const quizData = {
      ownerId,
      title: data.title,
      description: data.description,
      topic: data.topic,
      subtopics: data.subtopics ?? [],
      difficulty: data.difficulty,
      durationSeconds: sectionSettings.durationSeconds,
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
      checkMultiScreen: proctorSettings.checkMultiScreen ?? false,
      checkVirtualMachine: proctorSettings.checkVirtualMachine ?? false,
      requireNewTab: proctorSettings.requireNewTab ?? false,
      consoleLockdown: proctorSettings.consoleLockdown ?? false,
      sectionMode: sectionSettings.sectionMode,
      sectionOrder: sectionSettings.sectionOrder,
      timingMode: sectionSettings.timingMode,
      mcqDurationSeconds: sectionSettings.mcqDurationSeconds,
      codingDurationSeconds: sectionSettings.codingDurationSeconds,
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

    const mappedCoding: CreateCodingQuestionData[] = codingQuestions.map((cq) => ({
      title: cq.title,
      statement: cq.statement,
      inputFormat: cq.inputFormat,
      outputFormat: cq.outputFormat,
      constraints: cq.constraints ?? null,
      timeLimitMs: cq.timeLimitMs,
      memoryLimitMb: cq.memoryLimitMb,
      starterCode: cq.starterCode ?? undefined,
      referenceSolution: cq.referenceSolution ?? undefined,
      tests: cq.tests.map((t, idx) => ({
        position: idx,
        input: t.input,
        expectedOutput: t.expectedOutput,
        isSample: t.isSample,
        weight: t.weight,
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
      mappedCoding,
    );
  }

  async getQuiz(id: string, ownerId: string) {
    const quiz = await this.repository.findByIdForOwner(id, ownerId);
    if (!quiz) throw new NotFoundError("Quiz not found");
    return quiz;
  }

  async getQuizQr(id: string, ownerId: string) {
    const quiz = await this.repository.findQrMetaForOwner(id, ownerId);
    if (!quiz) throw new NotFoundError("Quiz not found");

    const shareUrl = `${env.FRONTEND_URL}/q/${quiz.shareSlug}`;
    const png = await generateQuizQrPng(shareUrl);
    const filename = sanitizeQrFilename(quiz.title, quiz.shareSlug);
    return {
      png,
      filename,
      shareUrl,
      status: quiz.status,
    };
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
      checkMultiScreen?: boolean;
      checkVirtualMachine?: boolean;
      requireNewTab?: boolean;
      consoleLockdown?: boolean;
      sectionMode?: "free" | "sequential";
      sectionOrder?: "mcq_first" | "coding_first" | null;
      timingMode?: "single" | "per_section";
      mcqDurationSeconds?: number | null;
      codingDurationSeconds?: number | null;
    },
  ) {
    const current = await this.repository.getUpdateState(id, ownerId);
    if (!current) throw new NotFoundError("Quiz not found");
    assertRevision(current.revision, data.revision);

    const proctorUpdate = resolveProctorSettings(
      data.proctoringEnabled,
      data.maxViolations,
      {
        checkMultiScreen: data.checkMultiScreen,
        checkVirtualMachine: data.checkVirtualMachine,
        requireNewTab: data.requireNewTab,
        consoleLockdown: data.consoleLockdown,
      },
      current,
    );

    const hasSectionTimingTouch =
      data.sectionMode !== undefined ||
      data.sectionOrder !== undefined ||
      data.timingMode !== undefined ||
      data.timed !== undefined ||
      data.durationSeconds !== undefined ||
      data.mcqDurationSeconds !== undefined ||
      data.codingDurationSeconds !== undefined;

    const sectionUpdate = hasSectionTimingTouch
      ? resolveSectionSettings(
          {
            sectionMode: data.sectionMode,
            sectionOrder: data.sectionOrder,
            timingMode: data.timingMode,
            timed: data.timed,
            durationSeconds: data.durationSeconds,
            mcqDurationSeconds: data.mcqDurationSeconds,
            codingDurationSeconds: data.codingDurationSeconds,
          },
          current,
          {
            mcqCount: current._count.questions,
            codingCount: current._count.codingQuestions,
          },
        )
      : {};

    const updateData: any = { ...proctorUpdate, ...sectionUpdate };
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

  async addCodingQuestions(
    quizId: string,
    ownerId: string,
    data: { revision: number; questions: CodingQuestionInput[] },
  ) {
    const currentRevision = await this.repository.getRevision(quizId, ownerId);
    if (!currentRevision) throw new NotFoundError("Quiz not found");
    assertRevision(currentRevision, data.revision);

    const mapped: CreateCodingQuestionData[] = data.questions.map((cq) => ({
      title: cq.title,
      statement: cq.statement,
      inputFormat: cq.inputFormat,
      outputFormat: cq.outputFormat,
      constraints: cq.constraints ?? null,
      timeLimitMs: cq.timeLimitMs,
      memoryLimitMb: cq.memoryLimitMb,
      starterCode: cq.starterCode ?? undefined,
      referenceSolution: cq.referenceSolution ?? undefined,
      tests: cq.tests.map((t, idx) => ({
        position: idx,
        input: t.input,
        expectedOutput: t.expectedOutput,
        isSample: t.isSample,
        weight: t.weight,
      })),
    }));

    try {
      return await this.repository.addCodingQuestions(quizId, ownerId, mapped, data.revision);
    } catch (error) {
      if (error instanceof Error && error.message.includes("Record to update not found")) {
        throw new RevisionConflictError(currentRevision);
      }
      throw error;
    }
  }

  async updateCodingQuestion(
    quizId: string,
    cqId: string,
    ownerId: string,
    data: PatchCodingQuestionInput,
  ) {
    const currentRevision = await this.repository.getRevision(quizId, ownerId);
    if (!currentRevision) throw new NotFoundError("Quiz not found");
    assertRevision(currentRevision, data.revision);

    const existing = await this.repository.findCodingQuestionById(quizId, cqId);
    if (!existing) throw new NotFoundError("Coding question not found");

    const patch: Partial<CreateCodingQuestionData> = {};
    if (data.title !== undefined) patch.title = data.title;
    if (data.statement !== undefined) patch.statement = data.statement;
    if (data.inputFormat !== undefined) patch.inputFormat = data.inputFormat;
    if (data.outputFormat !== undefined) patch.outputFormat = data.outputFormat;
    if (data.constraints !== undefined) patch.constraints = data.constraints;
    if (data.timeLimitMs !== undefined) patch.timeLimitMs = data.timeLimitMs;
    if (data.memoryLimitMb !== undefined) patch.memoryLimitMb = data.memoryLimitMb;
    if (data.starterCode !== undefined) patch.starterCode = data.starterCode;
    if (data.referenceSolution !== undefined) patch.referenceSolution = data.referenceSolution;
    if (data.tests !== undefined) {
      patch.tests = data.tests.map((t, idx) => ({
        position: idx,
        input: t.input,
        expectedOutput: t.expectedOutput,
        isSample: t.isSample,
        weight: t.weight,
      }));
    }

    try {
      return await this.repository.updateCodingQuestion(quizId, cqId, ownerId, patch, data.revision);
    } catch (error) {
      if (error instanceof Error && error.message.includes("Record to update not found")) {
        throw new RevisionConflictError(currentRevision);
      }
      throw error;
    }
  }

  async deleteCodingQuestion(
    quizId: string,
    cqId: string,
    ownerId: string,
    revision: number,
  ) {
    const currentRevision = await this.repository.getRevision(quizId, ownerId);
    if (!currentRevision) throw new NotFoundError("Quiz not found");
    assertRevision(currentRevision, revision);

    const existing = await this.repository.findCodingQuestionById(quizId, cqId);
    if (!existing) throw new NotFoundError("Coding question not found");

    try {
      return await this.repository.deleteCodingQuestion(quizId, cqId, ownerId, revision);
    } catch (error) {
      if (error instanceof Error && error.message.includes("Record to update not found")) {
        throw new RevisionConflictError(currentRevision);
      }
      throw error;
    }
  }

  async reorderCodingQuestions(
    quizId: string,
    ownerId: string,
    data: { revision: number; ids: string[] },
  ) {
    const currentRevision = await this.repository.getRevision(quizId, ownerId);
    if (!currentRevision) throw new NotFoundError("Quiz not found");
    assertRevision(currentRevision, data.revision);

    const existingIds = new Set(await this.repository.getCodingQuestionIds(quizId));
    if (
      data.ids.length !== existingIds.size ||
      new Set(data.ids).size !== data.ids.length ||
      !data.ids.every((id) => existingIds.has(id))
    ) {
      throw new QuizValidationError("ids must be a permutation of current coding question ids", [
        { path: "ids", message: "ids must be a permutation of current coding question ids" },
      ]);
    }

    try {
      return await this.repository.reorderCodingQuestions(quizId, ownerId, data.ids, data.revision);
    } catch (error) {
      if (error instanceof Error && error.message.includes("Record to update not found")) {
        throw new RevisionConflictError(currentRevision);
      }
      throw error;
    }
  }
}
