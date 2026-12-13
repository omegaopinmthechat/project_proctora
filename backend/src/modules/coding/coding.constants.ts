export const CODE_LANGUAGES = ["python", "java", "cpp"] as const;
export type CodeLanguage = (typeof CODE_LANGUAGES)[number];

export const SECTION_MODES = ["free", "sequential"] as const;
export type SectionMode = (typeof SECTION_MODES)[number];

export const SECTION_ORDERS = ["mcq_first", "coding_first"] as const;
export type SectionOrder = (typeof SECTION_ORDERS)[number];

export const TIMING_MODES = ["single", "per_section"] as const;
export type TimingMode = (typeof TIMING_MODES)[number];

export const CODE_JOB_KINDS = [
  "run_custom",
  "run_samples",
  "submit",
  "reference_check",
] as const;
export type CodeJobKind = (typeof CODE_JOB_KINDS)[number];

export const CODE_JOB_STATUSES = [
  "queued",
  "running",
  "completed",
  "failed",
] as const;
export type CodeJobStatus = (typeof CODE_JOB_STATUSES)[number];

export const VERDICTS = [
  "accepted",
  "wrong_answer",
  "time_limit_exceeded",
  "memory_limit_exceeded",
  "runtime_error",
  "compile_error",
  "output_limit_exceeded",
  "internal_error",
] as const;
export type Verdict = (typeof VERDICTS)[number];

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

export const MAX_CODING_QUESTIONS_PER_QUIZ = 100;
export const MAX_TEST_CASES_PER_QUESTION = 50;
export const MAX_CODING_TITLE_LENGTH = 200;
export const MAX_CODING_STATEMENT_LENGTH = 20_000;
export const MAX_CODING_FORMAT_LENGTH = 5_000;
export const MAX_CODING_CONSTRAINTS_LENGTH = 5_000;

export const RATE_LIMIT_RUNNER_STATUS = 30;
export const RATE_LIMIT_CODING_RUNS = 10;
export const RATE_LIMIT_CODING_SAMPLE_RUNS = 10;
export const RATE_LIMIT_CODING_SUBMISSIONS = 6;
export const RATE_LIMIT_CODING_DRAFTS = 120;
export const RATE_LIMIT_CODING_JOB_POLL = 120;
export const RATE_LIMIT_CODING_REFERENCE_RUN = 6;

export const RUNNER_STATUS_CACHE_ID = 1;
export const RUNNER_REQUEST_TIMEOUT_MS = 10_000;
