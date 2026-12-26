import { prisma } from "../../config/database.js";

export interface CleanupDeletedCounts {
  refreshTokens: number;
  idempotencyKeys: number;
  rateLimitBuckets: number;
  aiConversations: number;
}

/**
 * Deletes expired/revoked refresh tokens, stale idempotency keys, old
 * rate-limit buckets older than the given cutoff, and AI conversations older
 * than `aiCutoff`.
 */
export async function cleanupExpiredRows(
  cutoff: Date,
  aiCutoff: Date,
): Promise<CleanupDeletedCounts> {
  const [refreshTokens, idempotencyKeys, rateLimitBuckets, aiConversations] =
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
      prisma.aiConversation.deleteMany({
        where: { lastMessageAt: { lt: aiCutoff } },
      }),
    ]);

  return {
    refreshTokens: refreshTokens.count,
    idempotencyKeys: idempotencyKeys.count,
    rateLimitBuckets: rateLimitBuckets.count,
    aiConversations: aiConversations.count,
  };
}
