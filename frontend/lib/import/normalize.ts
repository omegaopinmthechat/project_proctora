/**
 * Text & cell normalization helpers (§4.5, I14, I23).
 * No React imports.
 */

export function collapseWhitespace(value: unknown): string {
  return String(value ?? "")
    .replace(/\s+/g, " ")
    .trim();
}

export function trimTrailingEmptyCells(row: unknown[]): string[] {
  const normalized = row.map((cell) => collapseWhitespace(cell));
  let end = normalized.length;
  while (end > 0 && normalized[end - 1] === "") {
    end--;
  }
  return normalized.slice(0, end);
}

export function isBlankRow(cells: readonly string[]): boolean {
  return cells.every((cell) => cell === "");
}

export function normalizeCellPreserveNewlines(value: unknown): string {
  return String(value ?? "").replace(/\r\n/g, "\n");
}

export function trimTrailingEmptyCellsPreserveNewlines(row: unknown[]): string[] {
  const normalized = row.map((cell) => normalizeCellPreserveNewlines(cell));
  let end = normalized.length;
  while (end > 0 && normalized[end - 1].trim() === "") {
    end--;
  }
  return normalized.slice(0, end);
}

export function isBlankRowPreserveNewlines(cells: readonly string[]): boolean {
  return cells.every((cell) => cell.trim() === "");
}

/** Convert 0-based column index to spreadsheet column letter (0 -> "A", 26 -> "AA"). */
export function columnIndexToLetter(index: number): string {
  let n = index + 1;
  let out = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

/** Normalize question CSV/sheet header cell: trim, lowercase, spaces/hyphens -> "_". */
export function normalizeQuestionHeader(raw: string): string {
  return collapseWhitespace(raw)
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
}
