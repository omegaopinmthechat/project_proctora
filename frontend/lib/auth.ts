/**
 * lib/auth.ts — client-side authentication helpers
 *
 * The backend issues two tokens:
 *  - Access token  (15 m)  → stored in localStorage
 *  - Refresh token (7 d)   → stored as an HttpOnly cookie (auto-sent by the browser)
 *
 * When the access token is missing or expired, `silentRefresh()` calls
 * POST /api/auth/refresh. The browser automatically sends the HttpOnly
 * refresh cookie, so no extra work is needed on the client side.
 * On success the new access token is persisted to localStorage.
 */

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000";

/** Key used to store the access token in localStorage. */
export const ACCESS_TOKEN_KEY = "accessToken";

/** Retrieve the stored access token, or null if absent. */
export function getAccessToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(ACCESS_TOKEN_KEY);
}

/** Persist a new access token. */
export function setAccessToken(token: string): void {
  localStorage.setItem(ACCESS_TOKEN_KEY, token);
}

/** Remove the stored access token (used on logout). */
export function clearAccessToken(): void {
  localStorage.removeItem(ACCESS_TOKEN_KEY);
}

/**
 * Decode the JWT payload without verifying the signature.
 * Used only to inspect the `exp` claim client-side.
 */
function decodeJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const base64 = token.split(".")[1];
    if (!base64) return null;
    // atob works in browsers; Buffer.from in Node SSR
    const json =
      typeof atob !== "undefined"
        ? atob(base64.replace(/-/g, "+").replace(/_/g, "/"))
        : Buffer.from(base64, "base64").toString("utf-8");
    return JSON.parse(json);
  } catch {
    return null;
  }
}

/**
 * Returns true if the token is missing, malformed, or will expire
 * within the next 30 seconds (proactive refresh window).
 */
export function isTokenExpiredOrMissing(token: string | null): boolean {
  if (!token) return true;
  const payload = decodeJwtPayload(token);
  if (!payload || typeof payload.exp !== "number") return true;
  // exp is in seconds; add a 30-second buffer to refresh early
  return Date.now() / 1000 >= payload.exp - 30;
}

/** Prevent concurrent refresh calls from racing each other. */
let refreshPromise: Promise<string | null> | null = null;

/**
 * Silently exchanges the HttpOnly refresh cookie for a new access token.
 *
 * @returns The new access token on success, or `null` if the refresh
 *          failed (e.g. cookie expired / revoked). The caller should
 *          redirect to /auth on null.
 */
export async function silentRefresh(): Promise<string | null> {
  // Deduplicate concurrent calls: re-use the in-flight promise
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    try {
      const res = await fetch(`${API}/api/auth/refresh`, {
        method: "POST",
        credentials: "include", // sends the HttpOnly refresh cookie
      });

      if (!res.ok) {
        clearAccessToken();
        return null;
      }

      const json = await res.json();
      const newToken: string | undefined = json?.data?.accessToken;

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
 * Returns a valid access token, refreshing silently if needed.
 *
 * Usage:
 *   const token = await getValidToken();
 *   if (!token) { router.replace("/auth?tab=login"); return; }
 *   // use token in Authorization header
 */
export async function getValidToken(): Promise<string | null> {
  const stored = getAccessToken();
  if (!isTokenExpiredOrMissing(stored)) return stored!;
  return silentRefresh();
}
