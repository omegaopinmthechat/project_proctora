// Pure helper — no Express or Prisma imports.

export interface AccessConfig {
  allowedEmailDomains: string[];
  allowedEmails: string[];
}

/**
 * Returns true if the user is eligible to access the quiz per §4.4 / O7.
 * Eligible = both lists empty  OR  domain match  OR  exact email match.
 * Owner is always eligible (checked before calling this).
 */
export function isEligible(userEmail: string, config: AccessConfig): boolean {
  const email = userEmail.trim().toLowerCase();
  const { allowedEmailDomains, allowedEmails } = config;

  if (allowedEmailDomains.length === 0 && allowedEmails.length === 0) return true;

  const domain = email.split("@").at(-1) ?? "";
  if (allowedEmailDomains.includes(domain)) return true;
  if (allowedEmails.includes(email)) return true;

  return false;
}

/** Normalize email domains: trim, lowercase, strip leading "@". */
export function normalizeDomains(domains: string[]): string[] {
  return domains.map((d) => d.trim().toLowerCase().replace(/^@/, ""));
}

/** Normalize email list: trim, lowercase. */
export function normalizeEmails(emails: string[]): string[] {
  return emails.map((e) => e.trim().toLowerCase());
}
