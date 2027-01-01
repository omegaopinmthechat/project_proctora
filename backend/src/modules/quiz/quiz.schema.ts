import { z } from "zod";
import { isValidDomainEntry, normalizeDomainEntry } from "./access.js";
import {
  DURATION_MIN_SECONDS,
  DURATION_MAX_SECONDS,
  OPTIONS_MIN,
  OPTIONS_MAX,
  MULTI_MIN_OPTIONS,
  SINGLE_CORRECT_COUNT,
  PAGE_DEFAULT,
  PAGE_MAX,
} from "./quiz.constants.js";
import {
  MAX_CODING_QUESTIONS_PER_QUIZ,
  SECTION_MODES,
  SECTION_ORDERS,
  TIMING_MODES,
} from "../coding/coding.constants.js";
import { CodingQuestionInputSchema } from "../coding/coding.schema.js";

// ---------------------------------------------------------------------------
// Option & Question
// ---------------------------------------------------------------------------

const OptionSchema = z
  .object({ text: z.string().trim().min(1), isCorrect: z.boolean() })
  .strict();

export function validateQuestionSemantics(q: {
  type: "single_choice" | "multi_choice";
  options: Array<{ text: string; isCorrect: boolean }>;
}): string | null {
  if (q.options.length < OPTIONS_MIN || q.options.length > OPTIONS_MAX) {
    return `Question must have between ${OPTIONS_MIN} and ${OPTIONS_MAX} options`;
  }

  const normalized = q.options.map((o) => o.text.trim().toLowerCase());
  if (normalized.some((t) => t.length === 0)) {
    return "Option text cannot be empty";
  }
  if (new Set(normalized).size !== normalized.length) {
    return "Option texts must be unique (case-insensitive)";
  }

  const correctCount = q.options.filter((o) => o.isCorrect).length;
  if (q.type === "single_choice" && correctCount !== SINGLE_CORRECT_COUNT) {
    return `single_choice requires exactly ${SINGLE_CORRECT_COUNT} correct option`;
  }
  if (q.type === "multi_choice") {
    if (q.options.length < MULTI_MIN_OPTIONS) {
      return `multi_choice requires at least ${MULTI_MIN_OPTIONS} options`;
    }
    if (correctCount < 1 || correctCount > q.options.length - 1) {
      return `multi_choice requires between 1 and ${q.options.length - 1} correct options`;
    }
  }

  return null;
}

export const QuestionSchema = z
  .object({
    type: z.enum(["single_choice", "multi_choice"]),
    prompt: z.string().trim().min(1),
    options: z.array(OptionSchema).min(OPTIONS_MIN).max(OPTIONS_MAX),
    points: z.number().int().positive().default(1),
  })
  .strict()
  .superRefine((q, ctx) => {
    const err = validateQuestionSemantics(q);
    if (err) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: err,
      });
    }
  });

// ---------------------------------------------------------------------------
// Settings (used for create and patch)
// ---------------------------------------------------------------------------

const AllowedEmailDomainSchema = z
  .string()
  .transform((d) => normalizeDomainEntry(d))
  .refine(isValidDomainEntry, {
    message:
      "Invalid email domain or wildcard pattern (e.g. 'vit.ac.in' or '*.vit.ac.in')",
  });

const SettingsBase = z
  .object({
    title: z.string().trim().min(1),
    description: z.string().trim().min(1).optional(),
    topic: z.string().trim().min(1).optional(),
    subtopics: z.array(z.string().trim().min(1)).optional(),
    difficulty: z.enum(["easy", "medium", "hard"]).optional(),
    timed: z.boolean(),
    durationSeconds: z.number().int().optional(),
    opensAt: z.iso.datetime().optional(),
    closesAt: z.iso.datetime().optional(),
    maxAttempts: z.number().int().min(1).nullable().optional(),
    shuffleQuestions: z.boolean().optional(),
    shuffleOptions: z.boolean().optional(),
    resultDisplay: z.enum(["score_and_answers", "score_only"]).optional(),
    listedPublicly: z.boolean().optional(),
    allowedEmailDomains: z.array(AllowedEmailDomainSchema).optional(),
    allowedEmails: z.array(z.email()).optional(),
    proctoringEnabled: z.boolean().optional(),
    maxViolations: z.number().int().optional(),
    checkMultiScreen: z.boolean().optional(),
    checkVirtualMachine: z.boolean().optional(),
    requireNewTab: z.boolean().optional(),
    consoleLockdown: z.boolean().optional(),
    sectionMode: z.enum(SECTION_MODES).optional(),
    sectionOrder: z.enum(SECTION_ORDERS).nullable().optional(),
    timingMode: z.enum(TIMING_MODES).optional(),
    mcqDurationSeconds: z.number().int().positive().nullable().optional(),
    codingDurationSeconds: z.number().int().positive().nullable().optional(),
  })
  .strict();

function refineTiming<
  T extends { timed: boolean; durationSeconds?: number; timingMode?: "single" | "per_section" },
>(
  val: T,
  ctx: z.RefinementCtx,
) {
  if (val.timingMode === "per_section") {
    return;
  }
  if (val.timed) {
    if (val.durationSeconds === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["durationSeconds"],
        message: "durationSeconds is required when timed is true",
      });
    } else if (
      val.durationSeconds < DURATION_MIN_SECONDS ||
      val.durationSeconds > DURATION_MAX_SECONDS
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["durationSeconds"],
        message: `durationSeconds must be between ${DURATION_MIN_SECONDS} and ${DURATION_MAX_SECONDS}`,
      });
    }
  } else {
    if (val.durationSeconds !== undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["durationSeconds"],
        message: "durationSeconds must be absent when timed is false",
      });
    }
  }
}

