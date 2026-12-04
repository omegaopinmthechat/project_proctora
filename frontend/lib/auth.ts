/**
 * lib/auth.ts — in-memory authentication state (§8.2).
 *
 * The access token is held in module memory ONLY — never persisted to
 * localStorage, sessionStorage, or JS-set cookies.
 * All HTTP calls (including POST /api/auth/refresh) live exclusively in lib/api.ts.
 */

export const REFRESH_RETRY_DELAYS_MS = [300, 600, 1200] as const;
export const REFRESH_LOCK_NAME = "proctora-refresh";

let inMemoryAccessToken: string | null = null;

/** Retrieve the in-memory access token, or null if absent. */
export function getAccessToken(): string | null {
  return inMemoryAccessToken;
}

/** Store a new access token in memory only. */
export function setAccessToken(token: string): void {
  inMemoryAccessToken = token;
}

/** Clear the in-memory access token (used on logout or failed refresh). */
export function clearAccessToken(): void {
  inMemoryAccessToken = null;
}

/**
 * Consume `#token=...` from the URL hash after Google OAuth redirect,
 * store it in memory, and strip it from browser history.
 */
export function consumeTokenFromHash(): string | null {
  if (typeof window === "undefined") return null;
  const hash = window.location.hash;
  if (hash.startsWith("#token=")) {
    const token = hash.slice("#token=".length);
    if (token) {
      setAccessToken(token);
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
      return token;
    }
  }
  return null;
}

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const base64 = token.split(".")[1];
    if (!base64) return null;
    const json =
      typeof atob !== "undefined"
        ? atob(base64.replace(/-/g, "+").replace(/_/g, "/"))
        : Buffer.from(base64, "base64").toString("utf-8");
    return JSON.parse(json) as Record<string, unknown>;
  } catch {
    return null;
  }
}

/**
 * Returns true if the token is missing, malformed, or expires within 30 seconds.
 */
export function isTokenExpiredOrMissing(token: string | null): boolean {
  if (!token) return true;
  const payload = decodeJwtPayload(token);
  if (!payload || typeof payload.exp !== "number") return true;
  return Date.now() / 1000 >= payload.exp - 30;
}
