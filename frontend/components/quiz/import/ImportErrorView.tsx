"use client";

import {
  IMPORT_MAX_ERRORS_SHOWN,
  type ImportError,
  buildErrorReportCsv,
} from "../../../lib/import";
import { downloadTextFile } from "./downloadFile";

export default function ImportErrorView({
  errors,
  onChooseAnotherFile,
}: {
  errors: readonly ImportError[];
  onChooseAnotherFile: () => void;
}) {
  const shownErrors = errors.slice(0, IMPORT_MAX_ERRORS_SHOWN);
  const hasMore = errors.length > IMPORT_MAX_ERRORS_SHOWN;

  const handleDownloadErrors = () => {
    const csv = buildErrorReportCsv(errors);
    downloadTextFile(csv, "import-errors.csv");
  };

  return (
    <div className="space-y-3" role="alert">
      <div className="bg-red-100 border-2 border-on-surface rounded-xl p-4 space-y-1">
        <p className="font-label-md text-label-md text-on-surface font-bold">
          {errors.length} problem{errors.length === 1 ? "" : "s"} found. Nothing
          was imported.
        </p>
        {hasMore && (
          <p className="font-body-sm text-body-sm text-on-surface-variant">
            Showing the first {IMPORT_MAX_ERRORS_SHOWN} of {errors.length} errors.
            Download the CSV report to inspect every problem.
          </p>
        )}
      </div>

      <div className="max-h-64 overflow-y-auto border-2 border-on-surface rounded-xl bg-surface-container-lowest divide-y divide-on-surface/15">
        {shownErrors.map((err, idx) => (
          <div key={idx} className="px-3.5 py-2.5 text-sm space-y-0.5">
            <div className="flex flex-wrap items-center gap-1.5 font-label-sm text-xs text-secondary font-bold">
              {err.sheet && (
                <span className="px-1.5 py-0.5 rounded bg-surface-container border border-on-surface/20">
                  {err.sheet}
                </span>
              )}
              <span>Row {err.row}</span>
              {err.column && <span>· Col {err.column}</span>}
              {err.value !== undefined && err.value !== "" && (
                <span className="font-mono text-on-surface bg-primary-fixed px-1.5 py-0.5 rounded break-all">
                  {err.value}
                </span>
              )}
            </div>
            <p className="font-body-sm text-on-surface">{err.message}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button
          type="button"
          onClick={handleDownloadErrors}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-surface-container border-2 border-on-surface font-label-sm font-bold hover:bg-surface-container-highest transition-colors cursor-pointer"
        >
          <span className="material-symbols-outlined text-[16px]">download</span>
          Download error report (CSV)
        </button>
        <button
          type="button"
          onClick={onChooseAnotherFile}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-primary-container border-2 border-on-surface font-label-sm font-bold shadow-[2px_2px_0px_#1c1a24] cursor-pointer"
        >
          <span className="material-symbols-outlined text-[16px]">upload_file</span>
          Choose another file
        </button>
      </div>
    </div>
  );
}
