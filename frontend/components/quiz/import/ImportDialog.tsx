"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { ImportError, ImportType, ImportWarning } from "../../../lib/import";
import FormatGuide from "./FormatGuide";
import ImportErrorView from "./ImportErrorView";

export type ImportDialogPhase = "idle" | "parsing" | "preview";

export interface ImportDialogProps<T> {
  open: boolean;
  importType: ImportType;
  title: string;
  description: string;
  onClose: () => void;
  onParseFile: (file: File) => Promise<
    | { ok: true; data: T; warnings: ImportWarning[] }
    | { ok: false; errors: ImportError[] }
  >;
  renderPreview: (data: T, warnings: readonly ImportWarning[]) => ReactNode;
  validateConfirm?: (data: T) => string | null;
  onConfirm: (data: T) => void;
  confirmLabel?: string;
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const selector =
    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  return Array.from(container.querySelectorAll<HTMLElement>(selector)).filter(
    (el) => el.offsetParent !== null,
  );
}

/** Inner dialog body mounted only when open so every open session starts cleanly in `idle`. */
function ImportDialogInner<T>({
  importType,
  title,
  description,
  onClose,
  onParseFile,
  renderPreview,
  validateConfirm,
  onConfirm,
  confirmLabel = "Confirm import",
}: Omit<ImportDialogProps<T>, "open">) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [phase, setPhase] = useState<ImportDialogPhase>("idle");
  const [selectedFileName, setSelectedFileName] = useState("");
  const [parsedData, setParsedData] = useState<T | null>(null);
  const [warnings, setWarnings] = useState<ImportWarning[]>([]);
  const [errors, setErrors] = useState<ImportError[]>([]);
  const [confirmError, setConfirmError] = useState("");
  const [announcement, setAnnouncement] = useState("");

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    const container = dialogRef.current;
    if (container) {
      const focusable = getFocusableElements(container);
      (focusable[0] ?? container).focus();
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === "Tab" && container) {
        const focusable = getFocusableElements(container);
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      previousFocus?.focus();
    };
  }, [onClose]);

  const handleFileSelected = async (file: File | undefined) => {
    if (!file) return;
    setSelectedFileName(file.name);
    setParsedData(null);
    setWarnings([]);
    setErrors([]);
    setConfirmError("");
    setPhase("parsing");
    setAnnouncement(`Parsing ${file.name}...`);

    // Yield one animation frame so "Parsing..." renders before main-thread parsing runs (§7.1).
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => resolve());
    });

    const result = await onParseFile(file);
    if (!result.ok) {
      setErrors(result.errors);
      setPhase("preview");
      setAnnouncement(
        `${result.errors.length} problem${result.errors.length === 1 ? "" : "s"} found. Nothing was imported.`,
      );
      return;
    }

    setParsedData(result.data);
    setWarnings(result.warnings);
    setPhase("preview");
    setAnnouncement("File parsed cleanly. Review preview and confirm import.");
  };

  const triggerFilePicker = () => {
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
      fileInputRef.current.click();
    }
  };

  const handleConfirmClick = () => {
    if (!parsedData || errors.length > 0) return;
    if (validateConfirm) {
      const blockingMsg = validateConfirm(parsedData);
      if (blockingMsg) {
        setConfirmError(blockingMsg);
        setAnnouncement(blockingMsg);
        return;
      }
    }
    onConfirm(parsedData);
  };

  const canConfirm =
    phase === "preview" && parsedData !== null && errors.length === 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-on-surface/50 backdrop-blur-sm"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl shadow-[6px_6px_0px_#1c1a24] max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-6 py-4 bg-primary-container border-b-2 border-on-surface flex items-start justify-between gap-3">
          <div>
            <h3
              id={titleId}
              className="font-headline-sm text-headline-sm text-on-surface font-bold"
            >
              {title}
            </h3>
            <p className="font-body-sm text-body-sm text-on-surface/85">
              {description}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="text-on-surface hover:bg-surface-container-lowest/60 p-1 rounded-full cursor-pointer"
          >
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        {/* Scrollable body */}
        <div className="p-6 overflow-y-auto space-y-4">
          <div className="sr-only" aria-live="polite">
            {announcement}
          </div>

          <FormatGuide importType={importType} />

          {/* File picker row (no drag-and-drop per §7.1 / §10) */}
          <div className="p-4 rounded-xl bg-surface-container border-2 border-on-surface flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <p className="font-label-md text-label-md font-bold text-on-surface">
                {selectedFileName
                  ? `Selected: ${selectedFileName}`
                  : "Choose a .csv, .xlsx, or .xls file"}
              </p>
              <p className="font-body-sm text-xs text-on-surface-variant">
                Parsed strictly in your browser — nothing leaves your device until
                you save the quiz.
              </p>
            </div>
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.xlsx,.xls"
                className="sr-only"
                onChange={(e) => void handleFileSelected(e.target.files?.[0])}
              />
              <button
                type="button"
                onClick={triggerFilePicker}
                disabled={phase === "parsing"}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-surface-container-lowest border-2 border-on-surface font-label-md font-bold shadow-[2px_2px_0px_#1c1a24] hover:bg-primary-container transition-colors cursor-pointer disabled:opacity-60"
              >
                <span className="material-symbols-outlined text-[18px]">
                  upload_file
                </span>
                {selectedFileName ? "Choose another file" : "Choose file"}
              </button>
            </div>
          </div>

          {phase === "idle" && (
            <div className="p-6 text-center rounded-xl border border-dashed border-on-surface/35 text-on-surface-variant font-body-sm">
              Select a spreadsheet or CSV file above to inspect a full preview
              before applying anything.
            </div>
          )}

          {phase === "parsing" && (
            <div className="p-6 text-center rounded-xl bg-surface-container border-2 border-on-surface/30 font-label-md text-on-surface flex items-center justify-center gap-2">
              <span className="material-symbols-outlined animate-spin text-secondary">
                progress_activity
              </span>
              <span>Parsing…</span>
            </div>
          )}

          {phase === "preview" && errors.length > 0 && (
            <ImportErrorView
              errors={errors}
              onChooseAnotherFile={triggerFilePicker}
            />
          )}

          {phase === "preview" && parsedData !== null && errors.length === 0 && (
            <div className="space-y-4">
              {renderPreview(parsedData, warnings)}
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

        {/* Footer */}
        <div className="px-6 py-4 border-t-2 border-on-surface bg-surface-container flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-full bg-surface-container-lowest border-2 border-on-surface font-label-md text-label-md hover:bg-surface-container-highest transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!canConfirm}
            onClick={handleConfirmClick}
            className="px-5 py-2 rounded-full bg-[#5003C0] text-white border-2 border-on-surface shadow-[3px_3px_0px_#1c1a24] font-label-md text-label-md font-bold transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed disabled:shadow-none"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function ImportDialog<T>(props: ImportDialogProps<T>) {
  if (!props.open) return null;
  return <ImportDialogInner {...props} />;
}
