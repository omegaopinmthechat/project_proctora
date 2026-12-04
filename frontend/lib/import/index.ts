import { parseCsvBuffer } from "./parseCsv";
import { readWorkbookBuffer } from "./parseWorkbook";
import { parseListImport } from "./listImport";
import { parseQuestionImport } from "./questionImport";
import { readFileAsArrayBuffer, validateImportFile } from "./readFile";
import { routeCsvRows, routeWorkbook } from "./route";
import type {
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
