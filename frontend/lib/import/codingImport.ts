import { generateIdempotencyKey } from "../api";
import { CODE_MAX_BYTES, MEMORY_LIMIT_MB_DEFAULT, MEMORY_LIMIT_MB_MAX, MEMORY_LIMIT_MB_MIN, TEST_IO_MAX_BYTES, TIME_LIMIT_MS_DEFAULT, TIME_LIMIT_MS_MAX, TIME_LIMIT_MS_MIN } from "../coding/constants";
import {
  MAX_CODING_CONSTRAINTS_LENGTH,
  MAX_CODING_FORMAT_LENGTH,
  MAX_CODING_STATEMENT_LENGTH,
  MAX_CODING_TITLE_LENGTH,
  type BuilderCodingQuestionInput,
  type BuilderCodingTestInput,
} from "../quizValidation";
import {
  CODING_QUESTIONS_SHEET_NAME,
  CODING_QUESTION_KNOWN_COLUMNS,
  CODING_QUESTION_REQUIRED_COLUMNS,
  CODING_TEST_CASES_SHEET_NAME,
  CODING_TEST_KNOWN_COLUMNS,
  CODING_TEST_REQUIRED_COLUMNS,
  IMPORT_MAX_CODING_QUESTIONS,
  IMPORT_MAX_ERRORS_SHOWN,
  IMPORT_MAX_TESTCASE_ROWS,
} from "./constants";
import { columnIndexToLetter, normalizeQuestionHeader } from "./normalize";
import type {
  CodingImportData,
  ImportError,
  ImportResult,
  ImportWarning,
  ParsedRow,
} from "./types";

function utf8ByteLen(value: string): number {
  return new TextEncoder().encode(value).length;
}

function mapHeaders(
  headerRow: ParsedRow,
  sheet: string,
  requiredCols: readonly string[],
  knownCols: ReadonlySet<string>,
  errors: ImportError[],
  warnings: ImportWarning[],
): Map<string, number> | null {
  const colIndex = new Map<string, number>();

  headerRow.cells.forEach((rawCell, idx) => {
    const norm = normalizeQuestionHeader(rawCell);
    if (!norm) return;
    if (!knownCols.has(norm)) {
      warnings.push({
        sheet,
        row: headerRow.rowNumber,
        message: `Unrecognized column '${rawCell.trim()}' (${columnIndexToLetter(idx)}) ignored.`,
      });
      return;
    }
    if (colIndex.has(norm)) {
      errors.push({
        sheet,
        row: headerRow.rowNumber,
        column: norm,
        value: rawCell.trim(),
        message: `Duplicate column header '${norm}'.`,
      });
      return;
    }
    colIndex.set(norm, idx);
  });

  for (const req of requiredCols) {
    if (!colIndex.has(req)) {
      errors.push({
        sheet,
        row: headerRow.rowNumber,
        column: req,
        message: `Missing required column '${req}' in ${sheet}.`,
      });
    }
  }

  return errors.length > 0 ? null : colIndex;
}

