"use client";

const DRAFT_KEY_PREFIX = "proctora_mcq_draft:";

export interface McqDraftSnapshot {
  answers: Record<string, string[]>;
  markedIds: string[];
  updatedAt: string;
}

export function loadMcqDraft(attemptId: string): McqDraftSnapshot | null {
  if (typeof window === "undefined" || !attemptId) return null;
  try {
    const raw = window.sessionStorage.getItem(`${DRAFT_KEY_PREFIX}${attemptId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<McqDraftSnapshot>;
    if (!parsed || typeof parsed !== "object") return null;
    return {
      answers:
        parsed.answers && typeof parsed.answers === "object" ? parsed.answers : {},
      markedIds: Array.isArray(parsed.markedIds) ? parsed.markedIds : [],
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : "",
    };
  } catch {
    return null;
  }
}

export function saveMcqDraft(
  attemptId: string,
  answers: Record<string, string[]>,
  markedIds: string[],
): void {
  if (typeof window === "undefined" || !attemptId) return;
  try {
    const payload: McqDraftSnapshot = {
      answers,
      markedIds,
      updatedAt: new Date().toISOString(),
    };
    window.sessionStorage.setItem(
      `${DRAFT_KEY_PREFIX}${attemptId}`,
      JSON.stringify(payload),
    );
  } catch {
    // Ignore storage quota failures
  }
}

export function clearMcqDraft(attemptId: string): void {
  if (typeof window === "undefined" || !attemptId) return;
  try {
    window.sessionStorage.removeItem(`${DRAFT_KEY_PREFIX}${attemptId}`);
  } catch {
    // Ignore storage access failures
  }
}
