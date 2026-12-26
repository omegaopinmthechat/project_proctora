import type { ImportType, SupportedExtension } from "./types";

/** Client-side technical caps (§3.2; not product limits). */
export const IMPORT_MAX_FILE_BYTES = 5 * 1024 * 1024;
export const IMPORT_MAX_LIST_ROWS = 5000;
export const IMPORT_MAX_LIST_ENTRIES = 10000;
export const IMPORT_MAX_QUESTION_ROWS = 500;
export const IMPORT_MAX_CODING_QUESTIONS = 100;
export const IMPORT_MAX_TESTCASE_ROWS = 2000;
export const IMPORT_MAX_ERRORS_SHOWN = 100;

/** Server Express JSON limit recorded by BM0 in BULK_IMPORT_SPEC §11 (`backend/src/app.ts`). */
export const SERVER_QUIZ_JSON_LIMIT_BYTES = 2 * 1024 * 1024;

export const ACCEPTED_EXTENSIONS: readonly SupportedExtension[] = [
  ".csv",
  ".xlsx",
  ".xls",
];

/** Canonical workbook sheet names checked case-insensitively after trimming (P1). */
export const WORKBOOK_SHEET_NAMES: Readonly<Record<ImportType, string>> = {
  questions: "Questions",
  coding: "CodingQuestions",
  emails: "AllowedEmails",
  domains: "AllowedDomains",
};

export const CODING_QUESTIONS_SHEET_NAME = "CodingQuestions";
export const CODING_TEST_CASES_SHEET_NAME = "CodingTestCases";

export const WORKBOOK_KNOWN_SHEETS_LOWER: ReadonlySet<string> = new Set([
  "questions",
  "codingquestions",
  "codingtestcases",
  "allowedemails",
  "alloweddomains",
]);

/** Optional list header words skipped when row 1 contains only header tokens (P2). */
export const EMAIL_HEADER_WORDS: ReadonlySet<string> = new Set([
  "email",
  "emails",
  "e-mail",
  "allowed_emails",
  "allowedemails",
]);

export const DOMAIN_HEADER_WORDS: ReadonlySet<string> = new Set([
  "domain",
  "domains",
  "allowed_domains",
  "alloweddomains",
]);

export const QUESTION_OPTION_COLUMNS = [
  "option_a",
  "option_b",
  "option_c",
  "option_d",
  "option_e",
  "option_f",
  "option_g",
  "option_h",
  "option_i",
  "option_j",
  "option_k",
  "option_l",
] as const;

export const QUESTION_REQUIRED_COLUMNS = [
  "prompt",
  "option_a",
  "option_b",
  "correct",
] as const;

export const QUESTION_OPTIONAL_COLUMNS = [
  "option_c",
  "option_d",
  "option_e",
  "option_f",
  "option_g",
  "option_h",
  "option_i",
  "option_j",
  "option_k",
  "option_l",
  "type",
  "points",
] as const;

export const QUESTION_KNOWN_COLUMNS: ReadonlySet<string> = new Set([
  ...QUESTION_REQUIRED_COLUMNS,
  ...QUESTION_OPTIONAL_COLUMNS,
]);

export const CODING_QUESTION_REQUIRED_COLUMNS = [
  "ref",
  "title",
  "statement",
  "input_format",
  "output_format",
] as const;

export const CODING_QUESTION_OPTIONAL_COLUMNS = [
  "constraints",
  "time_limit_ms",
  "memory_limit_mb",
  "starter_python",
  "starter_java",
  "starter_cpp",
] as const;

export const CODING_QUESTION_KNOWN_COLUMNS: ReadonlySet<string> = new Set([
  ...CODING_QUESTION_REQUIRED_COLUMNS,
  ...CODING_QUESTION_OPTIONAL_COLUMNS,
]);

export const CODING_TEST_REQUIRED_COLUMNS = [
  "ref",
  "input",
  "expected_output",
  "visibility",
  "weight",
] as const;

export const CODING_TEST_KNOWN_COLUMNS: ReadonlySet<string> = new Set([
  ...CODING_TEST_REQUIRED_COLUMNS,
]);
