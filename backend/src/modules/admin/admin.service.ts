import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { env } from "../../config/env.js";
import {
  BadRequestError,
  ConflictError,
  UnauthorizedError,
} from "../../core/errors/index.js";
import {
  sendPasswordChangedEmail,
  sendPasswordResetEmail,
} from "../../core/mailer/mailer.js";
import { generateCode, hashCode, safeEqualHex } from "../auth/auth.crypto.js";
import { TooManyAttemptsError } from "../auth/auth.errors.js";
import {
  ADMIN_BCRYPT_ROUNDS,
  ADMIN_CODE_EXPIRY_MS,
  ADMIN_CODE_RESEND_COOLDOWN_MS,
  ADMIN_JWT_AUDIENCE,
  ADMIN_JWT_EXPIRES_IN,
  ADMIN_JWT_ISSUER,
  ADMIN_MAX_CODE_ATTEMPTS,
} from "./admin.constants.js";
import * as adminRepo from "./admin.repository.js";
import * as adminAiUsageRepo from "./admin.ai-usage.repository.js";
import type { AdminAiUsageQueryInput } from "./admin.schema.js";

const DUMMY_HASH =
  "$2b$12$pHs/HdyXCXsHJdzwjeef4OtibEAZaZeDx747LSMZewerkv1dm/gHm";

export interface AdminAccessTokenPayload {
  sub: string;
  email: string;
  type: "admin";
}

export function signAdminToken(admin: { id: string; email: string }): string {
  const payload: AdminAccessTokenPayload = {
    sub: admin.id,
    email: admin.email,
    type: "admin",
  };
  return jwt.sign(payload, env.JWT_ACCESS_SECRET, {
    expiresIn: ADMIN_JWT_EXPIRES_IN,
    issuer: ADMIN_JWT_ISSUER,
    audience: ADMIN_JWT_AUDIENCE,
  });
}

export function verifyAdminToken(token: string): AdminAccessTokenPayload | null {
  try {
    const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET, {
      issuer: ADMIN_JWT_ISSUER,
      audience: ADMIN_JWT_AUDIENCE,
    });
    if (
      typeof decoded === "object" &&
      decoded !== null &&
      decoded.type === "admin" &&
      typeof decoded.sub === "string" &&
      typeof decoded.email === "string"
    ) {
      return decoded as AdminAccessTokenPayload;
    }
    return null;
  } catch {
    return null;
  }
}

async function issueResetCodeIfEligible(
  admin: {
    id: string;
    email: string;
    resetCodeHash: string | null;
    resetCodeExpiresAt: Date | null;
    resetCodeLastSentAt: Date | null;
  },
  throwOnCooldown: boolean,
): Promise<void> {
  const now = new Date();
  if (
    admin.resetCodeLastSentAt &&
    now.getTime() - admin.resetCodeLastSentAt.getTime() <
      ADMIN_CODE_RESEND_COOLDOWN_MS &&
    admin.resetCodeExpiresAt &&
    admin.resetCodeExpiresAt.getTime() > now.getTime()
  ) {
    if (throwOnCooldown) {
      throw new BadRequestError(
        "Please wait 2 minutes before requesting another OTP code.",
      );
    }
    return;
  }

  const code = generateCode();
  const codeHash = hashCode("password_reset", admin.id, code);
  const expiresAt = new Date(now.getTime() + ADMIN_CODE_EXPIRY_MS);
  await adminRepo.setAdminResetCode(admin.id, codeHash, expiresAt, now);
  await sendPasswordResetEmail(admin.email, code);
}

export async function loginAdmin(email: string, password?: string) {
  const admin = await adminRepo.findAdminByEmail(email);
  if (!admin) {
    await bcrypt.compare(password ?? "dummy", DUMMY_HASH);
    throw new UnauthorizedError("Invalid admin email or password");
  }

  if (admin.mustResetPassword || !admin.passwordHash) {
    await issueResetCodeIfEligible(admin, false);
    return {
      status: "password_reset_required" as const,
      email: admin.email,
      message:
        "First-time admin login requires setting a password via the 6-digit email OTP sent to your inbox.",
    };
  }

  if (!password) {
    throw new UnauthorizedError("Password is required");
  }

  const valid = await bcrypt.compare(password, admin.passwordHash);
  if (!valid) {
    throw new UnauthorizedError("Invalid admin email or password");
  }

  await adminRepo.updateAdminLastLogin(admin.id);
  const accessToken = signAdminToken({ id: admin.id, email: admin.email });
  return {
    status: "authenticated" as const,
    accessToken,
    admin: {
      id: admin.id,
      email: admin.email,
      mustResetPassword: false,
      lastLoggedInAt: new Date().toISOString(),
    },
  };
}

export async function requestAdminReset(email: string) {
  const admin = await adminRepo.findAdminByEmail(email);
  if (admin) {
    await issueResetCodeIfEligible(admin, true);
  }
  return {
    status: "code_sent" as const,
    email,
  };
}

export async function resetAdminPassword(
  email: string,
  code: string,
  newPassword: string,
) {
  const admin = await adminRepo.findAdminByEmail(email);
  if (!admin || !admin.resetCodeHash || !admin.resetCodeExpiresAt) {
    throw new UnauthorizedError("Invalid or expired reset code");
  }

  if (admin.resetCodeAttempts >= ADMIN_MAX_CODE_ATTEMPTS) {
    throw new TooManyAttemptsError();
  }

  if (admin.resetCodeExpiresAt.getTime() < Date.now()) {
    throw new UnauthorizedError("Reset code has expired. Request a new code.");
  }

  const expectedHash = hashCode("password_reset", admin.id, code);
  if (!safeEqualHex(expectedHash, admin.resetCodeHash)) {
    const updated = await adminRepo.incrementAdminResetAttempts(admin.id);
    if (updated.resetCodeAttempts >= ADMIN_MAX_CODE_ATTEMPTS) {
      throw new TooManyAttemptsError();
    }
    throw new UnauthorizedError("Invalid reset code");
  }

  const passwordHash = await bcrypt.hash(newPassword, ADMIN_BCRYPT_ROUNDS);
  await adminRepo.setAdminPasswordAndClearReset(admin.id, passwordHash);
  await sendPasswordChangedEmail(admin.email);

  return {
    status: "password_set" as const,
    email: admin.email,
    message: "Admin password updated. Sign in with your email and new password.",
  };
}

export async function getAdminProfile(adminId: string) {
  const admin = await adminRepo.findAdminById(adminId);
  if (!admin) {
    throw new UnauthorizedError("Admin session is no longer valid");
  }
  return admin;
}

export async function listAdmins() {
  return adminRepo.listAdmins();
}

export async function addAdmin(creatorAdminId: string, email: string) {
  const existing = await adminRepo.findAdminByEmail(email);
  if (existing) {
    throw new ConflictError("An administrator with this email already exists");
  }
  return adminRepo.createAdmin(email, creatorAdminId);
}

export async function getAiUsageAnalytics(query: AdminAiUsageQueryInput) {
  return adminAiUsageRepo.getAdminAiUsageAnalytics(query);
}
