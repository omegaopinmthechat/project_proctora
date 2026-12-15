export type ParsedQuizJoinInput =
  | { kind: "link"; slug: string }
  | { kind: "code"; slug: string }
  | { kind: "empty"; error: string }
  | { kind: "invalid"; error: string };

const SLUG_PATTERN = /^[a-zA-Z0-9_-]{2,128}$/;

function extractSlugFromSegments(segments: string[]): string | null {
  const qIndex = segments.findIndex((segment) => segment === "q");
  if (qIndex === -1) return null;
  const candidate = segments[qIndex + 1];
  if (!candidate) return null;
  try {
    const decoded = decodeURIComponent(candidate).trim();
    return SLUG_PATTERN.test(decoded) ? decoded : null;
  } catch {
    return null;
  }
}

/**
 * Parses a single user input that may contain either a full/partial quiz share
 * URL (`.../q/<slug>`) or just a raw quiz share code (`<slug>`).
 */
export function parseQuizJoinInput(rawInput: string): ParsedQuizJoinInput {
  const trimmed = rawInput.trim().replace(/^["'<]+|["'>]+$/g, "").trim();
  if (!trimmed) {
    return { kind: "empty", error: "Enter a quiz link or quiz code." };
  }

  const looksLikeUrlOrPath =
    /^https?:\/\//i.test(trimmed) ||
    trimmed.includes("/") ||
    /^[a-z0-9.-]+\.[a-z]{2,}(:\d+)?(\/|$)/i.test(trimmed);

  if (looksLikeUrlOrPath) {
    try {
      const normalized = /^https?:\/\//i.test(trimmed)
        ? trimmed
        : trimmed.startsWith("/")
          ? `https://proctora.local${trimmed}`
          : trimmed.startsWith("q/")
            ? `https://proctora.local/${trimmed}`
            : `https://${trimmed}`;

      const parsedUrl = new URL(normalized);
      const segments = parsedUrl.pathname.split("/").filter(Boolean);
      const slug = extractSlugFromSegments(segments);
      if (slug) {
        return { kind: "link", slug };
      }
      return {
        kind: "invalid",
        error: "That link doesn't look like a Proctora quiz link (expected .../q/code).",
      };
    } catch {
      return {
        kind: "invalid",
        error: "Enter a valid quiz link (…/q/code) or quiz code.",
      };
    }
  }

  if (SLUG_PATTERN.test(trimmed)) {
    return { kind: "code", slug: trimmed };
  }

  return {
    kind: "invalid",
    error: "Quiz codes can only contain letters, numbers, hyphens, and underscores.",
  };
}
