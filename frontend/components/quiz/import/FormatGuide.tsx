"use client";

import { useState } from "react";
import {
  TEMPLATE_DATA,
  type ImportType,
  generateCodingQuestionsCsv,
  generateCodingTestCasesCsv,
  generateDomainsCsv,
  generateEmailsCsv,
  generateImportWorkbookBytes,
  generateQuestionsCsv,
} from "../../../lib/import";
import { downloadBinaryFile, downloadTextFile } from "./downloadFile";

const GUIDE_META: Record<
  ImportType,
  {
    recommendedText: string;
    csvFilename: string;
    sheetName: string;
    rules: string[];
    exampleRows: readonly (readonly string[])[];
  }
> = {
  emails: {
    recommendedText:
      "One email per row in a single column, with a header named `email`. A comma-separated list in one cell also works.",
    csvFilename: "allowed-emails-template.csv",
    sheetName: "AllowedEmails",
    rules: [
      "Accepted files: .csv (UTF-8), .xlsx, .xls (up to 5 MB).",
      "CSV delimiters auto-detected: comma (,), semicolon (;), tab.",
      "Workbook mode reads sheet 'AllowedEmails'; single-sheet workbooks use the first sheet.",
      "Invalid email entries reject the entire file. Existing emails are kept and deduped.",
    ],
    exampleRows: TEMPLATE_DATA.emails,
  },
  domains: {
    recommendedText:
      "One domain per row in a single column, with a header named `domain`. Use `*.example.edu` to allow all subdomains.",
    csvFilename: "allowed-domains-template.csv",
    sheetName: "AllowedDomains",
    rules: [
      "Accepted files: .csv (UTF-8), .xlsx, .xls (up to 5 MB).",
      "Leading '@' is stripped automatically; everything is lowercased.",
      "Wildcards like *.vit.ac.in match subdomains (a.vit.ac.in) and do NOT match the base domain (vit.ac.in).",
      "Base domain must have at least 2 hostname labels (*.in and * are rejected). Invalid entries reject the whole file.",
    ],
    exampleRows: TEMPLATE_DATA.domains,
  },
  questions: {
    recommendedText:
      "One question per row. Columns: `type` (optional), `prompt`, `option_a`–`option_d`, `correct` (e.g. `B`, or `A,C` for multiple), `points` (optional, default 1). Delete the example rows.",
    csvFilename: "questions-template.csv",
    sheetName: "Questions",
    rules: [
      "Accepted files: .csv (UTF-8), .xlsx, .xls (up to 5 MB, max 500 question rows).",
      "CSV must be UTF-8 (in Excel: Save As → CSV UTF-8). Quote cells containing commas (e.g. \"A,C\").",
      "Workbook mode reads sheet 'Questions'; single-sheet workbooks use the first sheet.",
      "Imported questions are appended in file order after existing questions as unsaved items.",
    ],
    exampleRows: TEMPLATE_DATA.questions.slice(0, 3),
  },
  coding: {
    recommendedText:
      "Workbook needs sheets 'CodingQuestions' and 'CodingTestCases', linked by `ref`. CSV mode uploads both CSV files.",
    csvFilename: "coding-questions-template.csv",
    sheetName: "CodingQuestions + CodingTestCases",
    rules: [
      "Accepted: single .xlsx/.xls workbook or two UTF-8 .csv files (max 5 MB, 100 questions, 2000 test rows).",
      "CodingQuestions columns: ref, title, statement, input_format, output_format; optional constraints, time_limit_ms, memory_limit_mb, starter_python, starter_java, starter_cpp.",
      "CodingTestCases columns: ref, input, expected_output, visibility (sample | hidden), weight (positive int).",
      "Line breaks are preserved in text, starter code, input, and expected output. Excel cells hold up to 32,767 chars (use CSV for larger tests).",
    ],
    exampleRows: TEMPLATE_DATA.codingQuestions.map((r) => r.slice(0, 5)),
  },
};

export default function FormatGuide({ importType }: { importType: ImportType }) {
  const [expanded, setExpanded] = useState(false);
  const [downloadingXlsx, setDownloadingXlsx] = useState(false);
  const [downloadError, setDownloadError] = useState("");

  const meta = GUIDE_META[importType];

  const handleDownloadCsv = () => {
    setDownloadError("");
    if (importType === "coding") {
      downloadTextFile(generateCodingQuestionsCsv(), "coding-questions-template.csv");
      downloadTextFile(generateCodingTestCasesCsv(), "coding-test-cases-template.csv");
      return;
    }
    const csv =
      importType === "emails"
        ? generateEmailsCsv()
        : importType === "domains"
          ? generateDomainsCsv()
          : generateQuestionsCsv();
    downloadTextFile(csv, meta.csvFilename);
  };

  const handleDownloadXlsx = async () => {
    setDownloadError("");
    setDownloadingXlsx(true);
    try {
      const bytes = await generateImportWorkbookBytes();
      downloadBinaryFile(bytes, "proctora-import-template.xlsx");
    } catch {
      setDownloadError("Could not generate XLSX template.");
    } finally {
      setDownloadingXlsx(false);
    }
  };

  return (
    <div className="border-2 border-on-surface rounded-xl bg-surface-container">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((prev) => !prev)}
        className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left font-label-md text-label-md font-bold cursor-pointer"
      >
        <span className="inline-flex items-center gap-2">
          <span className="material-symbols-outlined text-[18px] text-secondary">
            menu_book
          </span>
          Format guide &amp; templates
        </span>
        <span className="material-symbols-outlined text-[18px]">
          {expanded ? "expand_less" : "expand_more"}
        </span>
      </button>

      {expanded && (
        <div className="px-4 pb-4 pt-1 border-t border-on-surface/20 space-y-3 font-body-sm text-body-sm">
          <p className="text-on-surface font-medium">{meta.recommendedText}</p>

          <ul className="list-disc pl-5 space-y-1 text-on-surface-variant">
            {meta.rules.map((rule) => (
              <li key={rule}>{rule}</li>
            ))}
          </ul>

          <div className="overflow-x-auto border border-on-surface/30 rounded-lg bg-surface-container-lowest">
            <table className="w-full text-left border-collapse font-mono text-xs">
              <thead>
                <tr className="bg-surface-container-high border-b border-on-surface/20">
                  {meta.exampleRows[0].map((col) => (
                    <th key={col} className="px-2.5 py-1.5 font-bold text-on-surface">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {meta.exampleRows.slice(1).map((row, rIdx) => (
                  <tr
                    key={rIdx}
                    className="border-b last:border-b-0 border-on-surface/10"
                  >
                    {row.map((cell, cIdx) => (
                      <td
                        key={cIdx}
                        className="px-2.5 py-1.5 text-on-surface-variant whitespace-nowrap max-w-[200px] truncate"
                      >
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {downloadError && (
            <p className="text-xs text-red-700 font-semibold">{downloadError}</p>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleDownloadCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface-container-lowest border border-on-surface font-label-sm font-bold hover:bg-primary-container transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-[15px]">download</span>
              {importType === "coding"
                ? "Download templates (2 CSVs)"
                : "Download template (CSV)"}
            </button>
            <button
              type="button"
              onClick={() => void handleDownloadXlsx()}
              disabled={downloadingXlsx}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface-container-lowest border border-on-surface font-label-sm font-bold hover:bg-primary-container transition-colors cursor-pointer disabled:opacity-60"
            >
              <span className="material-symbols-outlined text-[15px]">table_view</span>
              {downloadingXlsx
                ? "Generating XLSX..."
                : "Download template (XLSX)"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
