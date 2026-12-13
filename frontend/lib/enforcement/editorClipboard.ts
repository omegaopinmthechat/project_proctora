// In-memory editor clipboard & shortcut exemptions for proctored coding attempts (§8.4, A5).
// Never persists clipboard text to Web Storage.

export const EDITOR_SHORTCUT_SELECTOR = "[data-allow-editor-shortcuts]";

const ALLOWED_PLAIN_CTRL_META_KEYS = new Set(["z", "y", "x", "c", "v", "a", "/"]);
const ALLOWED_PLAIN_CTRL_META_CODES = new Set([
  "KeyZ",
  "KeyY",
  "KeyX",
  "KeyC",
  "KeyV",
  "KeyA",
  "Slash",
]);

let lastInternalCopiedText = "";

export function normalizeClipboardEols(text: string): string {
  return text.replace(/\r\n/g, "\n");
}

export function resetInternalEditorClipboard(): void {
  lastInternalCopiedText = "";
}

export function getInternalEditorClipboard(): string {
  return lastInternalCopiedText;
}

export function recordInternalEditorCopy(text: string): void {
  lastInternalCopiedText = normalizeClipboardEols(text);
}

export function isInsideAllowedEditorRegion(target: EventTarget | null): boolean {
  if (!target) return false;
  let el: Element | null = null;
  if (typeof Element !== "undefined" && target instanceof Element) {
    el = target;
  } else if (typeof Node !== "undefined" && target instanceof Node) {
    el = target.parentElement;
  }
  if (!el || typeof el.closest !== "function") return false;
  return el.closest(EDITOR_SHORTCUT_SELECTOR) !== null;
}

/**
 * Allowed combos inside [data-allow-editor-shortcuts]:
 * Ctrl/Cmd + Z, Shift+Z, Y, X, C, V, A, /
 * Disallowed: any Alt combo, any function key, or any other Ctrl/Cmd combo.
 */
export function isAllowedEditorShortcut(event: KeyboardEvent): boolean {
  if (!isInsideAllowedEditorRegion(event.target)) {
    return false;
  }
  if (event.altKey) {
    return false;
  }
  if (!(event.ctrlKey || event.metaKey)) {
    return false;
  }

  const keyLower = event.key.toLowerCase();
  const code = event.code;

  if (event.shiftKey) {
    // Only Ctrl/Cmd+Shift+Z (Redo) and Ctrl/Cmd+/ (if keyboard emits Shift for ?) —
    // reject Shift+anything else (e.g., Ctrl+Shift+I / Ctrl+Shift+J / Ctrl+Shift+C DevTools!).
    return keyLower === "z" || code === "KeyZ";
  }

  return ALLOWED_PLAIN_CTRL_META_KEYS.has(keyLower) || ALLOWED_PLAIN_CTRL_META_CODES.has(code);
}

export function canAllowEditorPaste(pastedText: string): boolean {
  const normalized = normalizeClipboardEols(pastedText);
  return normalized.length > 0 && lastInternalCopiedText.length > 0 && normalized === lastInternalCopiedText;
}

/**
 * Reads selected text inside active textarea/input or document Selection (Monaco / CodeMirror).
 */
export function readSelectedTextInRegion(target: EventTarget | null): string {
  if (typeof HTMLTextAreaElement !== "undefined" && target instanceof HTMLTextAreaElement) {
    const start = target.selectionStart ?? 0;
    const end = target.selectionEnd ?? 0;
    return target.value.slice(start, end);
  }
  if (typeof HTMLInputElement !== "undefined" && target instanceof HTMLInputElement) {
    const start = target.selectionStart ?? 0;
    const end = target.selectionEnd ?? 0;
    return target.value.slice(start, end);
  }
  if (typeof document !== "undefined") {
    const active = document.activeElement;
    if (typeof HTMLTextAreaElement !== "undefined" && active instanceof HTMLTextAreaElement) {
      const start = active.selectionStart ?? 0;
      const end = active.selectionEnd ?? 0;
      if (end > start) return active.value.slice(start, end);
    }
    const sel = document.getSelection?.();
    if (sel) {
      const s = sel.toString();
      if (s.length > 0) return s;
    }
  }
  return "";
}
