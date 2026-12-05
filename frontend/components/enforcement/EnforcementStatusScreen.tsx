"use client";

import Link from "next/link";
import { useState } from "react";
import ConfirmDialog from "../ui/ConfirmDialog";

export type EnforcementScreenKind =
  | "POPUP_BLOCKED"
  | "LAUNCHER_BLOCKED"
  | "SCREEN_CHECK_UNAVAILABLE"
  | "MULTIPLE_SCREENS"
  | "VIRTUAL_MACHINE_DETECTED"
  | "ATTEMPT_ON_ANOTHER_DEVICE"
  | "ATTEMPT_TAB_REPLACED"
  | "EXAM_TAB_REQUIRED"
  | "ENDED_ELSEWHERE"
  | "EXAM_FINISHED";

interface EnforcementStatusScreenProps {
  kind: EnforcementScreenKind;
  quizSlug?: string | null;
  resultAttemptId?: string | null;
  secondsRemaining?: number | null;
  closeFallbackReached?: boolean;
  actionLoading?: boolean;
  actionError?: string;
  onRetry?: () => void;
  onOpenExamTab?: () => void;
  onCancel?: () => void;
  onTerminateAndContinue?: () => Promise<void> | void;
}

const META: Record<
  EnforcementScreenKind,
  {
    icon: string;
    badge: string;
    title: string;
    body: string;
    tone: "warning" | "error" | "info";
  }
> = {
  POPUP_BLOCKED: {
    icon: "open_in_new_off",
    badge: "Pop-up Blocked",
    title: "Allow Pop-ups to Open Your Exam",
    body: "Your browser blocked the exam tab. Allow pop-ups for this site, then try again.",
    tone: "warning",
  },
  LAUNCHER_BLOCKED: {
    icon: "tab",
    badge: "Exam Active",
    title: "Exam In Progress",
    body: "Your exam is open in another tab. Finish it there. This page updates when you're done.",
    tone: "info",
  },
  SCREEN_CHECK_UNAVAILABLE: {
    icon: "desktop_access_disabled",
    badge: "Browser Check",
    title: "Screen Check Unavailable",
    body: "We couldn't verify your screens. Use Chrome or Edge on a laptop or desktop and allow the multiple-screens permission when asked.",
    tone: "warning",
  },
  MULTIPLE_SCREENS: {
    icon: "monitor",
    badge: "Multiple Displays",
    title: "Disconnect Extra Screens",
    body: "More than one screen is connected. Disconnect the extra displays and try again.",
    tone: "error",
  },
  VIRTUAL_MACHINE_DETECTED: {
    icon: "computer",
    badge: "Environment Blocked",
    title: "Virtual Machine Detected",
    body: "This quiz can't be taken in a virtual machine.",
    tone: "error",
  },
  ATTEMPT_ON_ANOTHER_DEVICE: {
    icon: "devices",
    badge: "Session Active Elsewhere",
    title: "Ongoing Attempt on Another Device",
    body: "You have an ongoing attempt on another device. Terminate it to continue here. It will be submitted with the answers saved so far and counts as one attempt.",
    tone: "warning",
  },
  ATTEMPT_TAB_REPLACED: {
    icon: "tab_unselected",
    badge: "Tab Replaced",
    title: "Exam Opened Elsewhere",
    body: "This exam was opened in another tab. Close this tab.",
    tone: "warning",
  },
  EXAM_TAB_REQUIRED: {
    icon: "open_in_new",
    badge: "Dedicated Exam Tab",
    title: "Quiz Page Required",
    body: "Open this exam from the quiz page.",
    tone: "info",
  },
  ENDED_ELSEWHERE: {
    icon: "gavel",
    badge: "Attempt Ended",
    title: "Continued on Another Device",
    body: "Your attempt was ended because it was continued on another device.",
    tone: "error",
  },
  EXAM_FINISHED: {
    icon: "task_alt",
    badge: "Submitted",
    title: "Exam Submitted",
    body: "",
    tone: "info",
  },
};

