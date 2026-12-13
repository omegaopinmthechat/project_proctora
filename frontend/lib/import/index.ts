import { parseCsvBuffer } from "./parseCsv";
import { readWorkbookBuffer } from "./parseWorkbook";
import { parseListImport } from "./listImport";
import { parseQuestionImport } from "./questionImport";
import { parseCodingImport } from "./codingImport";
import { readFileAsArrayBuffer, validateImportFile } from "./readFile";
import { routeCsvRows, routeWorkbook } from "./route";
import {
  CODING_QUESTIONS_SHEET_NAME,
  CODING_TEST_CASES_SHEET_NAME,
} from "./constants";
import type {
  CodingImportData,
  ImportResult,
  ListImportData,
  QuestionImportData,
  RoutedSheet,
} from "./types";
import type { BuilderQuestionInput } from "../quizValidation";

export * from "./constants";
export * from "./normalize";
export * from "./payloadSize";
export * from "./readFile";
export * from "./templates";
export * from "./types";
export { parseCsvBuffer } from "./parseCsv";
export { readWorkbookBuffer } from "./parseWorkbook";
export { parseListImport } from "./listImport";
export { parseQuestionImport } from "./questionImport";
export { parseCodingImport } from "./codingImport";
export { routeCsvRows, routeWorkbook } from "./route";

async function readAndRouteFile(
  file: File,
  importType: "emails" | "domains" | "questions",
): Promise<
  { ok: true; routed: RoutedSheet } | { ok: false; errors: import("./types").ImportError[] }
> {
  const fileCheck = validateImportFile({ name: file.name, size: file.size });
  if (!fileCheck.ok) {
    return { ok: false, errors: [fileCheck.error] };
  }

  const buffer = await readFileAsArrayBuffer(file);
  if (fileCheck.ext === ".csv") {
    const csvRes = parseCsvBuffer(buffer);
    if (!csvRes.ok) return { ok: false, errors: csvRes.errors };
    return { ok: true, routed: routeCsvRows(csvRes.rows) };
  }

  const wbRes = await readWorkbookBuffer(buffer);
  if (!wbRes.ok) return { ok: false, errors: wbRes.errors };
  return routeWorkbook(wbRes, importType);
}

export async function importListFile(
  file: File,
  importType: "emails" | "domains",
  existingEntries: readonly string[],
): Promise<ImportResult<ListImportData>> {
  const routed = await readAndRouteFile(file, importType);
  if (!routed.ok) return { ok: false, errors: routed.errors };
  return parseListImport(routed.routed, importType, existingEntries);
}

export async function importQuestionsFile(
  file: File,
  existingQuestions: readonly BuilderQuestionInput[],
): Promise<ImportResult<QuestionImportData>> {
  const routed = await readAndRouteFile(file, "questions");
  if (!routed.ok) return { ok: false, errors: routed.errors };
  return parseQuestionImport(routed.routed, existingQuestions);
}

export async function importCodingWorkbookFile(
  file: File,
): Promise<ImportResult<CodingImportData>> {
  const fileCheck = validateImportFile({ name: file.name, size: file.size });
  if (!fileCheck.ok) {
    return { ok: false, errors: [fileCheck.error] };
  }
  if (fileCheck.ext === ".csv") {
    return {
      ok: false,
      errors: [
        {
          row: 0,
          message:
            "For CSV import, select both CodingQuestions.csv and CodingTestCases.csv in Two-CSV mode.",
        },
      ],
    };
  }

  const buffer = await readFileAsArrayBuffer(file);
  const wbRes = await readWorkbookBuffer(buffer, { preserveNewlines: true });
  if (!wbRes.ok) return { ok: false, errors: wbRes.errors };

  const qSheet = wbRes.sheetNames.find(
    (name) => name.trim().toLowerCase() === CODING_QUESTIONS_SHEET_NAME.toLowerCase(),
  );
  const tSheet = wbRes.sheetNames.find(
    (name) => name.trim().toLowerCase() === CODING_TEST_CASES_SHEET_NAME.toLowerCase(),
  );

  if (!qSheet || !tSheet) {
    return {
      ok: false,
      errors: [
        {
          row: 0,
          message: `Workbook must contain both '${CODING_QUESTIONS_SHEET_NAME}' and '${CODING_TEST_CASES_SHEET_NAME}' sheets.`,
        },
      ],
    };
  }

  const extraSheets = wbRes.sheetNames.filter((s) => s !== qSheet && s !== tSheet);
  return parseCodingImport({
    questionRows: wbRes.getSheetRows(qSheet),
    testRows: wbRes.getSheetRows(tSheet),
    mode: "workbook",
    ignoredOtherSheets: extraSheets.length > 0,
  });
}

export async function importCodingCsvFiles(
  questionsFile: File,
  testCasesFile: File,
): Promise<ImportResult<CodingImportData>> {
  const qCheck = validateImportFile({ name: questionsFile.name, size: questionsFile.size });
  if (!qCheck.ok) {
    return {
      ok: false,
      errors: [{ ...qCheck.error, sheet: CODING_QUESTIONS_SHEET_NAME }],
    };
  }
  const tCheck = validateImportFile({ name: testCasesFile.name, size: testCasesFile.size });
  if (!tCheck.ok) {
    return {
      ok: false,
      errors: [{ ...tCheck.error, sheet: CODING_TEST_CASES_SHEET_NAME }],
    };
  }

  if (qCheck.ext !== ".csv" || tCheck.ext !== ".csv") {
    return {
      ok: false,
      errors: [
        {
          row: 0,
          message: "Both files in Two-CSV mode must be .csv files.",
        },
      ],
    };
  }

  const [qBuf, tBuf] = await Promise.all([
    readFileAsArrayBuffer(questionsFile),
    readFileAsArrayBuffer(testCasesFile),
  ]);
  const [qCsv, tCsv] = [
    parseCsvBuffer(qBuf, { preserveNewlines: true }),
    parseCsvBuffer(tBuf, { preserveNewlines: true }),
  ];

  if (!qCsv.ok) {
    return {
      ok: false,
      errors: qCsv.errors.map((e) => ({ ...e, sheet: CODING_QUESTIONS_SHEET_NAME })),
    };
  }
  if (!tCsv.ok) {
    return {
      ok: false,
      errors: tCsv.errors.map((e) => ({ ...e, sheet: CODING_TEST_CASES_SHEET_NAME })),
    };
  }

  return parseCodingImport({
    questionRows: qCsv.rows,
    testRows: tCsv.rows,
    mode: "csv",
    ignoredOtherSheets: false,
  });
}
