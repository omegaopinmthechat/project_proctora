import type { RequestHandler } from "express";
import { createHash } from "crypto";
import { prisma } from "../config/database.js";
import {
  IdempotencyKeyRequiredError,
  IdempotencyKeyReusedError,
} from "../modules/quiz/quiz.errors.js";

/**
 * Middleware that enforces idempotency for a route.
 * - Requires `Idempotency-Key: <uuid>` header.
 * - Same (userId, key, route) + same body → replay stored response.
 * - Same key + different body → 422.
 * - Stores the key row in the same transaction as the mutation (caller must
 *   call `res.locals.commitIdempotency(status, body)` before responding).
 */
export const idempotencyMiddleware: RequestHandler = async (req, res, next) => {
  const key = req.headers["idempotency-key"];
  if (!key || typeof key !== "string") {
    return next(new IdempotencyKeyRequiredError());
  }

  const userId = req.user!.id;
  const route = `${req.method} ${req.route?.path ?? req.path}`;
  const bodyHash = createHash("sha256")
    .update(JSON.stringify(req.body ?? {}))
    .digest("hex");

  const existing = await prisma.idempotencyKey.findUnique({
    where: { userId_key_route: { userId, key, route } },
  });

  if (existing) {
    if (existing.requestHash !== bodyHash) {
      return next(new IdempotencyKeyReusedError());
    }
    // Replay
    res.setHeader("Idempotent-Replay", "true");
    res.status(existing.responseStatus).json(existing.responseBody);
    return;
  }

  // Attach helper so the controller can persist the response
  res.locals.idempotencyKey = key;
  res.locals.idempotencyRoute = route;
  res.locals.idempotencyBodyHash = bodyHash;

  next();
};

/** Call this inside a transaction to write the idempotency row. */
export function buildIdempotencyCreate(
  userId: string,
  key: string,
  route: string,
  bodyHash: string,
  status: number,
  body: unknown,
) {
  return prisma.idempotencyKey.create({
    data: { userId, key, route, requestHash: bodyHash, responseStatus: status, responseBody: body as object },
  });
}
