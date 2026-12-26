// All quiz-feature constants. Import from here; never hardcode these values elsewhere.

export const DURATION_MIN_SECONDS = 60;
export const DURATION_MAX_SECONDS = 28800; // 8 hours

export const OPTIONS_MIN = 2;
export const OPTIONS_MAX = 12;
export const MULTI_MIN_OPTIONS = 3;
export const SINGLE_CORRECT_COUNT = 1;

export const PAGE_DEFAULT = 20;
export const PAGE_MAX = 100;

export const IDEMPOTENCY_TTL_HOURS = 24;

// Rate-limit windows (per user per minute)
export const RATE_LIMIT_QUIZ_WRITES = 60;
export const RATE_LIMIT_START_ATTEMPT = 10;
export const RATE_LIMIT_AUTOSAVE = 120;
export const RATE_LIMIT_PROCTOR_EVENTS = 120;
