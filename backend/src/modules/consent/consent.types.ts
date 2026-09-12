import type { ConsentCategory } from "./consent.constants.js";

/** A full map of every category to a granted (true) / denied (false) boolean. */
export type ConsentPreferences = Record<ConsentCategory, boolean>;

/** Derived, human-meaningful summary of a consent decision. */
export type ConsentDecisionStatus = "PENDING" | "ACCEPTED" | "REJECTED" | "PARTIAL";

/** The effective consent returned by the API for a visitor/account. */
export interface EffectiveConsent {
    /** Which record answered: "account" if associated, else "device", or null if none. */
    scope: "device" | "account" | null;
    status: ConsentDecisionStatus;
    preferences: ConsentPreferences;
    policyVersion: number;
    /** ISO timestamp of the last decision, or null when PENDING. */
    decidedAt: string | null;
}
