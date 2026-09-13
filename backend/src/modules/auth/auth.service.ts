/**
 * auth.service.ts — all auth business logic.
 *
 * Layer responsibilities (rule 03):
 *   - All Prisma access goes through auth.repository.ts.
 *   - This file throws AppErrors; it never formats HTTP responses.
 *   - JWT sign/verify lives here (it's business logic, not HTTP).
 */

import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { randomUUID } from "crypto";
import { env } from "../../config/env.js";
import { logger } from "../../core/logger/logger.js";
import { redactId } from "../../core/utils/redact.js";
import { sendVerificationEmail } from "../../core/mailer/mailer.js";
import {
  BadRequestError,
  ConflictError,
  UnauthorizedError,
} from "../../core/errors/index.js";
import type { User } from "../../generated/prisma/client.js";
import type { AuthTokens, AuthUser, AccessTokenPayload, RefreshTokenPayload } from "./auth.types.js";
import * as authRepo from "./auth.repository.js";

// ── Constants ──────────────────────────────────────────────────────────────

const BCRYPT_ROUNDS = 12;
const CODE_EXPIRY_MS = 10 * 60 * 1000; // 10 minutes
const CODE_RESEND_COOLDOWN_MS = 2 * 60 * 1000; // 2 minutes

// ── Helpers ────────────────────────────────────────────────────────────────


/**
 * Map a Prisma User row to the safe client-facing shape.
 * NEVER include passwordHash, deletedAt, or raw device fields in this output.
 */
function toAuthUser(user: User): AuthUser {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    pictureUrl: user.pictureUrl,
    occupation: user.occupation,
    oauthProvider: user.oauthProvider,
    createdAt: user.createdAt,
    lastLoggedInAt: user.lastLoggedInAt,
  };
}

/**
 * Parse a User-Agent string into browser and device components.
 * This is a best-effort extraction — not a full UA parser library.
 */
function parseUserAgent(ua: string | undefined): {
  browser: string | null;
  device: string | null;
} {
  if (!ua) return { browser: null, device: null };

  // Browser detection (order matters — most specific first)
  let browser: string | null = null;
  if (ua.includes("Edg/")) browser = "Edge";
  else if (ua.includes("OPR/") || ua.includes("Opera/")) browser = "Opera";
  else if (ua.includes("Chrome/")) browser = "Chrome";
  else if (ua.includes("Firefox/")) browser = "Firefox";
  else if (ua.includes("Safari/") && ua.includes("Version/")) browser = "Safari";
  else if (ua.includes("MSIE") || ua.includes("Trident/")) browser = "Internet Explorer";

  // Device detection
  let device: string | null = null;
  if (/Mobile|Android|iPhone|iPad|iPod/i.test(ua)) {
    if (/iPhone/i.test(ua)) device = "iPhone";
    else if (/iPad/i.test(ua)) device = "iPad";
    else if (/Android/i.test(ua)) device = "Android Mobile";
    else device = "Mobile";
  } else if (/Macintosh|Mac OS X/i.test(ua)) {
    device = "Mac";
  } else if (/Windows/i.test(ua)) {
    device = "Windows PC";
  } else if (/Linux/i.test(ua)) {
    device = "Linux PC";
  }

  return { browser, device };
}

/** Sign a short-lived access JWT. */
function signAccessToken(userId: string, email: string): string {
  const payload: AccessTokenPayload = { sub: userId, email };
  return jwt.sign(payload, env.JWT_ACCESS_SECRET, {
    expiresIn: env.JWT_ACCESS_EXPIRES_IN,
  } as jwt.SignOptions);
}

/** Sign a long-lived refresh JWT and persist the token hash to the DB. */
async function issueRefreshToken(userId: string): Promise<string> {
  const raw = randomUUID(); // cryptographically secure raw value
  const expiresAt = new Date(Date.now() + parseDurationMs(env.JWT_REFRESH_EXPIRES_IN));

  await authRepo.createRefreshToken({ rawToken: raw, userId, expiresAt });
  return raw;
}

