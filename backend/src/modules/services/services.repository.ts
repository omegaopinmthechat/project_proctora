import { prisma } from "../../config/database.js";
import { SERVICE_DEFINITIONS, type ServiceKey } from "./services.constants.js";

let ensurePromise: Promise<void> | null = null;
let seeded = false;

export async function ensureDefaultServices(): Promise<void> {
  if (seeded) return;
  if (!ensurePromise) {
    ensurePromise = prisma.serviceStatus
      .createMany({
        data: SERVICE_DEFINITIONS.map((def) => ({
          key: def.key,
          name: def.name,
          description: def.description,
          isDown: false,
        })),
        skipDuplicates: true,
      })
      .then(() => {
        seeded = true;
      })
      .finally(() => {
        ensurePromise = null;
      });
  }
  await ensurePromise;
}

export async function listServiceStatuses() {
  await ensureDefaultServices();
  const rows = await prisma.serviceStatus.findMany({
    orderBy: { createdAt: "asc" },
  });
  if (rows.length < SERVICE_DEFINITIONS.length) {
    seeded = false;
    await ensureDefaultServices();
    return prisma.serviceStatus.findMany({
      orderBy: { createdAt: "asc" },
    });
  }
  return rows;
}

export async function findServiceStatusByKey(key: ServiceKey) {
  await ensureDefaultServices();
  return prisma.serviceStatus.findUnique({
    where: { key },
  });
}

export async function updateServiceStatus(
  key: ServiceKey,
  data: {
    isDown: boolean;
    reason: string | null;
    adminId: string;
    adminEmail: string;
  },
) {
  await ensureDefaultServices();
  return prisma.serviceStatus.update({
    where: { key },
    data: {
      isDown: data.isDown,
      reason: data.reason,
      updatedByAdminId: data.adminId,
      updatedByEmail: data.adminEmail,
    },
  });
}
