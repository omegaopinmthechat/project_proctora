// Pure helper — no Express or Prisma imports.

export interface AccessConfig {
  allowedEmailDomains: string[];
  allowedEmails: string[];
}

const HOSTNAME_LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const HOSTNAME_TLD_RE = /^[a-z]{2,}$/;

/** Normalize a single email domain or wildcard pattern: trim, lowercase, strip leading "@". */
export function normalizeDomainEntry(raw: string): string {
  return raw.trim().toLowerCase().replace(/^@/, "");
}

/** Normalize email domains: trim, lowercase, strip leading "@". */
export function normalizeDomains(domains: string[]): string[] {
  return domains.map(normalizeDomainEntry);
}

/** Normalize email list: trim, lowercase. */
export function normalizeEmails(emails: string[]): string[] {
  return emails.map((e) => e.trim().toLowerCase());
}

/**
 * Validate an ASCII hostname: 1–253 chars, at least `minLabels` labels,
 * each label 1–63 chars of `[a-z0-9-]` without leading/trailing hyphens,
 * and final TLD label of `[a-z]{2,}`.
 */
function isValidHostname(hostname: string, minLabels = 2): boolean {
  if (!hostname || hostname.length > 253) return false;
  const labels = hostname.split(".");
  if (labels.length < minLabels) return false;
  for (const label of labels) {
    if (!HOSTNAME_LABEL_RE.test(label)) return false;
  }
  return HOSTNAME_TLD_RE.test(labels[labels.length - 1]);
}

/**
 * Validate an exact domain (e.g. `vit.ac.in`) or a wildcard pattern (`*.vit.ac.in`).
 * Rules per BULK_IMPORT_SPEC §2.3 P3:
 * - Optional leading `*.` where `*` is only allowed as the entire first label.
 * - Base domain must have at least 2 ASCII hostname labels (`*.ac.in` ok; `*.in`, `*.com`, `*` rejected).
 */
export function isValidDomainEntry(raw: string): boolean {
  const entry = normalizeDomainEntry(raw);
  if (!entry || entry.length > 253) return false;

  if (entry.startsWith("*.")) {
    const base = entry.slice(2);
    if (base.includes("*")) return false;
    return isValidHostname(base, 2);
  }

  if (entry.includes("*")) return false;
  return isValidHostname(entry, 2);
}

/**
 * Single domain matcher (exact or wildcard `*.base`).
 * Wildcard matches subdomains at any depth (`a.base`, `a.b.base`) and NOT `base` itself.
 */
export function matchesDomainEntry(entry: string, emailDomain: string): boolean {
  if (entry.startsWith("*.")) return emailDomain.endsWith("." + entry.slice(2));
  return emailDomain === entry;
}

/**
 * Returns true if the user is eligible to access the quiz per §4.4 / O7 / BULK_IMPORT_SPEC §8.
 * Eligible = both lists empty  OR  domain match via `matchesDomainEntry`  OR  exact email match.
 * Owner is always eligible (checked before calling this).
 */
export function isEligible(userEmail: string, config: AccessConfig): boolean {
  const email = userEmail.trim().toLowerCase();
  const { allowedEmailDomains, allowedEmails } = config;

  if (allowedEmailDomains.length === 0 && allowedEmails.length === 0) return true;

  const domain = email.includes("@") ? (email.split("@").at(-1) ?? "") : "";
  if (domain && allowedEmailDomains.some((entry) => matchesDomainEntry(entry, domain))) {
    return true;
  }
  if (allowedEmails.includes(email)) return true;

  return false;
}
