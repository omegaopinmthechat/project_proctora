"use client";

import type { WarningKind } from "../../lib/proctor/useProctor";
import type { ProctorMode } from "../../lib/types";

interface ProctorOverlayProps {
  variant: "gate" | "warning";
  mode: ProctorMode;
  warningKind: WarningKind;
  violationCount: number;
  maxViolations: number;
  isRecording: boolean;
  actionError: string | null;
  disableContinue?: boolean;
  blockingReason?: "devtools" | "multi_screen" | null;
  candidateHandle: string;
  remainingSeconds: number | null;
  onAction: () => void;
}

function formatMmSs(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export default function ProctorOverlay({
  variant,
  mode,
  warningKind,
  violationCount,
  maxViolations,
  isRecording,
  actionError,
  disableContinue = false,
  blockingReason = null,
  candidateHandle,
  remainingSeconds,
  onAction,
}: ProctorOverlayProps) {
  const isGate = variant === "gate";
  const isFinalWarning = !isGate && !isRecording && violationCount >= maxViolations;

  const buttonLabel = isGate
    ? "Tap to continue"
    : warningKind === "fullscreen"
    ? "Return to fullscreen"
    : "Continue";

  const warningHeadline = isRecording
    ? "Recording…"
    : `Warning ${violationCount} of ${maxViolations}.`;

  const bodyCopy = isGate
    ? mode === "fullscreen"
      ? "Your quiz is still in progress and your timer is running. Tap to continue in fullscreen."
      : "Your quiz is still in progress and your timer is running. Tap to continue."
    : warningKind === "fullscreen"
    ? "You left fullscreen. Your timer is still running. Return to fullscreen to continue."
    : "That action isn't allowed during this quiz. Your timer is still running.";

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[100] min-h-[100dvh] w-full bg-surface/95 backdrop-blur-md flex flex-col justify-between p-4 sm:p-6 pb-[max(1rem,env(safe-area-inset-bottom))] overflow-y-auto overscroll-none select-none"
    >
      {/* Top Anchor Header (timer stays live & visible per §6.4 / P8) */}
      <header className="w-full max-w-4xl mx-auto flex flex-wrap items-center justify-between gap-3 py-2.5 px-4 bg-inverse-surface text-inverse-on-surface rounded-full shadow-lg">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-secondary-container text-on-secondary-container">
            <span className="material-symbols-outlined text-lg">shield_lock</span>
          </span>
          <div className="flex flex-col leading-tight">
            <span className="font-label-sm uppercase tracking-wider text-surface-variant">
              Proctora Secure Session
            </span>
            <span className="font-body-sm font-semibold">{candidateHandle}</span>
          </div>
        </div>

        <div className="flex items-center gap-2 px-3.5 py-1 rounded-full bg-surface-container-lowest/10">
          <span className="material-symbols-outlined text-primary-container text-xl">
            {remainingSeconds !== null ? "timer" : "all_inclusive"}
          </span>
          {remainingSeconds !== null ? (
            <span className="font-headline-sm text-primary-container tabular-nums font-bold">
              {formatMmSs(remainingSeconds)}
            </span>
          ) : (
            <span className="font-label-md text-inverse-on-surface">Untimed</span>
          )}
        </div>

        <div className="px-3 py-1 rounded-full bg-tertiary text-on-tertiary font-label-sm font-bold tabular-nums">
          {isRecording ? "Recording…" : `Warnings: ${violationCount}/${maxViolations}`}
        </div>
      </header>

      {/* Center Blocking Card (fits viewport without scrolling) */}
      <main className="w-full max-w-2xl mx-auto my-auto py-4 flex flex-col items-center">
        <div
          className={`inline-flex items-center gap-2 px-5 py-2 rounded-full border-2 border-on-surface shadow-[3px_3px_0px_#1c1a24] mb-4 ${
            isGate
              ? "bg-primary-container text-on-primary-fixed"
              : "bg-tertiary text-on-tertiary"
          }`}
        >
          <span className="material-symbols-outlined text-xl">
            {isGate ? "lock_clock" : "warning"}
          </span>
          <span className="font-label-md uppercase tracking-wider font-bold">
            {isGate
              ? "Session Paused Behind Security Gate"
              : isRecording
              ? "Recording Violation…"
              : `Warnings: ${violationCount}/${maxViolations}`}
          </span>
        </div>

        <div className="w-full bg-surface-container-lowest border-2 border-on-surface rounded-2xl shadow-[6px_6px_0px_#1c1a24] p-6 sm:p-8 relative overflow-hidden space-y-5">
          <div
            className={`absolute top-0 left-0 right-0 h-2.5 ${
              isGate ? "bg-secondary" : "bg-tertiary"
            }`}
          />

          <div className="space-y-2 pt-1">
            <h1 className="font-headline-lg text-headline-lg text-on-surface">
              {isGate ? "Quiz Session Locked" : warningHeadline}
            </h1>
            <p className="font-body-md text-on-surface-variant leading-relaxed">
              {bodyCopy}
            </p>
            {isFinalWarning && (
              <p className="font-label-md font-bold text-tertiary bg-tertiary-container border border-on-surface rounded-xl p-3">
                This is your final warning. One more violation will submit your quiz
                automatically.
              </p>
            )}
          </div>

          {!isGate && maxViolations > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between font-label-sm uppercase tracking-wider text-on-surface-variant">
                <span>Violation Limit</span>
                <span className="tabular-nums font-bold text-on-surface">
                  {violationCount} / {maxViolations}
                </span>
              </div>
              <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5">
                {Array.from({ length: maxViolations }, (_, i) => {
                  const used = !isRecording && i < violationCount;
                  return (
                    <div
                      key={i}
                      className={`h-2.5 rounded-full border border-on-surface ${
                        used ? "bg-tertiary" : "bg-surface-container-high"
                      }`}
                    />
                  );
                })}
              </div>
            </div>
          )}

          {actionError && (
            <div
              role="alert"
              className="bg-red-100 border-2 border-on-surface rounded-xl p-3 font-label-md text-on-surface"
            >
              {actionError}
            </div>
          )}

          <button
            type="button"
            disabled={disableContinue}
            onClick={onAction}
            className="w-full min-h-[48px] py-3.5 px-6 rounded-full bg-primary-container text-on-primary-fixed border-2 border-on-surface shadow-[4px_4px_0px_#1c1a24] font-label-lg font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed active:translate-y-0.5 touch-manipulation"
          >
            <span className="material-symbols-outlined text-xl">
              {mode === "fullscreen" ? "fullscreen" : "arrow_forward"}
            </span>
            <span>{buttonLabel}</span>
          </button>

          {disableContinue && (
            <p className="font-body-sm text-on-error-container font-semibold text-center">
              {blockingReason === "multi_screen"
                ? "Extra display or display-permission issue detected. Keep only one screen connected (with screen permission allowed) to continue."
                : "Close browser developer tools to continue."}
            </p>
          )}

          <p className="font-body-sm text-on-surface-variant flex items-center gap-1.5">
            <span className="material-symbols-outlined text-base text-secondary">
              visibility_off
            </span>
            <span>Questions and options remain hidden until you resume.</span>
          </p>
        </div>
      </main>

      <footer className="w-full max-w-4xl mx-auto text-center font-label-sm text-on-surface-variant">
        Proctora Integrity Guard · Timer runs continuously on the server
      </footer>
    </div>
  );
}
