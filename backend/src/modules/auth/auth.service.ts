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
import {
  sendPasswordChangedEmail,
  sendPasswordResetEmail,
  sendVerificationEmail,
} from "../../core/mailer/mailer.js";
import {
  BadRequestError,
  ConflictError,
  UnauthorizedError,
} from "../../core/errors/index.js";
import type { User } from "../../generated/prisma/client.js";
import type { AuthTokens, AuthUser, AccessTokenPayload, RefreshTokenPayload } from "./auth.types.js";
import * as authRepo from "./auth.repository.js";
import {
  BCRYPT_ROUNDS,
  CODE_EXPIRY_MS,
  CODE_RESEND_COOLDOWN_MS,
  JWT_AUDIENCE,
  JWT_ISSUER,
  MAX_CODE_ATTEMPTS,
  REFRESH_REUSE_GRACE_MS,
} from "./auth.constants.js";
import { generateCode, hashCode, safeEqualHex } from "./auth.crypto.js";
import {
  EmailNotVerifiedError,
  GoogleAccountDeletedError,
  GoogleEmailUnverifiedError,
  TooManyAttemptsError,
} from "./auth.errors.js";

// ── Constants ──────────────────────────────────────────────────────────────

// Pre-generated bcrypt cost-12 hash for constant-time unknown/Google login comparison (§4.3).
const DUMMY_HASH =
  "$2b$12$pHs/HdyXCXsHJdzwjeef4OtibEAZaZeDx747LSMZewerkv1dm/gHm";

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

/** Sign a short-lived access JWT bound to the owning login session (`sid`). */
function signAccessToken(userId: string, email: string, sid: string): string {
  const payload: AccessTokenPayload = { sub: userId, email, sid };
  return jwt.sign(payload, env.JWT_ACCESS_SECRET, {
    expiresIn: env.JWT_ACCESS_EXPIRES_IN,
    algorithm: "HS256",
    issuer: JWT_ISSUER,
    audience: JWT_AUDIENCE,
  } as jwt.SignOptions);
}

/** Issue a long-lived refresh token bound to `sessionId` and persist its hash to the DB. */
async function issueRefreshToken(userId: string, sessionId: string): Promise<string> {
  const raw = randomUUID(); // cryptographically secure raw value
  const expiresAt = new Date(Date.now() + parseDurationMs(env.JWT_REFRESH_EXPIRES_IN));

  await authRepo.createRefreshToken({ rawToken: raw, userId, sessionId, expiresAt });
  return raw;
}

/** Mint a new login session (`sid`) + access/refresh token pair for interactive sign-ins. */
async function issueSessionTokens(userId: string, email: string): Promise<AuthTokens> {
  const sid = randomUUID();
  const accessToken = signAccessToken(userId, email, sid);
  const refreshToken = await issueRefreshToken(userId, sid);
  return { accessToken, refreshToken };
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
    const payload = jwt.verify(raw, env.JWT_ACCESS_SECRET, {
      algorithms: ["HS256"],
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    }) as AccessTokenPayload;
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
}): Promise<{ status: "verification_required"; email: string }> {
  const existing = await authRepo.findUserByEmail(params.email);

  if (existing) {
    if (existing.oauthProvider === "google") {
      throw new ConflictError(
        "This email is registered with Google OAuth. Please sign in with Google.",
      );
    }
    if (existing.deleted || existing.emailVerifiedAt !== null) {
      throw new ConflictError(
        "An account with this email already exists. Please sign in.",
      );
    }
  }

  const passwordHash = await bcrypt.hash(params.password, BCRYPT_ROUNDS);
  const createdInThisCall = !existing;
  const user = existing
    ? await authRepo.updateUnverifiedSignup(existing.id, {
        passwordHash,
        username: params.username,
        occupation: params.occupation,
      })
    : await authRepo.createEmailUser({
        email: params.email,
        passwordHash,
        username: params.username,
        occupation: params.occupation,
      });

  const insideCooldown =
    !createdInThisCall &&
    user.loginCodeLastSentAt !== null &&
    Date.now() - user.loginCodeLastSentAt.getTime() < CODE_RESEND_COOLDOWN_MS;

  if (!insideCooldown) {
    // Generate 6-digit OTP via CSPRNG and store HMAC-SHA256 keyed with user.id
    const code = generateCode();
    const codeHash = hashCode("email_verification", user.id, code);
    const expiresAt = new Date(Date.now() + CODE_EXPIRY_MS);

    await authRepo.updateLoginCode(user.id, { codeHash, expiresAt });

    try {
      await sendVerificationEmail(user.email, code);
    } catch (err) {
      // Never delete a pre-existing row on SMTP failure (§4.4).
      if (createdInThisCall) {
        await authRepo.deleteUser(user.id);
      } else {
        await authRepo.clearLoginCodeSendFailure(user.id);
      }
      throw err;
    }
  }

  logger.info(
    {
      userId: redactId(user.id),
      provider: "email",
      reregistered: !createdInThisCall,
      codeSent: !insideCooldown,
    },
    "auth: user signed up, verification required",
  );

  return { status: "verification_required", email: user.email };
}

