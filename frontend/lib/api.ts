/**
 * lib/api.ts — the ONLY module in the frontend allowed to call `fetch` (§8.2).
 *
 * - Sends `credentials: "include"` on every request.
 * - Attaches `Authorization: Bearer <accessToken>` from in-memory auth state.
 * - Unwraps `{ data }` (and `{ data, meta }` for paginated routes).
 * - Throws typed `ApiError { status, code, message, details }` from `{ error }`.
 * - On 401: shares a single in-flight `POST /api/auth/refresh` promise, retries once,
 *   and clears session + redirects to `/auth?tab=login` if refresh fails.
 */

import {
  clearAccessToken,
  getAccessToken,
  isTokenExpiredOrMissing,
  setAccessToken,
} from "./auth";
import type { PageMeta } from "./types";

// In production, route API requests through the same-origin `/api/*` Next.js
// rewrite (`next.config.ts`) so HttpOnly auth cookies stay first-party on the
// frontend domain and are never blocked as third-party cookies by browsers.
export const API_BASE =
  process.env.NODE_ENV === "production"
    ? ""
    : (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000").replace(/\/+$/, "");

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface ApiRequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  headers?: Record<string, string>;
  /** Set false for public/auth endpoints (e.g. login, signup, consent). Default: true. */
  auth?: boolean;
  /** Set true for passive session checks (e.g. Navbar) to suppress login redirect on failure. */
  skipAuthRedirect?: boolean;
  /** Forward `keepalive: true` to fetch for pagehide / hidden-tab flushing. */
  keepalive?: boolean;
}

let refreshPromise: Promise<string | null> | null = null;

function redirectToLogin(): void {
  if (typeof window === "undefined") return;
  if (window.location.pathname === "/auth") return;
  const next = encodeURIComponent(window.location.pathname + window.location.search);
  window.location.replace(`/auth?tab=login&next=${next}`);
}

/**
 * Exchange the HttpOnly refresh cookie for a fresh in-memory access token.
 * Concurrent callers share one in-flight promise (§8.2).
 */
export async function silentRefresh(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    try {
      const res = await fetch(`${API_BASE}/api/auth/refresh`, {
        method: "POST",
        credentials: "include",
      });

      if (!res.ok) {
        clearAccessToken();
        return null;
      }

      const json = (await res.json()) as { data?: { accessToken?: string } };
      const newToken = json?.data?.accessToken;
      if (!newToken) {
        clearAccessToken();
        return null;
      }

      setAccessToken(newToken);
      return newToken;
    } catch {
      clearAccessToken();
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

/**
 * Return a valid in-memory access token, performing a silent refresh if missing/expired.
 */
export async function getValidToken(): Promise<string | null> {
  const current = getAccessToken();
  if (!isTokenExpiredOrMissing(current)) return current!;
  return silentRefresh();
}

async function parseErrorResponse(res: Response): Promise<ApiError> {
  try {
    const json = (await res.json()) as {
      error?: { code?: string; message?: string; details?: unknown };
      message?: string;
    };
    const code = json?.error?.code ?? "REQUEST_FAILED";
    const message = json?.error?.message ?? json?.message ?? `Request failed (${res.status})`;
    return new ApiError(res.status, code, message, json?.error?.details);
  } catch {
    return new ApiError(res.status, "REQUEST_FAILED", `Request failed (${res.status})`);
  }
}

async function performRequest<T>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<{ data: T; meta?: PageMeta }> {
  const {
    method = "GET",
    body,
    headers = {},
    auth = true,
    skipAuthRedirect = false,
    keepalive = false,
  } = options;

  let token: string | null = null;
  if (auth) {
    token = await getValidToken();
    if (!token) {
      if (!skipAuthRedirect) redirectToLogin();
      throw new ApiError(401, "UNAUTHORIZED", "Authentication required");
    }
  }

  const buildInit = (bearerToken: string | null): RequestInit => {
    const reqHeaders: Record<string, string> = { ...headers };
    if (body !== undefined && !reqHeaders["Content-Type"]) {
      reqHeaders["Content-Type"] = "application/json";
    }
    if (bearerToken) {
      reqHeaders["Authorization"] = `Bearer ${bearerToken}`;
    }
    return {
      method,
      headers: reqHeaders,
      credentials: "include",
      ...(keepalive ? { keepalive: true } : {}),
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    };
  };

  let res = await fetch(`${API_BASE}${path}`, buildInit(token));

  if (res.status === 401 && auth) {
    const refreshed = await silentRefresh();
    if (!refreshed) {
      clearAccessToken();
      if (!skipAuthRedirect) redirectToLogin();
      throw new ApiError(401, "UNAUTHORIZED", "Session expired");
    }
    res = await fetch(`${API_BASE}${path}`, buildInit(refreshed));
    if (res.status === 401) {
      clearAccessToken();
      if (!skipAuthRedirect) redirectToLogin();
    }
  }

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  const json = (await res.json()) as { data: T; meta?: PageMeta };
  return { data: json.data, meta: json.meta };
}

export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  const { data } = await performRequest<T>(path, options);
  return data;
}

export async function apiRequestWithMeta<T>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<{ data: T; meta: PageMeta }> {
  const result = await performRequest<T>(path, options);
  return {
    data: result.data,
    meta: result.meta ?? { page: 1, pageSize: 20, total: 0 },
  };
}

export function generateIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  // Fallback RFC4122 v4 UUID
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}
