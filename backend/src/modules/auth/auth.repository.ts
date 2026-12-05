import { createHash, randomUUID } from "crypto";
import { prisma } from "../../config/database.js";
import type { User, RefreshToken, OAuthProvider } from "../../generated/prisma/client.js";

// ── Types ──────────────────────────────────────────────────────────────────

export interface CreateEmailUserParams {
  email: string;
  passwordHash: string;
  username: string;
  occupation: string;
}

export interface CreateOAuthUserParams {
  email: string;
  username: string;
  pictureUrl: string | null;
  oauthProvider: OAuthProvider;
}

export interface FirstLoginDeviceParams {
  firstLoginIp: string | null;
  firstLoginBrowser: string | null;
  firstLoginDevice: string | null;
}

// ── Helpers ────────────────────────────────────────────────────────────────

/** SHA-256 hash of a raw token string. Never store raw refresh tokens in the DB. */
export function hashToken(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

// ── User queries ───────────────────────────────────────────────────────────

/** Find a user by their email address. Returns null if not found. */
export async function findUserByEmail(email: string): Promise<User | null> {
  return prisma.user.findUnique({ where: { email } });
}

/** Find a user by their primary key. Returns null if not found. */
export async function findUserById(id: string): Promise<User | null> {
  return prisma.user.findUnique({ where: { id } });
}

/**
 * Create a new email/password user.
 * username defaults to a random UUID (set by the DB default expression).
 */
export async function createEmailUser(
  params: CreateEmailUserParams,
): Promise<User> {
  return prisma.user.create({
    data: {
      email: params.email,
      passwordHash: params.passwordHash,
      username: params.username,
      occupation: params.occupation,
      oauthProvider: "email",
    },
  });
}

/**
 * Hard deletes a user by ID. Used for rolling back failed signups.
 */
export async function deleteUser(id: string): Promise<void> {
  await prisma.user.delete({ where: { id } });
}

/**
 * Updates the user's login code and resets attempts to 0.
 */
export async function updateLoginCode(
  userId: string,
  params: { codeHash: string; expiresAt: Date },
): Promise<void> {
  await prisma.user.update({
    where: { id: userId },
    data: {
      loginCode: params.codeHash,
      loginCodeExpiresAt: params.expiresAt,
      loginCodeLastSentAt: new Date(),
      loginCodeAttempts: 0,
    },
  });
}

/**
 * Atomically reserves a verification-code attempt BEFORE comparing digests
 * so concurrent requests cannot bypass `MAX_CODE_ATTEMPTS`.
 */
export async function reserveLoginCodeAttempt(userId: string): Promise<number> {
  const updated = await prisma.user.update({
    where: { id: userId },
    data: { loginCodeAttempts: { increment: 1 } },
    select: { loginCodeAttempts: true },
  });
  return updated.loginCodeAttempts;
}

/**
 * Invalidates the user's login code after too many failed attempts without
 * resetting `loginCodeAttempts`, preventing concurrent guesses from re-entering.
 */
export async function invalidateLoginCode(userId: string): Promise<void> {
  await prisma.user.update({
    where: { id: userId },
    data: {
      loginCode: null,
      loginCodeExpiresAt: null,
    },
  });
}

/**
 * Clears login-code fields and cooldown after a failed SMTP send so an
 * existing user can retry immediately without waiting for the cooldown.
 */
export async function clearLoginCodeSendFailure(userId: string): Promise<void> {
  await prisma.user.update({
    where: { id: userId },
    data: {
      loginCode: null,
      loginCodeExpiresAt: null,
      loginCodeLastSentAt: null,
      loginCodeAttempts: 0,
    },
  });
}

/**
 * Stores a hashed password-reset code and resets attempts to 0.
 */
export async function updateResetCode(
  userId: string,
  params: { codeHash: string; expiresAt: Date },
): Promise<void> {
  await prisma.user.update({
    where: { id: userId },
    data: {
      resetCodeHash: params.codeHash,
      resetCodeExpiresAt: params.expiresAt,
      resetCodeLastSentAt: new Date(),
      resetCodeAttempts: 0,
    },
  });
}

/**
 * Atomically reserves a password-reset attempt BEFORE comparing digests.
 */
export async function reserveResetCodeAttempt(userId: string): Promise<number> {
  const updated = await prisma.user.update({
    where: { id: userId },
    data: { resetCodeAttempts: { increment: 1 } },
    select: { resetCodeAttempts: true },
  });
  return updated.resetCodeAttempts;
}

/**
 * Invalidates the reset code after too many failed guesses without clearing
 * `resetCodeAttempts`, preventing concurrent requests from re-entering.
 */
export async function invalidateResetCode(userId: string): Promise<void> {
  await prisma.user.update({
    where: { id: userId },
    data: {
      resetCodeHash: null,
      resetCodeExpiresAt: null,
    },
  });
}

/**
 * Clears password-reset fields and cooldown after a failed SMTP send.
 */
export async function clearResetCodeSendFailure(userId: string): Promise<void> {
  await prisma.user.update({
    where: { id: userId },
    data: {
      resetCodeHash: null,
      resetCodeExpiresAt: null,
      resetCodeLastSentAt: null,
      resetCodeAttempts: 0,
    },
  });
}

/**
 * Atomically resets the user's password, clears both login & reset code fields,
 * sets emailVerifiedAt if null, and revokes all active refresh tokens.
 */
export async function completePasswordResetTx(params: {
  userId: string;
  passwordHash: string;
  existingVerifiedAt: Date | null;
}): Promise<void> {
  const now = new Date();
  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: params.userId },
      data: {
        passwordHash: params.passwordHash,
        resetCodeHash: null,
        resetCodeExpiresAt: null,
        resetCodeLastSentAt: null,
        resetCodeAttempts: 0,
        loginCode: null,
        loginCodeExpiresAt: null,
        loginCodeLastSentAt: null,
        loginCodeAttempts: 0,
        ...(params.existingVerifiedAt ? {} : { emailVerifiedAt: now }),
      },
    });

    await tx.refreshToken.updateMany({
      where: { userId: params.userId, revokedAt: null },
      data: { revokedAt: now },
    });
  });
}

