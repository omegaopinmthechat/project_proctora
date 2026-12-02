import type { Request, RequestHandler } from "express";
import { prisma } from "../config/database.js";
import { RateLimitedError } from "../modules/quiz/quiz.errors.js";

/**
 * Fixed-window, Postgres-backed rate limiter (serverless-safe).
 * @param bucketSuffix  e.g. "quiz_write" or resolver fn — appended to "user:<id>:"
 * @param limitPerMin   max requests per 1-minute window
 */
export function rateLimit(
  bucketSuffix: string | ((req: Request) => string),
  limitPerMin: number,
): RequestHandler {
  return async (req, _res, next) => {
    const userId = req.user!.id;
    const suffix = typeof bucketSuffix === "function" ? bucketSuffix(req) : bucketSuffix;
    const bucketKey = `user:${userId}:${suffix}`;

    // Truncate to the current minute
    const now = new Date();
    const windowStart = new Date(now);
    windowStart.setSeconds(0, 0);

    try {
      const bucket = await prisma.rateLimitBucket.upsert({
        where: { bucketKey_windowStart: { bucketKey, windowStart } },
        update: { count: { increment: 1 } },
        create: { bucketKey, windowStart, count: 1 },
      });

      if (bucket.count > limitPerMin) {
        const retryAfter = 60 - now.getSeconds();
        return next(new RateLimitedError(retryAfter));
      }
      next();
    } catch {
      // On DB error, fail open (don't block the request)
      next();
    }
  };
}
