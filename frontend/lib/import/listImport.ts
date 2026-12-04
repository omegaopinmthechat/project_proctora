import {
  isValidDomainEntry,
  isValidEmail,
  normalizeDomainEntry,
} from "../quizValidation";
import {
  DOMAIN_HEADER_WORDS,
  EMAIL_HEADER_WORDS,
  IMPORT_MAX_LIST_ENTRIES,
  IMPORT_MAX_LIST_ROWS,
} from "./constants";
import { columnIndexToLetter } from "./normalize";
import type {
  ImportError,
  ImportResult,
  ListImportData,
  RoutedSheet,
} from "./types";

function splitCellTokens(cellValue: string): string[] {
  return cellValue
    .split(/[\s,;]+/)
    .map((t) => t.trim())
    .filter(Boolean);
}

function isHeaderRow(
  tokens: string[],
  headerWords: ReadonlySet<string>,
): boolean {
  if (tokens.length === 0) return false;
  return tokens.every((tok) => headerWords.has(tok.toLowerCase()));
}

/**
 * Parse and validate allowed emails or allowed domains (§5, P2, P3).
 * Any invalid token rejects the whole file.
 */
export function parseListImport(
  routed: RoutedSheet,
  importType: "emails" | "domains",
  existingEntries: readonly string[],
): ImportResult<ListImportData> {
  const sheet = routed.sheetName;
  const headerWords =
    importType === "emails" ? EMAIL_HEADER_WORDS : DOMAIN_HEADER_WORDS;

  if (routed.rows.length === 0) {
    return {
      ok: false,
      errors: [{ sheet, row: 0, message: "No entries found to import." }],
    };
  }

  const firstRowTokens = routed.rows[0].cells.flatMap(splitCellTokens);
  const dataRows = isHeaderRow(firstRowTokens, headerWords)
    ? routed.rows.slice(1)
    : routed.rows;

  if (dataRows.length === 0) {
    return {
      ok: false,
      errors: [{ sheet, row: 0, message: "No entries found to import." }],
    };
  }

  if (dataRows.length > IMPORT_MAX_LIST_ROWS) {
    return {
      ok: false,
      errors: [
        {
          sheet,
          row: dataRows[IMPORT_MAX_LIST_ROWS].rowNumber,
          message: `Too many rows (${dataRows.length}). Maximum allowed is IMPORT_MAX_LIST_ROWS (${IMPORT_MAX_LIST_ROWS}).`,
        },
      ],
    };
  }

  const errors: ImportError[] = [];
  const normalizedTokens: string[] = [];

  for (const row of dataRows) {
    for (let colIdx = 0; colIdx < row.cells.length; colIdx++) {
      const cell = row.cells[colIdx];
      if (!cell) continue;
      const tokens = splitCellTokens(cell);
      for (const rawToken of tokens) {
        if (normalizedTokens.length >= IMPORT_MAX_LIST_ENTRIES) {
          errors.push({
            sheet,
            row: row.rowNumber,
            column: columnIndexToLetter(colIdx),
            value: rawToken,
            message: `Too many entries. Maximum allowed is IMPORT_MAX_LIST_ENTRIES (${IMPORT_MAX_LIST_ENTRIES}).`,
          });
          return { ok: false, errors };
        }

        if (importType === "emails") {
          const email = rawToken.toLowerCase();
          normalizedTokens.push(email);
          if (!isValidEmail(email)) {
            errors.push({
              sheet,
              row: row.rowNumber,
              column: columnIndexToLetter(colIdx),
              value: rawToken,
              message: `Invalid email address: "${rawToken}".`,
            });
          }
        } else {
          const domain = normalizeDomainEntry(rawToken);
          normalizedTokens.push(domain);
          if (!isValidDomainEntry(domain)) {
            errors.push({
              sheet,
              row: row.rowNumber,
              column: columnIndexToLetter(colIdx),
              value: rawToken,
              message: `Invalid domain or wildcard pattern: "${rawToken}".`,
            });
          }
        }
      }
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const existingSet = new Set(
    existingEntries.map((entry) =>
      importType === "emails"
        ? entry.trim().toLowerCase()
        : normalizeDomainEntry(entry),
    ),
  );

  const seenInFile = new Set<string>();
  const newEntries: string[] = [];
  let duplicatesInFile = 0;
  let alreadyInQuiz = 0;

  for (const token of normalizedTokens) {
    if (seenInFile.has(token)) {
      duplicatesInFile++;
      continue;
    }
    seenInFile.add(token);

    if (existingSet.has(token)) {
      alreadyInQuiz++;
      continue;
    }

    newEntries.push(token);
  }

  return {
    ok: true,
    data: {
      entriesInFile: normalizedTokens.length,
      duplicatesInFile,
      alreadyInQuiz,
      newEntries,
      totalAfterImport: existingSet.size + newEntries.length,
      mode: routed.mode,
      sheetName: routed.sheetName,
      ignoredOtherSheets: routed.ignoredOtherSheets,
    },
    warnings: [],
  };
}
