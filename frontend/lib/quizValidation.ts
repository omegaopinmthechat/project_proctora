import type {
  CodeLanguage,
  Difficulty,
  QuestionType,
  ResultDisplay,
  SectionMode,
  SectionOrder,
  TimingMode,
} from "./types";
import {
  CODE_MAX_BYTES,
  MEMORY_LIMIT_MB_DEFAULT,
  MEMORY_LIMIT_MB_MAX,
  MEMORY_LIMIT_MB_MIN,
  TEST_IO_MAX_BYTES,
  TIME_LIMIT_MS_DEFAULT,
  TIME_LIMIT_MS_MAX,
  TIME_LIMIT_MS_MIN,
} from "./coding/constants";

export const DURATION_MIN_SECONDS = 60;
export const DURATION_MAX_SECONDS = 28800; // 8 hours (480 min)
export const OPTIONS_MIN = 2;
export const OPTIONS_MAX = 12;
export const MULTI_MIN_OPTIONS = 3;
export const OPTIONS_PER_QUESTION = 4;
export const MIN_OPTIONS_PER_QUESTION = OPTIONS_MIN;
export const MAX_OPTIONS_PER_QUESTION = OPTIONS_MAX;
export const SINGLE_CORRECT_COUNT = 1;
export const MULTI_MIN_CORRECT = 1;
export const MAX_VIOLATIONS_MIN = 1;
export const MAX_VIOLATIONS_MAX = 10;
export const DEFAULT_MAX_VIOLATIONS = 3;
export const MAX_CODING_TITLE_LENGTH = 200;
export const MAX_CODING_STATEMENT_LENGTH = 20000;
export const MAX_CODING_FORMAT_LENGTH = 5000;
export const MAX_CODING_CONSTRAINTS_LENGTH = 5000;
export const MAX_TEST_CASES_PER_QUESTION = 50;

export {
  MEMORY_LIMIT_MB_DEFAULT,
  MEMORY_LIMIT_MB_MAX,
  MEMORY_LIMIT_MB_MIN,
  TIME_LIMIT_MS_DEFAULT,
  TIME_LIMIT_MS_MAX,
  TIME_LIMIT_MS_MIN,
};

export interface BuilderOptionInput {
  text: string;
  isCorrect: boolean;
}

export interface BuilderQuestionInput {
  localId: string;
  serverId?: string;
  type: QuestionType;
  prompt: string;
  points: string;
  options: BuilderOptionInput[];
}

export interface BuilderCodingTestInput {
  localId: string;
  input: string;
  expectedOutput: string;
  isSample: boolean;
  weight: string;
}

export interface BuilderCodingQuestionInput {
  localId: string;
  serverId?: string;
  title: string;
  statement: string;
  inputFormat: string;
  outputFormat: string;
  constraints: string;
  timeLimitMs: string;
  memoryLimitMb: string;
  starterCode: Record<CodeLanguage, string>;
  referenceLanguage: "" | CodeLanguage;
  referenceCode: string;
  tests: BuilderCodingTestInput[];
}

export interface BuilderSettingsInput {
  title: string;
  description: string;
  topic: string;
  subtopicsText: string;
  difficulty: "" | Difficulty;
  timed: boolean | null; // D35: must start null on /new (neither preselected)
  durationMinutes: string; // D35: empty "" by default
  sectionMode: SectionMode;
  sectionOrder: SectionOrder;
  timingMode: TimingMode;
  mcqDurationMinutes: string;
  codingDurationMinutes: string;
  opensAt: string;
  closesAt: string;
  maxAttempts: string;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  resultDisplay: ResultDisplay;
  listedPublicly: boolean;
  allowedEmailDomainsText: string;
  allowedEmailsText: string;
  proctoringEnabled: boolean;
  maxViolations: string;
  checkMultiScreen: boolean;
  checkVirtualMachine: boolean;
  requireNewTab: boolean;
  consoleLockdown: boolean;
}

export interface ValidationIssue {
  step: 1 | 2;
  fieldId: string;
  message: string;
}

