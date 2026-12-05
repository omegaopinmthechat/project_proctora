// All proctoring constants. Import from here; never hardcode these values elsewhere.

export const MAX_VIOLATIONS_MIN = 1;
export const MAX_VIOLATIONS_MAX = 10;
export const DEFAULT_MAX_VIOLATIONS = 3;

export const VIOLATION_COALESCE_MS = 2000;

export const PROCTOR_DETAIL_REGEX =
  /^(function:F([1-9]|1[0-2])|ctrl_meta:[A-Za-z0-9]{1,32}|alt:[A-Za-z0-9]{1,32}|printscreen)$/;

export const PROCTOR_EVENT_TYPES = [
  "tab_hidden",
  "tab_visible",
  "window_blur",
  "window_focus",
  "paste",
  "copy",
  "fullscreen_enter",
  "fullscreen_exit",
  "fullscreen_unsupported",
  "key_blocked",
  "attempt_resumed",
  "multi_screen_detected",
  "devtools_detected",
] as const;

export const PROCTOR_MODES = ["fullscreen", "monitor_only"] as const;
