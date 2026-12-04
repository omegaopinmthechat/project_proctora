import type { ImportError } from "./types";

const UTF8_BOM = "\uFEFF";

/**
 * Single authoritative template source (P7) so downloaded CSV & XLSX templates
 * stay aligned with the parser and round-trip with zero errors.
 */
export const TEMPLATE_DATA = {
  emails: [
    ["email"],
    ["student.one@vit.ac.in"],
    ["faculty.lead@stanford.edu"],
  ],
  domains: [
    ["domain"],
    ["vit.ac.in"],
    ["*.vit.ac.in"],
    ["stanford.edu"],
  ],
  questions: [
    [
      "type",
      "prompt",
      "option_a",
      "option_b",
      "option_c",
      "option_d",
      "correct",
      "points",
    ],
    [
      "single_choice",
      "Which protocol guarantees consensus in the Raft example?",
      "Raft leader replication",
      "Simple round-robin DNS",
      "Stateless UDP echo",
      "Client-only local storage",
      "A",
      "2",
    ],
    [
      "multi_choice",
      "Select two valid email domain examples supported by Proctora:",
      "example.edu",
      "*.vit.ac.in",
      "*.com",
      "*",
      "A,B",
      "3",
    ],
    [
      "",
      "If type is left blank with one answer, Proctora infers single_choice:",
      "False",
      "True",
      "Unknown",
      "Skip",
      "B",
      "",
    ],
  ],
  instructions: [
    ["Proctora Bulk Import Workbook Instructions"],
    [""],
    ["Sheets in this workbook:"],
    ["- Questions: required columns prompt, option_a, option_b, option_c, option_d, correct; optional type, points."],
    ["- AllowedEmails: single column named 'email'. Delete example rows before importing your list."],
    ["- AllowedDomains: single column named 'domain'. Wildcards like *.vit.ac.in match subdomains only."],
    [""],
    ["Notes:"],
    ["- Delete the sample rows above/within each sheet before uploading your production data."],
    ["- Files are parsed locally in your browser; nothing is uploaded until you save the quiz."],
  ],
} as const;

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? "");
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function rowsToBomCsv(rows: readonly (readonly unknown[])[]): string {
  const lines = rows.map((row) => row.map(escapeCsvCell).join(","));
  return `${UTF8_BOM}${lines.join("\r\n")}\r\n`;
}

export function generateEmailsCsv(): string {
  return rowsToBomCsv(TEMPLATE_DATA.emails);
}

export function generateDomainsCsv(): string {
  return rowsToBomCsv(TEMPLATE_DATA.domains);
}

export function generateQuestionsCsv(): string {
  return rowsToBomCsv(TEMPLATE_DATA.questions);
}

export async function generateImportWorkbookBytes(): Promise<Uint8Array> {
  const XLSX = await import("xlsx");
  const wb = XLSX.utils.book_new();

  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet(TEMPLATE_DATA.questions.map((r) => [...r])),
    "Questions",
  );
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet(TEMPLATE_DATA.emails.map((r) => [...r])),
    "AllowedEmails",
  );
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet(TEMPLATE_DATA.domains.map((r) => [...r])),
    "AllowedDomains",
  );
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet(TEMPLATE_DATA.instructions.map((r) => [...r])),
    "Instructions",
  );

  const out = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
  return new Uint8Array(out);
}

/** Build `import-errors.csv` with all errors (columns: sheet,row,column,value,message per P6). */
export function buildErrorReportCsv(errors: readonly ImportError[]): string {
  const header = ["sheet", "row", "column", "value", "message"];
  const body = errors.map((err) => [
    err.sheet ?? "",
    err.row,
    err.column ?? "",
    err.value ?? "",
    err.message,
  ]);
  return rowsToBomCsv([header, ...body]);
}