export default function EnforcementStatusScreen({
  kind,
  quizSlug,
  resultAttemptId = null,
  secondsRemaining = 5,
  closeFallbackReached = false,
  actionLoading = false,
  actionError = "",
  onRetry,
  onOpenExamTab,
  onCancel,
  onTerminateAndContinue,
}: EnforcementStatusScreenProps) {
  const [confirmTerminateOpen, setConfirmTerminateOpen] = useState(false);
  const info = META[kind];

  const badgeBg =
    info.tone === "error"
      ? "bg-error-container text-on-error-container"
      : info.tone === "warning"
      ? "bg-tertiary-container text-on-tertiary-container"
      : "bg-primary-container text-on-primary-fixed";

  const accentBar =
    info.tone === "error"
      ? "bg-tertiary"
      : info.tone === "warning"
      ? "bg-primary-container"
      : "bg-secondary";

  const finishedMessage = closeFallbackReached
    ? "You can close this tab now. Your result is opening in the original tab."
    : `Exam submitted. Your result will open in the original tab. This tab will close in ${Math.max(0, secondsRemaining ?? 0)} seconds.`;

  const quizHref = quizSlug ? `/q/${quizSlug}` : "/quizzes";

  return (
    <div className="max-w-xl mx-auto bg-surface-container-lowest border-2 border-on-surface rounded-2xl shadow-[6px_6px_0px_#1c1a24] p-6 sm:p-8 space-y-5 relative overflow-hidden">
      <div className={`absolute top-0 left-0 right-0 h-2.5 ${accentBar}`} />

      <div className="flex items-center gap-3 pt-1">
        <div
          className={`w-12 h-12 rounded-full border-2 border-on-surface flex items-center justify-center shadow-[2px_2px_0px_#1c1a24] shrink-0 ${badgeBg}`}
        >
          <span className="material-symbols-outlined text-2xl">{info.icon}</span>
        </div>
        <span className={`px-3 py-1 rounded-full border border-on-surface font-label-sm uppercase tracking-wider font-bold ${badgeBg}`}>
          {info.badge}
        </span>
      </div>

      <div className="space-y-2">
        <h1 className="font-headline-md text-headline-md text-on-surface">{info.title}</h1>
        {kind === "EXAM_FINISHED" ? (
          <p className="font-body-md text-on-surface-variant leading-relaxed">
            {finishedMessage}
          </p>
        ) : kind === "LAUNCHER_BLOCKED" ? (
          <div className="space-y-1 font-body-md text-on-surface-variant">
            <p className="font-semibold text-on-surface">Your exam is open in another tab.</p>
            <p>Finish it there. This page updates when you&apos;re done.</p>
          </div>
        ) : kind === "ATTEMPT_ON_ANOTHER_DEVICE" ? (
          <div className="space-y-1 font-body-md text-on-surface-variant">
            <p className="font-semibold text-on-surface">
              You have an ongoing attempt on another device.
            </p>
            <p>
              Terminate it to continue here. It will be submitted with the answers saved so far and
              counts as one attempt.
            </p>
          </div>
        ) : (
          <p className="font-body-md text-on-surface-variant leading-relaxed">{info.body}</p>
        )}
      </div>

      {actionError && (
        <div
          role="alert"
          className="bg-error-container text-on-error-container border-2 border-on-surface rounded-xl p-3 font-body-sm font-semibold"
        >
          {actionError}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 pt-1">
        {kind === "POPUP_BLOCKED" && onRetry && (
          <button
            type="button"
            disabled={actionLoading}
            onClick={onRetry}
            className="min-h-[48px] px-6 py-3 rounded-full bg-primary-container text-on-surface border-2 border-on-surface shadow-[3px_3px_0px_#1c1a24] font-label-lg font-bold cursor-pointer disabled:opacity-50"
          >
            Try again
          </button>
        )}

        {kind === "LAUNCHER_BLOCKED" && onOpenExamTab && (
          <button
            type="button"
            disabled={actionLoading}
            onClick={onOpenExamTab}
            className="min-h-[48px] px-6 py-3 rounded-full bg-primary-container text-on-surface border-2 border-on-surface shadow-[3px_3px_0px_#1c1a24] font-label-lg font-bold cursor-pointer disabled:opacity-50"
          >
            Open exam tab again
          </button>
        )}

        {kind === "LAUNCHER_BLOCKED" && onCancel && (
          <button
            type="button"
            disabled={actionLoading}
            onClick={onCancel}
            className="min-h-[48px] px-5 py-2.5 rounded-full bg-surface-container text-on-surface border-2 border-on-surface font-label-md font-bold cursor-pointer"
          >
            Cancel
          </button>
        )}

        {(kind === "SCREEN_CHECK_UNAVAILABLE" || kind === "MULTIPLE_SCREENS") && onRetry && (
          <button
            type="button"
            disabled={actionLoading}
            onClick={onRetry}
            className="min-h-[48px] px-6 py-3 rounded-full bg-primary-container text-on-surface border-2 border-on-surface shadow-[3px_3px_0px_#1c1a24] font-label-lg font-bold cursor-pointer disabled:opacity-50"
          >
            Try again
          </button>
        )}

        {kind === "ATTEMPT_ON_ANOTHER_DEVICE" && onTerminateAndContinue && (
          <button
            type="button"
            disabled={actionLoading}
            onClick={() => setConfirmTerminateOpen(true)}
            className="min-h-[48px] px-6 py-3 rounded-full bg-tertiary text-on-tertiary border-2 border-on-surface shadow-[3px_3px_0px_#1c1a24] font-label-lg font-bold cursor-pointer disabled:opacity-50"
          >
            {actionLoading ? "Terminating..." : "Terminate and continue"}
          </button>
        )}

        {kind === "ATTEMPT_ON_ANOTHER_DEVICE" && (
          onCancel ? (
            <button
              type="button"
              disabled={actionLoading}
              onClick={onCancel}
              className="min-h-[48px] px-5 py-2.5 rounded-full bg-surface-container text-on-surface border-2 border-on-surface font-label-md font-bold cursor-pointer"
            >
              Cancel
            </button>
          ) : (
            <Link
              href={quizHref}
              className="inline-flex items-center min-h-[48px] px-5 py-2.5 rounded-full bg-surface-container text-on-surface border-2 border-on-surface font-label-md font-bold"
            >
              Cancel
            </Link>
          )
        )}

        {kind === "EXAM_TAB_REQUIRED" && (
          <Link
            href={quizHref}
            className="inline-flex items-center min-h-[48px] px-6 py-3 rounded-full bg-primary-container text-on-surface border-2 border-on-surface shadow-[3px_3px_0px_#1c1a24] font-label-lg font-bold"
          >
            Go to quiz page
          </Link>
        )}

        {kind === "EXAM_FINISHED" && closeFallbackReached && resultAttemptId && (
          <Link
            href={`/attempts/${resultAttemptId}/result`}
            className="inline-flex items-center min-h-[48px] px-6 py-3 rounded-full bg-primary-container text-on-surface border-2 border-on-surface shadow-[3px_3px_0px_#1c1a24] font-label-lg font-bold"
          >
            View Result →
          </Link>
        )}

        {kind === "ENDED_ELSEWHERE" && closeFallbackReached && (
          <p className="font-body-sm text-on-surface-variant font-semibold">
            You can close this tab now.
          </p>
        )}
      </div>

      <ConfirmDialog
        open={confirmTerminateOpen}
        title="Terminate other device attempt?"
        description="Your ongoing attempt on the other device will be submitted with saved answers so far and counts as one attempt. You can then start a new attempt here if attempts remain."
        confirmLabel="Terminate and continue"
        destructive
        loading={actionLoading}
        onCancel={() => setConfirmTerminateOpen(false)}
        onConfirm={() => {
          setConfirmTerminateOpen(false);
          if (onTerminateAndContinue) {
            void onTerminateAndContinue();
          }
        }}
      />
    </div>
  );
}
