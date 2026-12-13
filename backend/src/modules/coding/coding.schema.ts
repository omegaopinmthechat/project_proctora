import { z } from "zod";
import {
  CODE_LANGUAGES,
  CODE_MAX_BYTES,
  MAX_CODING_CONSTRAINTS_LENGTH,
  MAX_CODING_FORMAT_LENGTH,
  MAX_CODING_QUESTIONS_PER_QUIZ,
  MAX_CODING_STATEMENT_LENGTH,
  MAX_CODING_TITLE_LENGTH,
  MAX_TEST_CASES_PER_QUESTION,
  MEMORY_LIMIT_MB_DEFAULT,
  MEMORY_LIMIT_MB_MAX,
  MEMORY_LIMIT_MB_MIN,
  STDIN_MAX_BYTES,
  TEST_IO_MAX_BYTES,
  TIME_LIMIT_MS_DEFAULT,
  TIME_LIMIT_MS_MAX,
  TIME_LIMIT_MS_MIN,
  type CodeJobKind,
  type CodeJobStatus,
  type CodeLanguage,
  type Verdict,
} from "./coding.constants.js";

export function normalizeLineEndings(value: string): string {
  return value.replace(/\r\n/g, "\n");
}

export function utf8Bytes(value: string): number {
  return Buffer.byteLength(value, "utf8");
}

const TrimmedNonEmptyText = (maxLen: number, label: string) =>
  z
    .string()
    .transform((s) => normalizeLineEndings(s).trim())
    .refine((s) => s.length >= 1, { message: `${label} cannot be empty` })
    .refine((s) => s.length <= maxLen, {
      message: `${label} cannot exceed ${maxLen} characters`,
    });

const ConstraintsSchema = z
  .string()
  .transform((s) => normalizeLineEndings(s).trim())
  .refine((s) => s.length <= MAX_CODING_CONSTRAINTS_LENGTH, {
    message: `constraints cannot exceed ${MAX_CODING_CONSTRAINTS_LENGTH} characters`,
  })
  .nullable()
  .optional()
  .transform((val) => (val && val.length > 0 ? val : null));

const StarterLanguageCodeSchema = z
  .string()
  .transform(normalizeLineEndings)
  .refine((s) => utf8Bytes(s) <= CODE_MAX_BYTES, {
    message: `Code cannot exceed ${CODE_MAX_BYTES} bytes`,
  });

export const StarterCodeSchema = z
  .object({
    python: StarterLanguageCodeSchema.optional(),
    java: StarterLanguageCodeSchema.optional(),
    cpp: StarterLanguageCodeSchema.optional(),
  })
  .strict();

export const ReferenceSolutionSchema = z
  .object({
    language: z.enum(CODE_LANGUAGES),
    code: z
      .string()
      .transform(normalizeLineEndings)
      .refine((s) => s.trim().length > 0, {
        message: "referenceSolution code cannot be empty",
      })
      .refine((s) => utf8Bytes(s) <= CODE_MAX_BYTES, {
        message: `referenceSolution code cannot exceed ${CODE_MAX_BYTES} bytes`,
      }),
  })
  .strict();

export const CodingTestCaseInputSchema = z
  .object({
    input: z
      .string()
      .transform(normalizeLineEndings)
      .refine((s) => utf8Bytes(s) <= TEST_IO_MAX_BYTES, {
        message: `Test input cannot exceed ${TEST_IO_MAX_BYTES} bytes`,
      }),
    expectedOutput: z
      .string()
      .transform(normalizeLineEndings)
      .refine((s) => utf8Bytes(s) <= TEST_IO_MAX_BYTES, {
        message: `Test expectedOutput cannot exceed ${TEST_IO_MAX_BYTES} bytes`,
      }),
    isSample: z.boolean().default(false),
    weight: z.number().int().positive(),
  })
  .strict();

export const CodingQuestionInputSchema = z
  .object({
    title: z.string().trim().min(1).max(MAX_CODING_TITLE_LENGTH),
    statement: TrimmedNonEmptyText(MAX_CODING_STATEMENT_LENGTH, "statement"),
    inputFormat: TrimmedNonEmptyText(MAX_CODING_FORMAT_LENGTH, "inputFormat"),
    outputFormat: TrimmedNonEmptyText(MAX_CODING_FORMAT_LENGTH, "outputFormat"),
    constraints: ConstraintsSchema,
    timeLimitMs: z
      .number()
      .int()
      .min(TIME_LIMIT_MS_MIN)
      .max(TIME_LIMIT_MS_MAX)
      .default(TIME_LIMIT_MS_DEFAULT),
    memoryLimitMb: z
      .number()
      .int()
      .min(MEMORY_LIMIT_MB_MIN)
      .max(MEMORY_LIMIT_MB_MAX)
      .default(MEMORY_LIMIT_MB_DEFAULT),
    starterCode: StarterCodeSchema.nullable().optional(),
    referenceSolution: ReferenceSolutionSchema.nullable().optional(),
    tests: z.array(CodingTestCaseInputSchema).max(MAX_TEST_CASES_PER_QUESTION).default([]),
  })
  .strict();