/**
 * Parse duration strings like "7d", "15m", "1h" into milliseconds.
 * Supports: s (seconds), m (minutes), h (hours), d (days).
 */
function parseDurationMs(duration: string): number {
  const match = /^(\d+)([smhd])$/.exec(duration);
  if (!match) throw new Error(`Invalid duration format: ${duration}`);
  const value = parseInt(match[1], 10);
  const unit = match[2];
  const multipliers: Record<string, number> = {
    s: 1_000,
    m: 60_000,
    h: 3_600_000,
    d: 86_400_000,
  };
  return value * multipliers[unit];
}

// ── Public service methods ─────────────────────────────────────────────────

/**
 * Verify a raw access token string and return its payload.
 * Returns null when the token is absent, malformed, or expired.
 * Used by the auth middleware to populate req.user.
 */
export function verifyAccessToken(raw: string): AccessTokenPayload | null {
  try {
    const payload = jwt.verify(raw, env.JWT_ACCESS_SECRET) as AccessTokenPayload;
    return payload;
  } catch {
    return null;
  }
}

/**
 * Email/password signup.
 *
 * Business rules:
 *  1. Reject if email already exists (regardless of provider — show a targeted message).
 *  2. Hash the password with bcrypt (cost 12).
 *  3. Username defaults to a UUID (set by DB default expression).
 *  4. Record first-login device data.
 */
export async function signup(params: {
  email: string;
  password: string;
  username: string;
  occupation: string;
  ip: string | null;
  userAgent: string | undefined;
}): Promise<{ status: "verification_required"; email: string }> {
  const existing = await authRepo.findUserByEmail(params.email);

  if (existing) {
    if (existing.oauthProvider === "google") {
      throw new ConflictError(
        "This email is registered with Google OAuth. Please sign in with Google.",
      );
    }
    // oauthProvider === "email"
    throw new ConflictError(
      "An account with this email already exists. Please sign in.",
    );
  }

  const passwordHash = await bcrypt.hash(params.password, BCRYPT_ROUNDS);
  const user = await authRepo.createEmailUser({
    email: params.email,
    passwordHash,
    username: params.username,
    occupation: params.occupation,
  });

  // Generate 6-digit code
  const code = Math.floor(100000 + Math.random() * 900000).toString();
  const codeHash = authRepo.hashToken(code);
  const expiresAt = new Date(Date.now() + CODE_EXPIRY_MS);

  await authRepo.updateLoginCode(user.id, { codeHash, expiresAt });

  try {
    await sendVerificationEmail(user.email, code);
  } catch (err) {
    // If the email fails to send during signup, we delete the created user
    // to avoid leaving a dangling, unverified account in the database.
    await authRepo.deleteUser(user.id);
    throw err;
  }

  logger.info(
    { userId: redactId(user.id), provider: "email" },
    "auth: new user signed up, verification code sent",
  );

  return { status: "verification_required", email: user.email };
}

/**
 * Email/password login.
 *
 * Business rules:
 *  1. Reject if email not found (generic message — no user enumeration).
 *  2. Reject if the account uses Google OAuth (targeted conflict message).
 *  3. Reject if the account is soft-deleted.
 *  4. Verify bcrypt hash; reject on mismatch (generic message).
 *  5. Update last-login + first-login device (once).
 */
