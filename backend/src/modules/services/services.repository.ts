import { prisma } from "../../config/database.js";
import { SERVICE_DEFINITIONS, type ServiceKey } from "./services.constants.js";

export async function ensureDefaultServices(): Promise<void> {
  await prisma.serviceStatus.createMany({
    data: SERVICE_DEFINITIONS.map((def) => ({
      key: def.key,
      name: def.name,
      description: def.description,
      isDown: false,
    })),
    skipDuplicates: true,
  });
}

export async function listServiceStatuses() {
  await ensureDefaultServices();
  return prisma.serviceStatus.findMany({
    orderBy: { createdAt: "asc" },
  });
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