export const AddCodingQuestionsBodySchema = z
  .object({
    revision: z.number().int().positive(),
    questions: z
      .array(CodingQuestionInputSchema)
      .min(1)
      .max(MAX_CODING_QUESTIONS_PER_QUIZ),
  })
  .strict();

export const PatchCodingQuestionBodySchema = z
  .object({
    revision: z.number().int().positive(),
    title: z.string().trim().min(1).max(MAX_CODING_TITLE_LENGTH).optional(),
    statement: TrimmedNonEmptyText(MAX_CODING_STATEMENT_LENGTH, "statement").optional(),
    inputFormat: TrimmedNonEmptyText(MAX_CODING_FORMAT_LENGTH, "inputFormat").optional(),
    outputFormat: TrimmedNonEmptyText(MAX_CODING_FORMAT_LENGTH, "outputFormat").optional(),
    constraints: ConstraintsSchema,
    timeLimitMs: z.number().int().min(TIME_LIMIT_MS_MIN).max(TIME_LIMIT_MS_MAX).optional(),
    memoryLimitMb: z
      .number()
      .int()
      .min(MEMORY_LIMIT_MB_MIN)
      .max(MEMORY_LIMIT_MB_MAX)
      .optional(),
    starterCode: StarterCodeSchema.nullable().optional(),
    referenceSolution: ReferenceSolutionSchema.nullable().optional(),
    tests: z.array(CodingTestCaseInputSchema).max(MAX_TEST_CASES_PER_QUESTION).optional(),
  })
  .strict();

export const ReorderCodingQuestionsBodySchema = z
  .object({
    revision: z.number().int().positive(),
    ids: z.array(z.string().uuid()).min(1),
  })
  .strict();

export const FinishSectionBodySchema = z
  .object({
    section: z.enum(["mcq", "coding"]),
  })
  .strict();

export const SaveCodeDraftBodySchema = z
  .object({
    code: z
      .string()
      .transform(normalizeLineEndings)
      .refine((s) => utf8Bytes(s) <= CODE_MAX_BYTES, {
        message: `Code cannot exceed ${CODE_MAX_BYTES} bytes`,
      }),
  })
  .strict();

export const CodeLanguageParamSchema = z.enum(CODE_LANGUAGES);

export const RunCustomBodySchema = z
  .object({
    language: z.enum(CODE_LANGUAGES),
    code: z
      .string()
      .transform(normalizeLineEndings)
      .refine((s) => utf8Bytes(s) <= CODE_MAX_BYTES, {
        message: `Code cannot exceed ${CODE_MAX_BYTES} bytes`,
      }),
    stdin: z
      .string()
      .transform(normalizeLineEndings)
      .refine((s) => utf8Bytes(s) <= STDIN_MAX_BYTES, {
        message: `stdin cannot exceed ${STDIN_MAX_BYTES} bytes`,
      }),
  })
  .strict();

export const RunTestsBodySchema = z
  .object({
    language: z.enum(CODE_LANGUAGES),
    code: z
      .string()
      .transform(normalizeLineEndings)
      .refine((s) => utf8Bytes(s) <= CODE_MAX_BYTES, {
        message: `Code cannot exceed ${CODE_MAX_BYTES} bytes`,
      }),
  })
  .strict();

export const EmptyStrictBodySchema = z.object({}).strict();

export interface JobView {
  jobId: string;
  kind: CodeJobKind;
  status: CodeJobStatus;
  language?: CodeLanguage;
  queuePosition?: number;
  error?: "runner_restarted" | "runner_unavailable" | "timeout" | "runner_busy";
  earnedWeight?: number;
  totalWeight?: number;
  result?: {
    compile: { ok: boolean; output: string };
    custom?: {
      verdict: Verdict;
      stdout: string;
      stderr: string;
      exitCode: number | null;
      timeMs: number;
    };
    tests?: Array<{
      index: number;
      verdict: Verdict;
      timeMs: number;
      input?: string;
      expectedOutput?: string;
      stdout?: string;
      stderr?: string;
    }>;
  };
}

export type CodingQuestionInput = z.infer<typeof CodingQuestionInputSchema>;
export type PatchCodingQuestionInput = z.infer<typeof PatchCodingQuestionBodySchema>;
export type CodingTestCaseInput = z.infer<typeof CodingTestCaseInputSchema>;
