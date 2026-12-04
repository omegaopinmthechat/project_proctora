/** Single source of truth for authentication security and timing constants. */

export const REFRESH_REUSE_GRACE_MS = 15_000;
export const CODE_EXPIRY_MS = 600_000;
export const CODE_RESEND_COOLDOWN_MS = 120_000;
export const MAX_CODE_ATTEMPTS = 5;
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_BYTES = 72;
export const BCRYPT_ROUNDS = 12;

export const JWT_ISSUER = "proctora";
export const JWT_AUDIENCE = "proctora-web";