export function parseCodingImport(params: {
  questionRows: readonly ParsedRow[];
  testRows: readonly ParsedRow[];
  mode: "workbook" | "csv";
  ignoredOtherSheets?: boolean;
}): ImportResult<CodingImportData> {
  const errors: ImportError[] = [];
  const warnings: ImportWarning[] = [];

  if (params.questionRows.length === 0) {
    errors.push({
      sheet: CODING_QUESTIONS_SHEET_NAME,
      row: 1,
      message: `${CODING_QUESTIONS_SHEET_NAME} is empty.`,
    });
  }
  if (params.testRows.length === 0) {
    errors.push({
      sheet: CODING_TEST_CASES_SHEET_NAME,
      row: 1,
      message: `${CODING_TEST_CASES_SHEET_NAME} is empty.`,
    });
  }
  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const qHeader = params.questionRows[0];
  const tHeader = params.testRows[0];

  const qHeaderErrors: ImportError[] = [];
  const qColIndex = mapHeaders(
    qHeader,
    CODING_QUESTIONS_SHEET_NAME,
    CODING_QUESTION_REQUIRED_COLUMNS,
    CODING_QUESTION_KNOWN_COLUMNS,
    qHeaderErrors,
    warnings,
  );
  errors.push(...qHeaderErrors);

  const tHeaderErrors: ImportError[] = [];
  const tColIndex = mapHeaders(
    tHeader,
    CODING_TEST_CASES_SHEET_NAME,
    CODING_TEST_REQUIRED_COLUMNS,
    CODING_TEST_KNOWN_COLUMNS,
    tHeaderErrors,
    warnings,
  );
  errors.push(...tHeaderErrors);

  if (!qColIndex || !tColIndex || errors.length > 0) {
    return { ok: false, errors: errors.slice(0, IMPORT_MAX_ERRORS_SHOWN) };
  }

  const qDataRows = params.questionRows.slice(1);
  const tDataRows = params.testRows.slice(1);

  if (qDataRows.length === 0) {
    errors.push({
      sheet: CODING_QUESTIONS_SHEET_NAME,
      row: qHeader.rowNumber,
      message: "At least one coding question row is required.",
    });
  }
  if (qDataRows.length > IMPORT_MAX_CODING_QUESTIONS) {
    errors.push({
      sheet: CODING_QUESTIONS_SHEET_NAME,
      row: qDataRows[IMPORT_MAX_CODING_QUESTIONS].rowNumber,
      message: `At most ${IMPORT_MAX_CODING_QUESTIONS} coding questions allowed per import.`,
    });
  }
  if (tDataRows.length === 0) {
    errors.push({
      sheet: CODING_TEST_CASES_SHEET_NAME,
      row: tHeader.rowNumber,
      message: "At least one test case row is required.",
    });
  }
  if (tDataRows.length > IMPORT_MAX_TESTCASE_ROWS) {
    errors.push({
      sheet: CODING_TEST_CASES_SHEET_NAME,
      row: tDataRows[IMPORT_MAX_TESTCASE_ROWS].rowNumber,
      message: `At most ${IMPORT_MAX_TESTCASE_ROWS} test case rows allowed per import.`,
    });
  }
  if (errors.length > 0) {
    return { ok: false, errors: errors.slice(0, IMPORT_MAX_ERRORS_SHOWN) };
  }

  interface ParsedQuestionHolder {
    ref: string;
    rowNumber: number;
    question: BuilderCodingQuestionInput;
  }

  const byRef = new Map<string, ParsedQuestionHolder>();
  const orderedHolders: ParsedQuestionHolder[] = [];

  const getCell = (row: ParsedRow, idxMap: Map<string, number>, col: string): string => {
    const idx = idxMap.get(col);
    return idx === undefined ? "" : (row.cells[idx] ?? "");
  };

  for (const row of qDataRows) {
    if (errors.length >= IMPORT_MAX_ERRORS_SHOWN) break;

    const rawRef = getCell(row, qColIndex, "ref");
    const ref = rawRef.trim();
    if (!ref) {
      errors.push({
        sheet: CODING_QUESTIONS_SHEET_NAME,
        row: row.rowNumber,
        column: "ref",
        message: "ref cannot be empty.",
      });
    } else if (byRef.has(ref)) {
      errors.push({
        sheet: CODING_QUESTIONS_SHEET_NAME,
        row: row.rowNumber,
        column: "ref",
        value: ref,
        message: `Duplicate ref '${ref}'.`,
      });
    }

    const title = getCell(row, qColIndex, "title").trim();
    if (!title) {
      errors.push({
        sheet: CODING_QUESTIONS_SHEET_NAME,
        row: row.rowNumber,
        column: "title",
        message: "title cannot be empty.",
      });
    } else if (title.length > MAX_CODING_TITLE_LENGTH) {
      errors.push({
        sheet: CODING_QUESTIONS_SHEET_NAME,
        row: row.rowNumber,
        column: "title",
        message: `title cannot exceed ${MAX_CODING_TITLE_LENGTH} characters.`,
      });
    }

    const statement = getCell(row, qColIndex, "statement").trim();
    if (!statement) {
      errors.push({
        sheet: CODING_QUESTIONS_SHEET_NAME,
        row: row.rowNumber,
        column: "statement",
        message: "statement cannot be empty.",
      });
    } else if (statement.length > MAX_CODING_STATEMENT_LENGTH) {
      errors.push({
        sheet: CODING_QUESTIONS_SHEET_NAME,
        row: row.rowNumber,
        column: "statement",
        message: `statement cannot exceed ${MAX_CODING_STATEMENT_LENGTH} characters.`,
      });
    }

    const inputFormat = getCell(row, qColIndex, "input_format").trim();
    if (!inputFormat) {
      errors.push({
        sheet: CODING_QUESTIONS_SHEET_NAME,
        row: row.rowNumber,
        column: "input_format",
        message: "input_format cannot be empty.",
      });
    } else if (inputFormat.length > MAX_CODING_FORMAT_LENGTH) {
      errors.push({
        sheet: CODING_QUESTIONS_SHEET_NAME,
        row: row.rowNumber,
        column: "input_format",
        message: `input_format cannot exceed ${MAX_CODING_FORMAT_LENGTH} characters.`,
      });
    }

    const outputFormat = getCell(row, qColIndex, "output_format").trim();
    if (!outputFormat) {
      errors.push({
        sheet: CODING_QUESTIONS_SHEET_NAME,
        row: row.rowNumber,
        column: "output_format",
        message: "output_format cannot be empty.",
      });
    } else if (outputFormat.length > MAX_CODING_FORMAT_LENGTH) {
      errors.push({
        sheet: CODING_QUESTIONS_SHEET_NAME,
        row: row.rowNumber,
        column: "output_format",
        message: `output_format cannot exceed ${MAX_CODING_FORMAT_LENGTH} characters.`,
      });
    }

    const constraints = getCell(row, qColIndex, "constraints").trim();
    if (constraints.length > MAX_CODING_CONSTRAINTS_LENGTH) {
      errors.push({
        sheet: CODING_QUESTIONS_SHEET_NAME,
        row: row.rowNumber,
        column: "constraints",
        message: `constraints cannot exceed ${MAX_CODING_CONSTRAINTS_LENGTH} characters.`,
      });
    }

    const rawTl = getCell(row, qColIndex, "time_limit_ms").trim();
    let timeLimitMs = TIME_LIMIT_MS_DEFAULT;
    if (rawTl) {
      const n = Number(rawTl);
      if (!Number.isInteger(n) || n < TIME_LIMIT_MS_MIN || n > TIME_LIMIT_MS_MAX) {
        errors.push({
          sheet: CODING_QUESTIONS_SHEET_NAME,
          row: row.rowNumber,
          column: "time_limit_ms",
          value: rawTl,
          message: `time_limit_ms must be an integer between ${TIME_LIMIT_MS_MIN} and ${TIME_LIMIT_MS_MAX}.`,
        });
      } else {
        timeLimitMs = n;
      }
    }

    const rawMl = getCell(row, qColIndex, "memory_limit_mb").trim();
    let memoryLimitMb = MEMORY_LIMIT_MB_DEFAULT;
    if (rawMl) {
      const n = Number(rawMl);
      if (!Number.isInteger(n) || n < MEMORY_LIMIT_MB_MIN || n > MEMORY_LIMIT_MB_MAX) {
        errors.push({
          sheet: CODING_QUESTIONS_SHEET_NAME,
          row: row.rowNumber,
          column: "memory_limit_mb",
          value: rawMl,
          message: `memory_limit_mb must be an integer between ${MEMORY_LIMIT_MB_MIN} and ${MEMORY_LIMIT_MB_MAX}.`,
        });
      } else {
        memoryLimitMb = n;
      }
    }

    const starterPython = getCell(row, qColIndex, "starter_python");
    const starterJava = getCell(row, qColIndex, "starter_java");
    const starterCpp = getCell(row, qColIndex, "starter_cpp");

    for (const [colName, codeVal] of [
      ["starter_python", starterPython],
      ["starter_java", starterJava],
      ["starter_cpp", starterCpp],
    ] as const) {
      if (utf8ByteLen(codeVal) > CODE_MAX_BYTES) {
        errors.push({
          sheet: CODING_QUESTIONS_SHEET_NAME,
          row: row.rowNumber,
          column: colName,
          message: `${colName} exceeds ${CODE_MAX_BYTES} bytes.`,
        });
      }
    }

    if (ref && !byRef.has(ref)) {
      const holder: ParsedQuestionHolder = {
        ref,
        rowNumber: row.rowNumber,
        question: {
          localId: generateIdempotencyKey(),
          title,
          statement,
          inputFormat,
          outputFormat,
          constraints,
          timeLimitMs: String(timeLimitMs),
          memoryLimitMb: String(memoryLimitMb),
          starterCode: {
            python: starterPython,
            java: starterJava,
            cpp: starterCpp,
          },
          referenceLanguage: "",
          referenceCode: "",
          tests: [],
        },
      };
      byRef.set(ref, holder);
      orderedHolders.push(holder);
    }
  }

  let totalTests = 0;
  let totalSampleTests = 0;
  let totalHiddenTests = 0;
  let totalPoints = 0;

  for (const row of tDataRows) {
    if (errors.length >= IMPORT_MAX_ERRORS_SHOWN) break;

    const ref = getCell(row, tColIndex, "ref").trim();
    const holder = ref ? byRef.get(ref) : undefined;
    if (!ref) {
      errors.push({
        sheet: CODING_TEST_CASES_SHEET_NAME,
        row: row.rowNumber,
        column: "ref",
        message: "ref cannot be empty.",
      });
    } else if (!holder) {
      errors.push({
        sheet: CODING_TEST_CASES_SHEET_NAME,
        row: row.rowNumber,
        column: "ref",
        value: ref,
        message: `Unknown question ref '${ref}' (must match a ref in ${CODING_QUESTIONS_SHEET_NAME}).`,
      });
    }

    const input = getCell(row, tColIndex, "input");
    const expectedOutput = getCell(row, tColIndex, "expected_output");

    if (utf8ByteLen(input) > TEST_IO_MAX_BYTES) {
      errors.push({
        sheet: CODING_TEST_CASES_SHEET_NAME,
        row: row.rowNumber,
        column: "input",
        message: `input exceeds ${TEST_IO_MAX_BYTES} bytes.`,
      });
    }
    if (utf8ByteLen(expectedOutput) > TEST_IO_MAX_BYTES) {
      errors.push({
        sheet: CODING_TEST_CASES_SHEET_NAME,
        row: row.rowNumber,
        column: "expected_output",
        message: `expected_output exceeds ${TEST_IO_MAX_BYTES} bytes.`,
      });
    }

    const visRaw = getCell(row, tColIndex, "visibility").trim().toLowerCase();
    let isSample = false;
    if (visRaw === "sample") {
      isSample = true;
    } else if (visRaw === "hidden") {
      isSample = false;
    } else {
      errors.push({
        sheet: CODING_TEST_CASES_SHEET_NAME,
        row: row.rowNumber,
        column: "visibility",
        value: getCell(row, tColIndex, "visibility").trim(),
        message: "visibility must be 'sample' or 'hidden'.",
      });
    }

    const weightRaw = getCell(row, tColIndex, "weight").trim();
    let weightNum = 1;
    if (weightRaw) {
      const w = Number(weightRaw);
      if (!Number.isInteger(w) || w <= 0) {
        errors.push({
          sheet: CODING_TEST_CASES_SHEET_NAME,
          row: row.rowNumber,
          column: "weight",
          value: weightRaw,
          message: "weight must be a positive integer.",
        });
      } else {
        weightNum = w;
      }
    }

    if (holder) {
      const testCase: BuilderCodingTestInput = {
        localId: generateIdempotencyKey(),
        input,
        expectedOutput,
        isSample,
        weight: String(weightNum),
      };
      holder.question.tests.push(testCase);
      totalTests += 1;
      if (isSample) totalSampleTests += 1;
      else totalHiddenTests += 1;
      totalPoints += weightNum;
    }
  }

  for (const holder of orderedHolders) {
    if (errors.length >= IMPORT_MAX_ERRORS_SHOWN) break;
    if (holder.question.tests.length === 0) {
      errors.push({
        sheet: CODING_QUESTIONS_SHEET_NAME,
        row: holder.rowNumber,
        column: "ref",
        value: holder.ref,
        message: `Question '${holder.ref}' has no matching test cases in ${CODING_TEST_CASES_SHEET_NAME}.`,
      });
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors: errors.slice(0, IMPORT_MAX_ERRORS_SHOWN) };
  }

  return {
    ok: true,
    data: {
      codingQuestions: orderedHolders.map((h) => h.question),
      totalTests,
      totalSampleTests,
      totalHiddenTests,
      totalPoints,
      mode: params.mode,
      ignoredOtherSheets: params.ignoredOtherSheets ?? false,
    },
    warnings,
  };
}
