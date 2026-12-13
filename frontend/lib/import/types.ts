import type {
  BuilderCodingQuestionInput,
  BuilderQuestionInput,
} from "../quizValidation";

export type ImportType = "emails" | "domains" | "questions" | "coding";

export type SupportedExtension = ".csv" | ".xlsx" | ".xls";

export interface ImportError {
  sheet?: string;
  row: number;
  column?: string;
  value?: string;
  message: string;
}

export interface ImportWarning {
  sheet?: string;
  row?: number;
  message: string;
}

export type ImportResult<T> =
  | { ok: true; data: T; warnings: ImportWarning[] }
  | { ok: false; errors: ImportError[] };

export interface ParsedRow {
  /** 1-based spreadsheet row or 1-based CSV record number. */
  rowNumber: number;
  cells: string[];
}

export type RoutingMode = "csv" | "workbook" | "single_sheet";

export interface RoutedSheet {
  mode: RoutingMode;
  sheetName?: string;
  rows: ParsedRow[];
  /** Human-readable note for single-sheet workbooks with extra ignored sheets. */
  ignoredOtherSheets: boolean;
}

export interface ListImportData {
  entriesInFile: number;
  duplicatesInFile: number;
  alreadyInQuiz: number;
  newEntries: string[];
  totalAfterImport: number;
  mode: RoutingMode;
  sheetName?: string;
  ignoredOtherSheets: boolean;
}

export interface QuestionImportData {
  questions: BuilderQuestionInput[];
  totalSingle: number;
  totalMulti: number;
  totalPoints: number;
  mode: RoutingMode;
  sheetName?: string;
  ignoredOtherSheets: boolean;
}

export interface CodingImportData {
  codingQuestions: BuilderCodingQuestionInput[];
  totalTests: number;
  totalSampleTests: number;
  totalHiddenTests: number;
  totalPoints: number;
  mode: "workbook" | "csv";
  ignoredOtherSheets: boolean;
}
