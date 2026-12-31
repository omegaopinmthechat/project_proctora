"use client";

import { useParams } from "next/navigation";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import RequireAuth from "../../../components/ui/RequireAuth";
import DoodleBackground from "../../../components/ui/DoodleBackground";
import RulesScreen from "../../../components/proctor/RulesScreen";
import SetupChecks, { type SetupChecksState } from "../../../components/enforcement/SetupChecks";
import EnforcementStatusScreen, {
  type EnforcementScreenKind,
} from "../../../components/enforcement/EnforcementStatusScreen";
import AttemptTakingClient from "../../../components/quiz/AttemptTakingClient";
import { ErrorState } from "../../../components/ui/StateViews";
import { PreExamReadinessSkeleton } from "../../../components/ui/PageSkeletons";
import { ApiError } from "../../../lib/api";
import { quizTakerApi } from "../../../lib/quizApi";
import {
  EXAM_CLOSE_DELAY_MS,
  EXAM_CLOSE_FALLBACK_MS,
} from "../../../lib/enforcement/constants";
import {
  detectDeviceClass,
  probeVm,
  requestScreenReport,
  startScreenMonitor,
} from "../../../lib/enforcement/device";
import {
  getOrCreateExamTabId,
  resetExamTabId,
} from "../../../lib/enforcement/examTab";
import {
  startConsoleLockdown,
  type LockdownController,
} from "../../../lib/enforcement/lockdown";
import {
  exitAppFullscreen,
  getFullscreenElement,
  isFullscreenSupported,
  markProctorStartHandoff,
  requestAppFullscreen,
} from "../../../lib/proctor/fullscreen";
import { useRunnerStatus } from "../../../lib/coding/useRunnerStatus";
import type {
  DeviceClass,
  DeviceReport,
  EnforcementChecks,
  TakerAttempt,
  TakerQuizInfo,
} from "../../../lib/types";

const subscribeNoop = () => () => {};

type ExamViewState =
  | "loading"
  | "error"
  | "forbidden"
  | "consent"
  | "setup"
  | "taking"
  | "finished"
  | "blocked";

const BLOCKED_LABELS: Record<string, string> = {
  QUIZ_NOT_OPEN: "This quiz has not opened yet.",
  QUIZ_CLOSED: "The availability window for this quiz has closed.",
  MAX_ATTEMPTS_REACHED: "You have reached the maximum number of attempts for this quiz.",
};

const EMPTY_CHECKS: EnforcementChecks = {
  multiScreen: false,
  virtualMachine: false,
  newTab: false,
  consoleLockdown: false,
};

