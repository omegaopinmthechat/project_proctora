import type { Difficulty, QuestionType, ResultDisplay } from "./types";

export const DURATION_MIN_SECONDS = 60;
export const DURATION_MAX_SECONDS = 28800; // 8 hours (480 min)
export const OPTIONS_PER_QUESTION = 4;
export const SINGLE_CORRECT_COUNT = 1;
export const MULTI_MIN_CORRECT = 1;
export const MULTI_MAX_CORRECT = 3;
export const MAX_VIOLATIONS_MIN = 1;
export const MAX_VIOLATIONS_MAX = 10;
export const DEFAULT_MAX_VIOLATIONS = 3;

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

export interface BuilderSettingsInput {
  title: string;
  description: string;
  topic: string;
  subtopicsText: string;
  difficulty: "" | Difficulty;
  timed: boolean | null; // D35: must start null on /new (neither preselected)
  durationMinutes: string; // D35: empty "" by default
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
}

export interface ValidationIssue {
  step: 1 | 2;
  fieldId: string;
  message: string;
}

const HOSTNAME_RE =
  /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

  const domains = parseCsvList(settings.allowedEmailDomainsText).map((d) =>
    d.toLowerCase().replace(/^@/, ""),
  );
  for (const d of domains) {
    if (!HOSTNAME_RE.test(d)) {
      issues.push({
        step: 1,
        fieldId: "quiz-domains",
        message: `Invalid allowed email domain: "${d}".`,
      });
    }
  }

  const emails = parseCsvList(settings.allowedEmailsText).map((e) => e.toLowerCase());
  for (const em of emails) {
    if (!EMAIL_RE.test(em)) {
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

    if (q.options.length !== OPTIONS_PER_QUESTION) {
      issues.push({
        step: 2,
        fieldId: `${prefix}-options`,
        message: `Question ${qNum}: must have exactly ${OPTIONS_PER_QUESTION} options.`,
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
    if (
      q.type === "multi_choice" &&
      (correctCount < MULTI_MIN_CORRECT || correctCount > MULTI_MAX_CORRECT)
    ) {
      issues.push({
        step: 2,
        fieldId: `${prefix}-options`,
        message: `Question ${qNum} (multi choice): select ${MULTI_MIN_CORRECT} to ${MULTI_MAX_CORRECT} correct options.`,
      });
    }
  });

  return issues;
}

export function validateQuizBuilder(
  settings: BuilderSettingsInput,
  questions: BuilderQuestionInput[],
): ValidationIssue[] {
  return [...validateSettings(settings), ...validateQuestions(questions, false)];
}
