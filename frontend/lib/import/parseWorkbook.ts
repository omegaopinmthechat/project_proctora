import {
  isBlankRow,
  isBlankRowPreserveNewlines,
  trimTrailingEmptyCells,
  trimTrailingEmptyCellsPreserveNewlines,
} from "./normalize";
import type { ImportError, ParsedRow } from "./types";

export interface ReadWorkbookSuccess {
  ok: true;
  sheetNames: string[];
  getSheetRows: (sheetName: string) => ParsedRow[];
}

export type ReadWorkbookResult =
  | ReadWorkbookSuccess
  | { ok: false; errors: ImportError[] };

/**
 * Dynamically imports SheetJS CE (installed from cdn.sheetjs.com) only when reading
 * spreadsheets (§4.3–4.4) and preserves real 1-based spreadsheet row numbers.
 */
export async function readWorkbookBuffer(
  buffer: ArrayBuffer,
  options?: { preserveNewlines?: boolean },
): Promise<ReadWorkbookResult> {
  let XLSX: typeof import("xlsx");
  try {
    XLSX = await import("xlsx");
  } catch {
    return {
      ok: false,
      errors: [{ row: 0, message: "Couldn't read this workbook." }],
    };
  }

  let workbook: import("xlsx").WorkBook;
  try {
    workbook = XLSX.read(buffer, { type: "array" });
    if (!workbook || !Array.isArray(workbook.SheetNames) || workbook.SheetNames.length === 0) {
      return {
        ok: false,
        errors: [{ row: 0, message: "Couldn't read this workbook." }],
      };
    }
  } catch {
    return {
      ok: false,
      errors: [{ row: 0, message: "Couldn't read this workbook." }],
    };
  }

  const getSheetRows = (sheetName: string): ParsedRow[] => {
    const ws = workbook.Sheets[sheetName];
    if (!ws) return [];

    const startRowOffset = ws["!ref"]
      ? XLSX.utils.decode_range(ws["!ref"]).s.r
      : 0;

    const aoa = XLSX.utils.sheet_to_json<string[]>(ws, {
      header: 1,
      raw: false,
      defval: "",
    });

    const preserve = options?.preserveNewlines === true;
    const rows: ParsedRow[] = [];
    aoa.forEach((rawRow, idx) => {
      const rawCells = Array.isArray(rawRow) ? rawRow : [];
      const cells = preserve
        ? trimTrailingEmptyCellsPreserveNewlines(rawCells)
        : trimTrailingEmptyCells(rawCells);
      const blank = preserve ? isBlankRowPreserveNewlines(cells) : isBlankRow(cells);
      if (!blank) {
        rows.push({
          rowNumber: startRowOffset + idx + 1,
          cells,
        });
      }
    });
    return rows;
  };

  return {
    ok: true,
    sheetNames: workbook.SheetNames,
    getSheetRows,
  };
}