function ExamTabContent() {
  const params = useParams<{ slug: string }>();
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

  const [viewState, setViewState] = useState<ExamViewState>("loading");
  const [info, setInfo] = useState<TakerQuizInfo | null>(null);
  const [attempt, setAttempt] = useState<TakerAttempt | null>(null);
  const [loadError, setLoadError] = useState("");
  const [beginError, setBeginError] = useState("");
  const [starting, setStarting] = useState(false);

  const [blockedKind, setBlockedKind] =
    useState<EnforcementScreenKind>("EXAM_TAB_REQUIRED");
  const [otherAttemptId, setOtherAttemptId] = useState<string | null>(null);
  const [terminateLoading, setTerminateLoading] = useState(false);
  const [terminateError, setTerminateError] = useState("");

  const [closeCountdown, setCloseCountdown] = useState(
    Math.ceil(EXAM_CLOSE_DELAY_MS / 1000),
  );
  const [closeFallbackReached, setCloseFallbackReached] = useState(false);
  const [finishedAttemptId, setFinishedAttemptId] = useState<string | null>(null);

  const [setupState, setSetupState] = useState<SetupChecksState>({
    browserDeviceOk: true,
    screensReport: null,
    screensChecking: false,
    vmReport: null,
    devToolsOpen: false,
  });

  const lockdownRef = useRef<LockdownController | null>(null);

  const runner = useRunnerStatus({
    enabled:
      (viewState === "setup" || viewState === "consent") &&
      Boolean(info?.requiresRunner) &&
      Boolean(info?.canStart),
  });

  const stopLockdown = useCallback(() => {
    lockdownRef.current?.stop();
    lockdownRef.current = null;
  }, []);

  const handleCheckScreens = useCallback(async () => {
    setSetupState((prev) => ({ ...prev, screensChecking: true }));
    const report = await requestScreenReport();
    setSetupState((prev) => ({
      ...prev,
      screensChecking: false,
      screensReport: report,
    }));
  }, []);

  const enterSetupStep = useCallback(
    (targetInfo: TakerQuizInfo) => {
      setBeginError("");
      const vmReport = targetInfo.checks?.virtualMachine ? probeVm() : null;
      setSetupState((prev) => ({
        ...prev,
        browserDeviceOk: true,
        vmReport,
        devToolsOpen: lockdownRef.current?.isOpen() ?? false,
      }));
      setViewState("setup");

      if (
        targetInfo.checks?.multiScreen &&
        typeof navigator !== "undefined" &&
        navigator.permissions &&
        typeof navigator.permissions.query === "function"
      ) {
        navigator.permissions
          .query({ name: "window-management" as PermissionName })
          .then((perm) => {
            if (perm.state === "granted") {
              void handleCheckScreens();
            }
          })
          .catch(() => {
            // Permission query unsupported; keep manual Check my screens button.
          });
      }
    },
    [handleCheckScreens],
  );

  const loadQuizInfo = useCallback(async () => {
    setLoadError("");
    getOrCreateExamTabId();
    try {
      const data = await quizTakerApi.getBySlug(slug);
      setInfo(data);
      const cls = detectDeviceClass().deviceClass;
      if (!data.proctored || !data.checks?.newTab || cls !== "desktop") {
        setBlockedKind("EXAM_TAB_REQUIRED");
        setViewState("blocked");
        return;
      }
      enterSetupStep(data);
    } catch (err) {
      if (err instanceof ApiError && err.code === "NOT_ELIGIBLE") {
        setViewState("forbidden");
      } else {
        setLoadError(err instanceof ApiError ? err.message : "Failed to load exam.");
        setViewState("error");
      }
    }
  }, [enterSetupStep, slug]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadQuizInfo();
    }, 0);
    return () => {
      window.clearTimeout(timer);
      stopLockdown();
      resetExamTabId();
    };
  }, [loadQuizInfo, stopLockdown]);

  // Keep SetupChecks screen status live so plugging a 2nd screen before Begin Exam flips it immediately.
  const screenCheckGranted =
    viewState === "setup" &&
    Boolean(info?.checks?.multiScreen) &&
    setupState.screensReport?.permission === "granted";

  useEffect(() => {
    if (!screenCheckGranted) return;
    let cancelled = false;
    const stop = startScreenMonitor({
      onViolation: () => {
        if (!cancelled) {
          void handleCheckScreens();
        }
      },
      onBlockedChange: () => {
        if (!cancelled) {
          void handleCheckScreens();
        }
      },
    });
    return () => {
      cancelled = true;
      stop();
    };
  }, [handleCheckScreens, screenCheckGranted]);

  // Install console lockdown on `/exam/[slug]` mount once checks.consoleLockdown is confirmed (§6.5)
  const shouldInstallLockdown =
    Boolean(info?.proctored && info?.checks?.consoleLockdown && deviceClass === "desktop") &&
    (viewState === "consent" || viewState === "setup" || viewState === "taking");

  useEffect(() => {
    if (!shouldInstallLockdown) {
      stopLockdown();
      return;
    }
    if (!lockdownRef.current) {
      const controller = startConsoleLockdown({
        onDevToolsOpenChange: (open) => {
          setSetupState((prev) => ({ ...prev, devToolsOpen: open }));
        },
      });
      lockdownRef.current = controller;
      const syncTimer = window.setTimeout(() => {
        setSetupState((prev) => ({ ...prev, devToolsOpen: controller.isOpen() }));
      }, 0);
      return () => {
        window.clearTimeout(syncTimer);
      };
    }
  }, [shouldInstallLockdown, stopLockdown]);

  // Auto-close countdown once finished or ended elsewhere (§6.3, P6)
  const shouldAutoClose =
    viewState === "finished" ||
    (viewState === "blocked" && blockedKind === "ENDED_ELSEWHERE");

  useEffect(() => {
    if (!shouldAutoClose) return;
    const totalSecs = Math.max(1, Math.ceil(EXAM_CLOSE_DELAY_MS / 1000));
    const startedAtMs = Date.now();
    let fallbackTimer: number | null = null;

    const tickTimer = window.setInterval(() => {
      const elapsed = Date.now() - startedAtMs;
      const remaining = Math.max(0, Math.ceil((EXAM_CLOSE_DELAY_MS - elapsed) / 1000));
      setCloseCountdown(remaining);
    }, 250);

    const closeTimer = window.setTimeout(() => {
      window.clearInterval(tickTimer);
      setCloseCountdown(0);
      try {
        window.close();
      } catch {
        // Ignore close error; fallback timer handles remaining-open UI.
      }
      fallbackTimer = window.setTimeout(() => {
        setCloseFallbackReached(true);
      }, EXAM_CLOSE_FALLBACK_MS);
    }, totalSecs * 1000);

    return () => {
      window.clearInterval(tickTimer);
      window.clearTimeout(closeTimer);
      if (fallbackTimer !== null) {
        window.clearTimeout(fallbackTimer);
      }
    };
  }, [shouldAutoClose]);

  const handleRecheckBrowser = useCallback(() => {
    const cls = detectDeviceClass().deviceClass;
    setSetupState((prev) => ({
      ...prev,
      browserDeviceOk: cls === "desktop",
    }));
  }, []);

  const handleRecheckVm = useCallback(() => {
    const vmReport = probeVm();
    setSetupState((prev) => ({
      ...prev,
      vmReport,
    }));
  }, []);

  const handleRecheckDevTools = useCallback(() => {
    const isOpen = lockdownRef.current?.checkNow() ?? false;
    setSetupState((prev) => ({
      ...prev,
      devToolsOpen: isOpen,
    }));
  }, []);

  const handleBeginExam = async () => {
    if (!info) return;
    setBeginError("");

    const checks = info.checks ?? EMPTY_CHECKS;
    const fsSupported = isFullscreenSupported();

    setStarting(true);
    // D14: requestFullscreen synchronously FIRST before any start network call
    if (fsSupported) {
      const entered = await requestAppFullscreen();
      if (!entered || getFullscreenElement() === null) {
        setBeginError("Couldn't enter fullscreen. Tap to try again.");
        setStarting(false);
        return;
      }
    } else {
      setBeginError("Fullscreen is required on desktop to begin this exam.");
      setStarting(false);
      return;
    }

    let liveScreensReport = setupState.screensReport;
    if (checks.multiScreen) {
      liveScreensReport = await requestScreenReport();
      setSetupState((prev) => ({
        ...prev,
        screensChecking: false,
        screensReport: liveScreensReport,
      }));
      if (
        liveScreensReport.isExtended === true ||
        (liveScreensReport.screenCount !== null && liveScreensReport.screenCount > 1)
      ) {
        await exitAppFullscreen();
        setBeginError("More than one screen is connected. Disconnect extra displays and try again.");
        setStarting(false);
        return;
      }
      if (
        !liveScreensReport.apiAvailable ||
        liveScreensReport.permission !== "granted" ||
        liveScreensReport.screenCount === null
      ) {
        await exitAppFullscreen();
        setBeginError("Screen verification is required before starting this exam.");
        setStarting(false);
        return;
      }
    }

    const devicePayload: DeviceReport = {
      deviceClass,
      maxTouchPoints,
      ...(checks.multiScreen && liveScreensReport
        ? { screens: liveScreensReport }
        : {}),
      ...(checks.virtualMachine && setupState.vmReport
        ? { vm: setupState.vmReport }
        : {}),
    };

    try {
      const started = await quizTakerApi.startAttempt(info.id, {
        fullscreenSupported: true,
        proctoringAcknowledged: true,
        device: devicePayload,
      });
      markProctorStartHandoff(started.attemptId, { isCreatedMonitorOnly: false });
      setAttempt(started);
      setStarting(false);
      setViewState("taking");
    } catch (err) {
      await exitAppFullscreen();
      setStarting(false);
      if (err instanceof ApiError) {
        if (err.code === "ATTEMPT_ON_ANOTHER_DEVICE") {
          const details = err.details as { attemptId?: string } | undefined;
          setOtherAttemptId(details?.attemptId ?? null);
          setTerminateError("");
          setBlockedKind("ATTEMPT_ON_ANOTHER_DEVICE");
          setViewState("blocked");
          return;
        }
        if (
          err.code === "ATTEMPT_TAB_REPLACED" ||
          err.code === "SCREEN_CHECK_UNAVAILABLE" ||
          err.code === "MULTIPLE_SCREENS" ||
          err.code === "VIRTUAL_MACHINE_DETECTED" ||
          err.code === "EXAM_TAB_REQUIRED"
        ) {
          setBlockedKind(err.code);
          setViewState("blocked");
          return;
        }
        setBeginError(err.message);
        return;
      }
      setBeginError("Could not start attempt. Please try again.");
    }
  };

  const handleTerminateOtherDevice = async () => {
    if (!otherAttemptId) return;
    setTerminateLoading(true);
    setTerminateError("");
    try {
      await quizTakerApi.terminateAttempt(otherAttemptId);
      setOtherAttemptId(null);
      await loadQuizInfo();
    } catch (err) {
      setTerminateError(
        err instanceof ApiError ? err.message : "Could not terminate the other attempt.",
      );
    } finally {
      setTerminateLoading(false);
    }
  };

  if (viewState === "taking" && attempt) {
    return (
      <AttemptTakingClient
        initialAttempt={attempt}
        quizSlug={slug}
        modeVariant="exam_tab"
        devToolsOpen={setupState.devToolsOpen}
        onAttemptFinished={(finishedId, outcome) => {
          void exitAppFullscreen();
          stopLockdown();
          setFinishedAttemptId(finishedId);
          setCloseCountdown(Math.ceil(EXAM_CLOSE_DELAY_MS / 1000));
          setCloseFallbackReached(false);
          if (outcome === "ended_elsewhere") {
            setBlockedKind("ENDED_ELSEWHERE");
            setViewState("blocked");
          } else {
            setViewState("finished");
          }
        }}
        onEnforcementError={(kind) => {
          void exitAppFullscreen();
          stopLockdown();
          setBlockedKind(kind);
          setViewState("blocked");
        }}
      />
    );
  }

  return (
    <DoodleBackground className="min-h-[100dvh] pt-12 pb-16 px-4 sm:px-6">
      <div className="max-w-[1040px] mx-auto">
        {viewState === "loading" && (
          <PreExamReadinessSkeleton label="Preparing dedicated exam tab..." />
        )}

        {viewState === "forbidden" && (
          <EnforcementStatusScreen kind="EXAM_TAB_REQUIRED" quizSlug={slug} />
        )}

        {viewState === "error" && (
          <div className="max-w-xl mx-auto">
            <ErrorState
              message={loadError}
              onRetry={() => {
                setViewState("loading");
                void loadQuizInfo();
              }}
            />
          </div>
        )}

        {viewState === "consent" && info && (
          <RulesScreen
            info={info}
            blockedMessage={
              !info.canStart
                ? BLOCKED_LABELS[info.blockedReason ?? ""] ??
                  "This quiz cannot be started right now."
                : null
            }
            errorMsg=""
            starting={false}
            onStart={() => enterSetupStep(info)}
          />
        )}

        {viewState === "setup" && info && (
          <SetupChecks
            checks={info.checks ?? EMPTY_CHECKS}
            state={setupState}
            blockedMessage={
              !info.canStart
                ? BLOCKED_LABELS[info.blockedReason ?? ""] ??
                  "This quiz cannot be started right now."
                : null
            }
            beginError={beginError}
            starting={starting}
            requiresRunner={Boolean(info.requiresRunner)}
            runnerStatus={runner.status}
            onRetryRunner={runner.retry}
            onRecheckBrowser={handleRecheckBrowser}
            onCheckScreens={() => void handleCheckScreens()}
            onRecheckVm={handleRecheckVm}
            onRecheckDevTools={handleRecheckDevTools}
            onBeginExam={() => void handleBeginExam()}
            onBack={() => setViewState("consent")}
          />
        )}

        {viewState === "finished" && (
          <EnforcementStatusScreen
            kind="EXAM_FINISHED"
            resultAttemptId={finishedAttemptId}
            secondsRemaining={closeCountdown}
            closeFallbackReached={closeFallbackReached}
          />
        )}

        {viewState === "blocked" && (
          <EnforcementStatusScreen
            kind={blockedKind}
            quizSlug={slug}
            closeFallbackReached={closeFallbackReached}
            actionLoading={terminateLoading}
            actionError={terminateError}
            onRetry={
              blockedKind === "SCREEN_CHECK_UNAVAILABLE" ||
              blockedKind === "MULTIPLE_SCREENS"
                ? () => (info ? enterSetupStep(info) : void loadQuizInfo())
                : undefined
            }
            onTerminateAndContinue={
              blockedKind === "ATTEMPT_ON_ANOTHER_DEVICE" && otherAttemptId
                ? handleTerminateOtherDevice
                : undefined
            }
          />
        )}
      </div>
    </DoodleBackground>
  );
}

export default function ExamTabPage() {
  return (
    <RequireAuth>
      <ExamTabContent />
    </RequireAuth>
  );
}
