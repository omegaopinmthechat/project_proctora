import { generateIdempotencyKey } from "../api";
import type { QuestionType } from "../types";
import {
  type BuilderQuestionInput,
  MULTI_MIN_OPTIONS,
  OPTIONS_MIN,
  SINGLE_CORRECT_COUNT,
  validateQuestions,
} from "../quizValidation";
import {
  IMPORT_MAX_QUESTION_ROWS,
  QUESTION_KNOWN_COLUMNS,
  QUESTION_OPTION_COLUMNS,
  QUESTION_REQUIRED_COLUMNS,
} from "./constants";
import {
  collapseWhitespace,
  normalizeQuestionHeader,
} from "./normalize";
import type {
  ImportError,
  ImportResult,
  ImportWarning,
  QuestionImportData,
  RoutedSheet,
} from "./types";

const OPTION_LETTERS = [
  "A",
  "B",
  "C",
  "D",
  "E",
  "F",
  "G",
  "H",
  "I",
  "J",
  "K",
  "L",
] as const;
type OptionLetter = (typeof OPTION_LETTERS)[number];

function parseCorrectLetters(
  raw: string,
): { ok: true; indices: Set<number> } | { ok: false; message: string } {
  const collapsed = collapseWhitespace(raw).toUpperCase();
  if (!collapsed) {
    return { ok: false, message: "correct must select at least one option letter (A–L)." };
  }

  const parts = collapsed
    .split(/[\s,;|]+/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length === 0) {
    return { ok: false, message: "correct must select at least one option letter (A–L)." };
  }

  const indices = new Set<number>();
  for (const part of parts) {
    const idx = OPTION_LETTERS.indexOf(part as OptionLetter);
    if (idx === -1) {
      return {
        ok: false,
        message: `Invalid correct value "${part}". Use letters A–L separated by commas (e.g. A or A,C).`,
      };
    }
    if (indices.has(idx)) {
      return {
        ok: false,
        message: `Duplicate correct option letter "${part}".`,
      };
    }
    indices.add(idx);
  }

  return { ok: true, indices };
}

function mapFieldIdToColumn(fieldId: string): string {
  if (fieldId.endsWith("-prompt")) return "prompt";
  if (fieldId.endsWith("-points")) return "points";
  const optMatch = /-opt-(\d+)$/.exec(fieldId);
  if (optMatch) {
    const idx = Number(optMatch[1]);
    return QUESTION_OPTION_COLUMNS[idx] ?? "correct";
  }
  return "correct";
}

/**
 * Parse and validate questions from a CSV or routed worksheet (§6, P4, P5).
 * Any row error rejects the entire file; duplicate prompts warn without blocking.
 */
