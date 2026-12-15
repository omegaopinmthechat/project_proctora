"use client";

import type { RunnerGateStatus } from "@/lib/coding/useRunnerStatus";

interface RunnerGateProps {
  status: RunnerGateStatus;
  onRetry: () => void;
  compact?: boolean;
}

export function RunnerGate({ status, onRetry, compact = false }: RunnerGateProps) {
  if (status === "idle") {
    return null;
  }

  if (compact) {
    if (status === "ready") {
      return (
        <span
          data-testid="runner-status-indicator"
          className="inline-flex items-center gap-1.5 rounded-full border-2 border-on-surface bg-emerald-100 px-3 py-1 font-label-sm font-bold text-emerald-950"
        >
          <span className="h-2 w-2 rounded-full bg-emerald-700" aria-hidden="true" />
          Runner: Ready
        </span>
      );
    }

    if (status === "timeout") {
      return (
        <div
          data-testid="runner-status-indicator"
          className="inline-flex items-center gap-2 rounded-full border-2 border-on-surface bg-error-container px-3 py-1 font-label-sm font-bold text-on-error-container"
        >
          <span>Runner: Unavailable</span>
          <button
            type="button"
            onClick={onRetry}
            className="underline cursor-pointer hover:opacity-80"
          >
            Retry
          </button>
        </div>
      );
    }

    return (
      <span
        data-testid="runner-status-indicator"
        className="inline-flex items-center gap-1.5 rounded-full border-2 border-on-surface bg-surface-container px-3 py-1 font-label-sm font-bold text-on-surface"
      >
        <span
          className="h-3 w-3 animate-spin rounded-full border-2 border-on-surface border-t-transparent"
          aria-hidden="true"
        />
        Runner: Starting…
      </span>
    );
  }

  if (status === "ready") {
    return (
      <div
        role="status"
        className="flex items-center gap-2.5 rounded-xl border-2 border-on-surface bg-emerald-100 px-4 py-3 text-emerald-950"
      >
        <span className="material-symbols-outlined text-lg shrink-0" aria-hidden="true">
          check_circle
        </span>
        <span className="font-label-md font-bold">Code runner is ready.</span>
      </div>
    );
  }

  if (status === "timeout") {
    return (
      <div
        role="alert"
        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border-2 border-on-surface bg-error-container px-4 py-3 text-on-error-container"
      >
        <div className="flex items-start gap-2.5">
          <span className="material-symbols-outlined text-lg shrink-0 mt-0.5" aria-hidden="true">
            error
          </span>
          <span className="font-body-sm font-medium">
            The code runner didn&apos;t start. Try again.
          </span>
        </div>
        <button
          type="button"
          onClick={onRetry}
          className="min-h-[40px] shrink-0 rounded-full border-2 border-on-surface bg-surface-container-lowest px-4 py-1.5 font-label-md font-bold text-on-surface shadow-[2px_2px_0px_#1c1a24] cursor-pointer touch-manipulation"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div
      role="status"
      className="flex items-center gap-3 rounded-xl border-2 border-on-surface bg-surface-container-lowest px-4 py-3 text-on-surface"
    >
      <div
        className="h-5 w-5 shrink-0 animate-spin rounded-full border-2 border-on-surface border-t-transparent"
        aria-hidden="true"
      />
      <span className="font-body-sm font-medium">
        Preparing the code runner… this can take up to 2 minutes.
      </span>
    </div>
  );
}
