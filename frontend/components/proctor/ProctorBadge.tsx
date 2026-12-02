"use client";

interface ProctorBadgeProps {
  violationCount: number;
  maxViolations: number;
  isRecording?: boolean;
}

export default function ProctorBadge({
  violationCount,
  maxViolations,
  isRecording = false,
}: ProctorBadgeProps) {
  const isDanger = violationCount >= maxViolations;
  const isWarn = violationCount > 0;

  return (
    <div
      aria-live="polite"
      className={`inline-flex items-center gap-2 px-3.5 py-1.5 min-h-[36px] rounded-full border-2 border-on-surface shadow-[2px_2px_0px_#1c1a24] font-label-sm font-bold ${
        isDanger
          ? "bg-tertiary text-on-tertiary"
          : isWarn
          ? "bg-tertiary-container text-on-tertiary-container"
          : "bg-surface-container-highest text-on-surface"
      }`}
    >
      <span className="material-symbols-outlined text-[16px]">
        {isWarn ? "warning" : "verified_user"}
      </span>
      <span className="tabular-nums">
        {isRecording ? "Recording…" : `Warnings: ${violationCount}/${maxViolations}`}
      </span>
    </div>
  );
}
