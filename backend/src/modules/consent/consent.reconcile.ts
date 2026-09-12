import {
    CONSENT_CATEGORIES,
    OPTIONAL_CONSENT_CATEGORIES,
} from "./consent.constants.js";
import type {
    ConsentDecisionStatus,
    ConsentPreferences,
} from "./consent.types.js";

/** Default state before any decision: only strictly-necessary cookies are on. */
export function defaultPreferences(): ConsentPreferences {
    return { necessary: true, analytics: false, marketing: false };
}

/**
 * Merge a (possibly partial / untrusted) input over a base into a complete, safe
 * preferences object. Only boolean values for known categories are taken, so this
 * safely accepts a validated request body OR a raw JSON value read back from the
 * database. `necessary` is always forced to true.
 */
export function normalizePreferences(
    input: Record<string, unknown>,
    base: ConsentPreferences = defaultPreferences(),
): ConsentPreferences {
    const out: ConsentPreferences = { ...base };
    for (const category of CONSENT_CATEGORIES) {
        const value = input[category];
        if (typeof value === "boolean") {
            out[category] = value;
        }
    }
    out.necessary = true;
    return out;
}

/** Summarize a preferences object into PENDING/ACCEPTED/REJECTED/PARTIAL. */
export function deriveStatus(
    preferences: ConsentPreferences | null,
): ConsentDecisionStatus {
    if (!preferences) return "PENDING";
    const optional = OPTIONAL_CONSENT_CATEGORIES.map((c) => preferences[c]);
    if (optional.every((v) => v === true)) return "ACCEPTED";
    if (optional.every((v) => v === false)) return "REJECTED";
    return "PARTIAL";
}

/** Minimal decision shape used by reconciliation (decoupled from Prisma models). */
export interface CategoryDecision {
    category: string;
    granted: boolean;
    decidedAt: Date;
}

/**
 * Most-recent-wins reconciliation, evaluated per category. For each optional
 * category we compare the latest device decision with the latest account decision
 * and keep whichever is newer. Categories with no decision on either side fall back
 * to `base`. `necessary` is always granted.
 */
export function reconcilePreferences(
    deviceLatest: Map<string, CategoryDecision>,
    accountLatest: Map<string, CategoryDecision>,
    base: ConsentPreferences = defaultPreferences(),
): ConsentPreferences {
    const out: ConsentPreferences = { ...base };
    for (const category of OPTIONAL_CONSENT_CATEGORIES) {
        const device = deviceLatest.get(category);
        const account = accountLatest.get(category);
        let winner: CategoryDecision | undefined;
        if (device && account) {
            winner = device.decidedAt >= account.decidedAt ? device : account;
        } else {
            winner = device ?? account;
        }
        if (winner) {
            out[category] = winner.granted;
        }
    }
    out.necessary = true;
    return out;
}
