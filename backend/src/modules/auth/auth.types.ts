/**
 * Shared types for the auth module. All types are derived from zod schemas or
 * Prisma models — no hand-maintained parallel interfaces.
 */

/** The access + refresh token pair returned after successful authentication. */
export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

/** Safe user shape returned to the client — never includes passwordHash or tokens. */
export interface AuthUser {
  id: string;
  username: string;
  email: string;
  pictureUrl: string | null;
  occupation: string | null;
  oauthProvider: "email" | "google";
  createdAt: Date;
  lastLoggedInAt: Date | null;
}

/** Payload encoded inside the access JWT. */
export interface AccessTokenPayload {
  sub: string; // user id
  email: string;
  sid?: string; // login-session id (always set on new tokens; absent on pre-EN2 JWTs)
  iat?: number;
  exp?: number;
}

/** Payload encoded inside the refresh JWT. */
export interface RefreshTokenPayload {
  sub: string; // user id
  jti: string; // unique refresh token id (used as lookup key)
  iat?: number;
  exp?: number;
}

/**
 * Normalised Google OAuth profile extracted from the Passport verify callback.
 * Placed in auth.types.ts (not auth.routes.ts) to avoid circular imports.
 */
export interface GoogleProfile {
  googleId: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
  pictureUrl: string | null;
}