export async function login(params: {
  email: string;
  password: string;
  ip: string | null;
  userAgent: string | undefined;
}): Promise<{ user: AuthUser; tokens: AuthTokens }> {
  const user = await authRepo.findUserByEmail(params.email);

  if (!user) {
    throw new UnauthorizedError("Invalid email or password");
  }

  if (user.deleted) {
    throw new UnauthorizedError("This account has been deleted");
  }

  if (user.oauthProvider === "google") {
    throw new ConflictError(
      "This email is registered with Google OAuth. Please sign in with Google.",
    );
  }

  if (!user.passwordHash) {
    // Should not happen but guards against a corrupted row.
    throw new UnauthorizedError("Invalid email or password");
  }

  const passwordMatch = await bcrypt.compare(params.password, user.passwordHash);
  if (!passwordMatch) {
    throw new UnauthorizedError("Invalid email or password");
  }

  const { browser, device } = parseUserAgent(params.userAgent);
  await authRepo.recordLogin(user.id, {
    firstLoginIp: params.ip,
    firstLoginBrowser: browser,
    firstLoginDevice: device,
  });

  const accessToken = signAccessToken(user.id, user.email);
  const refreshToken = await issueRefreshToken(user.id);

  logger.info(
    { userId: redactId(user.id), provider: "email" },
    "auth: user logged in",
  );

  const fresh = await authRepo.findUserById(user.id);
  return { user: toAuthUser(fresh ?? user), tokens: { accessToken, refreshToken } };
}

/**
 * Verifies the 6-digit code sent to the user's email.
 * On success, issues tokens and records the login device data.
 */
export async function verifyCode(params: {
  email: string;
  code: string;
  ip: string | null;
  userAgent: string | undefined;
}): Promise<{ user: AuthUser; tokens: AuthTokens }> {
  const user = await authRepo.findUserByEmail(params.email);

  if (!user || user.deleted || user.oauthProvider !== "email") {
    throw new UnauthorizedError("Invalid verification code");
  }

  if (!user.loginCode || !user.loginCodeExpiresAt) {
    throw new UnauthorizedError("No verification code found. Please log in again.");
  }

  if (new Date() > user.loginCodeExpiresAt) {
    throw new UnauthorizedError("Verification code has expired. Please request a new one.");
  }

  const codeHash = authRepo.hashToken(params.code);
  if (codeHash !== user.loginCode) {
    throw new UnauthorizedError("Invalid verification code");
  }

  // Code is valid!
  await authRepo.clearLoginCode(user.id);

  const { browser, device } = parseUserAgent(params.userAgent);
  await authRepo.recordLogin(user.id, {
    firstLoginIp: params.ip,
    firstLoginBrowser: browser,
    firstLoginDevice: device,
  });

  const accessToken = signAccessToken(user.id, user.email);
  const refreshToken = await issueRefreshToken(user.id);

  logger.info(
    { userId: redactId(user.id), provider: "email" },
    "auth: user successfully verified and logged in",
  );

  const fresh = await authRepo.findUserById(user.id);
  return { user: toAuthUser(fresh ?? user), tokens: { accessToken, refreshToken } };
}

/**
 * Resends the 6-digit verification code.
 * Enforces a 2-minute cooldown between resends.
 */
export async function resendCode(params: {
  email: string;
}): Promise<{ status: "code_sent" }> {
  const user = await authRepo.findUserByEmail(params.email);

  if (!user || user.deleted || user.oauthProvider !== "email") {
    // Return silently to prevent user enumeration
    return { status: "code_sent" };
  }

  if (user.loginCodeLastSentAt) {
    const timeSinceLastSent = Date.now() - user.loginCodeLastSentAt.getTime();
    if (timeSinceLastSent < CODE_RESEND_COOLDOWN_MS) {
      throw new BadRequestError(
        "Please wait 2 minutes before requesting a new code",
      );
    }
  }

  const code = Math.floor(100000 + Math.random() * 900000).toString();
  const codeHash = authRepo.hashToken(code);
  const expiresAt = new Date(Date.now() + CODE_EXPIRY_MS);

  await authRepo.updateLoginCode(user.id, { codeHash, expiresAt });

  try {
    await sendVerificationEmail(user.email, code);
  } catch (err) {
    // If it fails to send, clear it so they can try again without waiting 2 mins
    await authRepo.clearLoginCode(user.id);
    throw err;
  }

  logger.info(
    { userId: redactId(user.id), provider: "email" },
    "auth: verification code resent",
  );

  return { status: "code_sent" };
}

