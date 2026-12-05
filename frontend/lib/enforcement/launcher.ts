// Synchronous new-tab launcher helper (§6.3, D29).

/**
 * Opens `/exam/<slug>` synchronously inside a user click handler without `noopener`
 * so pop-up blocking can be detected via `!w || w.closed`, then clears `w.opener`.
 */
export function openExamTab(slug: string): boolean {
  if (typeof window === "undefined") return false;
  const w = window.open(`/exam/${encodeURIComponent(slug)}`, "_blank");
  if (!w || w.closed) {
    return false;
  }
  try {
    w.opener = null;
  } catch {
    // Ignore cross-origin / browser restriction errors when clearing opener.
  }
  return true;
}
