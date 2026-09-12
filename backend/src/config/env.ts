import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

/** Parse a "true"/"false" string env var into a boolean. */
const booleanString = (defaultValue: "true" | "false") =>
  z
    .enum(["true", "false"])
    .default(defaultValue)
    .transform((value) => value === "true");

const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  PORT: z.coerce.number().int().positive().default(5000),
  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
    .default("info"),

  // Postgres connection string used by the Prisma pg driver adapter (runtime) and
  // the Prisma CLI (migrations). Required — the app cannot function without it.
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),

  // Visitor cookie configuration (see src/core/utils/cookie.ts).
  COOKIE_NAME: z.string().min(1).default("visitor_id"),
  COOKIE_DOMAIN: z.string().optional(),
  COOKIE_SECURE: booleanString("false"),
  COOKIE_SAME_SITE: z.enum(["lax", "strict", "none"]).default("lax"),
  // Cookie lifetime in seconds. Default: 180 days.
  VISITOR_COOKIE_MAX_AGE: z.coerce
    .number()
    .int()
    .positive()
    .default(60 * 60 * 24 * 180),

  // Exact frontend origin for CORS. Use a concrete origin (not "*") in any
  // environment where the browser must send the credentialed visitor cookie.
  CORS_ORIGIN: z.string().default("*"),
});

export type Env = z.infer<typeof envSchema>;

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `  - ${issue.path.join(".") || "(root)"}: ${issue.message}`)
    .join("\n");
  // Fail fast: a misconfigured environment must not boot silently.
  throw new Error(`Invalid environment configuration:\n${details}`);
}

export const env = parsed.data;

export const isProduction = env.NODE_ENV === "production";
export const isTest = env.NODE_ENV === "test";
