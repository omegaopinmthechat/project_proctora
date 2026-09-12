import type { AnonymousVisitor } from "../../generated/prisma/client.js";
import { ConflictError } from "../../core/errors/index.js";
import { logger } from "../../core/logger/logger.js";
import { redactId } from "../../core/utils/redact.js";
import {
    CURRENT_POLICY_VERSION,
    OPTIONAL_CONSENT_CATEGORIES,
} from "./consent.constants.js";
import type { ConsentCategory } from "./consent.constants.js";
import {
    defaultPreferences,
    deriveStatus,
    normalizePreferences,
    reconcilePreferences,
} from "./consent.reconcile.js";
import { consentRepository } from "./consent.repository.js";
import type { FullConsentInput, PartialConsentInput } from "./consent.schema.js";
import type { ConsentPreferences, EffectiveConsent } from "./consent.types.js";

/** Narrow an arbitrary JSON value read from the DB into a plain object. */
function asObject(value: unknown): Record<string, unknown> {
    return value && typeof value === "object" && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : {};
}

interface CurrentRecord {
    scope: "device" | "account";
    preferences: unknown;
    policyVersion: number;
    updatedAt: Date;
}

/** Shape a stored record (or its absence) into the API's effective-consent view. */
function toEffective(record: CurrentRecord | null): EffectiveConsent {
    if (!record) {
        return {
            scope: null,
            status: "PENDING",
            preferences: defaultPreferences(),
            policyVersion: CURRENT_POLICY_VERSION,
            decidedAt: null,
        };
    }
    const preferences = normalizePreferences(asObject(record.preferences));
    return {
        scope: record.scope,
        status: deriveStatus(preferences),
        preferences,
        policyVersion: record.policyVersion,
        decidedAt: record.updatedAt.toISOString(),
    };
}

/**
 * A visitor's consent is account-scoped once associated, otherwise device-scoped.
 * The scope is chosen from `visitor.userId` (sourced from the DB by the middleware),
 * never from anything the client sent.
 */
function scopeOf(visitor: AnonymousVisitor): "device" | "account" {
    return visitor.userId ? "account" : "device";
}

async function loadCurrent(
    visitor: AnonymousVisitor,
): Promise<CurrentRecord | null> {
    if (visitor.userId) {
        const account = await consentRepository.findAccountRecord(visitor.userId);
        if (account) return account;
    }
    return consentRepository.findDeviceRecord(visitor.id);
}

export const consentService = {
    /** Read effective consent: account record if associated, else device, else PENDING. */
    async getConsent(visitor: AnonymousVisitor): Promise<EffectiveConsent> {
        return toEffective(await loadCurrent(visitor));
    },

    /** POST: apply a full decision (all optional categories are recorded as events). */
    async setFullConsent(
        visitor: AnonymousVisitor,
        input: FullConsentInput,
    ): Promise<EffectiveConsent> {
        const next = normalizePreferences(input);
        const record = await persist(
            visitor,
            next,
            OPTIONAL_CONSENT_CATEGORIES,
            "settings",
        );
        return toEffective(record);
    },

    /** PATCH: merge a partial update onto the current state; record only changed keys. */
    async patchConsent(
        visitor: AnonymousVisitor,
        input: PartialConsentInput,
    ): Promise<EffectiveConsent> {
        const current = await loadCurrent(visitor);
        const base = current
            ? normalizePreferences(asObject(current.preferences))
            : defaultPreferences();
        const next = normalizePreferences(input, base);
        const changed = OPTIONAL_CONSENT_CATEGORIES.filter(
            (category) =>
                input[category] !== undefined &&
                input[category] !== base[category],
        );
        const record = await persist(visitor, next, changed, "settings");
        return toEffective(record);
    },

    /**
     * Associate the anonymous visitor with an authenticated user and reconcile
     * consent (most-recent-wins, per category). `userId` MUST come from server-side
     * auth — never from the request body.
     */
    async associate(
        visitor: AnonymousVisitor,
        userId: string,
    ): Promise<EffectiveConsent> {
        if (visitor.userId && visitor.userId !== userId) {
            // Never silently re-own a visitor that belongs to a different account.
            throw new ConflictError(
                "This visitor is already associated with another account",
            );
        }

        const [deviceLatest, accountLatest, existingAccount] = await Promise.all([
            consentRepository.getLatestDecisionsByVisitor(visitor.id),
            consentRepository.getLatestDecisionsByUser(userId),
            consentRepository.findAccountRecord(userId),
        ]);

        const base = existingAccount
            ? normalizePreferences(asObject(existingAccount.preferences))
            : defaultPreferences();
        const merged = reconcilePreferences(deviceLatest, accountLatest, base);

        const { account } = await consentRepository.associateAndReconcile({
            visitorId: visitor.id,
            userId,
            preferences: merged,
            changedCategories: OPTIONAL_CONSENT_CATEGORIES,
            policyVersion: CURRENT_POLICY_VERSION,
            source: "association",
        });

        logger.info(
            {
                userId: redactId(userId),
                visitorId: redactId(visitor.id),
                status: deriveStatus(merged),
            },
            "Visitor associated with account; consent reconciled",
        );
        return toEffective(account);
    },
};

/** Persist a decision at the visitor's scope and log it (shared by POST/PATCH). */
async function persist(
    visitor: AnonymousVisitor,
    preferences: ConsentPreferences,
    changedCategories: readonly ConsentCategory[],
    source: string,
) {
    const scope = scopeOf(visitor);
    const record =
        scope === "account"
            ? await consentRepository.saveDecision({
                  scope: "account",
                  userId: visitor.userId as string,
                  preferences,
                  changedCategories,
                  source,
                  policyVersion: CURRENT_POLICY_VERSION,
              })
            : await consentRepository.saveDecision({
                  scope: "device",
                  visitorId: visitor.id,
                  preferences,
                  changedCategories,
                  source,
                  policyVersion: CURRENT_POLICY_VERSION,
              });

    logger.info(
        {
            scope,
            visitorId: redactId(visitor.id),
            status: deriveStatus(preferences),
        },
        "Consent decision saved",
    );
    return record;
}
