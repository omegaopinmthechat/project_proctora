import { z } from "zod";
import {
  CODE_MAX_BYTES,
  STDIN_MAX_BYTES,
  TEST_IO_MAX_BYTES,
} from "./constants.js";

const byteLength = (s: string) => Buffer.byteLength(s, "utf8");

const RunnerTestSchema = z
  .object({
    id: z.string().min(1).max(128),
    input: z
      .string()
      .refine((v) => byteLength(v) <= TEST_IO_MAX_BYTES, "Test input exceeds max bytes"),
    expectedOutput: z
      .string()
      .refine((v) => byteLength(v) <= TEST_IO_MAX_BYTES, "Expected output exceeds max bytes"),
  })
  .strict();

export const CreateRunnerJobSchema = z
  .object({
    language: z.enum(["python", "java", "cpp"]),
    code: z
      .string()
      .refine((v) => byteLength(v) <= CODE_MAX_BYTES, "Code exceeds max bytes"),
    kind: z.enum(["custom", "tests"]),
    stdin: z
      .string()
      .refine((v) => byteLength(v) <= STDIN_MAX_BYTES, "stdin exceeds max bytes")
      .optional(),
    tests: z.array(RunnerTestSchema).min(1).max(500).optional(),
    returnOutput: z.boolean(),
    timeLimitMs: z.number().int().min(100).max(30_000),
    memoryLimitMb: z.number().int().min(32).max(1024),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (val.kind === "custom") {
      if (val.stdin === undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["stdin"],
          message: "stdin is required when kind is custom",
        });
      }
      if (val.tests !== undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["tests"],
          message: "tests must be absent when kind is custom",
        });
      }
    } else if (!val.tests || val.tests.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["tests"],
        message: "tests must be non-empty when kind is tests",
      });
    }
  });
