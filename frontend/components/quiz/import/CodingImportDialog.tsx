"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  type CodingImportData,
  type ImportError,
  type ImportWarning,
  importCodingCsvFiles,
  importCodingWorkbookFile,
} from "../../../lib/import";
import type { BuilderCodingQuestionInput } from "../../../lib/quizValidation";
import FormatGuide from "./FormatGuide";
import ImportErrorView from "./ImportErrorView";

type CodingUploadMode = "workbook" | "csv";

export default function CodingImportDialog({
  open,
  validatePayloadSize,
  onClose,
  onConfirm,
}: {
  open: boolean;
  validatePayloadSize: (imported: readonly BuilderCodingQuestionInput[]) => string | null;
  onClose: () => void;
  onConfirm: (codingQuestions: BuilderCodingQuestionInput[]) => void;
}) {
  if (!open) return null;
  return (
    <CodingImportDialogInner
      validatePayloadSize={validatePayloadSize}
      onClose={onClose}
      onConfirm={onConfirm}
    />
  );
}

function CodingImportDialogInner({
  validatePayloadSize,
  onClose,
  onConfirm,
}: {
  validatePayloadSize: (imported: readonly BuilderCodingQuestionInput[]) => string | null;
  onClose: () => void;
  onConfirm: (codingQuestions: BuilderCodingQuestionInput[]) => void;
}) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const workbookInputRef = useRef<HTMLInputElement>(null);

  const [uploadMode, setUploadMode] = useState<CodingUploadMode>("workbook");
  const [workbookFile, setWorkbookFile] = useState<File | null>(null);
  const [questionsCsvFile, setQuestionsCsvFile] = useState<File | null>(null);
  const [testsCsvFile, setTestsCsvFile] = useState<File | null>(null);

  const [parsing, setParsing] = useState(false);
  const [parsedData, setParsedData] = useState<CodingImportData | null>(null);
  const [warnings, setWarnings] = useState<ImportWarning[]>([]);
  const [errors, setErrors] = useState<ImportError[]>([]);
  const [confirmError, setConfirmError] = useState("");

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      prev?.focus();
    };
  }, [onClose]);

  const resetParseState = () => {
    setParsedData(null);
    setWarnings([]);
    setErrors([]);
    setConfirmError("");
  };

  const runWorkbookParse = async (file: File) => {
    setWorkbookFile(file);
    resetParseState();
    setParsing(true);
    try {
      const res = await importCodingWorkbookFile(file);
      if (res.ok) {
        setParsedData(res.data);
        setWarnings(res.warnings);
      } else {
        setErrors(res.errors);
      }
    } finally {
      setParsing(false);
    }
  };

  const runCsvPairParse = async (qFile: File | null, tFile: File | null) => {
    setQuestionsCsvFile(qFile);
    setTestsCsvFile(tFile);
    resetParseState();
    if (!qFile || !tFile) return;

    setParsing(true);
    try {
      const res = await importCodingCsvFiles(qFile, tFile);
      if (res.ok) {
        setParsedData(res.data);
        setWarnings(res.warnings);
      } else {
        setErrors(res.errors);
      }
    } finally {
      setParsing(false);
    }
  };

  const canConfirm = Boolean(parsedData && errors.length === 0 && !parsing);

  const handleConfirm = () => {
    if (!parsedData) return;
    const msg = validatePayloadSize(parsedData.codingQuestions);
    if (msg) {
      setConfirmError(msg);
      return;
    }
    onConfirm(parsedData.codingQuestions);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-on-surface/50 backdrop-blur-sm"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl shadow-[8px_8px_0px_#1c1a24] max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden"
      >
        <div className="px-6 py-4 border-b-2 border-on-surface bg-surface-container flex items-start justify-between gap-4">
          <div>
            <h2 id={titleId} className="font-headline-sm text-headline-sm text-on-surface">
              Import Coding Questions
            </h2>
            <p className="font-body-sm text-on-surface-variant mt-0.5">
              Upload one Excel workbook (CodingQuestions + CodingTestCases sheets) or two CSV files. Line breaks are preserved.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close import dialog"
            className="p-1.5 rounded-full hover:bg-surface-container-highest text-on-surface cursor-pointer"
          >
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        <div className="p-6 space-y-4 overflow-y-auto flex-1">
          <FormatGuide importType="coding" />

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setUploadMode("workbook");
                resetParseState();
              }}
              className={`px-3.5 py-1.5 rounded-full border-2 border-on-surface font-label-sm font-bold cursor-pointer ${
                uploadMode === "workbook"
                  ? "bg-primary-container text-on-surface"
                  : "bg-surface-container-lowest text-on-surface-variant"
              }`}
            >
              Excel Workbook (.xlsx / .xls)
            </button>
            <button
              type="button"
              onClick={() => {
                setUploadMode("csv");
                resetParseState();
              }}
              className={`px-3.5 py-1.5 rounded-full border-2 border-on-surface font-label-sm font-bold cursor-pointer ${
                uploadMode === "csv"
                  ? "bg-primary-container text-on-surface"
                  : "bg-surface-container-lowest text-on-surface-variant"
              }`}
            >
              Two CSV Files
            </button>
          </div>

          {uploadMode === "workbook" ? (
            <div className="p-4 rounded-xl border-2 border-dashed border-on-surface bg-surface-container flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-label-md font-bold text-on-surface">
                  {workbookFile ? workbookFile.name : "Select workbook containing CodingQuestions & CodingTestCases"}
                </p>
                <p className="font-body-sm text-xs text-on-surface-variant">
                  Excel cells hold up to 32,767 characters. Use Two-CSV mode for larger tests.
                </p>
              </div>
              <div>
                <input
                  ref={workbookInputRef}
                  type="file"
                  accept=".xlsx,.xls"
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void runWorkbookParse(f);
                  }}
                />
                <button
                  type="button"
                  disabled={parsing}
                  onClick={() => {
                    if (workbookInputRef.current) workbookInputRef.current.value = "";
                    workbookInputRef.current?.click();
                  }}
                  className="px-4 py-2 rounded-full bg-surface-container-lowest border-2 border-on-surface font-label-md font-bold shadow-[2px_2px_0px_#1c1a24] cursor-pointer"
                >
                  {workbookFile ? "Choose another workbook" : "Choose workbook"}
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-xl border-2 border-dashed border-on-surface bg-surface-container">
              <div>
                <label className="block font-label-sm font-bold mb-1">
                  1. CodingQuestions (.csv)
                </label>
                <input
                  type="file"
                  accept=".csv"
                  onChange={(e) =>
                    void runCsvPairParse(e.target.files?.[0] ?? null, testsCsvFile)
                  }
                  className="block w-full text-xs file:mr-2 file:py-1.5 file:px-3 file:rounded-full file:border file:border-on-surface file:bg-surface-container-lowest file:font-semibold"
                />
                {questionsCsvFile && (
                  <p className="text-xs text-on-surface-variant mt-1 truncate">
                    {questionsCsvFile.name}
                  </p>
                )}
              </div>
              <div>
                <label className="block font-label-sm font-bold mb-1">
                  2. CodingTestCases (.csv)
                </label>
                <input
                  type="file"
                  accept=".csv"
                  onChange={(e) =>
                    void runCsvPairParse(questionsCsvFile, e.target.files?.[0] ?? null)
                  }
                  className="block w-full text-xs file:mr-2 file:py-1.5 file:px-3 file:rounded-full file:border file:border-on-surface file:bg-surface-container-lowest file:font-semibold"
                />
                {testsCsvFile && (
                  <p className="text-xs text-on-surface-variant mt-1 truncate">
                    {testsCsvFile.name}
                  </p>
                )}
              </div>
            </div>
          )}

          {parsing && (
            <div className="p-5 text-center rounded-xl bg-surface-container border border-on-surface/30 font-label-md">
              Parsing coding import…
            </div>
          )}

          {!parsing && errors.length > 0 && (
            <ImportErrorView
              errors={errors}
              onChooseAnotherFile={() => {
                resetParseState();
              }}
            />
          )}

          {!parsing && parsedData && errors.length === 0 && (
            <div className="space-y-4">
              {warnings.length > 0 && (
                <div className="p-3 rounded-xl bg-primary-fixed border-2 border-on-surface text-xs space-y-1">
                  <p className="font-bold">Warnings ({warnings.length})</p>
                  <ul className="list-disc pl-5">
                    {warnings.map((w, idx) => (
                      <li key={idx}>
                        {w.sheet ? `[${w.sheet}] ` : ""}
                        {w.row ? `Row ${w.row}: ` : ""}
                        {w.message}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {[
                  { label: "Questions", value: parsedData.codingQuestions.length },
                  { label: "Sample tests", value: parsedData.totalSampleTests },
                  { label: "Hidden tests", value: parsedData.totalHiddenTests },
                  { label: "Total points", value: parsedData.totalPoints },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="p-3 rounded-xl bg-surface-container border border-on-surface/30"
                  >
                    <p className="font-body-sm text-[11px] text-on-surface-variant">
                      {stat.label}
                    </p>
                    <p className="font-headline-sm text-xl font-bold text-on-surface">
                      {stat.value}
                    </p>
                  </div>
                ))}
              </div>

              <div className="max-h-64 overflow-auto border-2 border-on-surface rounded-xl bg-surface-container-lowest">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 bg-surface-container-high border-b-2 border-on-surface">
                    <tr>
                      <th className="px-2.5 py-2 font-bold">#</th>
                      <th className="px-2.5 py-2 font-bold">Title</th>
                      <th className="px-2.5 py-2 font-bold">Limits</th>
                      <th className="px-2.5 py-2 font-bold">Tests</th>
                      <th className="px-2.5 py-2 font-bold">Pts</th>
                    </tr>
                  </thead>
                  <tbody>
                    {parsedData.codingQuestions.map((cq, idx) => {
                      const pts = cq.tests.reduce((s, t) => s + Number(t.weight), 0);
                      const samples = cq.tests.filter((t) => t.isSample).length;
                      return (
                        <tr key={cq.localId} className="border-t border-on-surface/20">
                          <td className="px-2.5 py-2">{idx + 1}</td>
                          <td className="px-2.5 py-2 font-semibold">{cq.title}</td>
                          <td className="px-2.5 py-2">
                            {cq.timeLimitMs} ms · {cq.memoryLimitMb} MB
                          </td>
                          <td className="px-2.5 py-2">
                            {cq.tests.length} ({samples} sample)
                          </td>
                          <td className="px-2.5 py-2 font-bold">{pts}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {confirmError && (
                <div
                  role="alert"
                  className="bg-red-100 border-2 border-on-surface rounded-xl p-3 font-label-sm text-on-surface font-bold"
                >
                  {confirmError}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t-2 border-on-surface bg-surface-container flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-full bg-surface-container-lowest border-2 border-on-surface font-label-md cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!canConfirm}
            onClick={handleConfirm}
            className="px-5 py-2 rounded-full bg-[#5003C0] text-white border-2 border-on-surface shadow-[3px_3px_0px_#1c1a24] font-label-md font-bold cursor-pointer disabled:opacity-50"
          >
            Append coding questions
          </button>
        </div>
      </div>
    </div>
  );
}
