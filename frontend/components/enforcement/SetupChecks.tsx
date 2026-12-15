"use client";

import { classifyVmReport } from "../../lib/enforcement/device";
import type { EnforcementChecks, ScreensReport, VmReport } from "../../lib/types";
import type { RunnerGateStatus } from "../../lib/coding/useRunnerStatus";

export type CheckRowStatus = "checking" | "passed" | "action_needed" | "failed";

export interface SetupChecksState {
  browserDeviceOk: boolean;
  screensReport: ScreensReport | null;
  screensChecking: boolean;
  vmReport: VmReport | null;
  devToolsOpen: boolean;
}

interface SetupChecksProps {
  checks: EnforcementChecks;
  state: SetupChecksState;
  blockedMessage?: string | null;
  beginError: string;
  starting: boolean;
  onRecheckBrowser?: () => void;
  onCheckScreens: () => void;
  onRecheckVm?: () => void;
  onRecheckDevTools?: () => void;
  requiresRunner?: boolean;
  runnerStatus?: RunnerGateStatus;
  onRetryRunner?: () => void;
  onBeginExam: () => void;
  onBack: () => void;
}

function StatusPill({ status }: { status: CheckRowStatus }) {
  const label =
    status === "checking"
      ? "Checking…"
      : status === "passed"
      ? "Passed"
      : status === "failed"
      ? "Failed"
      : "Action needed";

  const cls =
    status === "passed"
      ? "bg-green-100 text-green-900 border-green-700"
      : status === "checking"
      ? "bg-primary-container text-on-primary-fixed border-on-surface"
      : "bg-error-container text-on-error-container border-on-surface";

  return (
    <span className={`px-3 py-1 rounded-full border font-label-sm font-bold shrink-0 ${cls}`}>
      {label}
    </span>
  );
}

function screenStatusFromReport(
  report: ScreensReport | null,
  checking: boolean,
): { status: CheckRowStatus; message?: string } {
  if (checking) return { status: "checking" };
  if (!report) return { status: "action_needed", message: "Click Check my screens to verify." };
  if (report.isExtended === true || (report.screenCount !== null && report.screenCount > 1)) {
    return {
      status: "action_needed",
      message: "More than one screen is connected. Disconnect the extra displays and try again.",
    };
  }
  if (!report.apiAvailable || report.permission !== "granted" || report.screenCount === null) {
    return {
      status: "action_needed",
      message:
        "We couldn't verify your screens. Use Chrome or Edge on a laptop or desktop and allow the multiple-screens permission when asked.",
    };
  }
  return { status: "passed" };
}

function vmStatusFromReport(
  report: VmReport | null,
): { status: CheckRowStatus; message?: string } {
  if (!report) {
    return { status: "action_needed", message: "Click Recheck to verify your environment." };
  }
  if (classifyVmReport(report) !== "clear") {
    return {
      status: "failed",
      message:
        "Virtual machine or suspected virtualized environment detected. This quiz can't be taken in a virtual machine.",
    };
  }
  return { status: "passed" };
}