/**
 * Google OAuth callback handler.
 *
 * Business rules:
 *  1. Reject if the email is already registered with email/password (conflict).
 *  2. Upsert the user (create on first visit, update name+picture on repeat visits).
 *  3. Record first-login device data.
 */
export async function googleOAuth(params: {
  googleId: string;
  email: string;
  displayName: string;
  pictureUrl: string | null;
  ip: string | null;
  userAgent: string | undefined;
}): Promise<{ user: AuthUser; tokens: AuthTokens }> {
  const existing = await authRepo.findUserByEmail(params.email);

  if (existing && existing.oauthProvider === "email") {
    throw new ConflictError(
      "This email is registered with email/password. Please sign in with email.",
    );
  }

  if (existing && existing.deleted) {
    throw new UnauthorizedError("This account has been deleted");
  }

  const user = await authRepo.upsertGoogleUser({
    email: params.email,
    username: params.displayName,
    pictureUrl: params.pictureUrl,
    oauthProvider: "google",
  });

  const { browser, device } = parseUserAgent(params.userAgent);
  await authRepo.recordLogin(user.id, {
    firstLoginIp: params.ip,
    firstLoginBrowser: browser,
    firstLoginDevice: device,
  });

  const accessToken = signAccessToken(user.id, user.email);
  const refreshToken = await issueRefreshToken(user.id);

  logger.info(
    { userId: redactId(user.id), provider: "google" },
    "auth: Google OAuth login",
  );

  const fresh = await authRepo.findUserById(user.id);
  return { user: toAuthUser(fresh ?? user), tokens: { accessToken, refreshToken } };
}

/**
 * Refresh token rotation.
 *
 * Validates the raw refresh token (DB hash lookup), revokes it, issues a new
 * access + refresh token pair. Throws 401 on any invalid state.
 */
export async function refreshTokens(params: {
  rawRefreshToken: string;
}): Promise<{ user: AuthUser; tokens: AuthTokens }> {
  const record = await authRepo.findValidRefreshToken(params.rawRefreshToken);
  if (!record) {
    throw new UnauthorizedError("Invalid or expired refresh token");
  }

  const user = await authRepo.findUserById(record.userId);
  if (!user || user.deleted) {
    throw new UnauthorizedError("Invalid or expired refresh token");
  }

  // Rotate: revoke old, create new (atomic transaction inside the repo).
  const newRaw = randomUUID();
  const expiresAt = new Date(Date.now() + parseDurationMs(env.JWT_REFRESH_EXPIRES_IN));
  await authRepo.rotateRefreshToken({
    oldRawToken: params.rawRefreshToken,
    newRawToken: newRaw,
    userId: user.id,
    expiresAt,
  });

  const accessToken = signAccessToken(user.id, user.email);

  logger.info({ userId: redactId(user.id) }, "auth: tokens rotated");
  return { user: toAuthUser(user), tokens: { accessToken, refreshToken: newRaw } };
}

/**
 * Logout: revoke the supplied refresh token so it cannot be replayed.
 */
export async function logout(params: {
  rawRefreshToken: string | undefined;
}): Promise<void> {
  if (!params.rawRefreshToken) return;

  const { hashToken } = await import("./auth.repository.js");
  const tokenHash = hashToken(params.rawRefreshToken);
  await authRepo.revokeRefreshToken(tokenHash);

  logger.info("auth: user logged out");
}

/**
 * Fetch a user by id for the /me endpoint.
 * Returns null when the user does not exist or is soft-deleted.
 */
export async function getMe(userId: string): Promise<AuthUser | null> {
  const user = await authRepo.findUserById(userId);
  if (!user || user.deleted) return null;
  return toAuthUser(user);
}
