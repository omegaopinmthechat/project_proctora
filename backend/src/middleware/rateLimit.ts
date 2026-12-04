import { createHash } from "node:crypto";
import type { Request, RequestHandler } from "express";
import { prisma } from "../config/database.js";
import { RateLimitedError } from "../modules/quiz/quiz.errors.js";

export interface KeyedRateLimitOptions {
  /** Resolves the RateLimitBucket key, or returns null to skip limiting. */
  bucketKey: (req: Request) => string | null;
  limit: number;
  windowSeconds: number;
}

/**
 * Computes a non-reversible SHA-256 hex digest for rate-limiting by normalized
 * email without ever storing raw emails in `RateLimitBucket`.
 */
export function hashEmailBucketKey(normalizedEmail: string, route: string): string {
  const digest = createHash("sha256").update(normalizedEmail).digest("hex");
  return `email:${digest}:${route}`;
}

/**
 * Builds a fixed-window `ip:<req.ip>:<route>` rate-limit bucket key.
 */
export function ipBucketKey(req: Request, route: string): string {
  return `ip:${req.ip ?? "unknown"}:${route}`;
}

/**
 * Fixed-window, Postgres-backed rate limiter supporting arbitrary window sizes
 * and custom bucket keys (IP, hashed email, authenticated user, etc.).
 */
export function rateLimitByKey(options: KeyedRateLimitOptions): RequestHandler {
  const windowMs = options.windowSeconds * 1000;

  return async (req, _res, next) => {
    const bucketKey = options.bucketKey(req);
    if (!bucketKey) {
      return next();
    }

    const nowMs = Date.now();
    const windowStartMs = Math.floor(nowMs / windowMs) * windowMs;
    const windowStart = new Date(windowStartMs);

    try {
      const bucket = await prisma.rateLimitBucket.upsert({
        where: { bucketKey_windowStart: { bucketKey, windowStart } },
        update: { count: { increment: 1 } },
        create: { bucketKey, windowStart, count: 1 },
      });

      if (bucket.count > options.limit) {
        const retryAfterSeconds = Math.max(
          1,
          Math.ceil((windowStartMs + windowMs - nowMs) / 1000),
        );
        return next(new RateLimitedError(retryAfterSeconds));
      }
      next();
    } catch {
      // On DB error, fail open (don't block the request)
      next();
    }
  };
}

/**
 * Fixed-window, Postgres-backed per-user rate limiter (1-minute window).
 * @param bucketSuffix  e.g. "quiz_write" or resolver fn — appended to "user:<id>:"
 * @param limitPerMin   max requests per 1-minute window
 */
export function rateLimit(
  bucketSuffix: string | ((req: Request) => string),
  limitPerMin: number,
): RequestHandler {
  return rateLimitByKey({
    limit: limitPerMin,
    windowSeconds: 60,
    bucketKey: (req) => {
      const userId = req.user!.id;
      const suffix =
        typeof bucketSuffix === "function" ? bucketSuffix(req) : bucketSuffix;
      return `user:${userId}:${suffix}`;
    },
  });
}
