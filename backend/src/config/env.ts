import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

/** Parse a "true"/"false" string env var into a boolean. */
const booleanString = (defaultValue: "true" | "false") =>
  z
    .enum(["true", "false"])
    .default(defaultValue)
    .transform((value) => value === "true");

const envSchema = z
  .object({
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
    // Public frontend origin. Auth cookies must be returned through the frontend
    // API rewrite so browsers store them on that origin.
    FRONTEND_URL: z.string().url().optional(),

    // --- JWT Authentication ---
    // Secrets for signing access and refresh tokens. Both must be >= 32 chars and distinct.
    JWT_ACCESS_SECRET: z
      .string()
      .min(32, "JWT_ACCESS_SECRET must be at least 32 characters"),
    JWT_REFRESH_SECRET: z
      .string()
      .min(32, "JWT_REFRESH_SECRET must be at least 32 characters"),
    // Token lifetimes in ms-compatible strings (e.g. "15m", "7d").
    JWT_ACCESS_EXPIRES_IN: z.string().default("15m"),
    JWT_REFRESH_EXPIRES_IN: z.string().default("7d"),
    // Refresh token cookie lifetime in seconds. Default: 7 days.
    REFRESH_COOKIE_MAX_AGE: z.coerce
      .number()
      .int()
      .positive()
      .default(60 * 60 * 24 * 7),

    // --- Google OAuth 2.0 ---
    // Register these in Google Cloud Console → APIs & Services → Credentials.
    // The callback URL must match exactly what is registered there.
    GOOGLE_CLIENT_ID: z.string().min(1, "GOOGLE_CLIENT_ID is required"),
    GOOGLE_CLIENT_SECRET: z.string().min(1, "GOOGLE_CLIENT_SECRET is required"),
    GOOGLE_CALLBACK_URL: z.string().url().optional(),

    // --- Mailer (SMTP) ---
    SMTP_HOST: z.string().optional(),
    SMTP_PORT: z.coerce.number().optional(),
    SMTP_USER: z.string().optional(),
    SMTP_PASS: z.string().optional(),
    EMAIL_FROM: z.string().default("noreply@proctora.com"),

    // --- Internal Cron ---
    CRON_SECRET: z.string().optional(),

    // --- Code Runner ---
    RUNNER_URL: z.string().url().optional(),
    RUNNER_SECRET: z.string().optional(),
    RUNNER_STATUS_TIMEOUT_MS: z.coerce.number().int().positive().max(30_000).default(8_000),
    RUNNER_STATUS_CACHE_MS: z.coerce.number().int().nonnegative().default(30_000),

    // --- AI Quiz Agent ---
    AI_SERVICE_URL: z.string().url().optional(),
    AI_SERVICE_SECRET: z.string().optional(),
    AI_SERVICE_TIMEOUT_MS: z.coerce.number().int().positive().max(120_000).default(30_000),
    AI_RATE_LIMIT_ENABLED: booleanString("true"),
    AI_USER_TOKEN_QUOTA: z.coerce.number().int().positive().default(50_000),
    AI_QUOTA_WINDOW: z.enum(["utc_day"]).default("utc_day"),
    AI_MESSAGES_PER_HOUR: z.coerce.number().int().positive().default(60),
    AI_MAX_MESSAGE_CHARS: z.coerce.number().int().positive().default(4000),
    AI_TURN_TOKEN_CAP: z.coerce.number().int().positive().default(6000),
    AI_PROJECT_DAILY_REQUEST_CAP: z.coerce.number().int().positive().default(900),
    AI_PROJECT_MINUTE_REQUEST_CAP: z.coerce.number().int().positive().default(15),
    AI_TOKENS_PER_QUESTION_ESTIMATE: z.coerce.number().int().positive().default(500),
    AI_MAX_STATE_BYTES: z.coerce.number().int().positive().default(65_536),
  })
  .superRefine((data, ctx) => {
    if (data.JWT_ACCESS_SECRET === data.JWT_REFRESH_SECRET) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["JWT_REFRESH_SECRET"],
        message: "JWT_REFRESH_SECRET must be different from JWT_ACCESS_SECRET",
      });
    }

    if (data.NODE_ENV === "production") {
      const requiredProd: Array<keyof typeof data> = [
        "SMTP_HOST",
        "SMTP_USER",
        "SMTP_PASS",
        "EMAIL_FROM",
        "CRON_SECRET",
        "RUNNER_URL",
        "RUNNER_SECRET",
        "AI_SERVICE_URL",
        "AI_SERVICE_SECRET",
      ];
      for (const key of requiredProd) {
        const value = data[key];
        if (typeof value !== "string" || !value.trim()) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [key],
            message: `${String(key)} is required when NODE_ENV=production`,
          });
        }
      }
      if (typeof data.RUNNER_SECRET === "string" && data.RUNNER_SECRET.trim().length > 0 && data.RUNNER_SECRET.trim().length < 32) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["RUNNER_SECRET"],
          message: "RUNNER_SECRET must be at least 32 characters when NODE_ENV=production",
        });
      }
      if (typeof data.AI_SERVICE_SECRET === "string" && data.AI_SERVICE_SECRET.trim().length > 0 && data.AI_SERVICE_SECRET.trim().length < 32) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["AI_SERVICE_SECRET"],
          message: "AI_SERVICE_SECRET must be at least 32 characters when NODE_ENV=production",
        });
      }
    }
  });

export type Env = z.infer<typeof envSchema>;

export function parseEnv(input: NodeJS.ProcessEnv = process.env) {
  const parsed = envSchema.safeParse(input);

  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `  - ${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join("\n");
    // Fail fast: a misconfigured environment must not boot silently.
    throw new Error(`Invalid environment configuration:\n${details}`);
  }

  const frontendOrigin = parsed.data.CORS_ORIGIN
    .split(",")
    .map((origin) => origin.trim())
    .find((origin) => origin && origin !== "*");
  const frontendUrl = (parsed.data.FRONTEND_URL ?? frontendOrigin ?? "http://localhost:3000")
    .replace(/\/+$/, "");

  return {
    ...parsed.data,
    RUNNER_URL: parsed.data.RUNNER_URL?.trim().replace(/\/+$/, "") || undefined,
    RUNNER_SECRET: parsed.data.RUNNER_SECRET?.trim() || undefined,
    AI_SERVICE_URL: parsed.data.AI_SERVICE_URL?.trim().replace(/\/+$/, "") || undefined,
    AI_SERVICE_SECRET: parsed.data.AI_SERVICE_SECRET?.trim() || undefined,
    FRONTEND_URL: frontendUrl,
    // The callback must use the frontend host (which rewrites /api/* to this
    // backend) or OAuth cookies will be scoped to the backend Vercel host.
    GOOGLE_CALLBACK_URL:
      parsed.data.GOOGLE_CALLBACK_URL ?? `${frontendUrl}/api/auth/google/callback`,
  };
}

export const env = parseEnv(process.env);

export const isProduction = env.NODE_ENV === "production";
export const isTest = env.NODE_ENV === "test";
