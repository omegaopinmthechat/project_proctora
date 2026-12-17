"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import RequireAuth from "../../../components/ui/RequireAuth";
import DoodleBackground from "../../../components/ui/DoodleBackground";
import { ErrorState } from "../../../components/ui/StateViews";
import { PreExamReadinessSkeleton } from "../../../components/ui/PageSkeletons";
import RulesScreen from "../../../components/proctor/RulesScreen";
import EnforcementStatusScreen, {
  type EnforcementScreenKind,
} from "../../../components/enforcement/EnforcementStatusScreen";
import { ApiError } from "../../../lib/api";
import { quizTakerApi } from "../../../lib/quizApi";
import { openExamTab } from "../../../lib/enforcement/launcher";
import {
  detectDeviceClass,
  probeVm,
  requestScreenReport,
} from "../../../lib/enforcement/device";
import {
  exitAppFullscreen,
  getFullscreenElement,
  isFullscreenSupported,
  markProctorStartHandoff,
  requestAppFullscreen,
} from "../../../lib/proctor/fullscreen";
import type { DeviceClass, DeviceReport, TakerQuizInfo } from "../../../lib/types";
import { useRunnerStatus } from "../../../lib/coding/useRunnerStatus";
import { summarizeQuestionCounts } from "../../../lib/coding/questionCount";
import { RunnerGate } from "../../../components/coding/RunnerGate";

const subscribeNoop = () => () => {};

const BLOCKED_LABELS: Record<string, string> = {
  QUIZ_NOT_OPEN: "This quiz has not opened yet.",
  QUIZ_CLOSED: "The availability window for this quiz has closed.",
  MAX_ATTEMPTS_REACHED: "You have reached the maximum number of attempts for this quiz.",
};

