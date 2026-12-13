import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().max(65535).default(5100),
  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
    .default("info"),
  RUNNER_SECRET: z
    .string()
    .trim()
    .min(32, "RUNNER_SECRET must be at least 32 characters"),
  RUNNER_MAX_CONCURRENT: z.coerce.number().int().min(1).max(16).default(1),
  RUNNER_MAX_QUEUE: z.coerce.number().int().min(1).max(500).default(50),
  JOB_TTL_MS: z.coerce.number().int().min(10_000).max(3_600_000).default(600_000),
  JOB_UID_BASE: z.coerce.number().int().min(1000).max(60_000).default(10_000),
  COMPILE_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60_000).default(15_000),
  JOB_WALL_MAX_MS: z.coerce.number().int().min(5000).max(300_000).default(60_000),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
    .join("; ");
  throw new Error(`Invalid runner environment configuration: ${details}`);
}

export const env = parsed.data;
export const isProduction = env.NODE_ENV === "production";
