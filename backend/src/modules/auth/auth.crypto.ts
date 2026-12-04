import { createHmac, randomInt, timingSafeEqual } from "crypto";
import { env } from "../../config/env.js";

export type CodePurpose = "email_verification" | "password_reset";

/** Cryptographically random 6-digit OTP code (`100000`–`999999`). */
export function generateCode(): string {
  return String(randomInt(100_000, 1_000_000));
}

/**
 * Domain-separated HMAC-SHA256 digest for short OTP codes.
 * Scoped by purpose and userId so verification codes and reset codes cannot cross-validate.
 */
export function hashCode(
  purpose: CodePurpose,
  userId: string,
  code: string,
): string {
  return createHmac("sha256", env.JWT_REFRESH_SECRET)
    .update(`${purpose}:${userId}:${code}`)
    .digest("hex");
}

/** Constant-time equality comparison for equal-length hex digests. */
export function safeEqualHex(a: string, b: string): boolean {
  if (a.length === 0 || a.length !== b.length || a.length % 2 !== 0) {
    return false;
  }
  const bufA = Buffer.from(a, "hex");
  const bufB = Buffer.from(b, "hex");
  if (bufA.length === 0 || bufA.length !== bufB.length) {
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}
