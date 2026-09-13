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
 * Updates the user's login code and tracking timestamps.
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
    },
  });
}

/**
 * Clears the user's login code (e.g., after successful verification).
 */
export async function clearLoginCode(userId: string): Promise<void> {
  await prisma.user.update({
    where: { id: userId },
    data: {
      loginCode: null,
      loginCodeExpiresAt: null,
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
  return prisma.user.upsert({
    where: { email: params.email },
    create: {
      email: params.email,
      username: params.username,
      pictureUrl: params.pictureUrl,
      oauthProvider: params.oauthProvider,
    },
    update: {
      // On subsequent Google logins, keep the display name + picture current.
      username: params.username,
      pictureUrl: params.pictureUrl,
    },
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
  expiresAt: Date;
}): Promise<RefreshToken> {
  return prisma.refreshToken.create({
    data: {
      tokenHash: hashToken(params.rawToken),
      userId: params.userId,
      expiresAt: params.expiresAt,
    },
  });
}

/**
 * Look up a refresh token by its hash. Returns null if not found, expired,
 * or already revoked.
 */
export async function findValidRefreshToken(
  rawToken: string,
): Promise<RefreshToken | null> {
  const tokenHash = hashToken(rawToken);
  const record = await prisma.refreshToken.findUnique({ where: { tokenHash } });

  if (!record) return null;
  if (record.revokedAt !== null) return null;
  if (record.expiresAt < new Date()) return null;

  return record;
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
 * Rotate a refresh token: revoke the old one and issue a new one atomically
 * inside a transaction.
 */
export async function rotateRefreshToken(params: {
  oldRawToken: string;
  newRawToken: string;
  userId: string;
  expiresAt: Date;
}): Promise<RefreshToken> {
  const oldHash = hashToken(params.oldRawToken);
  const newHash = hashToken(params.newRawToken);

  const [, newToken] = await prisma.$transaction([
    prisma.refreshToken.updateMany({
      where: { tokenHash: oldHash, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
    prisma.refreshToken.create({
      data: {
        tokenHash: newHash,
        userId: params.userId,
        expiresAt: params.expiresAt,
      },
    }),
  ]);

  return newToken;
}
