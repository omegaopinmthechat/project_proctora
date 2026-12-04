import { logger } from "../../core/logger/logger.js";
import * as internalRepo from "./internal.repository.js";

const CLEANUP_RETENTION_MS = 24 * 60 * 60 * 1000;

export async function runCleanup(): Promise<internalRepo.CleanupDeletedCounts> {
  const cutoff = new Date(Date.now() - CLEANUP_RETENTION_MS);
  const deleted = await internalRepo.cleanupExpiredRows(cutoff);
  logger.info({ deleted }, "internal: housekeeping cleanup completed");
  return deleted;
}