/**
 * Marks the user's email verified (preserving an existing timestamp) and clears
 * any pending login verification code state.
 */
export async function completeEmailVerification(
  userId: string,
  existingVerifiedAt: Date | null,
): Promise<void> {
  await prisma.user.update({
    where: { id: userId },
    data: {
      loginCode: null,
      loginCodeExpiresAt: null,
      loginCodeAttempts: 0,
      ...(existingVerifiedAt ? {} : { emailVerifiedAt: new Date() }),
    },
  });
}

/**
 * Overwrites credentials and profile fields for an existing unverified
 * email-provider account during re-signup and revokes any refresh tokens.
 */
export async function updateUnverifiedSignup(
  userId: string,
  params: { passwordHash: string; username: string; occupation: string },
): Promise<User> {
  return prisma.$transaction(async (tx) => {
    await tx.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    return tx.user.update({
      where: { id: userId },
      data: {
        passwordHash: params.passwordHash,
        username: params.username,
        occupation: params.occupation,
      },
    });
  });
}

/**
 * Clears the user's login code and resets attempts after successful verification.
 */
export async function clearLoginCode(userId: string): Promise<void> {
  await prisma.user.update({
    where: { id: userId },
    data: {
      loginCode: null,
      loginCodeExpiresAt: null,
      loginCodeAttempts: 0,
      // We do NOT clear loginCodeLastSentAt so the 2-minute cooldown
      // still applies if they try to log in again immediately.
    },
  });
}

/**
 * Create (or upsert) a Google OAuth user. On first login the user row is

 * created; subsequent logins update the picture URL and username if changed.
 * A separate transaction is NOT needed here because this is a single upsert.
 */
export async function upsertGoogleUser(
  params: CreateOAuthUserParams,
): Promise<User> {
  const now = new Date();
  return prisma.user.upsert({
    where: { email: params.email },
    create: {
      email: params.email,
      username: params.username,
      pictureUrl: params.pictureUrl,
      oauthProvider: params.oauthProvider,
      emailVerifiedAt: now,
    },
    update: {
      // On subsequent Google logins, keep the display name + picture current.
      username: params.username,
      pictureUrl: params.pictureUrl,
    },
  });
}

/**
 * Claims an existing unverified email-provider account for Google OAuth
 * inside one transaction (P8): clears credentials & pending OTPs, converts
 * provider to "google", sets emailVerifiedAt, and revokes all refresh tokens.
 */
