import { logger } from "../../core/logger/logger.js";
import * as internalRepo from "./internal.repository.js";

const CLEANUP_RETENTION_MS = 24 * 60 * 60 * 1000;
const AI_CONVERSATION_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

export async function runCleanup(): Promise<internalRepo.CleanupDeletedCounts> {
  const now = Date.now();
  const cutoff = new Date(now - CLEANUP_RETENTION_MS);
  const aiCutoff = new Date(now - AI_CONVERSATION_RETENTION_MS);
  const deleted = await internalRepo.cleanupExpiredRows(cutoff, aiCutoff);
  logger.info({ deleted }, "internal: housekeeping cleanup completed");
  return deleted;
}
