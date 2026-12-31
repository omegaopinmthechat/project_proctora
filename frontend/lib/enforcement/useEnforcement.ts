"use client";

import { useEffect, useRef, useState } from "react";
import { ApiError } from "../api";
import { quizTakerApi } from "../quizApi";
import { ATTEMPT_POLL_MS } from "./constants";
import { startScreenMonitor, type ScreenViolationReason } from "./device";
import { startConsoleLockdown } from "./lockdown";
import type { EnforcementScreenKind } from "../../components/enforcement/EnforcementStatusScreen";
import type { TakerAttempt } from "../types";

export interface UseEnforcementOptions {
  attempt: TakerAttempt | null;
  modeVariant: "standalone" | "exam_tab";
  /** Provided by /exam/[slug] when lockdown was already mounted at the exam route root. */
  externalDevToolsOpen?: boolean;
  onViolation: (type: "multi_screen_detected" | "devtools_detected") => void;
  onConflictScreen: (kind: EnforcementScreenKind, details?: unknown) => void;
  onEndedElsewhere: () => void;
  onFinalized: () => void;
}

export function useEnforcement(options: UseEnforcementOptions): {
  devToolsOpen: boolean;
  multiScreenBlocked: boolean;
  multiScreenReason: ScreenViolationReason | null;
} {
  const {
    attempt,
    modeVariant,
    externalDevToolsOpen,
    onViolation,
    onConflictScreen,
    onEndedElsewhere,
    onFinalized,
  } = options;

  const [localDevToolsOpen, setLocalDevToolsOpen] = useState(false);
  const [multiScreenBlocked, setMultiScreenBlocked] = useState(false);
  const [multiScreenReason, setMultiScreenReason] = useState<ScreenViolationReason | null>(null);

  const callbacksRef = useRef({
    onViolation,
    onConflictScreen,
    onEndedElsewhere,
    onFinalized,
  });

  useEffect(() => {
    callbacksRef.current = {
      onViolation,
      onConflictScreen,
      onEndedElsewhere,
      onFinalized,
    };
  }, [onConflictScreen, onEndedElsewhere, onFinalized, onViolation]);

  const isInProgress = attempt?.status === "in_progress";
  const attemptId = attempt?.attemptId ?? null;
  const isProctored = Boolean(attempt?.proctor);
  const checkMultiScreen = Boolean(attempt?.enforcement?.checkMultiScreen);
  const consoleLockdown = Boolean(attempt?.enforcement?.consoleLockdown);

  // Install console lockdown directly for non-exam_tab proctored attempts when consoleLockdown is enabled.
  useEffect(() => {
    if (!isInProgress || !attemptId || !consoleLockdown || modeVariant === "exam_tab") {
      return;
    }

    const ctrl = startConsoleLockdown({
      onDevToolsOpenChange: (open) => {
        setLocalDevToolsOpen(open);
      },
    });
    const syncTimer = window.setTimeout(() => {
      setLocalDevToolsOpen(ctrl.isOpen());
    }, 0);

    return () => {
      window.clearTimeout(syncTimer);
      ctrl.stop();
      setLocalDevToolsOpen(false);
    };
  }, [attemptId, consoleLockdown, isInProgress, modeVariant]);

  const effectiveDevToolsOpen = !consoleLockdown
    ? false
    : modeVariant === "exam_tab"
    ? Boolean(externalDevToolsOpen)
    : localDevToolsOpen;

  // Report one counted devtools_detected event on each closed -> open transition while in progress.
  const prevDevToolsOpenRef = useRef(false);
  useEffect(() => {
    if (!isInProgress || !consoleLockdown) {
      prevDevToolsOpenRef.current = false;
      return;
    }
    if (!prevDevToolsOpenRef.current && effectiveDevToolsOpen) {
      callbacksRef.current.onViolation("devtools_detected");
    }
    prevDevToolsOpenRef.current = effectiveDevToolsOpen;
  }, [consoleLockdown, effectiveDevToolsOpen, isInProgress]);

  // Continuous screen monitor during attempt (extended/multi-screen lock + display modification).
  useEffect(() => {
    if (!isInProgress || !checkMultiScreen) {
      const resetTimer = window.setTimeout(() => {
        setMultiScreenBlocked(false);
        setMultiScreenReason(null);
      }, 0);
      return () => {
        window.clearTimeout(resetTimer);
      };
    }
    return startScreenMonitor({
      onViolation: () => {
        callbacksRef.current.onViolation("multi_screen_detected");
      },
      onBlockedChange: (blocked, reason) => {
        setMultiScreenBlocked(blocked);
        setMultiScreenReason(reason);
      },
    });
  }, [checkMultiScreen, isInProgress]);

  // Poll GET /api/attempts/:id every ATTEMPT_POLL_MS for proctored attempts (§6.6).
  useEffect(() => {
    if (!isInProgress || !isProctored || !attemptId) return;

    let cancelled = false;
    const poll = async () => {
      if (cancelled) return;
      try {
        const res = await quizTakerApi.getAttempt(attemptId);
        if (cancelled) return;
        if (res.status !== "in_progress") {
          if (res.terminationReason === "terminated_from_other_device") {
            callbacksRef.current.onEndedElsewhere();
          } else {
            callbacksRef.current.onFinalized();
          }
        }
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError) {
          if (
            err.code === "ATTEMPT_ON_ANOTHER_DEVICE" ||
            err.code === "ATTEMPT_TAB_REPLACED" ||
            err.code === "EXAM_TAB_REQUIRED"
          ) {
            callbacksRef.current.onConflictScreen(err.code, err.details);
            return;
          }
          if (err.code === "ATTEMPT_NOT_ACTIVE" || err.code === "ATTEMPT_EXPIRED") {
            const reason = (err.details as { terminationReason?: string } | undefined)
              ?.terminationReason;
            if (reason === "terminated_from_other_device") {
              callbacksRef.current.onEndedElsewhere();
            } else {
              callbacksRef.current.onFinalized();
            }
          }
        }
      }
    };

    const timer = window.setInterval(() => {
      void poll();
    }, ATTEMPT_POLL_MS);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [attemptId, isInProgress, isProctored]);

  return {
    devToolsOpen: effectiveDevToolsOpen,
    multiScreenBlocked,
    multiScreenReason,
  };
}