export async function claimUnverifiedEmailAsGoogleTx(params: {
  userId: string;
  displayName: string;
  pictureUrl: string | null;
}): Promise<User> {
  const now = new Date();
  return prisma.$transaction(async (tx) => {
    await tx.refreshToken.updateMany({
      where: { userId: params.userId, revokedAt: null },
      data: { revokedAt: now },
    });

    return tx.user.update({
      where: { id: params.userId },
      data: {
        oauthProvider: "google",
        passwordHash: null,
        emailVerifiedAt: now,
        loginCode: null,
        loginCodeExpiresAt: null,
        loginCodeLastSentAt: null,
        loginCodeAttempts: 0,
        resetCodeHash: null,
        resetCodeExpiresAt: null,
        resetCodeLastSentAt: null,
        resetCodeAttempts: 0,
        username: params.displayName,
        pictureUrl: params.pictureUrl,
      },
    });
  });
}

/**
 * Record a successful login:
 *   - Always updates lastLoggedInAt.
 *   - Writes first-login device data ONLY once (when firstLoginIp is null).
 */
export async function recordLogin(
  userId: string,
  device: FirstLoginDeviceParams,
): Promise<void> {
  // Fetch current first-login state to decide whether to write device info.
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const isFirstLogin = user.firstLoginIp === null;

  await prisma.user.update({
    where: { id: userId },
    data: {
      lastLoggedInAt: new Date(),
      ...(isFirstLogin && {
        firstLoginIp: device.firstLoginIp,
        firstLoginBrowser: device.firstLoginBrowser,
        firstLoginDevice: device.firstLoginDevice,
      }),
    },
  });
}

// ── Refresh token queries ──────────────────────────────────────────────────

/**
 * Persist a refresh token row. The raw token is hashed before storage.
 * Returns the generated `jti` (the RefreshToken row id) used as the `jti`
 * claim in the JWT payload for lookup.
 */
export async function createRefreshToken(params: {
  rawToken: string;
  userId: string;
  sessionId: string;
  expiresAt: Date;
}): Promise<RefreshToken> {
  return prisma.refreshToken.create({
    data: {
      tokenHash: hashToken(params.rawToken),
      userId: params.userId,
      sessionId: params.sessionId,
      expiresAt: params.expiresAt,
    },
  });
}

/**
 * Look up a refresh token row by its SHA-256 hash, including revoked rows
 * so rotation-grace checks can inspect `revokedAt` and `replacedByTokenId`.
 */
export async function findRefreshTokenByRaw(
  rawToken: string,
): Promise<RefreshToken | null> {
  const tokenHash = hashToken(rawToken);
  return prisma.refreshToken.findUnique({ where: { tokenHash } });
}

/**
 * Revoke a single refresh token (soft-delete by setting revokedAt).
 * Used on logout and on token rotation (old token revoked, new one issued).
 */
export async function revokeRefreshToken(tokenHash: string): Promise<void> {
  await prisma.refreshToken.updateMany({
    where: { tokenHash, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

/**
 * Revoke ALL refresh tokens for a user. Called on logout-all or account
 * deletion to ensure no stale tokens can be replayed.
 */
export async function revokeAllUserRefreshTokens(
  userId: string,
): Promise<void> {
  await prisma.refreshToken.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

/**
 * Race-safe refresh token rotation: atomically revokes `oldTokenId` only when
 * `revokedAt IS NULL`, creates the replacement token, and links `replacedByTokenId`.
 * Returns `false` if a concurrent request already rotated `oldTokenId`.
 */
export async function rotateRefreshToken(params: {
  oldTokenId: string;
  newRawToken: string;
  userId: string;
  sessionId: string;
  expiresAt: Date;
}): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.refreshToken.updateMany({
      where: { id: params.oldTokenId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (count === 0) return false;

    const next = await tx.refreshToken.create({
      data: {
        tokenHash: hashToken(params.newRawToken),
        userId: params.userId,
        sessionId: params.sessionId,
        expiresAt: params.expiresAt,
      },
    });

    await tx.refreshToken.update({
      where: { id: params.oldTokenId },
      data: { replacedByTokenId: next.id },
    });

    return true;
  });
}