export default function SetupChecks({
  checks,
  state,
  blockedMessage = null,
  beginError,
  starting,
  onRecheckBrowser,
  onCheckScreens,
  onRecheckVm,
  onRecheckDevTools,
  requiresRunner = false,
  runnerStatus = "idle",
  onRetryRunner,
  onBeginExam,
  onBack,
}: SetupChecksProps) {
  const browserStatus: CheckRowStatus = state.browserDeviceOk ? "passed" : "action_needed";
  const screenEval = checks.multiScreen
    ? screenStatusFromReport(state.screensReport, state.screensChecking)
    : { status: "passed" as CheckRowStatus };
  const vmEval = checks.virtualMachine
    ? vmStatusFromReport(state.vmReport)
    : { status: "passed" as CheckRowStatus };
  const devToolsStatus: CheckRowStatus = !checks.consoleLockdown
    ? "passed"
    : state.devToolsOpen
    ? "action_needed"
    : "passed";

  const runnerEval: { status: CheckRowStatus; message?: string } = !requiresRunner
    ? { status: "passed" }
    : runnerStatus === "ready"
    ? { status: "passed" }
    : runnerStatus === "timeout"
    ? { status: "failed", message: "The code runner didn't start. Try again." }
    : { status: "checking", message: "Preparing the code runner… this can take up to 2 minutes." };

  const allPassed =
    browserStatus === "passed" &&
    screenEval.status === "passed" &&
    vmEval.status === "passed" &&
    devToolsStatus === "passed" &&
    runnerEval.status === "passed";

  return (
    <div className="max-w-2xl mx-auto bg-surface-container-lowest border-2 border-on-surface rounded-2xl shadow-[6px_6px_0px_#1c1a24] p-6 sm:p-8 space-y-6">
      <div className="space-y-1">
        <span className="inline-block px-3 py-1 rounded-full bg-secondary text-on-secondary border border-on-surface font-label-sm uppercase tracking-wider font-bold">
          Pre-Exam Verification
        </span>
        <h1 className="font-headline-md text-headline-md text-on-surface pt-1">
          Environment Checks
        </h1>
        <p className="font-body-sm text-on-surface-variant">
          Complete all required checks before entering fullscreen to begin your exam.
        </p>
      </div>

      <div className="space-y-3">
        <div className="bg-surface-container border-2 border-on-surface rounded-xl p-4 shadow-[2px_2px_0px_#1c1a24] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="material-symbols-outlined text-secondary">laptop_mac</span>
            <span className="font-label-lg font-semibold text-on-surface">
              Browser and device
            </span>
          </div>
          <div className="flex items-center gap-2">
            {browserStatus === "action_needed" && onRecheckBrowser && (
              <button
                type="button"
                disabled={starting}
                onClick={onRecheckBrowser}
                className="px-4 py-1.5 rounded-full bg-primary-container text-on-primary-fixed border-2 border-on-surface shadow-[2px_2px_0px_#1c1a24] font-label-sm font-bold cursor-pointer disabled:opacity-50"
              >
                Recheck
              </button>
            )}
            <StatusPill status={browserStatus} />
          </div>
        </div>

        {checks.multiScreen && (
          <div className="bg-surface-container border-2 border-on-surface rounded-xl p-4 shadow-[2px_2px_0px_#1c1a24] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="material-symbols-outlined text-secondary">monitor</span>
                <span className="font-label-lg font-semibold text-on-surface">Screens</span>
              </div>
              <div className="flex items-center gap-2">
                {screenEval.status !== "passed" && (
                  <button
                    type="button"
                    disabled={state.screensChecking || starting}
                    onClick={onCheckScreens}
                    className="px-4 py-1.5 rounded-full bg-primary-container text-on-primary-fixed border-2 border-on-surface shadow-[2px_2px_0px_#1c1a24] font-label-sm font-bold cursor-pointer disabled:opacity-50"
                  >
                    {state.screensChecking
                      ? "Checking..."
                      : state.screensReport
                      ? "Recheck screens"
                      : "Check my screens"}
                  </button>
                )}
                <StatusPill status={screenEval.status} />
              </div>
            </div>
            {screenEval.message && (
              <p className="font-body-sm text-on-surface-variant">{screenEval.message}</p>
            )}
          </div>
        )}

        {checks.virtualMachine && (
          <div className="bg-surface-container border-2 border-on-surface rounded-xl p-4 shadow-[2px_2px_0px_#1c1a24] space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="material-symbols-outlined text-secondary">memory</span>
                <span className="font-label-lg font-semibold text-on-surface">
                  Virtual machine check
                </span>
              </div>
              <div className="flex items-center gap-2">
                {vmEval.status !== "passed" && onRecheckVm && (
                  <button
                    type="button"
                    disabled={starting}
                    onClick={onRecheckVm}
                    className="px-4 py-1.5 rounded-full bg-primary-container text-on-primary-fixed border-2 border-on-surface shadow-[2px_2px_0px_#1c1a24] font-label-sm font-bold cursor-pointer disabled:opacity-50"
                  >
                    Recheck
                  </button>
                )}
                <StatusPill status={vmEval.status} />
              </div>
            </div>
            {vmEval.message && (
              <p className="font-body-sm text-on-error-container font-medium">
                {vmEval.message}
              </p>
            )}
          </div>
        )}

        {checks.consoleLockdown && (
          <div className="bg-surface-container border-2 border-on-surface rounded-xl p-4 shadow-[2px_2px_0px_#1c1a24] space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="material-symbols-outlined text-secondary">code_off</span>
                <span className="font-label-lg font-semibold text-on-surface">
                  Developer tools closed
                </span>
              </div>
              <div className="flex items-center gap-2">
                {devToolsStatus === "action_needed" && onRecheckDevTools && (
                  <button
                    type="button"
                    disabled={starting}
                    onClick={onRecheckDevTools}
                    className="px-4 py-1.5 rounded-full bg-primary-container text-on-primary-fixed border-2 border-on-surface shadow-[2px_2px_0px_#1c1a24] font-label-sm font-bold cursor-pointer disabled:opacity-50"
                  >
                    Recheck
                  </button>
                )}
                <StatusPill status={devToolsStatus} />
              </div>
            </div>
            {devToolsStatus === "action_needed" && (
              <p className="font-body-sm text-on-error-container">
                Close browser developer tools, then click Recheck to continue.
              </p>
            )}
          </div>
        )}

        {requiresRunner && (
          <div className="bg-surface-container border-2 border-on-surface rounded-xl p-4 shadow-[2px_2px_0px_#1c1a24] space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="material-symbols-outlined text-secondary">terminal</span>
                <span className="font-label-lg font-semibold text-on-surface">
                  Code runner
                </span>
              </div>
              <div className="flex items-center gap-2">
                {runnerStatus === "timeout" && onRetryRunner && (
                  <button
                    type="button"
                    disabled={starting}
                    onClick={onRetryRunner}
                    className="px-4 py-1.5 rounded-full bg-primary-container text-on-primary-fixed border-2 border-on-surface shadow-[2px_2px_0px_#1c1a24] font-label-sm font-bold cursor-pointer disabled:opacity-50"
                  >
                    Retry
                  </button>
                )}
                <StatusPill status={runnerEval.status} />
              </div>
            </div>
            {runnerEval.message && (
              <p
                className={`font-body-sm ${
                  runnerStatus === "timeout"
                    ? "text-on-error-container font-medium"
                    : "text-on-surface-variant"
                }`}
              >
                {runnerEval.message}
              </p>
            )}
          </div>
        )}
      </div>

      {blockedMessage && (
        <div
          role="alert"
          className="bg-error-container text-on-error-container border-2 border-on-surface rounded-xl p-3 font-body-sm font-semibold"
        >
          {blockedMessage}
        </div>
      )}

      {beginError && (
        <div
          role="alert"
          className="bg-error-container text-on-error-container border-2 border-on-surface rounded-xl p-3 font-body-sm font-semibold"
        >
          {beginError}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <button
          type="button"
          disabled={starting}
          onClick={onBack}
          className="min-h-[48px] px-5 py-2.5 rounded-full bg-surface-container border-2 border-on-surface font-label-md font-bold cursor-pointer disabled:opacity-50"
        >
          ← Review rules
        </button>
        <button
          type="button"
          disabled={!allPassed || Boolean(blockedMessage) || starting}
          onClick={onBeginExam}
          className="min-h-[48px] px-7 py-3 rounded-full bg-secondary text-on-secondary border-2 border-on-surface shadow-[3px_3px_0px_#1c1a24] font-label-lg font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {starting ? "Starting..." : "Begin exam"}
        </button>
      </div>
    </div>
  );
}
