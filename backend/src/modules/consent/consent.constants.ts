/**
 * Consent categories. `necessary` is always granted and cannot be declined; the
 * others are user-toggleable. Add new categories here (and to the zod schema) —
 * because preferences are stored as JSON, no database migration is required.
 */
export const CONSENT_CATEGORIES = ["necessary", "analytics", "marketing"] as const;

export type ConsentCategory = (typeof CONSENT_CATEGORIES)[number];

/** Categories the user can actually toggle (everything except `necessary`). */
export const OPTIONAL_CONSENT_CATEGORIES = [
    "analytics",
    "marketing",
] as const satisfies readonly ConsentCategory[];

/**
 * Current consent policy version. Bump this when the categories or their meaning
 * change so you can tell which policy a stored decision was made against (and
 * re-prompt users if needed).
 */
export const CURRENT_POLICY_VERSION = 1;
