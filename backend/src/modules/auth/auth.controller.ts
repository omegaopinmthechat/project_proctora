import type { CookieOptions, RequestHandler } from "express";
import { env, isProduction } from "../../config/env.js";
import { NotFoundError, UnauthorizedError } from "../../core/errors/index.js";
import * as authService from "./auth.service.js";
import type { GoogleProfile } from "./auth.types.js";


// ── Cookie helpers ─────────────────────────────────────────────────────────

const REFRESH_COOKIE = "refresh_token";
const SESSION_COOKIE = "proctora_session";

function buildAuthCookieOptions(path: string, includeDomain = false): CookieOptions {
  // For production on Vercel, always use sameSite=none and secure=true for cross-subdomain
  const sameSite = isProduction ? "none" : env.COOKIE_SAME_SITE;
  const secure = isProduction ? true : (env.COOKIE_SECURE || sameSite === "none");
  
  // For Vercel subdomains, use .vercel.app domain
  const domain = isProduction ? ".vercel.app" : (env.COOKIE_DOMAIN || undefined);
  
  return {
    httpOnly: true,
    secure,
    sameSite,
    maxAge: env.REFRESH_COOKIE_MAX_AGE * 1000, // ms
    path,
    ...(includeDomain && domain ? { domain } : {}),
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
  res.cookie(SESSION_COOKIE, "1", buildAuthCookieOptions("/", true));
}

/** Clear the refresh token cookie on logout. */
function clearRefreshCookie(res: import("express").Response): void {
  const { maxAge: _maxAge, ...rest } = buildAuthCookieOptions("/api/auth");
  res.clearCookie(REFRESH_COOKIE, rest);
}

/** Clear the O11 presence cookie on logout. */
function clearSessionCookie(res: import("express").Response): void {
  const { maxAge: _maxAge, ...rest } = buildAuthCookieOptions("/", true);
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
    ip: req.ip ?? null,
    userAgent: req.headers["user-agent"],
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
 * GET /api/auth/google
 * Handled entirely by passport.authenticate in auth.routes.ts — no body here.
 */

/**
 * GET /api/auth/google/callback
 * Passport has verified the OAuth code and placed the GoogleProfile on req.user.
 * This handler calls the service, sets the refresh cookie, and returns tokens.
 */
export const googleCallback: RequestHandler = async (req, res) => {
  // Passport places the GoogleProfile object (from the verify callback) on req.user.
  // req.user temporarily holds the GoogleProfile shape during the OAuth exchange —
  // it is NOT the standard { id } shape. After token issuance, req.user is not read again.
  const profile = req.user as unknown as GoogleProfile | undefined;


  if (!profile?.email) {
    throw new UnauthorizedError("Google authentication failed");
  }

  const { user, tokens } = await authService.googleOAuth({
    googleId: profile.googleId,
    email: profile.email,
    displayName: profile.displayName,
    pictureUrl: profile.pictureUrl,
    ip: req.ip ?? null,
    userAgent: req.headers["user-agent"],
  });

  setRefreshCookie(res, tokens.refreshToken);
  setSessionCookie(res);

  // Redirect to the frontend dashboard. Pass the access token in the URL
  // fragment (#) — never sent to the server but readable by JS.
  const frontendUrl = (process.env.FRONTEND_URL ?? "http://localhost:3000").replace(/\/+$/, "");
  res.redirect(`${frontendUrl}/dashboard#token=${tokens.accessToken}`);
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
 * Revokes the refresh token and clears the cookie.
 * Requires the access token (gated by requireAuth in the route).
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
