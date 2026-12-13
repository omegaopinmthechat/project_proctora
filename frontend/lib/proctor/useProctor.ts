"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  ProctorEventType,
  ProctorMode,
  TakerAttempt,
  TerminationReason,
} from "../types";
import {
  consumeProctorStartHandoff,
  exitAppFullscreen,
  getFullscreenElement,
  requestAppFullscreen,
} from "./fullscreen";
import {
  attachKeyGuard,
  isCountableProctorEvent,
  type KeyDetailClass,
} from "./keyGuard";
import { createProctorReporter, type ProctorReporter } from "./reporter";
import { createWakeLockManager, type WakeLockManager } from "./wakeLock";
import {
  canAllowEditorPaste,
  isInsideAllowedEditorRegion,
  readSelectedTextInRegion,
  recordInternalEditorCopy,
  resetInternalEditorClipboard,
} from "../enforcement/editorClipboard";

export type ProctorUiState = "inert" | "gate" | "running" | "warning" | "terminated";
export type WarningKind = "fullscreen" | "other";

interface InitialProctorMountState {
  uiState: ProctorUiState;
  shouldReportUnsupported: boolean;
  shouldReportEnter: boolean;
}

function computeInitialState(attempt: TakerAttempt | null): InitialProctorMountState {
  if (!attempt || !attempt.proctor || attempt.status !== "in_progress") {
    return {
      uiState: "inert",
      shouldReportUnsupported: false,
      shouldReportEnter: false,
    };
  }

  const handoff = consumeProctorStartHandoff(attempt.attemptId);
  if (handoff.arrivedFromStart) {
    if (attempt.proctor.mode === "monitor_only") {
      return {
        uiState: "running",
        shouldReportUnsupported: handoff.shouldReportUnsupported,
        shouldReportEnter: false,
      };
    }
    if (getFullscreenElement() !== null) {
      return {
        uiState: "running",
        shouldReportUnsupported: false,
        shouldReportEnter: true,
      };
    }
  }

  return {
    uiState: "gate",
    shouldReportUnsupported: false,
    shouldReportEnter: false,
  };
}

