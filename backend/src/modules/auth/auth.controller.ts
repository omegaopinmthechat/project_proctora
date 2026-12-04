import type { CookieOptions, RequestHandler } from "express";
import { env, isProduction } from "../../config/env.js";
import { ConflictError, NotFoundError, UnauthorizedError } from "../../core/errors/index.js";
import { logger } from "../../core/logger/logger.js";
import {
  GoogleAccountDeletedError,
  GoogleEmailUnverifiedError,
} from "./auth.errors.js";
import * as authService from "./auth.service.js";
import type { GoogleProfile } from "./auth.types.js";


// ── Cookie helpers ─────────────────────────────────────────────────────────

const REFRESH_COOKIE = "refresh_token";
const SESSION_COOKIE = "proctora_session";
export const OAUTH_STATE_COOKIE = "oauth_state";
export const OAUTH_NEXT_COOKIE = "oauth_next";
const OAUTH_STATE_MAX_AGE_MS = 600_000;

export type GoogleErrorCode =
  | "google_failed"
  | "google_conflict"
  | "google_deleted"
  | "google_email_unverified"
  | "google_state";

/**
 * Validates a relative post-auth redirect path (`?next=`).
 * Rejects protocol-relative (`//`), backslashes, and control characters.
 */
export function sanitizeOAuthNextPath(rawNext: unknown): string {
  if (typeof rawNext !== "string" || !rawNext) return "/dashboard";
  if (
    !rawNext.startsWith("/") ||
    rawNext.startsWith("//") ||
    rawNext.startsWith("/\\") ||
    rawNext.includes("\\") ||
    /[\u0000-\u001f\u007f]/.test(rawNext)
  ) {
    return "/dashboard";
  }
  return rawNext;
}

function buildOAuthStateCookieOptions(): CookieOptions {
  const secure = env.COOKIE_SECURE || isProduction;
  return {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/api/auth",
    maxAge: OAUTH_STATE_MAX_AGE_MS,
  };
}

export function setOAuthStateCookie(res: import("express").Response, state: string): void {
  res.cookie(OAUTH_STATE_COOKIE, state, buildOAuthStateCookieOptions());
}

export function clearOAuthStateCookie(res: import("express").Response): void {
  const { maxAge: _maxAge, ...rest } = buildOAuthStateCookieOptions();
  res.clearCookie(OAUTH_STATE_COOKIE, rest);
}

export function setOAuthNextCookie(res: import("express").Response, nextPath: string): void {
  res.cookie(OAUTH_NEXT_COOKIE, nextPath, buildOAuthStateCookieOptions());
}

export function clearOAuthNextCookie(res: import("express").Response): void {
  const { maxAge: _maxAge, ...rest } = buildOAuthStateCookieOptions();
  res.clearCookie(OAUTH_NEXT_COOKIE, rest);
}

export function googleErrorRedirect(
  res: import("express").Response,
  code: GoogleErrorCode,
  nextPath?: string,
): void {
  const frontendUrl = env.FRONTEND_URL.replace(/\/+$/, "");
  const safeNext = sanitizeOAuthNextPath(nextPath);
  const nextQuery =
    safeNext !== "/dashboard" ? `&next=${encodeURIComponent(safeNext)}` : "";
  res.redirect(`${frontendUrl}/auth?tab=login&error=${code}${nextQuery}`);
}

function buildAuthCookieOptions(path: string): CookieOptions {
  const sameSite = env.COOKIE_SAME_SITE;
  const secure = env.COOKIE_SECURE || sameSite === "none" || isProduction;
  return {
    httpOnly: true,
    secure,
    sameSite,
    maxAge: env.REFRESH_COOKIE_MAX_AGE * 1000, // ms
    path,
  };
}

/** Set the HttpOnly refresh token cookie on `/api/auth`. */
function setRefreshCookie(res: import("express").Response, token: string): void {
  res.cookie(REFRESH_COOKIE, token, buildAuthCookieOptions("/api/auth"));
}

/**
 * Set the O11 presence-only session flag cookie (no secrets) on path `/`
 * so same-site Next.js middleware can gate protected routes server-side.
 */
function setSessionCookie(res: import("express").Response): void {
  // Keep it host-only: the browser reaches the backend through the frontend's
  // /api rewrite, and the two *.vercel.app hosts cannot share a cookie domain.
  res.cookie(SESSION_COOKIE, "1", buildAuthCookieOptions("/"));
}

/** Clear the refresh token cookie on logout. */
function clearRefreshCookie(res: import("express").Response): void {
  const { maxAge: _maxAge, ...rest } = buildAuthCookieOptions("/api/auth");
  res.clearCookie(REFRESH_COOKIE, rest);
}

/** Clear the O11 presence cookie on logout. */
function clearSessionCookie(res: import("express").Response): void {
  const { maxAge: _maxAge, ...rest } = buildAuthCookieOptions("/");
  res.clearCookie(SESSION_COOKIE, rest);
}

// ── Controllers ────────────────────────────────────────────────────────────

/**
 * POST /api/auth/signup
 * Body validated by signupSchema in auth.routes.ts.
 * Responds 202 with { data: { status: "verification_required", email } }.
 */
export const signup: RequestHandler = async (req, res) => {
  const { email, password, username, occupation } = req.body as {
    email: string;
    password: string;
    username: string;
    occupation: string;
  };

  const result = await authService.signup({
    email,
    password,
    username,
    occupation,
  });

  res.status(202).json({ data: result });
};

/**
 * POST /api/auth/login
 * Body validated by loginSchema in auth.routes.ts.
 * Responds 200 with { data: { user, accessToken } } + refresh cookie.
 */
