/**
 * Redact an identifier for logging. The visitor id IS the cookie value, so we never
 * log it in full (per the "don't log unnecessary cookie values" requirement) — only
 * a short, non-reversible prefix useful for correlation.
 */
export function redactId(id: string | null | undefined): string {
    if (!id) return "(none)";
    return id.length <= 8 ? "***" : `${id.slice(0, 8)}…`;
}
