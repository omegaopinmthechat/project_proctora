import {
  WORKBOOK_KNOWN_SHEETS_LOWER,
  WORKBOOK_SHEET_NAMES,
} from "./constants";
import type { ReadWorkbookSuccess } from "./parseWorkbook";
import type { ImportError, ImportType, ParsedRow, RoutedSheet } from "./types";

/** Route CSV rows directly (P1). */
export function routeCsvRows(rows: ParsedRow[]): RoutedSheet {
  return {
    mode: "csv",
    rows,
    ignoredOtherSheets: false,
  };
}

/**
 * Route an Excel workbook to the target sheet per BULK_IMPORT_SPEC P1:
 * - Compare trimmed case-insensitive sheet names with Questions, AllowedEmails, AllowedDomains.
 * - If ANY match -> workbook mode: must find expected sheet or error cleanly.
 * - If NONE match -> single-sheet mode: use the first sheet.
 */
export function routeWorkbook(
  workbook: ReadWorkbookSuccess,
  importType: ImportType,
): { ok: true; routed: RoutedSheet } | { ok: false; errors: ImportError[] } {
  const { sheetNames, getSheetRows } = workbook;
  const expectedSheet = WORKBOOK_SHEET_NAMES[importType];
  const expectedLower = expectedSheet.toLowerCase();

  const hasAnyKnownSheet = sheetNames.some((name) =>
    WORKBOOK_KNOWN_SHEETS_LOWER.has(name.trim().toLowerCase()),
  );

  if (hasAnyKnownSheet) {
    const matched = sheetNames.find(
      (name) => name.trim().toLowerCase() === expectedLower,
    );
    if (!matched) {
      return {
        ok: false,
        errors: [
          {
            row: 0,
            message: `This workbook has sheets [${sheetNames.join(", ")}] but none named '${expectedSheet}'.`,
          },
        ],
      };
    }

    return {
      ok: true,
      routed: {
        mode: "workbook",
        sheetName: matched,
        rows: getSheetRows(matched),
        ignoredOtherSheets: sheetNames.length > 1,
      },
    };
  }

  const firstSheet = sheetNames[0];
  return {
    ok: true,
    routed: {
      mode: "single_sheet",
      sheetName: firstSheet,
      rows: getSheetRows(firstSheet),
      ignoredOtherSheets: sheetNames.length > 1,
    },
  };
}