/**
 * Email/password login.
 * Constant-time dummy bcrypt check ensures unknown, deleted, and Google rows
 * incur comparable work before responding (§4.3 / D6).
 */
export async function login(params: {
  email: string;
  password: string;
  ip: string | null;
  userAgent: string | undefined;
}): Promise<{ user: AuthUser; tokens: AuthTokens }> {
  const user = await authRepo.findUserByEmail(params.email);
  const passwordMatch = await bcrypt.compare(
    params.password,
    user?.passwordHash ?? DUMMY_HASH,
  );

  if (!user || user.deleted) {
    throw new UnauthorizedError("Invalid email or password");
  }

  if (user.oauthProvider === "google") {
    throw new ConflictError(
      "This email is registered with Google OAuth. Please sign in with Google.",
    );
  }

  if (!user.passwordHash || !passwordMatch) {
    throw new UnauthorizedError("Invalid email or password");
  }

  if (!user.emailVerifiedAt) {
    const nowMs = Date.now();
    const elapsedMs = user.loginCodeLastSentAt
      ? nowMs - user.loginCodeLastSentAt.getTime()
      : Number.POSITIVE_INFINITY;

    if (elapsedMs < CODE_RESEND_COOLDOWN_MS) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((CODE_RESEND_COOLDOWN_MS - elapsedMs) / 1000),
      );
      throw new EmailNotVerifiedError({
        email: user.email,
        codeSent: false,
        retryAfterSeconds,
      });
    }

    const code = generateCode();
    const codeHash = hashCode("email_verification", user.id, code);
    const expiresAt = new Date(nowMs + CODE_EXPIRY_MS);
    await authRepo.updateLoginCode(user.id, { codeHash, expiresAt });

    try {
      await sendVerificationEmail(user.email, code);
    } catch (err) {
      await authRepo.clearLoginCodeSendFailure(user.id);
      throw err;
    }

    throw new EmailNotVerifiedError({
      email: user.email,
      codeSent: true,
      retryAfterSeconds: Math.ceil(CODE_RESEND_COOLDOWN_MS / 1000),
    });
  }

  const { browser, device } = parseUserAgent(params.userAgent);
  await authRepo.recordLogin(user.id, {
    firstLoginIp: params.ip,
    firstLoginBrowser: browser,
    firstLoginDevice: device,
  });

  const tokens = await issueSessionTokens(user.id, user.email);

  logger.info(
    { userId: redactId(user.id), provider: "email" },
    "auth: user logged in",
  );

  const fresh = await authRepo.findUserById(user.id);
  return { user: toAuthUser(fresh ?? user), tokens };
}

