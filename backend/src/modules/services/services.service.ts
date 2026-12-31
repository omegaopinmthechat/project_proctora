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

export interface PublicServicesSummary {
  services: Array<{
    key: string;
    name: string;
    description: string;
    isDown: boolean;
    reason: string | null;
    updatedAt: string;
  }>;
  downMap: Record<ServiceKey, boolean>;
}

let cachedMap: Record<ServiceKey, CachedServiceEntry> | null = null;
let cachedPublicSummary: PublicServicesSummary | null = null;
let cachedAtMs = 0;
let inflightSnapshot: Promise<{
  map: Record<ServiceKey, CachedServiceEntry>;
  summary: PublicServicesSummary;
}> | null = null;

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
  cachedPublicSummary = null;
  cachedAtMs = 0;
}

async function loadServiceSnapshot(): Promise<{
  map: Record<ServiceKey, CachedServiceEntry>;
  summary: PublicServicesSummary;
}> {
  const now = Date.now();
  if (cachedMap && cachedPublicSummary && now - cachedAtMs < SERVICE_STATUS_CACHE_MS) {
    return { map: cachedMap, summary: cachedPublicSummary };
  }
  if (!inflightSnapshot) {
    inflightSnapshot = servicesRepo
      .listServiceStatuses()
      .then((rows) => {
        const nextMap = buildDefaultMap();
        const downMap = {} as Record<ServiceKey, boolean>;
        for (const def of SERVICE_DEFINITIONS) {
          downMap[def.key] = false;
        }
        const services = rows.map((r) => {
          if (VALID_SERVICE_KEYS.has(r.key)) {
            const k = r.key as ServiceKey;
            nextMap[k] = {
              key: k,
              name: r.name,
              isDown: r.isDown,
              reason: r.reason ?? null,
            };
            downMap[k] = r.isDown;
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
        const nextSummary: PublicServicesSummary = { services, downMap };
        cachedMap = nextMap;
        cachedPublicSummary = nextSummary;
        cachedAtMs = Date.now();
        return { map: nextMap, summary: nextSummary };
      })
      .finally(() => {
        inflightSnapshot = null;
      });
  }
  return inflightSnapshot;
}

export async function getServiceStatusMap(): Promise<Record<ServiceKey, CachedServiceEntry>> {
  const snap = await loadServiceSnapshot();
  return snap.map;
}

export async function getPublicServicesSummary(): Promise<PublicServicesSummary> {
  const snap = await loadServiceSnapshot();
  return snap.summary;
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
