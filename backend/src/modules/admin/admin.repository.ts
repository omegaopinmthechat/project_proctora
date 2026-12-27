import { prisma } from "../../config/database.js";
import { PRIMARY_ADMIN_EMAIL } from "./admin.constants.js";

export async function ensurePrimaryAdmin(): Promise<void> {
  await prisma.admin.upsert({
    where: { email: PRIMARY_ADMIN_EMAIL },
    update: {},
    create: {
      email: PRIMARY_ADMIN_EMAIL,
      mustResetPassword: true,
    },
  });
}

export async function findAdminByEmail(email: string) {
  await ensurePrimaryAdmin();
  return prisma.admin.findUnique({ where: { email } });
}

export async function findAdminById(id: string) {
  return prisma.admin.findUnique({
    where: { id },
    select: {
      id: true,
      email: true,
      mustResetPassword: true,
      lastLoggedInAt: true,
      createdAt: true,
    },
  });
}

export async function listAdmins() {
  await ensurePrimaryAdmin();
  return prisma.admin.findMany({
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      email: true,
      mustResetPassword: true,
      createdByAdminId: true,
      lastLoggedInAt: true,
      createdAt: true,
    },
  });
}

export async function createAdmin(email: string, createdByAdminId: string) {
  return prisma.admin.create({
    data: {
      email,
      mustResetPassword: true,
      createdByAdminId,
    },
    select: {
      id: true,
      email: true,
      mustResetPassword: true,
      createdByAdminId: true,
      lastLoggedInAt: true,
      createdAt: true,
    },
  });
}

export async function setAdminResetCode(
  adminId: string,
  codeHash: string,
  expiresAt: Date,
  sentAt: Date,
) {
  return prisma.admin.update({
    where: { id: adminId },
    data: {
      resetCodeHash: codeHash,
      resetCodeExpiresAt: expiresAt,
      resetCodeLastSentAt: sentAt,
      resetCodeAttempts: 0,
    },
  });
}

export async function incrementAdminResetAttempts(adminId: string) {
  return prisma.admin.update({
    where: { id: adminId },
    data: { resetCodeAttempts: { increment: 1 } },
    select: { resetCodeAttempts: true },
  });
}

export async function setAdminPasswordAndClearReset(
  adminId: string,
  passwordHash: string,
) {
  return prisma.admin.update({
    where: { id: adminId },
    data: {
      passwordHash,
      mustResetPassword: false,
      resetCodeHash: null,
      resetCodeExpiresAt: null,
      resetCodeLastSentAt: null,
      resetCodeAttempts: 0,
    },
    select: {
      id: true,
      email: true,
      mustResetPassword: true,
      lastLoggedInAt: true,
      createdAt: true,
    },
  });
}

export async function updateAdminLastLogin(adminId: string) {
  return prisma.admin.update({
    where: { id: adminId },
    data: { lastLoggedInAt: new Date() },
  });
}