export function parseQuestionImport(
  routed: RoutedSheet,
  existingQuestions: readonly BuilderQuestionInput[],
): ImportResult<QuestionImportData> {
  const sheet = routed.sheetName;
  if (routed.rows.length === 0) {
    return {
      ok: false,
      errors: [{ sheet, row: 0, message: "No questions found in file." }],
    };
  }

  const headerRow = routed.rows[0];
  const colIndexByName = new Map<string, number>();
  const duplicateCols: string[] = [];
  const unknownCols: string[] = [];

  headerRow.cells.forEach((rawHeader, idx) => {
    const norm = normalizeQuestionHeader(rawHeader);
    if (!norm) return;
    if (colIndexByName.has(norm)) {
      if (!duplicateCols.includes(norm)) duplicateCols.push(norm);
      return;
    }
    colIndexByName.set(norm, idx);
    if (!QUESTION_KNOWN_COLUMNS.has(norm)) {
      unknownCols.push(collapseWhitespace(rawHeader));
    }
  });

  const missingCols = QUESTION_REQUIRED_COLUMNS.filter(
    (col) => !colIndexByName.has(col),
  );

  if (duplicateCols.length > 0 || missingCols.length > 0) {
    const parts: string[] = [];
    if (missingCols.length > 0) {
      parts.push(`Missing required column(s): ${missingCols.join(", ")}`);
    }
    if (duplicateCols.length > 0) {
      parts.push(`Duplicate column(s): ${duplicateCols.join(", ")}`);
    }
    return {
      ok: false,
      errors: [
        {
          sheet,
          row: headerRow.rowNumber,
          column: missingCols[0] ?? duplicateCols[0],
          message: parts.join(". "),
        },
      ],
    };
  }

  const warnings: ImportWarning[] = [];
  if (unknownCols.length > 0) {
    warnings.push({
      sheet,
      row: headerRow.rowNumber,
      message: `Ignored column(s): ${unknownCols.join(", ")}`,
    });
  }

  const dataRows = routed.rows.slice(1);
  if (dataRows.length === 0) {
    return {
      ok: false,
      errors: [{ sheet, row: headerRow.rowNumber, message: "No question rows found below header." }],
    };
  }

  if (dataRows.length > IMPORT_MAX_QUESTION_ROWS) {
    return {
      ok: false,
      errors: [
        {
          sheet,
          row: dataRows[IMPORT_MAX_QUESTION_ROWS].rowNumber,
          message: `Too many question rows (${dataRows.length}). Maximum allowed is IMPORT_MAX_QUESTION_ROWS (${IMPORT_MAX_QUESTION_ROWS}).`,
        },
      ],
    };
  }

  const getCell = (rowCells: readonly string[], colName: string): string => {
    const idx = colIndexByName.get(colName);
    if (idx === undefined || idx >= rowCells.length) return "";
    return collapseWhitespace(rowCells[idx]);
  };

  const existingPromptRows = new Map<string, number>();
  existingQuestions.forEach((q, idx) => {
    const norm = collapseWhitespace(q.prompt).toLowerCase();
    if (norm && !existingPromptRows.has(norm)) {
      existingPromptRows.set(norm, idx + 1);
    }
  });
  const seenFilePromptRow = new Map<string, number>();

  const errors: ImportError[] = [];
  const parsedQuestions: BuilderQuestionInput[] = [];
  let totalSingle = 0;
  let totalMulti = 0;
  let totalPoints = 0;

  for (const row of dataRows) {
    const prompt = getCell(row.cells, "prompt");
    const rawOptionValues = QUESTION_OPTION_COLUMNS.map((col) => getCell(row.cells, col));
    const rawCorrect = getCell(row.cells, "correct");
    const rawType = getCell(row.cells, "type").toLowerCase();
    const rawPoints = getCell(row.cells, "points");

    let rowHasError = false;

    // 0. Variable options (2–12): blanks only allowed after the last used option (no gaps).
    let lastNonEmptyIdx = -1;
    for (let i = rawOptionValues.length - 1; i >= 0; i--) {
      if (rawOptionValues[i] !== "") {
        lastNonEmptyIdx = i;
        break;
      }
    }
    const usedOptionCount = Math.max(OPTIONS_MIN, lastNonEmptyIdx + 1);
    const optTexts = rawOptionValues.slice(0, usedOptionCount);
    for (let i = 0; i < usedOptionCount; i++) {
      if (optTexts[i] === "") {
        errors.push({
          sheet,
          row: row.rowNumber,
          column: QUESTION_OPTION_COLUMNS[i],
          message: `${QUESTION_OPTION_COLUMNS[i]} cannot be blank (blanks are only allowed after the last used option).`,
        });
        rowHasError = true;
      }
    }

    // 1. Points validation (§6.1)
    let pointsStr = "1";
    if (rawPoints !== "") {
      if (!/^\d+$/.test(rawPoints) || Number(rawPoints) <= 0) {
        errors.push({
          sheet,
          row: row.rowNumber,
          column: "points",
          value: rawPoints,
          message: "points must be a positive integer.",
        });
        rowHasError = true;
      } else {
        pointsStr = String(Number(rawPoints));
      }
    }

    // 2. Correct letters parsing (P4 / A–L)
    const correctResult = parseCorrectLetters(rawCorrect);
    let correctIndices = new Set<number>();
    if (!correctResult.ok) {
      errors.push({
        sheet,
        row: row.rowNumber,
        column: "correct",
        value: rawCorrect,
        message: correctResult.message,
      });
      rowHasError = true;
    } else {
      correctIndices = correctResult.indices;
      for (const idx of correctIndices) {
        if (idx >= usedOptionCount) {
          errors.push({
            sheet,
            row: row.rowNumber,
            column: "correct",
            value: rawCorrect,
            message: `Correct letter '${OPTION_LETTERS[idx]}' exceeds the ${usedOptionCount} option(s) present on this row.`,
          });
          rowHasError = true;
        }
      }
    }

    // 3. Question type inference & consistency (§4.5: multi needs >= 3 options and 1..N-1 correct)
    let questionType: QuestionType = "single_choice";
    if (!rawType) {
      if (correctResult.ok && !rowHasError) {
        if (correctIndices.size === SINGLE_CORRECT_COUNT) {
          questionType = "single_choice";
        } else if (
          usedOptionCount >= MULTI_MIN_OPTIONS &&
          correctIndices.size >= 2 &&
          correctIndices.size < usedOptionCount
        ) {
          questionType = "multi_choice";
        } else {
          errors.push({
            sheet,
            row: row.rowNumber,
            column: "correct",
            value: rawCorrect,
            message: `Multi-choice requires at least ${MULTI_MIN_OPTIONS} options and 1 to ${Math.max(1, usedOptionCount - 1)} correct answers.`,
          });
          rowHasError = true;
        }
      }
    } else if (rawType === "single_choice" || rawType === "multi_choice") {
      questionType = rawType;
      if (correctResult.ok) {
        if (
          questionType === "single_choice" &&
          correctIndices.size !== SINGLE_CORRECT_COUNT
        ) {
          errors.push({
            sheet,
            row: row.rowNumber,
            column: "correct",
            value: rawCorrect,
            message: `single_choice requires exactly ${SINGLE_CORRECT_COUNT} correct option.`,
          });
          rowHasError = true;
        } else if (questionType === "multi_choice") {
          if (usedOptionCount < MULTI_MIN_OPTIONS) {
            errors.push({
              sheet,
              row: row.rowNumber,
              column: "type",
              value: rawType,
              message: `multi_choice requires at least ${MULTI_MIN_OPTIONS} options.`,
            });
            rowHasError = true;
          } else if (correctIndices.size < 1 || correctIndices.size >= usedOptionCount) {
            errors.push({
              sheet,
              row: row.rowNumber,
              column: "correct",
              value: rawCorrect,
              message: `multi_choice requires 1 to ${Math.max(1, usedOptionCount - 1)} correct options.`,
            });
            rowHasError = true;
          }
        }
      }
    } else {
      errors.push({
        sheet,
        row: row.rowNumber,
        column: "type",
        value: rawType,
        message: "type must be blank, 'single_choice', or 'multi_choice'.",
      });
      rowHasError = true;
    }

    // 4. Build candidate and run existing builder question validator (§6.2 rule 4)
    const candidate: BuilderQuestionInput = {
      localId: generateIdempotencyKey(),
      type: questionType,
      prompt,
      points: pointsStr,
      options: optTexts.map((text, i) => ({
        text,
        isCorrect: correctIndices.has(i),
      })),
    };

    const issues = validateQuestions([candidate], false);
    for (const issue of issues) {
      const col = mapFieldIdToColumn(issue.fieldId);
      // Avoid duplicate errors when points/correct already failed above
      if (rowHasError && (col === "points" || col === "correct")) continue;
      errors.push({
        sheet,
        row: row.rowNumber,
        column: col,
        value: col === "prompt" ? prompt : undefined,
        message: issue.message.replace(/^Question 1[:,]?\s*/i, ""),
      });
      rowHasError = true;
    }

    if (!rowHasError) {
      // 5. Duplicate prompts warning (I22 — non-blocking)
      const normPrompt = prompt.toLowerCase();
      const existingQNum = existingPromptRows.get(normPrompt);
      if (existingQNum !== undefined) {
        warnings.push({
          sheet,
          row: row.rowNumber,
          message: `Duplicate prompt already exists in quiz (Question ${existingQNum}).`,
        });
      }
      const prevFileRow = seenFilePromptRow.get(normPrompt);
      if (prevFileRow !== undefined) {
        warnings.push({
          sheet,
          row: row.rowNumber,
          message: `Duplicate prompt also appears in row ${prevFileRow}.`,
        });
      } else {
        seenFilePromptRow.set(normPrompt, row.rowNumber);
      }

      if (candidate.type === "single_choice") totalSingle++;
      else totalMulti++;
      totalPoints += Number(candidate.points);
      parsedQuestions.push(candidate);
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    data: {
      questions: parsedQuestions,
      totalSingle,
      totalMulti,
      totalPoints,
      mode: routed.mode,
      sheetName: routed.sheetName,
      ignoredOtherSheets: routed.ignoredOtherSheets,
    },
    warnings,
  };
}