export default function QuizEntryPage() {
  const params = useParams<{ slug: string }>();
  const router = useRouter();
  const slug = params.slug;

  const deviceClass = useSyncExternalStore<DeviceClass>(
    subscribeNoop,
    () => detectDeviceClass().deviceClass,
    () => "desktop",
  );
  const maxTouchPoints = useSyncExternalStore(
    subscribeNoop,
    () => detectDeviceClass().maxTouchPoints,
    () => 0,
  );

  const [info, setInfo] = useState<TakerQuizInfo | null>(null);
  const [state, setState] = useState<"loading" | "error" | "forbidden" | "success">("loading");
  const [errorMsg, setErrorMsg] = useState("");
  const [starting, setStarting] = useState(false);

  const [launcherScreen, setLauncherScreen] = useState<"none" | "popup_blocked" | "launched">(
    "none",
  );
  const [blockedKind, setBlockedKind] = useState<EnforcementScreenKind | null>(null);
  const [otherAttemptId, setOtherAttemptId] = useState<string | null>(null);
  const [terminateLoading, setTerminateLoading] = useState(false);
  const [terminateError, setTerminateError] = useState("");

  const needsPreStartRunnerGate = Boolean(
    state === "success" &&
      blockedKind === null &&
      launcherScreen === "none" &&
      info &&
      info.requiresRunner &&
      info.canStart &&
      (!info.proctored || !(deviceClass === "desktop" && (info.checks?.newTab ?? false))),
  );
  const runner = useRunnerStatus({ enabled: needsPreStartRunnerGate });
  const launchedAtRef = useRef<number>(0);
  const launchedAttemptIdRef = useRef<string | null>(null);
  const launcherRedirectedRef = useRef<boolean>(false);

  const loadInfo = useCallback(async () => {
    setErrorMsg("");
    try {
      const data = await quizTakerApi.getBySlug(slug);
      setInfo(data);
      setState("success");
    } catch (err) {
      if (err instanceof ApiError && err.code === "NOT_ELIGIBLE") {
        setState("forbidden");
      } else {
        setErrorMsg(err instanceof ApiError ? err.message : "Failed to load quiz.");
        setState("error");
      }
    }
  }, [slug]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadInfo();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadInfo]);

  const handleOpenExamTabSync = () => {
    const opened = openExamTab(slug);
    if (!opened) {
      setLauncherScreen("popup_blocked");
      return;
    }
    launchedAtRef.current = Date.now();
    launchedAttemptIdRef.current = null;
    launcherRedirectedRef.current = false;
    setLauncherScreen("launched");
  };

  // Detect exam completion on the original tab even for short attempts (< EXAM_LOCK_POLL_MS)
  useEffect(() => {
    if (launcherScreen !== "launched" || !info?.id) return;
    let cancelled = false;
    const targetQuizId = info.id;

    const checkExamStatus = async () => {
      if (cancelled || launcherRedirectedRef.current) return;
      try {
        const res = await quizTakerApi.getActiveAttempt(true);
        if (cancelled || launcherRedirectedRef.current) return;
        if (res.active) {
          launchedAttemptIdRef.current = res.active.attemptId;
          return;
        }
        if (launchedAttemptIdRef.current) {
          launcherRedirectedRef.current = true;
          router.replace(`/attempts/${launchedAttemptIdRef.current}/result`);
          return;
        }

        // Fallback if the attempt both started and finished between polls
        const history = await quizTakerApi.listHistory(1, 5);
        if (cancelled || launcherRedirectedRef.current) return;
        const thresholdMs = launchedAtRef.current - 5_000;
        const matched = history.data.find((item) => {
          if (item.quizId !== targetQuizId || item.status === "in_progress") return false;
          const startedMs = new Date(item.startedAt).getTime();
          const submittedMs = item.submittedAt ? new Date(item.submittedAt).getTime() : 0;
          return startedMs >= thresholdMs || submittedMs >= thresholdMs;
        });
        if (matched) {
          launcherRedirectedRef.current = true;
          router.replace(`/attempts/${matched.attemptId}/result`);
        }
      } catch {
        // Ignore transient poll errors while waiting on the exam tab.
      }
    };

    const pollTimer = window.setInterval(() => {
      void checkExamStatus();
    }, 2000);
    const onFocus = () => {
      void checkExamStatus();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void checkExamStatus();
      }
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelled = true;
      window.clearInterval(pollTimer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [info?.id, launcherScreen, router]);

  const handleStartOrResume = async () => {
    if (!info) return;
    setErrorMsg("");
    setBlockedKind(null);

    if (!info.proctored) {
      setStarting(true);
      try {
        const attempt = await quizTakerApi.startAttempt(info.id);
        router.push(`/attempts/${attempt.attemptId}`);
      } catch (err) {
        setErrorMsg(err instanceof ApiError ? err.message : "Could not start attempt.");
        setStarting(false);
      }
      return;
    }

    const checks = info.checks ?? {
      multiScreen: false,
      virtualMachine: false,
      newTab: false,
      consoleLockdown: false,
    };

    // Desktop + newTab enabled -> launch dedicated /exam/[slug] tab synchronously inside click handler (§6.3)
    if (deviceClass === "desktop" && checks.newTab) {
      handleOpenExamTabSync();
      return;
    }

    const anyToggleOn =
      checks.multiScreen || checks.virtualMachine || checks.newTab || checks.consoleLockdown;

    // Proctored same-tab flow (§6.1): requestFullscreen synchronously FIRST before any network call
    const fullscreenSupported = isFullscreenSupported();
    setStarting(true);
    if (fullscreenSupported) {
      const entered = await requestAppFullscreen();
      if (!entered || getFullscreenElement() === null) {
        setErrorMsg("Couldn't enter fullscreen. Tap to try again.");
        setStarting(false);
        return;
      }
    }

    let devicePayload: DeviceReport | undefined;
    if (anyToggleOn) {
      if (deviceClass === "mobile_tablet") {
        devicePayload = { deviceClass, maxTouchPoints };
      } else {
        devicePayload = {
          deviceClass,
          maxTouchPoints,
          ...(checks.multiScreen ? { screens: await requestScreenReport() } : {}),
          ...(checks.virtualMachine ? { vm: probeVm() } : {}),
        };
      }
    }

    try {
      const attempt = await quizTakerApi.startAttempt(info.id, {
        fullscreenSupported,
        proctoringAcknowledged: true,
        ...(devicePayload ? { device: devicePayload } : {}),
      });
      markProctorStartHandoff(attempt.attemptId, {
        isCreatedMonitorOnly: !fullscreenSupported && !attempt.resumed,
      });
      router.push(`/attempts/${attempt.attemptId}`);
    } catch (err) {
      if (fullscreenSupported) {
        await exitAppFullscreen();
      }
      setStarting(false);
      if (err instanceof ApiError) {
        if (err.code === "ATTEMPT_ON_ANOTHER_DEVICE") {
          const details = err.details as { attemptId?: string } | undefined;
          setOtherAttemptId(details?.attemptId ?? null);
          setTerminateError("");
          setBlockedKind("ATTEMPT_ON_ANOTHER_DEVICE");
          return;
        }
        if (
          err.code === "SCREEN_CHECK_UNAVAILABLE" ||
          err.code === "MULTIPLE_SCREENS" ||
          err.code === "VIRTUAL_MACHINE_DETECTED"
        ) {
          setBlockedKind(err.code);
          return;
        }
        setErrorMsg(err.message);
        return;
      }
      setErrorMsg("Could not start attempt.");
    }
  };

  const handleTerminateOtherDevice = async () => {
    if (!otherAttemptId) return;
    setTerminateLoading(true);
    setTerminateError("");
    try {
      await quizTakerApi.terminateAttempt(otherAttemptId);
      setBlockedKind(null);
      setOtherAttemptId(null);
      await loadInfo();
    } catch (err) {
      setTerminateError(
        err instanceof ApiError ? err.message : "Could not terminate the other attempt.",
      );
    } finally {
      setTerminateLoading(false);
    }
  };

  const attemptsLeft =
    info && info.maxAttempts !== null
      ? Math.max(0, info.maxAttempts - info.attemptsUsed)
      : null;
  const qCounts = info
    ? summarizeQuestionCounts(info.questionCount, info.codingQuestionCount ?? 0)
    : null;

  return (
    <RequireAuth>
      <DoodleBackground className="pt-28 pb-16 px-4 sm:px-6">
        <div
          className={
            state === "loading" || info?.proctored
              ? "max-w-[1040px] mx-auto"
              : "max-w-2xl mx-auto"
          }
        >
          {state === "loading" && (
            <PreExamReadinessSkeleton label="Checking quiz access..." />
          )}

          {state === "forbidden" && (
            <div className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl shadow-[5px_5px_0px_#1c1a24] p-8 text-center space-y-4">
              <span className="material-symbols-outlined text-4xl text-tertiary">lock</span>
              <h1 className="font-headline-md text-headline-md text-on-surface">
                Not Eligible
              </h1>
              <p className="font-body-md text-on-surface-variant">
                Your email address is not on the allow-list for this quiz.
              </p>
              <Link
                href="/quizzes"
                className="inline-block px-5 py-2.5 rounded-full bg-primary-container border-2 border-on-surface font-label-md font-bold"
              >
                Browse Public Quizzes
              </Link>
            </div>
          )}

          {state === "error" && (
            <ErrorState
              message={errorMsg}
              onRetry={() => {
                setState("loading");
                void loadInfo();
              }}
            />
          )}

          {state === "success" && blockedKind !== null && (
            <EnforcementStatusScreen
              kind={blockedKind}
              quizSlug={slug}
              actionLoading={terminateLoading}
              actionError={terminateError}
              onRetry={
                blockedKind === "SCREEN_CHECK_UNAVAILABLE" ||
                blockedKind === "MULTIPLE_SCREENS"
                  ? () => setBlockedKind(null)
                  : undefined
              }
              onCancel={() => setBlockedKind(null)}
              onTerminateAndContinue={
                blockedKind === "ATTEMPT_ON_ANOTHER_DEVICE" && otherAttemptId
                  ? handleTerminateOtherDevice
                  : undefined
              }
            />
          )}

          {state === "success" && blockedKind === null && launcherScreen === "popup_blocked" && (
            <EnforcementStatusScreen
              kind="POPUP_BLOCKED"
              quizSlug={slug}
              onRetry={handleOpenExamTabSync}
            />
          )}

          {state === "success" && blockedKind === null && launcherScreen === "launched" && (
            <EnforcementStatusScreen
              kind="LAUNCHER_BLOCKED"
              quizSlug={slug}
              onOpenExamTab={handleOpenExamTabSync}
              onCancel={() => setLauncherScreen("none")}
            />
          )}

          {state === "success" &&
            blockedKind === null &&
            launcherScreen === "none" &&
            info &&
            info.proctored && (
              <RulesScreen
                info={info}
                blockedMessage={
                  !info.canStart
                    ? BLOCKED_LABELS[info.blockedReason ?? ""] ??
                      "This quiz cannot be started right now."
                    : null
                }
                errorMsg={errorMsg}
                starting={starting}
                requiresRunner={Boolean(info.requiresRunner)}
                runnerStatus={runner.status}
                onRetryRunner={runner.retry}
                onStart={() => void handleStartOrResume()}
              />
            )}

          {state === "success" &&
            blockedKind === null &&
            launcherScreen === "none" &&
            info &&
            !info.proctored && (
              <div className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl shadow-[5px_5px_0px_#1c1a24] p-8 space-y-6">
                <div className="flex flex-wrap items-center gap-2">
                  {info.topic && (
                    <span className="px-3 py-0.5 rounded-full bg-secondary-fixed text-on-secondary-fixed font-label-sm">
                      {info.topic}
                    </span>
                  )}
                  {info.difficulty && (
                    <span className="px-3 py-0.5 rounded-full bg-surface-container font-label-sm capitalize">
                      {info.difficulty}
                    </span>
                  )}
                </div>

                <div>
                  <h1 className="font-headline-xl text-headline-xl text-on-surface">
                    {info.title}
                  </h1>
                  {info.description && (
                    <p className="font-body-lg text-on-surface-variant mt-2">
                      {info.description}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-surface-container p-4 rounded-xl border border-on-surface/30">
                  <div>
                    <p className="font-label-sm text-on-surface-variant uppercase">Timing</p>
                    <p className="font-label-lg font-bold">
                      {info.timed && info.durationSeconds
                        ? `${Math.round(info.durationSeconds / 60)} min`
                        : "Untimed"}
                    </p>
                  </div>
                  <div>
                    <p className="font-label-sm text-on-surface-variant uppercase">Questions</p>
                    <p className="font-label-lg font-bold">{qCounts?.total ?? 0}</p>
                    {qCounts?.breakdown && (
                      <p className="font-label-sm text-xs text-on-surface-variant">
                        {qCounts.breakdown}
                      </p>
                    )}
                  </div>
                  <div>
                    <p className="font-label-sm text-on-surface-variant uppercase">
                      Attempts Used
                    </p>
                    <p className="font-label-lg font-bold">{info.attemptsUsed}</p>
                  </div>
                  <div>
                    <p className="font-label-sm text-on-surface-variant uppercase">
                      Attempts Left
                    </p>
                    <p className="font-label-lg font-bold">
                      {attemptsLeft === null ? "Unlimited" : attemptsLeft}
                    </p>
                  </div>
                </div>

                {(info.opensAt || info.closesAt) && (
                  <div className="font-body-sm text-on-surface-variant space-y-1">
                    {info.opensAt && (
                      <p>Opens: {new Date(info.opensAt).toLocaleString()}</p>
                    )}
                    {info.closesAt && (
                      <p>Closes: {new Date(info.closesAt).toLocaleString()}</p>
                    )}
                  </div>
                )}

                {!info.canStart && (
                  <div
                    role="alert"
                    className="bg-error-container border-2 border-on-surface rounded-xl p-4 font-label-md text-on-error-container"
                  >
                    {BLOCKED_LABELS[info.blockedReason ?? ""] ??
                      "This quiz cannot be started right now."}
                  </div>
                )}

                {errorMsg && (
                  <div className="bg-red-100 border-2 border-on-surface rounded-xl p-3 font-body-sm">
                    {errorMsg}
                  </div>
                )}

                {info.requiresRunner && info.canStart && (
                  <RunnerGate status={runner.status} onRetry={runner.retry} />
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <Link
                    href="/quizzes"
                    className="px-5 py-2.5 rounded-full bg-surface-container border-2 border-on-surface font-label-md"
                  >
                    ← Back to Quizzes
                  </Link>

                  <button
                    type="button"
                    disabled={
                      !info.canStart ||
                      starting ||
                      (Boolean(info.requiresRunner) && runner.status !== "ready")
                    }
                    onClick={() => void handleStartOrResume()}
                    className="px-7 py-3 rounded-full bg-primary-container text-on-surface border-2 border-on-surface shadow-[3px_3px_0px_#1c1a24] font-label-lg font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {starting
                      ? "Starting..."
                      : info.hasActiveAttempt
                      ? "Resume Attempt →"
                      : "Start Quiz →"}
                  </button>
                </div>
              </div>
            )}
        </div>
      </DoodleBackground>
    </RequireAuth>
  );
}
