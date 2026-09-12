import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.js";
import { env, isProduction } from "./env.js";
import { logger } from "../core/logger/logger.js";

// Prisma 7 executes queries through this node-postgres driver adapter (in JS), so
// no native query-engine binary is required at runtime.
const adapter = new PrismaPg({ connectionString: env.DATABASE_URL });

// In non-production, cache the client on globalThis so repeated module loads during
// `tsx watch` reloads don't spin up additional connection pools.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma: PrismaClient =
    globalForPrisma.prisma ?? new PrismaClient({ adapter });

if (!isProduction) {
    globalForPrisma.prisma = prisma;
}

/** Close the pool on graceful shutdown. */
export async function disconnectPrisma(): Promise<void> {
    await prisma.$disconnect();
    logger.info("Prisma client disconnected");
}
