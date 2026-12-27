import { NotFoundError } from "../../core/errors/index.js";
import {
  SERVICE_DEFINITIONS,
  SERVICE_STATUS_CACHE_MS,
  VALID_SERVICE_KEYS,
  type ServiceKey,
} from "./services.constants.js";
import * as servicesRepo from "./services.repository.js";

export interface CachedServiceEntry {
  key: ServiceKey;
  name: string;
  isDown: boolean;
  reason: string | null;
}

let cachedMap: Record<ServiceKey, CachedServiceEntry> | null = null;
let cachedAtMs = 0;

function buildDefaultMap(): Record<ServiceKey, CachedServiceEntry> {
  const map = {} as Record<ServiceKey, CachedServiceEntry>;
  for (const def of SERVICE_DEFINITIONS) {
    map[def.key] = {
      key: def.key,
      name: def.name,
      isDown: false,
      reason: null,
    };
  }
  return map;
}

export function invalidateServiceStatusCache(): void {
  cachedMap = null;
  cachedAtMs = 0;
}

export async function getServiceStatusMap(): Promise<Record<ServiceKey, CachedServiceEntry>> {
  const now = Date.now();
  if (cachedMap && now - cachedAtMs < SERVICE_STATUS_CACHE_MS) {
    return cachedMap;
  }

  const rows = await servicesRepo.listServiceStatuses();
  const next = buildDefaultMap();
  for (const row of rows) {
    if (VALID_SERVICE_KEYS.has(row.key)) {
      const k = row.key as ServiceKey;
      next[k] = {
        key: k,
        name: row.name,
        isDown: row.isDown,
        reason: row.reason ?? null,
      };
    }
  }
  cachedMap = next;
  cachedAtMs = now;
  return next;
}

export async function getPublicServicesSummary() {
  const rows = await servicesRepo.listServiceStatuses();
  const downMap = {} as Record<ServiceKey, boolean>;
  for (const def of SERVICE_DEFINITIONS) {
    downMap[def.key] = false;
  }
  const services = rows.map((r) => {
    if (VALID_SERVICE_KEYS.has(r.key)) {
      downMap[r.key as ServiceKey] = r.isDown;
    }
    return {
      key: r.key,
      name: r.name,
      description: r.description,
      isDown: r.isDown,
      reason: r.reason,
      updatedAt: r.updatedAt.toISOString(),
    };
  });
  return { services, downMap };
}

export async function listServicesForAdmin() {
  return servicesRepo.listServiceStatuses();
}

export async function setServiceDownStatus(
  key: string,
  input: { isDown: boolean; reason?: string | null },
  admin: { id: string; email: string },
) {
  if (!VALID_SERVICE_KEYS.has(key)) {
    throw new NotFoundError(`Unknown service key: ${key}`);
  }
  const normalizedReason = input.reason?.trim() ? input.reason.trim() : null;
  const updated = await servicesRepo.updateServiceStatus(key as ServiceKey, {
    isDown: input.isDown,
    reason: input.isDown ? normalizedReason : null,
    adminId: admin.id,
    adminEmail: admin.email,
  });
  invalidateServiceStatusCache();
  return updated;
}