export function useProctor(options: {
  attempt: TakerAttempt | null;
  onAttemptFinalized: () => void;
  onAttemptConflict?: (code: string, details?: unknown) => void;
}) {
  const { attempt, onAttemptFinalized, onAttemptConflict } = options;
  const attemptId = attempt?.attemptId ?? null;
  const proctorInfo = attempt?.proctor ?? null;
  const mode: ProctorMode | null = proctorInfo?.mode ?? null;

  const [initialMount] = useState<InitialProctorMountState>(() =>
    computeInitialState(attempt),
  );

  const [uiState, setUiState] = useState<ProctorUiState>(initialMount.uiState);
  const [violationCount, setViolationCount] = useState<number>(
    proctorInfo?.violationCount ?? 0,
  );
  const [maxViolations, setMaxViolations] = useState<number>(
    proctorInfo?.maxViolations ?? 0,
  );
  const [isRecording, setIsRecording] = useState(false);
  const [warningKind, setWarningKind] = useState<WarningKind>("other");
  const [terminationReason, setTerminationReason] = useState<TerminationReason | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const uiStateRef = useRef<ProctorUiState>(initialMount.uiState);
  const initialMountRef = useRef<InitialProctorMountState>(initialMount);
  const reporterRef = useRef<ProctorReporter | null>(null);
  const wakeLockRef = useRef<WakeLockManager | null>(null);
  const detachListenersRef = useRef<(() => void) | null>(null);
  const finalCallbackRef = useRef(onAttemptFinalized);
  const conflictCallbackRef = useRef(onAttemptConflict);
  const initialReportedRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      window.setTimeout(() => {
        if (!mountedRef.current) {
          void exitAppFullscreen();
        }
      }, 150);
    };
  }, []);

  const isMonitoringActive = Boolean(
    attemptId &&
      mode &&
      (uiState === "gate" || uiState === "running" || uiState === "warning"),
  );

  const setStateSynced = useCallback((next: ProctorUiState) => {
    uiStateRef.current = next;
    setUiState(next);
  }, []);

  useEffect(() => {
    finalCallbackRef.current = onAttemptFinalized;
    conflictCallbackRef.current = onAttemptConflict;
  }, [onAttemptConflict, onAttemptFinalized]);

  // Synchronize initial state when `attempt` arrives asynchronously after mount.
  const syncedAttemptIdRef = useRef<string | null>(attempt?.attemptId ?? null);
  useEffect(() => {
    if (!attempt) return;
    if (syncedAttemptIdRef.current === attempt.attemptId) return;
    syncedAttemptIdRef.current = attempt.attemptId;

    const computed = computeInitialState(attempt);
    initialMountRef.current = computed;
    const timer = window.setTimeout(() => {
      setViolationCount(attempt.proctor?.violationCount ?? 0);
      setMaxViolations(attempt.proctor?.maxViolations ?? 0);
      setStateSynced(computed.uiState);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [attempt, setStateSynced]);

  const cleanupMonitoring = useCallback(async (exitFullscreenAfterRemoval: boolean) => {
    detachListenersRef.current?.();
    detachListenersRef.current = null;
    reporterRef.current?.stop();
    reporterRef.current = null;
    await wakeLockRef.current?.release();
    wakeLockRef.current = null;
    resetInternalEditorClipboard();
    if (exitFullscreenAfterRemoval) {
      await exitAppFullscreen();
    }
  }, []);

  useEffect(() => {
    if (!attemptId || !mode || !isMonitoringActive) {
      return;
    }

    const wakeLock = createWakeLockManager();
    wakeLockRef.current = wakeLock;

    const reporter = createProctorReporter({
      attemptId,
      onProctorUpdate: (next) => {
        setViolationCount(next.violationCount);
        setMaxViolations(next.maxViolations);
        setIsRecording(false);
        if (next.terminated) {
          setTerminationReason(next.terminationReason ?? "proctor_violation_limit");
          setStateSynced("terminated");
          void cleanupMonitoring(true);
        }
      },
      onAttemptInactive: (info) => {
        setStateSynced("inert");
        void cleanupMonitoring(true).then(() => {
          if (info && conflictCallbackRef.current) {
            conflictCallbackRef.current(info.code, info.details);
            return;
          }
          finalCallbackRef.current();
        });
      },
    });
    reporterRef.current = reporter;

    const handleReportedEvent = (
      type: ProctorEventType,
      detail?: string,
      detailClass?: KeyDetailClass | null,
    ) => {
      const countedType = isCountableProctorEvent(mode, type, detailClass);
      if (countedType && uiStateRef.current === "running") {
        setWarningKind(type === "fullscreen_exit" ? "fullscreen" : "other");
        setActionError(null);
        setIsRecording(true);
        setStateSynced("warning");
      }
      reporter.report(type, detail);
    };

    const onFullscreenChange = () => {
      if (getFullscreenElement()) {
        handleReportedEvent("fullscreen_enter");
      } else {
        handleReportedEvent("fullscreen_exit");
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        handleReportedEvent("tab_hidden");
        reporter.flushKeepalive();
      } else {
        handleReportedEvent("tab_visible");
        void wakeLock.reacquireIfVisible();
      }
    };

    const onWindowBlur = () => handleReportedEvent("window_blur");
    const onWindowFocus = () => handleReportedEvent("window_focus");

    const onCopy = (e: ClipboardEvent) => {
      if (isInsideAllowedEditorRegion(e.target)) {
        const selected = readSelectedTextInRegion(e.target);
        if (selected.length > 0) {
          recordInternalEditorCopy(selected);
        }
        return;
      }
      e.preventDefault();
      handleReportedEvent("copy");
    };

    const onCut = (e: ClipboardEvent) => {
      if (isInsideAllowedEditorRegion(e.target)) {
        const selected = readSelectedTextInRegion(e.target);
        if (selected.length > 0) {
          recordInternalEditorCopy(selected);
        }
      }
    };

    const onPaste = (e: ClipboardEvent) => {
      if (isInsideAllowedEditorRegion(e.target)) {
        const pasted = e.clipboardData?.getData("text/plain") ?? "";
        if (canAllowEditorPaste(pasted)) {
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        handleReportedEvent("paste");
        return;
      }
      e.preventDefault();
      handleReportedEvent("paste");
    };

    const onDrop = (e: DragEvent) => {
      if (isInsideAllowedEditorRegion(e.target)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    const onPageHide = () => {
      reporter.flushKeepalive();
    };

    const detachKeys = attachKeyGuard({
      mode,
      onBlockedKey: ({ keyClass, detail }) => {
        handleReportedEvent("key_blocked", detail, keyClass);
      },
    });

    document.addEventListener("fullscreenchange", onFullscreenChange);
    document.addEventListener("webkitfullscreenchange", onFullscreenChange);
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("blur", onWindowBlur);
    window.addEventListener("focus", onWindowFocus);
    document.addEventListener("copy", onCopy, true);
    document.addEventListener("cut", onCut, true);
    document.addEventListener("paste", onPaste, true);
    document.addEventListener("drop", onDrop, true);
    document.addEventListener("contextmenu", onContextMenu, true);
    window.addEventListener("pagehide", onPageHide);

    const detachAll = () => {
      detachKeys();
      document.removeEventListener("fullscreenchange", onFullscreenChange);
      document.removeEventListener("webkitfullscreenchange", onFullscreenChange);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("blur", onWindowBlur);
      window.removeEventListener("focus", onWindowFocus);
      document.removeEventListener("copy", onCopy, true);
      document.removeEventListener("cut", onCut, true);
      document.removeEventListener("paste", onPaste, true);
      document.removeEventListener("drop", onDrop, true);
      document.removeEventListener("contextmenu", onContextMenu, true);
      window.removeEventListener("pagehide", onPageHide);
      resetInternalEditorClipboard();
    };
    detachListenersRef.current = detachAll;

    if (uiStateRef.current === "running") {
      void wakeLock.acquire();
      if (!initialReportedRef.current) {
        initialReportedRef.current = true;
        if (initialMountRef.current.shouldReportUnsupported) {
          reporter.report("fullscreen_unsupported");
        } else if (initialMountRef.current.shouldReportEnter) {
          reporter.report("fullscreen_enter");
        }
      }
    }

    return () => {
      detachListenersRef.current = null;
      detachAll();
      reporter.stop();
      reporterRef.current = null;
      void wakeLock.release();
      wakeLockRef.current = null;
    };
  }, [attemptId, mode, isMonitoringActive, setStateSynced, cleanupMonitoring]);

  const resumeFromGate = useCallback(async () => {
    if (!mode || uiStateRef.current !== "gate") return;
    setActionError(null);

    if (mode === "fullscreen") {
      const entered = await requestAppFullscreen();
      if (!entered || getFullscreenElement() === null) {
        reporterRef.current?.report("fullscreen_failed");
        setActionError("Couldn't enter fullscreen. Tap to try again.");
        return;
      }
    }

    if (typeof document !== "undefined" && document.visibilityState !== "visible") {
      return;
    }

    setStateSynced("running");
    void wakeLockRef.current?.acquire();
    reporterRef.current?.report("attempt_resumed");
  }, [mode, setStateSynced]);

  const acknowledgeWarning = useCallback(async () => {
    if (!mode || uiStateRef.current !== "warning") return;
    setActionError(null);

    if (typeof document !== "undefined" && document.visibilityState !== "visible") {
      return;
    }

    if (mode === "fullscreen" && getFullscreenElement() === null) {
      const entered = await requestAppFullscreen();
      if (!entered || getFullscreenElement() === null) {
        reporterRef.current?.report("fullscreen_failed");
        setActionError("Couldn't enter fullscreen. Tap to try again.");
        return;
      }
    }

    setStateSynced("running");
    void wakeLockRef.current?.reacquireIfVisible();
  }, [mode, setStateSynced]);

  const releaseForFinish = useCallback(async () => {
    setStateSynced("inert");
    await cleanupMonitoring(true);
  }, [cleanupMonitoring, setStateSynced]);

  const reportEnforcementViolation = useCallback(
    (type: "multi_screen_detected" | "devtools_detected") => {
      if (!attemptId || !mode) return;
      if (uiStateRef.current === "inert" || uiStateRef.current === "terminated") return;
      if (uiStateRef.current === "running") {
        setWarningKind("other");
        setActionError(null);
        setIsRecording(true);
        setStateSynced("warning");
      }
      reporterRef.current?.report(type);
    },
    [attemptId, mode, setStateSynced],
  );

  return {
    uiState,
    mode,
    violationCount,
    maxViolations,
    isRecording,
    warningKind,
    terminationReason,
    actionError,
    isContentBlocked: uiState === "gate" || uiState === "warning",
    resumeFromGate,
    acknowledgeWarning,
    releaseForFinish,
    reportEnforcementViolation,
  };
}
