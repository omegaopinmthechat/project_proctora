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
      "option_e",
      "option_f",
      "option_g",
      "option_h",
      "option_i",
      "option_j",
      "option_k",
      "option_l",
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
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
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
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "A,B",
      "3",
    ],
    [
      "",
      "If type is left blank with one answer on a 2-option row, Proctora infers single_choice:",
      "False",
      "True",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "B",
      "",
    ],
  ],
  instructions: [
    ["Proctora Bulk Import Workbook Instructions"],
    [""],
    ["Sheets in this workbook:"],
    ["- Questions: required columns prompt, option_a, option_b, correct; optional option_c..option_l, type, points (blanks allowed only after the last used option; correct uses letters A-L)."],
    ["- CodingQuestions: required columns ref, title, statement, input_format, output_format; optional constraints, time_limit_ms, memory_limit_mb, starter_python, starter_java, starter_cpp."],
    ["- CodingTestCases: required columns ref, input, expected_output, visibility (sample|hidden), weight."],
    ["- AllowedEmails: single column named 'email'. Delete example rows before importing your list."],
    ["- AllowedDomains: single column named 'domain'. Wildcards like *.vit.ac.in match subdomains only."],
    [""],
    ["Notes:"],
    ["- Delete the sample rows above/within each sheet before uploading your production data."],
    ["- Line breaks are preserved inside CodingQuestions and CodingTestCases text columns."],
    ["- Files are parsed locally in your browser; nothing is uploaded until you save the quiz."],
  ],
  codingQuestions: [
    [
      "ref",
      "title",
      "statement",
      "input_format",
      "output_format",
      "constraints",
      "time_limit_ms",
      "memory_limit_mb",
      "starter_python",
      "starter_java",
      "starter_cpp",
    ],
    [
      "add-two",
      "Add Two Numbers",
      "Read two integers from standard input.\nPrint their sum on a single line.",
      "Two space-separated integers a and b.",
      "A single integer equal to a + b.",
      "-10^9 <= a, b <= 10^9",
      "2000",
      "256",
      "a, b = map(int, input().split())\nprint(a + b)\n",
      "",
      "",
    ],
  ],
  codingTestCases: [
    ["ref", "input", "expected_output", "visibility", "weight"],
    ["add-two", "2 3\n", "5\n", "sample", "4"],
    ["add-two", "-10 25\n", "15\n", "hidden", "6"],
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

export function generateCodingQuestionsCsv(): string {
  return rowsToBomCsv(TEMPLATE_DATA.codingQuestions);
}

export function generateCodingTestCasesCsv(): string {
  return rowsToBomCsv(TEMPLATE_DATA.codingTestCases);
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
    XLSX.utils.aoa_to_sheet(TEMPLATE_DATA.codingQuestions.map((r) => [...r])),
    "CodingQuestions",
  );
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet(TEMPLATE_DATA.codingTestCases.map((r) => [...r])),
    "CodingTestCases",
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