/**
 * Verifies the 6-digit code sent to the user's email with race-safe 5-attempt capping.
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

  // Reserve an attempt BEFORE comparing so parallel guesses cannot exceed MAX_CODE_ATTEMPTS.
  const attemptCount = await authRepo.reserveLoginCodeAttempt(user.id);
  if (attemptCount > MAX_CODE_ATTEMPTS) {
    await authRepo.invalidateLoginCode(user.id);
    throw new TooManyAttemptsError();
  }

  const expectedHash = hashCode("email_verification", user.id, params.code);
  if (!safeEqualHex(expectedHash, user.loginCode)) {
    throw new UnauthorizedError("Invalid verification code");
  }

  // Code is valid — mark verified (if not already) and clear code state.
  await authRepo.completeEmailVerification(user.id, user.emailVerifiedAt);

  const { browser, device } = parseUserAgent(params.userAgent);
  await authRepo.recordLogin(user.id, {
    firstLoginIp: params.ip,
    firstLoginBrowser: browser,
    firstLoginDevice: device,
  });

  const tokens = await issueSessionTokens(user.id, user.email);

  logger.info(
    { userId: redactId(user.id), provider: "email" },
    "auth: user successfully verified and logged in",
  );

  const fresh = await authRepo.findUserById(user.id);
  return { user: toAuthUser(fresh ?? user), tokens };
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

  const code = generateCode();
  const codeHash = hashCode("email_verification", user.id, code);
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
  emailVerified: boolean;
  displayName: string;
  pictureUrl: string | null;
  ip: string | null;
  userAgent: string | undefined;
}): Promise<{ user: AuthUser; tokens: AuthTokens }> {
  if (params.emailVerified !== true) {
    throw new GoogleEmailUnverifiedError();
  }

  const normalizedEmail = params.email.trim().toLowerCase();
  const existing = await authRepo.findUserByEmail(normalizedEmail);

  if (existing && existing.deleted) {
    throw new GoogleAccountDeletedError();
  }

  let user: User;
  if (existing && existing.oauthProvider === "email") {
    if (existing.emailVerifiedAt !== null) {
      throw new ConflictError(
        "This email is registered with email/password. Please sign in with email.",
      );
    }
    // P8: claim unverified email-provider account cleanly in one transaction.
    user = await authRepo.claimUnverifiedEmailAsGoogleTx({
      userId: existing.id,
      displayName: params.displayName,
      pictureUrl: params.pictureUrl,
    });
  } else {
    user = await authRepo.upsertGoogleUser({
      email: normalizedEmail,
      username: params.displayName,
      pictureUrl: params.pictureUrl,
      oauthProvider: "google",
    });
  }

  const { browser, device } = parseUserAgent(params.userAgent);
  await authRepo.recordLogin(user.id, {
    firstLoginIp: params.ip,
    firstLoginBrowser: browser,
    firstLoginDevice: device,
  });

  const tokens = await issueSessionTokens(user.id, user.email);

  logger.info(
    { userId: redactId(user.id), provider: "google" },
    "auth: Google OAuth login",
  );

  const fresh = await authRepo.findUserById(user.id);
  return { user: toAuthUser(fresh ?? user), tokens };
}

/**
 * Refresh token rotation with race-safe conditional revoke and 15 s reuse grace (§4.1 / D1).
 *
 * - Expired, missing, or deleted-user tokens → 401.
 * - Logout-revoked tokens (`replacedByTokenId == null`) → 401 immediately.
 * - Rotation-revoked tokens within `REFRESH_REUSE_GRACE_MS` → grace reissue (fresh tokens).
 * - Concurrent race loser (`rotateRefreshToken === false`) → grace reissue (fresh tokens).
 */
