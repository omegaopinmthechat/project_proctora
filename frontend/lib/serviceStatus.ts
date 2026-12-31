import { apiRequest } from "./api";

export type ServiceKey =
  | "dashboard"
  | "my_quizzes"
  | "browse_quizzes"
  | "my_attempts"
  | "quillix";

export interface PublicServiceEntry {
  key: ServiceKey | string;
  name: string;
  description: string;
  isDown: boolean;
  reason: string | null;
  updatedAt: string;
}

export interface ServicesStatusResponse {
  services: PublicServiceEntry[];
  downMap: Record<ServiceKey, boolean>;
}

const CLIENT_CACHE_TTL_MS = 15_000;
const CLIENT_STALE_MAX_MS = 300_000;
const STATUS_REQUEST_TIMEOUT_MS = 3_500;

let memoryCache: { data: ServicesStatusResponse; fetchedAt: number } | null = null;
let inflightRequest: Promise<ServicesStatusResponse> | null = null;

export function peekCachedServiceStatus(): {
  data: ServicesStatusResponse;
  stale: boolean;
} | null {
  if (!memoryCache) return null;
  const age = Date.now() - memoryCache.fetchedAt;
  if (age > CLIENT_STALE_MAX_MS) {
    return null;
  }
  return { data: memoryCache.data, stale: age > CLIENT_CACHE_TTL_MS };
}

export const serviceStatusApi = {
  getAll(skipAuthRedirect = true, options?: { force?: boolean }): Promise<ServicesStatusResponse> {
    const force = Boolean(options?.force);
    if (!force) {
      const cached = peekCachedServiceStatus();
      if (cached && !cached.stale) {
        return Promise.resolve(cached.data);
      }
    }

    if (!force && inflightRequest) {
      return inflightRequest;
    }

    const controller = new AbortController();
    const timer =
      typeof window !== "undefined"
        ? window.setTimeout(() => controller.abort(), STATUS_REQUEST_TIMEOUT_MS)
        : null;

    const req = apiRequest<ServicesStatusResponse>("/api/services/status", {
      auth: false,
      skipAuthRedirect,
      signal: controller.signal,
    })
      .then((res) => {
        memoryCache = { data: res, fetchedAt: Date.now() };
        return res;
      })
      .finally(() => {
        if (timer !== null && typeof window !== "undefined") {
          window.clearTimeout(timer);
        }
        if (inflightRequest === req) {
          inflightRequest = null;
        }
      });

    if (!force) {
      inflightRequest = req;
    }
    return req;
  },
};