export const login: RequestHandler = async (req, res) => {
  const { email, password } = req.body as { email: string; password: string };

  const { user, tokens } = await authService.login({
    email,
    password,
    ip: req.ip ?? null,
    userAgent: req.headers["user-agent"],
  });

  setRefreshCookie(res, tokens.refreshToken);
  setSessionCookie(res);

  res.json({ data: { user, accessToken: tokens.accessToken } });
};

/**
 * POST /api/auth/verify-code
 * Verifies the 2FA code and issues tokens.
 * Responds 200 with { data: { user, accessToken } } + refresh cookie.
 */
export const verifyCode: RequestHandler = async (req, res) => {
  const { email, code } = req.body as { email: string; code: string };

  const { user, tokens } = await authService.verifyCode({
    email,
    code,
    ip: req.ip ?? null,
    userAgent: req.headers["user-agent"],
  });

  setRefreshCookie(res, tokens.refreshToken);
  setSessionCookie(res);

  res.json({ data: { user, accessToken: tokens.accessToken } });
};

/**
 * POST /api/auth/resend-code
 * Resends the 6-digit verification code.
 * Responds 200 with { data: { status: "code_sent" } }.
 */
export const resendCode: RequestHandler = async (req, res) => {
  const { email } = req.body as { email: string };

  const result = await authService.resendCode({ email });

  res.json({ data: result });
};

/**
 * POST /api/auth/forgot-password
 * Sends a password reset OTP if eligible; always returns `{ data: { status: "code_sent" } }`.
 */
export const forgotPassword: RequestHandler = async (req, res) => {
  const { email } = req.body as { email: string };

  const result = await authService.forgotPassword({ email });

  res.json({ data: result });
};

/**
 * POST /api/auth/reset-password
 * Verifies reset OTP, updates password, revokes all sessions, issues no cookies/tokens.
 */
export const resetPassword: RequestHandler = async (req, res) => {
  const { email, code, newPassword } = req.body as {
    email: string;
    code: string;
    newPassword: string;
  };

  const result = await authService.resetPassword({ email, code, newPassword });

  res.json({ data: result });
};

/**
 * GET /api/auth/google
 * Handled entirely by passport.authenticate in auth.routes.ts — no body here.
 */

/**
 * GET /api/auth/google/callback
 * Passport has verified the OAuth code and placed the GoogleProfile on req.user.
 * This handler calls the service, sets the refresh cookie, and returns tokens.
 */
export const googleCallback: RequestHandler = async (req, res) => {
  const profile = req.user as unknown as GoogleProfile | undefined;
  const safeNext = sanitizeOAuthNextPath(
    (res.locals as { oauthNext?: string } | undefined)?.oauthNext,
  );

  if (!profile?.email) {
    return googleErrorRedirect(res, "google_failed", safeNext);
  }

  try {
    const { tokens } = await authService.googleOAuth({
      googleId: profile.googleId,
      email: profile.email,
      emailVerified: profile.emailVerified,
      displayName: profile.displayName,
      pictureUrl: profile.pictureUrl,
      ip: req.ip ?? null,
      userAgent: req.headers["user-agent"],
    });

    setRefreshCookie(res, tokens.refreshToken);
    setSessionCookie(res);

    // Redirect cleanly to the requested deep link (or /dashboard) without putting tokens in the URL (§4.8).
    const frontendUrl = env.FRONTEND_URL.replace(/\/+$/, "");
    res.redirect(`${frontendUrl}${safeNext}`);
  } catch (err) {
    if (err instanceof GoogleEmailUnverifiedError) {
      return googleErrorRedirect(res, "google_email_unverified", safeNext);
    }
    if (err instanceof ConflictError) {
      return googleErrorRedirect(res, "google_conflict", safeNext);
    }
    if (err instanceof GoogleAccountDeletedError) {
      return googleErrorRedirect(res, "google_deleted", safeNext);
    }
    logger.error({ err }, "auth: unexpected Google OAuth callback error");
    return googleErrorRedirect(res, "google_failed", safeNext);
  }
};

/**
 * POST /api/auth/refresh
 * Reads the HttpOnly refresh cookie, rotates tokens, returns a new access token.
 * Responds 200 with { data: { accessToken } } + new refresh cookie.
 */
export const refresh: RequestHandler = async (req, res) => {
  const rawRefreshToken = req.cookies[REFRESH_COOKIE] as string | undefined;

  if (!rawRefreshToken) {
    throw new UnauthorizedError("No refresh token provided");
  }

  const { user, tokens } = await authService.refreshTokens({ rawRefreshToken });

  setRefreshCookie(res, tokens.refreshToken);
  setSessionCookie(res);

  res.json({ data: { user, accessToken: tokens.accessToken } });
};

/**
 * POST /api/auth/logout
 * Revokes the refresh token (if present) and always clears both auth cookies.
 */
export const logout: RequestHandler = async (req, res) => {
  const rawRefreshToken = req.cookies[REFRESH_COOKIE] as string | undefined;

  await authService.logout({ rawRefreshToken });

  clearRefreshCookie(res);
  clearSessionCookie(res);

  res.json({ data: { ok: true } });
};

/**
 * GET /api/auth/me
 * Returns the authenticated user's profile.
 * Requires the access token (gated by requireAuth in the route).
 */
export const me: RequestHandler = async (req, res) => {
  const user = await authService.getMe(req.user!.id);

  if (!user) {
    throw new NotFoundError("User not found");
  }

  res.json({ data: { user } });
};
