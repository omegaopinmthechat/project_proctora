import { timingSafeEqual } from "node:crypto";
import type { RequestHandler } from "express";
import { env } from "../../config/env.js";
import { UnauthorizedError } from "../../core/errors/index.js";
import * as internalService from "./internal.service.js";

function safeEqualSecret(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/**
 * GET /api/internal/cleanup
 * Daily Vercel Cron endpoint protected by Bearer CRON_SECRET.
 */
export const cleanup: RequestHandler = async (req, res) => {
  const authHeader = req.headers.authorization;
  const token =
    authHeader && authHeader.startsWith("Bearer ")
      ? authHeader.slice("Bearer ".length)
      : "";

  if (!env.CRON_SECRET || !token || !safeEqualSecret(token, env.CRON_SECRET)) {
    throw new UnauthorizedError("Unauthorized");
  }

  const deleted = await internalService.runCleanup();
  res.json({ data: { deleted } });
};
