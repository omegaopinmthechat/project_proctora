export const CODE_LANGUAGES = ["python", "java", "cpp"] as const;
export type CodeLanguage = (typeof CODE_LANGUAGES)[number];

export const CODE_LANGUAGE_LABELS: Record<CodeLanguage, string> = {
  python: "Python 3",
  java: "Java",
  cpp: "C++",
};

export const EDITOR_THEME_MODES = ["dark", "light"] as const;
export type EditorThemeMode = (typeof EDITOR_THEME_MODES)[number];

export const EDITOR_THEME_STORAGE_KEY = "proctora.editorTheme";

export const CODE_MAX_BYTES = 65_536;
export const STDIN_MAX_BYTES = 65_536;
export const OUTPUT_MAX_BYTES = 65_536;
export const TEST_IO_MAX_BYTES = 262_144;

export const TIME_LIMIT_MS_MIN = 500;
export const TIME_LIMIT_MS_MAX = 10_000;
export const TIME_LIMIT_MS_DEFAULT = 2_000;

export const MEMORY_LIMIT_MB_MIN = 64;
export const MEMORY_LIMIT_MB_MAX = 256;
export const MEMORY_LIMIT_MB_DEFAULT = 256;

export const LANGUAGE_TIME_MULTIPLIERS: Record<CodeLanguage, number> = {
  cpp: 1,
  java: 2,
  python: 3,
};

export const JOB_POLL_MS = 1_500;
export const RUNNER_POLL_MS = 5_000;
export const RUNNER_POLL_JITTER_MS = 1_000;
export const RUNNER_WAIT_MAX_MS = 120_000;
export const RUNNER_KEEPWARM_MS = 300_000;
