import { prisma } from "../../config/database.js";

export interface CleanupDeletedCounts {
  refreshTokens: number;
  idempotencyKeys: number;
  rateLimitBuckets: number;
}

/**
 * Deletes expired/revoked refresh tokens, stale idempotency keys, and old
 * rate-limit buckets older than the given 24-hour cutoff.
 */
export async function cleanupExpiredRows(
  cutoff: Date,
): Promise<CleanupDeletedCounts> {
  const [refreshTokens, idempotencyKeys, rateLimitBuckets] =
    await prisma.$transaction([
      prisma.refreshToken.deleteMany({
        where: {
          OR: [{ expiresAt: { lt: cutoff } }, { revokedAt: { lt: cutoff } }],
        },
      }),
      prisma.idempotencyKey.deleteMany({
        where: { createdAt: { lt: cutoff } },
      }),
      prisma.rateLimitBucket.deleteMany({
        where: { windowStart: { lt: cutoff } },
      }),
    ]);

  return {
    refreshTokens: refreshTokens.count,
    idempotencyKeys: idempotencyKeys.count,
    rateLimitBuckets: rateLimitBuckets.count,
  };
}