function refineWindow<T extends { opensAt?: string; closesAt?: string }>(
  val: T,
  ctx: z.RefinementCtx,
) {
  if (val.opensAt && val.closesAt) {
    if (new Date(val.closesAt) <= new Date(val.opensAt)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["closesAt"],
        message: "closesAt must be after opensAt",
      });
    }
  }
}

export const SettingsSchema = SettingsBase.superRefine(refineTiming).superRefine(refineWindow);

// ---------------------------------------------------------------------------
// CreateQuizBody
// ---------------------------------------------------------------------------

export const CreateQuizBodySchema = SettingsBase.extend({
  questions: z.array(QuestionSchema).default([]),
  codingQuestions: z.array(CodingQuestionInputSchema).max(MAX_CODING_QUESTIONS_PER_QUIZ).default([]),
})
  .strict()
  .superRefine(refineTiming)
  .superRefine(refineWindow);

// ---------------------------------------------------------------------------
// PatchQuizBody — all settings optional except revision
// ---------------------------------------------------------------------------

export const PatchQuizBodySchema = SettingsBase.partial()
  .extend({ revision: z.number().int().positive() })
  .strict()
  .superRefine((val, ctx) => {
    // Only re-apply timing rule if timed or durationSeconds is present
    if (val.timed !== undefined || val.durationSeconds !== undefined) {
      if (val.timed === undefined) return; // can't validate without timed flag
      refineTiming(val as { timed: boolean; durationSeconds?: number; timingMode?: "single" | "per_section" }, ctx);
    }
    refineWindow(val, ctx);
  });

// ---------------------------------------------------------------------------
// Revision-only body (for lifecycle routes)
// ---------------------------------------------------------------------------

export const RevisionBodySchema = z.object({ revision: z.number().int().positive() }).strict();

// ---------------------------------------------------------------------------
// Batch add questions
// ---------------------------------------------------------------------------

export const AddQuestionsBodySchema = z
  .object({
    revision: z.number().int().positive(),
    questions: z.array(QuestionSchema).min(1),
  })
  .strict();

// ---------------------------------------------------------------------------
// Patch single question
// ---------------------------------------------------------------------------

export const PatchQuestionBodySchema = z
  .object({
    revision: z.number().int().positive(),
    prompt: z.string().trim().min(1).optional(),
    type: z.enum(["single_choice", "multi_choice"]).optional(),
    options: z
      .array(OptionSchema)
      .min(OPTIONS_MIN)
      .max(OPTIONS_MAX)
      .optional(),
    points: z.number().int().positive().optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (val.options && val.type) {
      const err = validateQuestionSemantics({ type: val.type, options: val.options });
      if (err) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: err });
      }
    } else if (val.options) {
      const correctCount = val.options.filter((o) => o.isCorrect).length;
      if (correctCount < 1) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Question requires at least 1 correct option",
        });
      }
      const texts = val.options.map((o) => o.text.trim().toLowerCase());
      if (new Set(texts).size !== texts.length) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Option texts must be unique (case-insensitive)",
        });
      }
    }
  });

// ---------------------------------------------------------------------------
// Reorder questions
// ---------------------------------------------------------------------------

export const ReorderQuestionsBodySchema = z
  .object({
    revision: z.number().int().positive(),
    questionIds: z.array(z.string().uuid()).min(1),
  })
  .strict();

// ---------------------------------------------------------------------------
// Autosave answer
// ---------------------------------------------------------------------------

export const AutosaveAnswerBodySchema = z
  .object({ selectedOptionIds: z.array(z.string().uuid()) })
  .strict();

export const SubmitAttemptBodySchema = z
  .object({ answers: z.record(z.string().uuid(), z.array(z.string().uuid())).optional() })
  .strict();

export const AutoSubmitAnswersBodySchema = z
  .object({ answers: z.record(z.string().uuid(), z.array(z.string().uuid())) })
  .strict();

// ---------------------------------------------------------------------------
// Proctor event
// ---------------------------------------------------------------------------

export const ProctorEventBodySchema = z
  .object({
    type: z.enum(["tab_hidden", "tab_visible", "window_blur", "window_focus", "paste", "copy"]),
    clientOccurredAt: z.iso.datetime().optional(),
  })
  .strict();

// ---------------------------------------------------------------------------
// Pagination
// ---------------------------------------------------------------------------

export const PaginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(PAGE_DEFAULT > 1 ? 1 : 1),
  pageSize: z.coerce.number().int().min(1).max(PAGE_MAX).default(PAGE_DEFAULT),
});

export const QuizListQuerySchema = PaginationSchema.extend({
  status: z.enum(["draft", "published", "unpublished", "archived"]).optional(),
  includeArchived: z.coerce.boolean().default(false),
});

export const StatsQuerySchema = z.object({
  versionNumber: z.coerce.number().int().positive().optional(),
});

export const QuizAttemptsQuerySchema = PaginationSchema.extend({
  versionNumber: z.coerce.number().int().positive().optional(),
});
