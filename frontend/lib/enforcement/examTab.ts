// In-memory exam tab identifier (§6.3). Never persisted to web storage.

let activeExamTabId: string | null = null;

function createUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/** Returns the current in-memory exam tab id if already initialized, else null. */
export function getExamTabId(): string | null {
  return activeExamTabId;
}

/** Returns the current in-memory exam tab id, generating one on first call. */
export function getOrCreateExamTabId(): string {
  if (!activeExamTabId) {
    activeExamTabId = createUuid();
  }
  return activeExamTabId;
}

/** Clears the in-memory exam tab id when leaving or resetting an exam flow. */
export function resetExamTabId(): void {
  activeExamTabId = null;
}
