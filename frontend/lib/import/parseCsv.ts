import Papa from "papaparse";
import {
  isBlankRow,
  isBlankRowPreserveNewlines,
  trimTrailingEmptyCells,
  trimTrailingEmptyCellsPreserveNewlines,
} from "./normalize";
import type { ImportError, ParsedRow } from "./types";

/**
 * Decode UTF-8 buffer strictly, strip optional UTF-8 BOM, and parse via Papa Parse (§4.2, P8).
 */
export function parseCsvBuffer(
  buffer: ArrayBuffer,
  options?: { preserveNewlines?: boolean },
): { ok: true; rows: ParsedRow[] } | { ok: false; errors: ImportError[] } {
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    return {
      ok: false,
      errors: [
        {
          row: 0,
          message: "This file isn't UTF-8. In Excel choose Save As → CSV UTF-8.",
        },
      ],
    };
  }

  if (text.charCodeAt(0) === 0xfeff) {
    text = text.slice(1);
  }

  const parsed = Papa.parse<string[]>(text, {
    delimitersToGuess: [",", ";", "\t"],
    skipEmptyLines: "greedy",
    header: false,
  });

  if (parsed.errors.length > 0) {
    // Papa Parse reports a non-fatal UndetectableDelimiter warning for single-column CSVs — ignore it.
    const fatal = parsed.errors.filter(
      (err) => err.code !== "UndetectableDelimiter",
    );
    if (fatal.length > 0) {
      return {
        ok: false,
        errors: fatal.map((err) => ({
          row: typeof err.row === "number" ? err.row + 1 : 0,
          message: err.message,
        })),
      };
    }
  }

  const preserve = options?.preserveNewlines === true;
  const rows: ParsedRow[] = [];
  parsed.data.forEach((rawRow, idx) => {
    const rawCells = Array.isArray(rawRow) ? rawRow : [];
    const cells = preserve
      ? trimTrailingEmptyCellsPreserveNewlines(rawCells)
      : trimTrailingEmptyCells(rawCells);
    const blank = preserve ? isBlankRowPreserveNewlines(cells) : isBlankRow(cells);
    if (!blank) {
      rows.push({
        rowNumber: idx + 1,
        cells,
      });
    }
  });

  return { ok: true, rows };
}