export async function refreshTokens(params: {
  rawRefreshToken: string;
}): Promise<{ user: AuthUser; tokens: AuthTokens }> {
  const record = await authRepo.findRefreshTokenByRaw(params.rawRefreshToken);
  if (!record || record.expiresAt <= new Date()) {
    throw new UnauthorizedError("Invalid or expired refresh token");
  }

  const user = await authRepo.findUserById(record.userId);
  if (!user || user.deleted) {
    throw new UnauthorizedError("Invalid or expired refresh token");
  }

  const newRaw = randomUUID();
  const expiresAt = new Date(Date.now() + parseDurationMs(env.JWT_REFRESH_EXPIRES_IN));
  const issueFresh = () =>
    authRepo.createRefreshToken({
      rawToken: newRaw,
      userId: user.id,
      sessionId: record.sessionId,
      expiresAt,
    });

  if (record.revokedAt) {
    const rotatedRecently =
      record.replacedByTokenId != null &&
      Date.now() - record.revokedAt.getTime() < REFRESH_REUSE_GRACE_MS;
    if (!rotatedRecently) {
      throw new UnauthorizedError("Invalid or expired refresh token");
    }
    await issueFresh();
  } else if (
    !(await authRepo.rotateRefreshToken({
      oldTokenId: record.id,
      newRawToken: newRaw,
      userId: user.id,
      sessionId: record.sessionId,
      expiresAt,
    }))
  ) {
    await issueFresh();
  }

  const accessToken = signAccessToken(user.id, user.email, record.sessionId);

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

  const tokenHash = authRepo.hashToken(params.rawRefreshToken);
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

/**
 * Initiates a password reset by issuing a 6-digit OTP when eligible.
 * Always responds generically with `{ status: "code_sent" }` regardless of
 * account existence, provider, cooldown state, or SMTP outcome (§4.6).
 */
export async function forgotPassword(params: {
  email: string;
}): Promise<{ status: "code_sent" }> {
  const user = await authRepo.findUserByEmail(params.email);

  if (!user || user.deleted || user.oauthProvider !== "email") {
    return { status: "code_sent" };
  }

  if (
    user.resetCodeLastSentAt &&
    Date.now() - user.resetCodeLastSentAt.getTime() < CODE_RESEND_COOLDOWN_MS
  ) {
    return { status: "code_sent" };
  }

  const code = generateCode();
  const codeHash = hashCode("password_reset", user.id, code);
  const expiresAt = new Date(Date.now() + CODE_EXPIRY_MS);

  await authRepo.updateResetCode(user.id, { codeHash, expiresAt });

  try {
    await sendPasswordResetEmail(user.email, code);
  } catch (err) {
    await authRepo.clearResetCodeSendFailure(user.id);
    logger.error(
      { userId: redactId(user.id), err },
      "auth: failed to send password reset email",
    );
  }

  return { status: "code_sent" };
}

/**
 * Completes a password reset with race-safe attempt capping, clearing all
 * OTP codes, verifying email if unverified, and revoking all refresh tokens.
 */
export async function resetPassword(params: {
  email: string;
  code: string;
  newPassword: string;
}): Promise<{ status: "password_reset" }> {
  const user = await authRepo.findUserByEmail(params.email);

  if (
    !user ||
    user.deleted ||
    user.oauthProvider !== "email" ||
    !user.resetCodeHash ||
    !user.resetCodeExpiresAt ||
    new Date() > user.resetCodeExpiresAt
  ) {
    throw new UnauthorizedError("Invalid or expired code");
  }

  const attemptCount = await authRepo.reserveResetCodeAttempt(user.id);
  if (attemptCount > MAX_CODE_ATTEMPTS) {
    await authRepo.invalidateResetCode(user.id);
    throw new TooManyAttemptsError();
  }

  const expectedHash = hashCode("password_reset", user.id, params.code);
  if (!safeEqualHex(expectedHash, user.resetCodeHash)) {
    throw new UnauthorizedError("Invalid or expired code");
  }

  const passwordHash = await bcrypt.hash(params.newPassword, BCRYPT_ROUNDS);
  await authRepo.completePasswordResetTx({
    userId: user.id,
    passwordHash,
    existingVerifiedAt: user.emailVerifiedAt,
  });

  // Best-effort confirmation email (failure intentionally ignored per §4.6).
  void sendPasswordChangedEmail(user.email).catch(() => undefined);

  logger.info({ userId: redactId(user.id) }, "auth: password reset");

  return { status: "password_reset" };
}
