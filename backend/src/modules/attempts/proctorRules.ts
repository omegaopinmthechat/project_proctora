// Pure proctoring rules — no Express or Prisma imports.

import {
  PROCTOR_DETAIL_REGEX,
  PROCTOR_EVENT_TYPES,
  PROCTOR_MODES,
  VIOLATION_COALESCE_MS,
} from "./proctor.constants.js";

export type ProctorMode = (typeof PROCTOR_MODES)[number];
export type ProctorEventType = (typeof PROCTOR_EVENT_TYPES)[number];
export type KeyDetailClass = "function" | "ctrl_meta" | "alt" | "printscreen";

export interface AttemptEnforcementFlags {
  checkMultiScreen?: boolean;
  consoleLockdown?: boolean;
}

const FULLSCREEN_COUNTED_TYPES = new Set<ProctorEventType>([
  "fullscreen_exit",
  "tab_hidden",
  "window_blur",
  "copy",
  "paste",
]);

/**
 * Validate and classify `ProctorEvent.detail` per §4.3.
 * Returns null if the detail string does not match `PROCTOR_DETAIL_REGEX`.
 */
export function classifyDetail(detail: string): KeyDetailClass | null {
  if (!PROCTOR_DETAIL_REGEX.test(detail)) {
    return null;
  }
  if (detail.startsWith("function:")) return "function";
  if (detail.startsWith("ctrl_meta:")) return "ctrl_meta";
  if (detail.startsWith("alt:")) return "alt";
  if (detail === "printscreen") return "printscreen";
  return null;
}

/**
 * Counting matrix per §4.2 / P2.
 * - `monitor_only`: only `tab_hidden` counts.
 * - `fullscreen`: `fullscreen_exit`, `tab_hidden`, `window_blur`, `copy`, `paste`,
 *   and `key_blocked` with class `ctrl_meta` or `function` count.
 *   `alt`, `printscreen`, and all recovery/lifecycle events never count.
 */
export function isCountable(
  mode: ProctorMode,
  type: ProctorEventType,
  detailClass?: KeyDetailClass | null,
  flags?: AttemptEnforcementFlags,
): boolean {
  if (type === "multi_screen_detected") {
    return Boolean(flags?.checkMultiScreen);
  }

  if (type === "devtools_detected") {
    return Boolean(flags?.consoleLockdown);
  }

  // Screenshot key events count in either mode when the browser exposes them.
  if (type === "key_blocked" && detailClass === "printscreen") {
    return true;
  }

  if (mode === "monitor_only") {
    return type === "tab_hidden";
  }

  if (FULLSCREEN_COUNTED_TYPES.has(type)) {
    return true;
  }

  if (type === "key_blocked") {
    return detailClass === "ctrl_meta" || detailClass === "function";
  }

  return false;
}

/**
 * Coalescing check per §4.2 / P2:
 * Returns true if `lastCountedAt` is null or at least `VIOLATION_COALESCE_MS`
 * has elapsed before `now`. Events within `VIOLATION_COALESCE_MS` return false.
 */
export function shouldCount(lastCountedAt: Date | null, now: Date): boolean {
  if (!lastCountedAt) return true;
  return now.getTime() - lastCountedAt.getTime() >= VIOLATION_COALESCE_MS;
}

/**
 * Termination check per §3 / Q10:
 * Warnings run `1..max`; the `(max + 1)`th counted violation terminates.
 */
export function shouldTerminate(count: number, max: number): boolean {
  return count > max;
}
