"use client";

import { importListFile, type ListImportData } from "../../../lib/import";
import ImportDialog from "./ImportDialog";

export default function ListImportDialog({
  open,
  importType,
  existingEntries,
  validatePayloadSize,
  onClose,
  onConfirm,
}: {
  open: boolean;
  importType: "emails" | "domains";
  existingEntries: readonly string[];
  validatePayloadSize: (newEntries: readonly string[]) => string | null;
  onClose: () => void;
  onConfirm: (newEntries: string[]) => void;
}) {
  const isDomains = importType === "domains";

  return (
    <ImportDialog<ListImportData>
      open={open}
      importType={importType}
      title={isDomains ? "Import Allowed Domains" : "Import Invited Emails"}
      description={
        isDomains
          ? "Upload a CSV or Excel file of allowed email domains (including *.domain wildcard patterns)."
          : "Upload a CSV or Excel file of email addresses allowed to take this quiz."
      }
      confirmLabel={`Add ${isDomains ? "domains" : "emails"}`}
      onClose={onClose}
      onParseFile={(file) => importListFile(file, importType, existingEntries)}
      validateConfirm={(data) => validatePayloadSize(data.newEntries)}
      onConfirm={(data) => onConfirm(data.newEntries)}
      renderPreview={(data) => {
        const stats = [
          { label: "Entries in file", value: data.entriesInFile },
          { label: "Duplicates in file (removed)", value: data.duplicatesInFile },
          { label: "Already in the quiz (skipped)", value: data.alreadyInQuiz },
          { label: "New entries to add", value: data.newEntries.length },
          { label: "Total after import", value: data.totalAfterImport },
        ];

        return (
          <div className="space-y-4">
            {data.sheetName && (
              <div className="px-3.5 py-2 rounded-lg bg-surface-container border border-on-surface/30 font-body-sm text-xs text-on-surface-variant">
                {data.mode === "workbook"
                  ? `Workbook mode: read sheet '${data.sheetName}'.`
                  : `Single-sheet mode: read first sheet '${data.sheetName}'.`}
                {data.ignoredOtherSheets && " Other sheets were ignored."}
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              {stats.map((item) => (
                <div
                  key={item.label}
                  className="p-3 rounded-xl bg-surface-container border border-on-surface/30"
                >
                  <p className="font-body-sm text-[11px] text-on-surface-variant">
                    {item.label}
                  </p>
                  <p className="font-headline-sm text-xl font-bold text-on-surface">
                    {item.value}
                  </p>
                </div>
              ))}
            </div>

            {data.newEntries.length === 0 ? (
              <div className="p-4 rounded-xl bg-primary-fixed border border-on-surface font-body-sm text-on-surface">
                Every entry in this file is already in the quiz. Confirming will
                leave the list unchanged.
              </div>
            ) : (
              <div className="space-y-1.5">
                <p className="font-label-sm font-bold text-on-surface">
                  New entries to append ({data.newEntries.length}):
                </p>
                <div className="max-h-52 overflow-y-auto p-3 rounded-xl bg-surface-container-lowest border-2 border-on-surface flex flex-wrap gap-1.5">
                  {data.newEntries.map((entry) => {
                    const isWildcard = isDomains && entry.startsWith("*.");
                    return (
                      <span
                        key={entry}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-container border border-on-surface/40 text-xs font-mono"
                      >
                        <span>{entry}</span>
                        {isWildcard && (
                          <span className="px-1.5 py-0.2 rounded-full bg-secondary-fixed text-on-secondary-fixed font-sans font-bold text-[10px] uppercase">
                            pattern
                          </span>
                        )}
                      </span>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        );
      }}
    />
  );
}
