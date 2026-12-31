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
  REFRESH_LOCK_NAME,
  REFRESH_RETRY_DELAYS_MS,
  clearAccessToken,
  getAccessToken,
  isTokenExpiredOrMissing,
  setAccessToken,
} from "./auth";
import { EXAM_TAB_HEADER } from "./enforcement/constants";
import { getExamTabId } from "./enforcement/examTab";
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
  /** Optional AbortSignal for user-cancelled requests. */
  signal?: AbortSignal;
}

let refreshPromise: Promise<string | null> | null = null;

export class SessionCheckFailed extends Error {
  constructor(message = "Couldn't verify your session.") {
    super(message);
    this.name = "SessionCheckFailed";
  }
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function redirectToLogin(): void {
  if (typeof window === "undefined") return;
  if (window.location.pathname === "/auth") return;
  const next = encodeURIComponent(window.location.pathname + window.location.search);
  window.location.replace(`/auth?tab=login&next=${next}`);
}

async function refreshOnce(): Promise<string | null> {
  for (let i = 0; i <= REFRESH_RETRY_DELAYS_MS.length; i++) {
    try {
      const res = await fetch(`${API_BASE}/api/auth/refresh`, {
        method: "POST",
        credentials: "include",
      });
      if (res.ok) {
        const json = (await res.json()) as { data?: { accessToken?: string } };
        const newToken = json?.data?.accessToken;
        if (newToken) {
          setAccessToken(newToken);
          return newToken;
        }
      } else if (res.status === 401 || res.status === 403) {
        clearAccessToken();
        return null;
      }
    } catch {
      // Network error or aborted fetch -> retry before treating as transient failure
    }
    if (i < REFRESH_RETRY_DELAYS_MS.length) {
      await sleep(REFRESH_RETRY_DELAYS_MS[i]);
    }
  }

  throw new SessionCheckFailed("Couldn't verify your session.");
}

/**
 * Exchange the HttpOnly refresh cookie for a fresh in-memory access token.
 * Concurrent callers share one promise, and cross-tab refreshes serialize via Web Locks.
 */
export function silentRefresh(): Promise<string | null> {
  if (!refreshPromise) {
    const run = async (): Promise<string | null> => {
      if (typeof navigator !== "undefined" && navigator.locks) {
        return await navigator.locks.request(REFRESH_LOCK_NAME, refreshOnce);
      }
      return refreshOnce();
    };
    refreshPromise = run().finally(() => {
      refreshPromise = null;
    });
  }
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

async function executeAuthorizedFetch(
  path: string,
  options: ApiRequestOptions = {},
): Promise<Response> {
  const {
    method = "GET",
    body,
    headers = {},
    auth = true,
    skipAuthRedirect = false,
    keepalive = false,
    signal,
  } = options;

  let token: string | null = null;
  if (auth) {
    if (keepalive) {
      // A3 (§6.1): keepalive flushes use in-memory token only; never refresh or redirect.
      token = getAccessToken();
      if (!token) {
        throw new ApiError(401, "UNAUTHORIZED", "Authentication required");
      }
    } else {
      try {
        token = await getValidToken();
      } catch (err) {
        if (err instanceof SessionCheckFailed) {
          throw new ApiError(
            503,
            "SESSION_CHECK_FAILED",
            "Couldn't verify your session. Check your connection and retry.",
          );
        }
        throw err;
      }
      if (!token) {
        if (!skipAuthRedirect) redirectToLogin();
        throw new ApiError(401, "UNAUTHORIZED", "Authentication required");
      }
    }
  }

  const buildInit = (bearerToken: string | null): RequestInit => {
    const reqHeaders: Record<string, string> = { ...headers };
    const examTabId = getExamTabId();
    if (examTabId && !reqHeaders[EXAM_TAB_HEADER]) {
      reqHeaders[EXAM_TAB_HEADER] = examTabId;
    }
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
      ...(signal ? { signal } : {}),
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    };
  };

  let res = await fetch(`${API_BASE}${path}`, buildInit(token));

  if (res.status === 401 && auth && !keepalive) {
    let refreshed: string | null = null;
    try {
      refreshed = await silentRefresh();
    } catch (err) {
      if (err instanceof SessionCheckFailed) {
        throw new ApiError(
          503,
          "SESSION_CHECK_FAILED",
          "Couldn't verify your session. Check your connection and retry.",
        );
      }
      throw err;
    }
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

  return res;
}

async function performRequest<T>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<{ data: T; meta?: PageMeta }> {
  const res = await executeAuthorizedFetch(path, options);
  const json = (await res.json()) as { data: T; meta?: PageMeta };
  return { data: json.data, meta: json.meta };
}

export async function apiFetchBlob(
  path: string,
  options: ApiRequestOptions = {},
): Promise<Blob> {
  const res = await executeAuthorizedFetch(path, options);
  return res.blob();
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
