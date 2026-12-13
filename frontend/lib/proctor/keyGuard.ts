// Keyboard guard, §4.2 counting matrix mirror, and Q18 fullscreen re-entry (§4.3, §6.2, P11).

import type { ProctorEventType, ProctorMode } from "../types";
import { getFullscreenElement, requestAppFullscreen } from "./fullscreen";
import { isAllowedEditorShortcut } from "../enforcement/editorClipboard";

export type KeyDetailClass = "function" | "ctrl_meta" | "alt" | "printscreen";

export interface KeyBlockResult {
  keyClass: KeyDetailClass;
  detail: string;
}

export const PROCTOR_DETAIL_REGEX =
  /^(function:F([1-9]|1[0-2])|ctrl_meta:[A-Za-z0-9]{1,32}|alt:[A-Za-z0-9]{1,32}|printscreen)$/;

const BARE_MODIFIER_CODES = new Set([
  "ControlLeft",
  "ControlRight",
  "MetaLeft",
  "MetaRight",
  "AltLeft",
  "AltRight",
  "ShiftLeft",
  "ShiftRight",
  "OSLeft",
  "OSRight",
]);

const BARE_MODIFIER_KEYS = new Set(["Control", "Meta", "Alt", "Shift", "OS", "AltGraph"]);

const ALLOWED_UNMODIFIED_KEYS = new Set([
  "Tab",
  "Enter",
  " ",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
]);

const ALLOWED_UNMODIFIED_CODES = new Set([
  "Tab",
  "Enter",
  "Space",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
]);

const FUNCTION_KEY_REGEX = /^F([1-9]|1[0-2])$/;

const FULLSCREEN_COUNTED_TYPES = new Set<ProctorEventType>([
  "fullscreen_exit",
  "tab_hidden",
  "window_blur",
  "copy",
  "paste",
]);

function normalizeCodeToken(event: KeyboardEvent): string {
  const cleaned = (event.code || event.key || "").replace(/[^A-Za-z0-9]/g, "").slice(0, 32);
  return cleaned || "Unknown";
}

export function classifyKeyEvent(event: KeyboardEvent): KeyBlockResult | null {
  if (event.repeat) return null;
  if (BARE_MODIFIER_CODES.has(event.code) || BARE_MODIFIER_KEYS.has(event.key)) {
    return null;
  }

  if (event.code === "PrintScreen" || event.key === "PrintScreen") {
    return { keyClass: "printscreen", detail: "printscreen" };
  }

  if (event.ctrlKey || event.metaKey) {
    return { keyClass: "ctrl_meta", detail: `ctrl_meta:${normalizeCodeToken(event)}` };
  }

  if (event.altKey) {
    return { keyClass: "alt", detail: `alt:${normalizeCodeToken(event)}` };
  }

  const fnMatch =
    FUNCTION_KEY_REGEX.exec(event.code) ?? FUNCTION_KEY_REGEX.exec(event.key);
  if (fnMatch) {
    return { keyClass: "function", detail: `function:F${fnMatch[1]}` };
  }

  if (ALLOWED_UNMODIFIED_KEYS.has(event.key) || ALLOWED_UNMODIFIED_CODES.has(event.code)) {
    return null;
  }

  return null;
}

/**
 * Mirrors backend §4.2 matrix so `useProctor` enters `warning` immediately only on counted types.
 */
export function isCountableProctorEvent(
  mode: ProctorMode,
  type: ProctorEventType,
  detailClass?: KeyDetailClass | null,
): boolean {
  if (mode === "monitor_only") {
    return type === "tab_hidden" || (type === "key_blocked" && detailClass === "printscreen");
  }
  if (FULLSCREEN_COUNTED_TYPES.has(type)) {
    return true;
  }
  if (type === "key_blocked") {
    return (
      detailClass === "ctrl_meta" ||
      detailClass === "function" ||
      detailClass === "printscreen"
    );
  }
  return false;
}

export function attachKeyGuard(options: {
  mode: ProctorMode;
  onBlockedKey: (result: KeyBlockResult) => void;
}): () => void {
  let sawPrintScreenKeyDown = false;

  const handleKeyDown = (event: KeyboardEvent) => {
    if (isAllowedEditorShortcut(event)) {
      return;
    }

    const blocked = classifyKeyEvent(event);
    if (!blocked) return;

    event.preventDefault();
    event.stopPropagation();

    // Q18: restore fullscreen in the exact keydown gesture handler for ctrl_meta / function keys.
    if (
      options.mode === "fullscreen" &&
      (blocked.keyClass === "ctrl_meta" || blocked.keyClass === "function") &&
      !getFullscreenElement()
    ) {
      void requestAppFullscreen();
    }

    if (blocked.keyClass === "printscreen") {
      sawPrintScreenKeyDown = true;
    }

    options.onBlockedKey(blocked);
  };

  const handleKeyUp = (event: KeyboardEvent) => {
    if (event.code !== "PrintScreen" && event.key !== "PrintScreen") return;

    event.preventDefault();
    event.stopPropagation();

    if (sawPrintScreenKeyDown) {
      sawPrintScreenKeyDown = false;
      return;
    }

    options.onBlockedKey({ keyClass: "printscreen", detail: "printscreen" });
  };

  window.addEventListener("keydown", handleKeyDown, true);
  window.addEventListener("keyup", handleKeyUp, true);

  return () => {
    window.removeEventListener("keydown", handleKeyDown, true);
    window.removeEventListener("keyup", handleKeyUp, true);
  };
}