const HOSTNAME_LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const HOSTNAME_TLD_RE = /^[a-z]{2,}$/;
// Matches Zod 4 `z.email()` semantics (no leading/trailing/consecutive dots, ASCII domain labels)
const ZOD4_EMAIL_RE =
  /^(?!\.)(?!.*\.\.)([A-Za-z0-9_'+\-\.]*)[A-Za-z0-9_+-]@([A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,}$/;

export function normalizeDomainEntry(raw: string): string {
  return raw.trim().toLowerCase().replace(/^@/, "");
}

function isValidHostname(hostname: string, minLabels = 2): boolean {
  if (!hostname || hostname.length > 253) return false;
  const labels = hostname.split(".");
  if (labels.length < minLabels) return false;
  for (const label of labels) {
    if (!HOSTNAME_LABEL_RE.test(label)) return false;
  }
  return HOSTNAME_TLD_RE.test(labels[labels.length - 1]);
}

/**
 * Validates an exact domain (`vit.ac.in`) or wildcard (`*.vit.ac.in`) per BULK_IMPORT_SPEC P3:
 * - Optional leading `*.` where `*` is allowed only as the entire first label.
 * - Base domain has >= 2 ASCII hostname labels (1–63 chars `[a-z0-9-]`, no leading/trailing hyphens, <= 253 total).
 */
export function isValidDomainEntry(raw: string): boolean {
  const entry = normalizeDomainEntry(raw);
  if (!entry || entry.length > 253) return false;

  if (entry.startsWith("*.")) {
    const base = entry.slice(2);
    if (base.includes("*")) return false;
    return isValidHostname(base, 2);
  }

  if (entry.includes("*")) return false;
  return isValidHostname(entry, 2);
}

/**
 * Validates an email address with Zod 4 `z.email()` semantics (no wildcards).
 */
export function isValidEmail(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 320 || trimmed.includes("*")) return false;
  return ZOD4_EMAIL_RE.test(trimmed);
}

export function parseCsvList(raw: string): string[] {
  return raw
    .split(/[\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function validateSettings(settings: BuilderSettingsInput): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  if (!settings.title.trim()) {
    issues.push({ step: 1, fieldId: "quiz-title", message: "Quiz title is required." });
  }

  if (settings.timed === null) {
    issues.push({
      step: 1,
      fieldId: "quiz-timing",
      message: "You must explicitly choose Timed or Untimed.",
    });
  } else if (settings.timed === true) {
    if (settings.timingMode === "per_section") {
      if (settings.sectionMode !== "sequential") {
        issues.push({
          step: 1,
          fieldId: "quiz-section-mode",
          message: "Per-section timing requires sequential section mode.",
        });
      }
      const checkSectionMins = (raw: string, fieldId: string, label: string) => {
        const trimmed = raw.trim();
        if (!trimmed) {
          issues.push({
            step: 1,
            fieldId,
            message: `${label} is required when per-section timing is selected.`,
          });
          return;
        }
        const mins = Number(trimmed);
        const seconds = Math.round(mins * 60);
        if (
          !Number.isFinite(mins) ||
          !Number.isInteger(mins * 60) ||
          seconds < DURATION_MIN_SECONDS ||
          seconds > DURATION_MAX_SECONDS
        ) {
          issues.push({
            step: 1,
            fieldId,
            message: `${label} must be between ${DURATION_MIN_SECONDS / 60} and ${DURATION_MAX_SECONDS / 60} minutes.`,
          });
        }
      };
      checkSectionMins(settings.mcqDurationMinutes, "quiz-mcq-duration", "MCQ duration (minutes)");
      checkSectionMins(
        settings.codingDurationMinutes,
        "quiz-coding-duration",
        "Coding duration (minutes)",
      );
    } else {
      const trimmed = settings.durationMinutes.trim();
      if (!trimmed) {
        issues.push({
          step: 1,
          fieldId: "quiz-duration",
          message: "Duration in minutes is required when Timed is selected.",
        });
      } else {
        const mins = Number(trimmed);
        const seconds = Math.round(mins * 60);
        if (
          !Number.isFinite(mins) ||
          !Number.isInteger(mins * 60) ||
          seconds < DURATION_MIN_SECONDS ||
          seconds > DURATION_MAX_SECONDS
        ) {
          issues.push({
            step: 1,
            fieldId: "quiz-duration",
            message: `Duration must be between ${DURATION_MIN_SECONDS / 60} and ${DURATION_MAX_SECONDS / 60} minutes.`,
          });
        }
      }
    }
  }

  if (settings.opensAt && settings.closesAt) {
    if (new Date(settings.closesAt) <= new Date(settings.opensAt)) {
      issues.push({
        step: 1,
        fieldId: "quiz-closes-at",
        message: "Closing date/time must be after opening date/time.",
      });
    }
  }

  if (settings.maxAttempts.trim()) {
    const num = Number(settings.maxAttempts.trim());
    if (!Number.isInteger(num) || num < 1) {
      issues.push({
        step: 1,
        fieldId: "quiz-max-attempts",
        message: "Max attempts must be a whole number of at least 1.",
      });
    }
  }

  const domains = parseCsvList(settings.allowedEmailDomainsText).map(normalizeDomainEntry);
  for (const d of domains) {
    if (!isValidDomainEntry(d)) {
      issues.push({
        step: 1,
        fieldId: "quiz-domains",
        message: `Invalid allowed email domain: "${d}".`,
      });
    }
  }

  const emails = parseCsvList(settings.allowedEmailsText).map((e) => e.toLowerCase());
  for (const em of emails) {
    if (!isValidEmail(em)) {
      issues.push({
        step: 1,
        fieldId: "quiz-emails",
        message: `Invalid invited email: "${em}".`,
      });
    }
  }

  if (settings.proctoringEnabled) {
    const trimmedMax = settings.maxViolations.trim();
    if (!trimmedMax) {
      issues.push({
        step: 1,
        fieldId: "quiz-max-violations",
        message: "Max violations is required when proctoring is enabled.",
      });
    } else {
      const parsedMax = Number(trimmedMax);
      if (
        !Number.isInteger(parsedMax) ||
        parsedMax < MAX_VIOLATIONS_MIN ||
        parsedMax > MAX_VIOLATIONS_MAX
      ) {
        issues.push({
          step: 1,
          fieldId: "quiz-max-violations",
          message: `Max violations must be a whole number between ${MAX_VIOLATIONS_MIN} and ${MAX_VIOLATIONS_MAX}.`,
        });
      }
    }
  }

  return issues;
}

export function validateQuestions(
  questions: BuilderQuestionInput[],
  requireAtLeastOne = false,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  if (requireAtLeastOne && questions.length === 0) {
    issues.push({
      step: 2,
      fieldId: "questions-list",
      message: "At least 1 question is required.",
    });
    return issues;
  }

  questions.forEach((q, idx) => {
    const qNum = idx + 1;
    const prefix = `question-${idx}`;

    if (!q.prompt.trim()) {
      issues.push({
        step: 2,
        fieldId: `${prefix}-prompt`,
        message: `Question ${qNum}: prompt cannot be empty.`,
      });
    }

    const pts = Number(q.points.trim());
    if (!Number.isInteger(pts) || pts <= 0) {
      issues.push({
        step: 2,
        fieldId: `${prefix}-points`,
        message: `Question ${qNum}: points must be a positive integer.`,
      });
    }

    if (
      q.options.length < MIN_OPTIONS_PER_QUESTION ||
      q.options.length > MAX_OPTIONS_PER_QUESTION
    ) {
      issues.push({
        step: 2,
        fieldId: `${prefix}-options`,
        message: `Question ${qNum}: must have between ${MIN_OPTIONS_PER_QUESTION} and ${MAX_OPTIONS_PER_QUESTION} options.`,
      });
      return;
    }

    const seen = new Set<string>();
    q.options.forEach((opt, oIdx) => {
      const trimmed = opt.text.trim();
      if (!trimmed) {
        issues.push({
          step: 2,
          fieldId: `${prefix}-opt-${oIdx}`,
          message: `Question ${qNum}, Option ${oIdx + 1}: text cannot be empty.`,
        });
      } else {
        const lower = trimmed.toLowerCase();
        if (seen.has(lower)) {
          issues.push({
            step: 2,
            fieldId: `${prefix}-opt-${oIdx}`,
            message: `Question ${qNum}: option texts must be unique (case-insensitive).`,
          });
        }
        seen.add(lower);
      }
    });

    const correctCount = q.options.filter((o) => o.isCorrect).length;
    if (q.type === "single_choice" && correctCount !== SINGLE_CORRECT_COUNT) {
      issues.push({
        step: 2,
        fieldId: `${prefix}-options`,
        message: `Question ${qNum} (single choice): select exactly ${SINGLE_CORRECT_COUNT} correct option.`,
      });
    }
    if (q.type === "multi_choice") {
      if (q.options.length < MULTI_MIN_OPTIONS) {
        issues.push({
          step: 2,
          fieldId: `${prefix}-options`,
          message: `Question ${qNum} (multi choice): requires at least ${MULTI_MIN_OPTIONS} options.`,
        });
      }
      if (correctCount < 1 || correctCount >= q.options.length) {
        issues.push({
          step: 2,
          fieldId: `${prefix}-options`,
          message: `Question ${qNum} (multi choice): select between 1 and ${Math.max(1, q.options.length - 1)} correct options.`,
        });
      }
    }
  });

  return issues;
}

function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

export function validateCodingQuestions(
  codingQuestions: BuilderCodingQuestionInput[],
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  codingQuestions.forEach((cq, idx) => {
    const num = idx + 1;
    const prefix = `coding-${idx}`;

    const title = cq.title.trim();
    if (!title) {
      issues.push({ step: 2, fieldId: `${prefix}-title`, message: `Coding Q${num}: title is required.` });
    } else if (title.length > MAX_CODING_TITLE_LENGTH) {
      issues.push({
        step: 2,
        fieldId: `${prefix}-title`,
        message: `Coding Q${num}: title cannot exceed ${MAX_CODING_TITLE_LENGTH} characters.`,
      });
    }

    const statement = cq.statement.trim();
    if (!statement) {
      issues.push({
        step: 2,
        fieldId: `${prefix}-statement`,
        message: `Coding Q${num}: problem statement is required.`,
      });
    } else if (statement.length > MAX_CODING_STATEMENT_LENGTH) {
      issues.push({
        step: 2,
        fieldId: `${prefix}-statement`,
        message: `Coding Q${num}: statement cannot exceed ${MAX_CODING_STATEMENT_LENGTH} characters.`,
      });
    }

    const inputFormat = cq.inputFormat.trim();
    if (!inputFormat) {
      issues.push({
        step: 2,
        fieldId: `${prefix}-input-format`,
        message: `Coding Q${num}: input format is required.`,
      });
    } else if (inputFormat.length > MAX_CODING_FORMAT_LENGTH) {
      issues.push({
        step: 2,
        fieldId: `${prefix}-input-format`,
        message: `Coding Q${num}: input format cannot exceed ${MAX_CODING_FORMAT_LENGTH} characters.`,
      });
    }

    const outputFormat = cq.outputFormat.trim();
    if (!outputFormat) {
      issues.push({
        step: 2,
        fieldId: `${prefix}-output-format`,
        message: `Coding Q${num}: output format is required.`,
      });
    } else if (outputFormat.length > MAX_CODING_FORMAT_LENGTH) {
      issues.push({
        step: 2,
        fieldId: `${prefix}-output-format`,
        message: `Coding Q${num}: output format cannot exceed ${MAX_CODING_FORMAT_LENGTH} characters.`,
      });
    }

    if (cq.constraints.trim().length > MAX_CODING_CONSTRAINTS_LENGTH) {
      issues.push({
        step: 2,
        fieldId: `${prefix}-constraints`,
        message: `Coding Q${num}: constraints cannot exceed ${MAX_CODING_CONSTRAINTS_LENGTH} characters.`,
      });
    }

    const tl = Number(cq.timeLimitMs.trim());
    if (!Number.isInteger(tl) || tl < TIME_LIMIT_MS_MIN || tl > TIME_LIMIT_MS_MAX) {
      issues.push({
        step: 2,
        fieldId: `${prefix}-time-limit`,
        message: `Coding Q${num}: time limit must be between ${TIME_LIMIT_MS_MIN} and ${TIME_LIMIT_MS_MAX} ms.`,
      });
    }

    const ml = Number(cq.memoryLimitMb.trim());
    if (!Number.isInteger(ml) || ml < MEMORY_LIMIT_MB_MIN || ml > MEMORY_LIMIT_MB_MAX) {
      issues.push({
        step: 2,
        fieldId: `${prefix}-memory-limit`,
        message: `Coding Q${num}: memory limit must be between ${MEMORY_LIMIT_MB_MIN} and ${MEMORY_LIMIT_MB_MAX} MB.`,
      });
    }

    for (const lang of ["python", "java", "cpp"] as const) {
      if (utf8ByteLength(cq.starterCode[lang] ?? "") > CODE_MAX_BYTES) {
        issues.push({
          step: 2,
          fieldId: `${prefix}-starter`,
          message: `Coding Q${num}: ${lang} starter code exceeds ${CODE_MAX_BYTES} bytes.`,
        });
      }
    }

    if (cq.referenceLanguage && !cq.referenceCode.trim()) {
      issues.push({
        step: 2,
        fieldId: `${prefix}-reference`,
        message: `Coding Q${num}: enter reference code or clear language selection.`,
      });
    } else if (utf8ByteLength(cq.referenceCode) > CODE_MAX_BYTES) {
      issues.push({
        step: 2,
        fieldId: `${prefix}-reference`,
        message: `Coding Q${num}: reference code exceeds ${CODE_MAX_BYTES} bytes.`,
      });
    }

    if (cq.tests.length === 0) {
      issues.push({
        step: 2,
        fieldId: `${prefix}-tests`,
        message: `Coding Q${num}: at least one test case is required.`,
      });
    } else if (cq.tests.length > MAX_TEST_CASES_PER_QUESTION) {
      issues.push({
        step: 2,
        fieldId: `${prefix}-tests`,
        message: `Coding Q${num}: cannot exceed ${MAX_TEST_CASES_PER_QUESTION} test cases.`,
      });
    }

    cq.tests.forEach((t, tIdx) => {
      if (utf8ByteLength(t.input) > TEST_IO_MAX_BYTES) {
        issues.push({
          step: 2,
          fieldId: `${prefix}-test-${tIdx}`,
          message: `Coding Q${num}, Test ${tIdx + 1}: input exceeds ${TEST_IO_MAX_BYTES} bytes.`,
        });
      }
      if (utf8ByteLength(t.expectedOutput) > TEST_IO_MAX_BYTES) {
        issues.push({
          step: 2,
          fieldId: `${prefix}-test-${tIdx}`,
          message: `Coding Q${num}, Test ${tIdx + 1}: expected output exceeds ${TEST_IO_MAX_BYTES} bytes.`,
        });
      }
      const w = Number(t.weight.trim());
      if (!Number.isInteger(w) || w <= 0) {
        issues.push({
          step: 2,
          fieldId: `${prefix}-test-${tIdx}-weight`,
          message: `Coding Q${num}, Test ${tIdx + 1}: weight must be a positive integer.`,
        });
      }
    });
  });

  return issues;
}

export function validateQuizBuilder(
  settings: BuilderSettingsInput,
  questions: BuilderQuestionInput[],
  codingQuestions: BuilderCodingQuestionInput[] = [],
): ValidationIssue[] {
  const issues = [
    ...validateSettings(settings),
    ...validateQuestions(questions, false),
    ...validateCodingQuestions(codingQuestions),
  ];

  if (
    settings.timed === true &&
    settings.timingMode === "per_section" &&
    (questions.length === 0 || codingQuestions.length === 0)
  ) {
    issues.push({
      step: 2,
      fieldId: "questions-list",
      message: "Per-section timing requires at least one MCQ and one coding question.",
    });
  }

  return issues;
}
