import { ApiError } from "./api";

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_BYTES = 72;
export const RESET_RESEND_COOLDOWN_SECONDS = 120;

export const GOOGLE_OAUTH_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  google_failed: "Google sign-in failed. Please try again.",
  google_conflict:
    "This email is registered with email and password. Please sign in with your password.",
  google_deleted: "This account has been deleted.",
  google_email_unverified: "Your Google email isn't verified.",
  google_state: "Sign-in expired. Please try again.",
};

export function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

/**
 * Mirrors backend password rule D10 (min 8 chars, max 72 UTF-8 bytes).
 */
export function validatePasswordD10(password: string): string | null {
  if (password.length < PASSWORD_MIN_LENGTH) {
    return "Password must be at least 8 characters.";
  }
  if (utf8ByteLength(password) > PASSWORD_MAX_BYTES) {
    return "Password must be 8–72 bytes (long or non-Latin passwords may count extra)";
  }
  return null;
}

export function formatCooldownMmSs(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds));
  const mins = String(Math.floor(clamped / 60)).padStart(2, "0");
  const secs = String(clamped % 60).padStart(2, "0");
  return `${mins}:${secs}`;
}

export function mapGoogleErrorCode(errorCode: string | null): string {
  if (!errorCode) return "";
  return GOOGLE_OAUTH_ERROR_MESSAGES[errorCode] ?? "";
}

/**
 * Validates `?next=` post-auth redirect paths (AF10). Rejects backslashes,
 * ASCII control characters, protocol-relative (`//`), or `/\` prefixes.
 */
export function safeNextRedirect(rawNext: string | null): string {
  if (!rawNext) return "/dashboard";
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

export function extractValidationDetailMessage(details: unknown): string | null {
  if (Array.isArray(details) && details.length > 0) {
    const first = details[0] as { message?: unknown };
    if (typeof first?.message === "string" && first.message) {
      return first.message;
    }
  } else if (details && typeof details === "object") {
    const msg = (details as { message?: unknown }).message;
    if (typeof msg === "string" && msg) {
      return msg;
    }
  }
  return null;
}

export interface FormattedAuthError {
  message: string;
  code?: string;
  details?: unknown;
}

export function formatAuthApiError(
  err: unknown,
  options?: { resetContext?: boolean },
): FormattedAuthError {
  if (err instanceof ApiError) {
    if (err.status === 503 || err.code === "SESSION_CHECK_FAILED") {
      return {
        message: "Something went wrong. Check your connection and try again.",
        code: err.code,
        details: err.details,
      };
    }
    if (err.code === "RATE_LIMITED") {
      const retryAfterSeconds = (
        err.details as { retryAfterSeconds?: number } | undefined
      )?.retryAfterSeconds;
      const message =
        typeof retryAfterSeconds === "number" && retryAfterSeconds > 0
          ? `Too many requests. Try again in ${retryAfterSeconds} seconds.`
          : err.message;
      return { message, code: err.code, details: err.details };
    }
    if (err.code === "TOO_MANY_ATTEMPTS") {
      return {
        message: "Too many incorrect attempts. Request a new code.",
        code: err.code,
        details: err.details,
      };
    }
    if (options?.resetContext && err.status === 401) {
      return {
        message: "That code is invalid or has expired.",
        code: err.code,
        details: err.details,
      };
    }
    if (err.status === 422 || err.status === 400) {
      const fieldMsg = extractValidationDetailMessage(err.details);
      if (fieldMsg) {
        return { message: fieldMsg, code: err.code, details: err.details };
      }
    }
    return {
      message: err.message,
      code: err.code,
      details: err.details,
    };
  }
  return { message: "Something went wrong. Check your connection and try again." };
}
