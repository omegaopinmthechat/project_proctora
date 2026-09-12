import { prisma } from "../../config/database.js";
import {
    ConsentScope,
    ConsentStatus,
} from "../../generated/prisma/client.js";
import type {
    AnonymousVisitor,
    ConsentRecord,
} from "../../generated/prisma/client.js";
import type { ConsentCategory } from "./consent.constants.js";
import type { CategoryDecision } from "./consent.reconcile.js";
import type { ConsentPreferences } from "./consent.types.js";

interface DecisionBase {
    preferences: ConsentPreferences;
    /** Categories to append to the audit log for this operation. */
    changedCategories: readonly ConsentCategory[];
    source: string;
    policyVersion: number;
}

/** A save is either device-scoped (has a visitorId) or account-scoped (has a userId). */
type SaveDecisionArgs =
    | (DecisionBase & { scope: "device"; visitorId: string })
    | (DecisionBase & { scope: "account"; userId: string });

interface AssociateArgs {
    visitorId: string;
    userId: string;
    preferences: ConsentPreferences;
    changedCategories: readonly ConsentCategory[];
    policyVersion: number;
    source: string;
}

/** Collapse an ordered (newest-first) event list into the latest decision per category. */
function latestByCategory(
    events: { category: string; status: ConsentStatus; createdAt: Date }[],
): Map<string, CategoryDecision> {
    const map = new Map<string, CategoryDecision>();
    for (const event of events) {
        if (!map.has(event.category)) {
            map.set(event.category, {
                category: event.category,
                granted: event.status === ConsentStatus.granted,
                decidedAt: event.createdAt,
            });
        }
    }
    return map;
}

/**
 * All Prisma access for consent lives here (repository layer). Services never touch
 * Prisma directly, so the small surface below is what tests mock.
 */
export const consentRepository = {
    findDeviceRecord(visitorId: string): Promise<ConsentRecord | null> {
        return prisma.consentRecord.findUnique({ where: { visitorId } });
    },

    findAccountRecord(userId: string): Promise<ConsentRecord | null> {
        return prisma.consentRecord.findUnique({ where: { userId } });
    },

    async getLatestDecisionsByVisitor(
        visitorId: string,
    ): Promise<Map<string, CategoryDecision>> {
        const events = await prisma.consentEvent.findMany({
            where: { visitorId },
            orderBy: { createdAt: "desc" },
            select: { category: true, status: true, createdAt: true },
        });
        return latestByCategory(events);
    },

    async getLatestDecisionsByUser(
        userId: string,
    ): Promise<Map<string, CategoryDecision>> {
        const events = await prisma.consentEvent.findMany({
            where: { userId },
            orderBy: { createdAt: "desc" },
            select: { category: true, status: true, createdAt: true },
        });
        return latestByCategory(events);
    },

    /**
     * Upsert the current consent record AND append one audit event per changed
     * category, atomically. Never silently overwrites: every change is logged.
     */
    async saveDecision(args: SaveDecisionArgs): Promise<ConsentRecord> {
        const scopeEnum =
            args.scope === "device" ? ConsentScope.device : ConsentScope.account;
        const visitorId = args.scope === "device" ? args.visitorId : null;
        const userId = args.scope === "account" ? args.userId : null;

        return prisma.$transaction(async (tx) => {
            const record = await tx.consentRecord.upsert({
                where:
                    args.scope === "device"
                        ? { visitorId: args.visitorId }
                        : { userId: args.userId },
                create: {
                    scope: scopeEnum,
                    visitorId,
                    userId,
                    preferences: args.preferences,
                    policyVersion: args.policyVersion,
                },
                update: {
                    preferences: args.preferences,
                    policyVersion: args.policyVersion,
                },
            });

            if (args.changedCategories.length > 0) {
                await tx.consentEvent.createMany({
                    data: args.changedCategories.map((category) => ({
                        scope: scopeEnum,
                        visitorId,
                        userId,
                        category,
                        status: args.preferences[category]
                            ? ConsentStatus.granted
                            : ConsentStatus.denied,
                        source: args.source,
                        policyVersion: args.policyVersion,
                    })),
                });
            }

            return record;
        });
    },

    /**
     * Link a visitor to a user and upsert the reconciled account consent, appending
     * association audit events — all atomically.
     */
    async associateAndReconcile(
        args: AssociateArgs,
    ): Promise<{ visitor: AnonymousVisitor; account: ConsentRecord }> {
        return prisma.$transaction(async (tx) => {
            const visitor = await tx.anonymousVisitor.update({
                where: { id: args.visitorId },
                data: { userId: args.userId },
            });

            const account = await tx.consentRecord.upsert({
                where: { userId: args.userId },
                create: {
                    scope: ConsentScope.account,
                    userId: args.userId,
                    preferences: args.preferences,
                    policyVersion: args.policyVersion,
                },
                update: {
                    preferences: args.preferences,
                    policyVersion: args.policyVersion,
                },
            });

            if (args.changedCategories.length > 0) {
                await tx.consentEvent.createMany({
                    data: args.changedCategories.map((category) => ({
                        scope: ConsentScope.account,
                        userId: args.userId,
                        category,
                        status: args.preferences[category]
                            ? ConsentStatus.granted
                            : ConsentStatus.denied,
                        source: args.source,
                        policyVersion: args.policyVersion,
                    })),
                });
            }

            return { visitor, account };
        });
    },
};
