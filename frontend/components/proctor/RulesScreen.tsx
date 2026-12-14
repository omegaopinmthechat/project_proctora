"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { detectDeviceClass } from "../../lib/enforcement/device";
import { isFullscreenSupported } from "../../lib/proctor/fullscreen";
import type { TakerQuizInfo } from "../../lib/types";
import type { RunnerGateStatus } from "../../lib/coding/useRunnerStatus";
import { summarizeQuestionCounts } from "../../lib/coding/questionCount";
import { RunnerGate } from "../coding/RunnerGate";

const subscribeNoop = () => () => {};

interface RulesScreenProps {
  info: TakerQuizInfo;
  blockedMessage: string | null;
  errorMsg: string;
  starting: boolean;
  requiresRunner?: boolean;
  runnerStatus?: RunnerGateStatus;
  onRetryRunner?: () => void;
  onStart: () => void;
}

export default function RulesScreen({
  info,
  blockedMessage,
  errorMsg,
  starting,
  requiresRunner = false,
  runnerStatus = "idle",
  onRetryRunner,
  onStart,
}: RulesScreenProps) {
  const [acknowledged, setAcknowledged] = useState(false);
  const fullscreenSupported = useSyncExternalStore(
    subscribeNoop,
    () => isFullscreenSupported(),
    () => false,
  );
  const deviceClass = useSyncExternalStore(
    subscribeNoop,
    () => detectDeviceClass().deviceClass,
    () => "desktop",
  );
  const isDesktop = deviceClass === "desktop";
  const checks = info.checks ?? {
    multiScreen: false,
    virtualMachine: false,
    newTab: false,
    consoleLockdown: false,
  };

  const extraDisclosures: string[] = [
    ...(isDesktop && checks.multiScreen
      ? ["We check how many screens are connected."]
      : []),
    ...(isDesktop && checks.virtualMachine
      ? [
          "We check device environment signals to detect virtual machines and block virtualized environments.",
        ]
      : []),
    ...(isDesktop && checks.newTab
      ? ["The exam opens in a new tab that closes when you finish."]
      : []),
    ...(isDesktop && checks.consoleLockdown
      ? ["Developer tools are restricted; opening them counts as a violation."]
      : []),
    "An attempt can only continue on the device where it started.",
  ];

  const maxViolations = info.maxViolations ?? 3;
  const attemptsLeft =
    info.maxAttempts !== null ? Math.max(0, info.maxAttempts - info.attemptsUsed) : null;
  const qCounts = summarizeQuestionCounts(info.questionCount, info.codingQuestionCount ?? 0);

  return (
    <div className="max-w-[1040px] mx-auto flex flex-col gap-8">
      {/* Top Gate Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-full bg-primary-container border-2 border-on-surface flex items-center justify-center shadow-[2px_2px_0px_#1c1a24] text-on-primary-fixed">
            <span className="material-symbols-outlined text-xl">shield_person</span>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-label-sm uppercase tracking-wider text-secondary">
                Proctora Secure Gate
              </span>
              <span className="text-on-surface-variant font-body-sm">•</span>
              <span className="font-label-sm text-on-surface-variant">
                Integrity Verification
              </span>
            </div>
            <p className="font-headline-sm text-headline-sm text-on-surface">
              Assessment Integrity Protocol
            </p>
          </div>
        </div>

        <div className="inline-flex items-center gap-2 self-start sm:self-auto bg-tertiary-container text-on-tertiary-container border-2 border-on-surface px-4 py-1.5 rounded-full shadow-[2px_2px_0px_#1c1a24]">
          <span className="material-symbols-outlined text-base">warning</span>
          <span className="font-label-sm uppercase tracking-wider font-bold">
            Strike Limit: {maxViolations} Warnings Max
          </span>
        </div>
      </div>

      {/* Main Header + Quiz Voucher Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 flex flex-col gap-3">
          <div className="inline-block self-start bg-secondary text-on-secondary px-3.5 py-1 rounded-full font-label-sm uppercase tracking-widest border-2 border-on-surface shadow-[2px_2px_0px_#1c1a24]">
            Proctored Quiz Rules
          </div>
          <h1 className="font-headline-xl text-headline-xl text-on-surface leading-tight">
            {info.title}
          </h1>
          {info.description && (
            <p className="font-body-lg text-on-surface-variant">{info.description}</p>
          )}
          <div className="flex flex-wrap gap-2 pt-1">
            {info.topic && (
              <span className="px-3 py-0.5 rounded-full bg-secondary-fixed text-on-secondary-fixed font-label-sm">
                {info.topic}
              </span>
            )}
            {info.difficulty && (
              <span className="px-3 py-0.5 rounded-full bg-surface-container border border-on-surface/30 font-label-sm capitalize">
                {info.difficulty}
              </span>
            )}
          </div>
        </div>

        <div className="lg:col-span-5 bg-surface-container-lowest border-2 border-on-surface rounded-2xl p-5 shadow-[5px_5px_0px_#1c1a24] grid grid-cols-2 gap-3">
          <div className="bg-surface-container rounded-xl p-3">
            <p className="font-label-sm text-on-surface-variant uppercase">Timing</p>
            <p className="font-label-lg font-bold">
              {info.timed && info.durationSeconds
                ? `${Math.round(info.durationSeconds / 60)} min`
                : "Untimed"}
            </p>
          </div>
          <div className="bg-surface-container rounded-xl p-3">
            <p className="font-label-sm text-on-surface-variant uppercase">Questions</p>
            <p className="font-label-lg font-bold">{qCounts.total}</p>
            {qCounts.breakdown && (
              <p className="font-label-sm text-xs text-on-surface-variant">
                {qCounts.breakdown}
              </p>
            )}
          </div>
          <div className="bg-surface-container rounded-xl p-3">
            <p className="font-label-sm text-on-surface-variant uppercase">Attempts Used</p>
            <p className="font-label-lg font-bold">{info.attemptsUsed}</p>
          </div>
          <div className="bg-surface-container rounded-xl p-3">
            <p className="font-label-sm text-on-surface-variant uppercase">Attempts Left</p>
            <p className="font-label-lg font-bold">
              {attemptsLeft === null ? "Unlimited" : attemptsLeft}
            </p>
          </div>
          {(info.opensAt || info.closesAt) && (
            <div className="col-span-2 text-on-surface-variant font-body-sm space-y-0.5 pt-1">
              {info.opensAt && <p>Opens: {new Date(info.opensAt).toLocaleString()}</p>}
              {info.closesAt && <p>Closes: {new Date(info.closesAt).toLocaleString()}</p>}
            </div>
          )}
        </div>
      </div>

      {/* Unsupported Fullscreen Notice (§6.7) */}
      {!fullscreenSupported && (
        <div
          role="status"
          className="bg-primary-fixed border-2 border-on-surface rounded-2xl p-4 shadow-[4px_4px_0px_#1c1a24] flex items-center gap-3 text-on-primary-fixed"
        >
          <span className="material-symbols-outlined text-2xl shrink-0">devices</span>
          <p className="font-label-md font-semibold">
            Your device can&apos;t enter fullscreen. Only switching apps or tabs will be
            monitored.
          </p>
        </div>
      )}

      {/* Proctoring Rules Breakdown */}
      <div className="bg-surface-container border-2 border-on-surface rounded-2xl p-6 shadow-[5px_5px_0px_#1c1a24] space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <p className="font-label-sm uppercase tracking-wider text-tertiary font-bold">
              Monitoring Rules
            </p>
            <h2 className="font-headline-md text-headline-md text-on-surface">
              What Counts Toward Your {maxViolations}-Warning Limit
            </h2>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-surface-container-lowest border-2 border-on-surface rounded-xl p-5 shadow-[3px_3px_0px_#1c1a24] space-y-2.5">
            <div className="w-8 h-8 rounded-full bg-tertiary-container text-on-tertiary-container border border-on-surface flex items-center justify-center font-headline-sm font-bold">
              1
            </div>
            <h3 className="font-headline-sm text-headline-sm text-on-surface">
              Monitored Actions
            </h3>
            <ul className="space-y-1.5 font-body-sm text-on-surface-variant">
              <li className="flex items-start gap-2">
                <span className="material-symbols-outlined text-tertiary text-base mt-0.5">
                  close
                </span>
                <span>Leaving fullscreen mode</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="material-symbols-outlined text-tertiary text-base mt-0.5">
                  close
                </span>
                <span>Switching apps, tabs, or browser windows</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="material-symbols-outlined text-tertiary text-base mt-0.5">
                  close
                </span>
                <span>Ctrl/Cmd or function-key shortcuts (F1–F12)</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="material-symbols-outlined text-tertiary text-base mt-0.5">
                  close
                </span>
                <span>Copy and paste actions inside the quiz</span>
              </li>
            </ul>
          </div>

          <div className="bg-surface-container-lowest border-2 border-on-surface rounded-xl p-5 shadow-[3px_3px_0px_#1c1a24] space-y-2.5">
            <div className="w-8 h-8 rounded-full bg-secondary-fixed text-secondary border border-on-surface flex items-center justify-center font-headline-sm font-bold">
              2
            </div>
            <h3 className="font-headline-sm text-headline-sm text-on-surface">
              Continuous Timer
            </h3>
            <p className="font-body-sm text-on-surface-variant leading-relaxed">
              The quiz timer stays visible and continues running if a warning overlay appears.
              Question options are hidden until you return to the quiz.
            </p>
          </div>

          <div className="bg-surface-container-lowest border-2 border-on-surface rounded-xl p-5 shadow-[3px_3px_0px_#1c1a24] space-y-2.5">
            <div className="w-8 h-8 rounded-full bg-error-container text-on-error-container border border-on-surface flex items-center justify-center font-headline-sm font-bold">
              3
            </div>
            <h3 className="font-headline-sm text-headline-sm text-on-surface">
              Automatic Submission
            </h3>
            <p className="font-body-sm text-on-surface-variant leading-relaxed">
              Warnings 1 through {maxViolations} block the page until you confirm. Violation{" "}
              {maxViolations + 1} submits your quiz automatically using your saved answers and
              flags the attempt for creator review.
            </p>
          </div>
        </div>

        <div className="bg-surface-container-lowest border-2 border-on-surface rounded-xl p-4 shadow-[3px_3px_0px_#1c1a24] space-y-1.5">
          <p className="font-label-sm uppercase tracking-wider text-secondary font-bold">
            Session &amp; Environment Checks
          </p>
          <ul className="space-y-1 font-body-sm text-on-surface-variant">
            {extraDisclosures.map((line) => (
              <li key={line} className="flex items-start gap-2">
                <span className="material-symbols-outlined text-secondary text-base mt-0.5">
                  verified_user
                </span>
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Single Acknowledgment & Gate Action (§6.7) */}
      <div className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl p-6 shadow-[6px_6px_0px_#1c1a24] flex flex-col lg:flex-row gap-6 items-stretch justify-between">
        <div className="flex-1 flex flex-col justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-secondary">checklist_rtl</span>
              <h2 className="font-headline-md text-headline-md text-on-surface">
                Acknowledgment Required
              </h2>
            </div>
            <p className="font-body-sm text-on-surface-variant">
              Confirm the proctoring rules before entering the quiz.
            </p>
          </div>

          <label
            htmlFor="proctor-ack-checkbox"
            className="flex items-center gap-3.5 p-4 min-h-[48px] rounded-xl bg-surface-container border-2 border-on-surface cursor-pointer hover:bg-surface-variant select-none touch-manipulation"
          >
            <input
              id="proctor-ack-checkbox"
              type="checkbox"
              checked={acknowledged}
              onChange={(e) => setAcknowledged(e.target.checked)}
              className="w-5 h-5 accent-[#5003C0] cursor-pointer shrink-0"
            />
            <span className="font-label-lg text-on-surface">I understand and agree.</span>
          </label>

          {blockedMessage && (
            <div
              role="alert"
              className="bg-error-container border-2 border-on-surface rounded-xl p-3 font-label-md text-on-error-container"
            >
              {blockedMessage}
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="bg-red-100 border-2 border-on-surface rounded-xl p-3 font-body-sm text-on-surface"
            >
              {errorMsg}
            </div>
          )}

          <div>
            <Link
              href="/quizzes"
              className="inline-flex items-center min-h-[48px] px-5 py-2.5 rounded-full bg-surface-container border-2 border-on-surface font-label-md touch-manipulation"
            >
              ← Back to Quizzes
            </Link>
          </div>
        </div>

        <div className="lg:w-80 bg-primary-fixed border-2 border-on-surface rounded-xl p-5 shadow-[4px_4px_0px_#1c1a24] flex flex-col justify-between gap-5 text-on-primary-fixed">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-label-sm uppercase tracking-wider font-bold">
                {fullscreenSupported ? "Fullscreen Mode" : "Monitor Mode"}
              </span>
              <span className="material-symbols-outlined text-2xl">
                {fullscreenSupported ? "fullscreen" : "visibility"}
              </span>
            </div>
            <p className="font-headline-sm text-headline-sm">Ready to begin?</p>
            <p className="font-body-sm opacity-90">
              {fullscreenSupported
                ? "Clicking below requests fullscreen first, then starts your attempt."
                : "Your attempt will open directly with tab-switch monitoring active."}
            </p>
          </div>

          {isDesktop && checks.multiScreen && (
            <div
              role="note"
              className="bg-surface-container-lowest border-2 border-on-surface rounded-xl p-3 font-body-sm text-on-surface"
            >
              This quiz requires Google Chrome or Microsoft Edge on a laptop or desktop with a
              single screen.
            </div>
          )}

          {requiresRunner && !(isDesktop && checks.newTab) && onRetryRunner && (
            <RunnerGate status={runnerStatus} onRetry={onRetryRunner} />
          )}

          <button
            type="button"
            disabled={
              !acknowledged ||
              !info.canStart ||
              starting ||
              (requiresRunner && !(isDesktop && checks.newTab) && runnerStatus !== "ready")
            }
            onClick={onStart}
            className="w-full min-h-[48px] py-3.5 px-5 rounded-full bg-secondary text-on-secondary border-2 border-on-surface shadow-[3px_3px_0px_#1c1a24] font-label-lg font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed touch-manipulation"
          >
            {starting
              ? "Starting..."
              : isDesktop && checks.newTab
              ? "Open exam in a new tab"
              : info.hasActiveAttempt
              ? "Resume Attempt →"
              : "Start Quiz →"}
          </button>
        </div>
      </div>
    </div>
  );
}
