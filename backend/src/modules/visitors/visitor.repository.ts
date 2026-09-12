import { prisma } from "../../config/database.js";
import type { AnonymousVisitor } from "../../generated/prisma/client.js";

/** All Prisma access for anonymous visitors (repository layer). */
export const visitorRepository = {
    findById(id: string): Promise<AnonymousVisitor | null> {
        return prisma.anonymousVisitor.findUnique({ where: { id } });
    },

    create(id: string): Promise<AnonymousVisitor> {
        return prisma.anonymousVisitor.create({ data: { id } });
    },

    touchLastSeen(id: string): Promise<AnonymousVisitor> {
        return prisma.anonymousVisitor.update({
            where: { id },
            data: { lastSeenAt: new Date() },
        });
    },
};
