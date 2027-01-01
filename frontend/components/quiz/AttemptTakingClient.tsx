"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import DoodleBackground from "../ui/DoodleBackground";
import QuizTakingWorkspace, { type SaveStatus } from "./QuizTakingWorkspace";
import TerminatedScreen from "../proctor/TerminatedScreen";
import EnforcementStatusScreen, {
  type EnforcementScreenKind,
} from "../enforcement/EnforcementStatusScreen";
import { ErrorState } from "../ui/StateViews";
import { LiveMcqExamSkeleton } from "../ui/PageSkeletons";
import { ApiError } from "../../lib/api";
import {
  clearMcqDraft,
  loadMcqDraft,
  saveMcqDraft,
} from "../../lib/attemptDraftStorage";
import { authApi, quizTakerApi } from "../../lib/quizApi";
import { useEnforcement } from "../../lib/enforcement/useEnforcement";
import { useProctor } from "../../lib/proctor/useProctor";
import { useServerTimer } from "../../lib/useServerTimer";
import { useRunnerStatus } from "../../lib/coding/useRunnerStatus";
import type {
  CodeLanguage,
  ProctorEventType,
  TakerAttempt,
} from "../../lib/types";

function isTakerAttempt(data: unknown): data is TakerAttempt {
  return Boolean(
    data && typeof data === "object" && (data as TakerAttempt).status === "in_progress",
  );
}

interface AttemptTakingClientProps {
  /** Provided on `/attempts/[attemptId]` when loading an attempt by URL id. */
  attemptId?: string;
  /** Provided on `/exam/[slug]` once `/attempts` creates/resumes an attempt inline. */
  initialAttempt?: TakerAttempt | null;
  /** Optional quiz slug (used on `/exam/[slug]` and for "Go to quiz page" link). */
  quizSlug?: string | null;
  /** `"exam_tab"` keeps the URL unchanged and notifies `onAttemptFinished` rather than pushing `/result`. */
  modeVariant?: "standalone" | "exam_tab";
  /** Optional external DevTools-open lock (wired in EN12 to disable Continue in overlay). */
  devToolsOpen?: boolean;
  onAttemptFinished?: (
    attemptId: string,
    outcome: "submitted" | "terminated" | "ended_elsewhere",
  ) => void;
  onEnforcementError?: (kind: EnforcementScreenKind) => void;
}

function hydrateAttemptWithLocalDraft(
  base: TakerAttempt,
): {
  hydrated: TakerAttempt;
  initialStatuses: Record<string, SaveStatus>;
  initialMarkedIds: string[];
} {
  const draft = loadMcqDraft(base.attemptId);
  const mergedAnswers: Record<string, string[]> = {
    ...(base.answers ?? {}),
    ...(draft?.answers ?? {}),
  };
  const markedSet = new Set(draft?.markedIds ?? []);
  const initialStatuses: Record<string, SaveStatus> = {};
  for (const qId of Object.keys(mergedAnswers)) {
    if (markedSet.has(qId)) {
      initialStatuses[qId] = "marked";
    } else if ((mergedAnswers[qId]?.length ?? 0) > 0) {
      initialStatuses[qId] = "local";
    }
  }
  for (const qId of markedSet) {
    if (!initialStatuses[qId]) {
      initialStatuses[qId] = "marked";
    }
  }
  return {
    hydrated: { ...base, answers: mergedAnswers },
    initialStatuses,
    initialMarkedIds: [...markedSet],
  };
}

export default function AttemptTakingClient({
  attemptId: propAttemptId,
  initialAttempt = null,
  quizSlug = null,
  modeVariant = "standalone",
  devToolsOpen: externalDevToolsOpen,
  onAttemptFinished,
  onEnforcementError,
}: AttemptTakingClientProps) {
  const router = useRouter();

  const [attempt, setAttempt] = useState<TakerAttempt | null>(() =>
    initialAttempt ? hydrateAttemptWithLocalDraft(initialAttempt).hydrated : null,
  );
  const [statusByQuestion, setStatusByQuestion] = useState<Record<string, SaveStatus>>(() =>
    initialAttempt ? hydrateAttemptWithLocalDraft(initialAttempt).initialStatuses : {},
  );
  const [markedIdsState, setMarkedIdsState] = useState<string[]>(() =>
    initialAttempt ? hydrateAttemptWithLocalDraft(initialAttempt).initialMarkedIds : [],
  );
  const [candidateHandle, setCandidateHandle] = useState("Candidate");
  const [state, setState] = useState<"loading" | "error" | "blocked" | "ready">(
    initialAttempt ? "ready" : "loading",
  );
  const [blockedKind, setBlockedKind] = useState<EnforcementScreenKind>("EXAM_TAB_REQUIRED");
  const [resolvedSlug, setResolvedSlug] = useState<string | null>(quizSlug);
  const [errorMsg, setErrorMsg] = useState("");
  const [submitSaveError, setSubmitSaveError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [timeoutPending, setTimeoutPending] = useState(false);
  const [finishingSection, setFinishingSection] = useState(false);
  const [finishSectionError, setFinishSectionError] = useState("");

  const latestAnswersRef = useRef<Record<string, string[]>>({});
  const markedIdsRef = useRef<string[]>([]);

  useEffect(() => {
    latestAnswersRef.current = attempt?.answers ?? {};
  }, [attempt?.answers]);

  useEffect(() => {
    markedIdsRef.current = markedIdsState;
  }, [markedIdsState]);

  const activeAttemptId = attempt?.attemptId ?? propAttemptId ?? "";

  const handleFinish = useCallback(
    (outcome: "submitted" | "terminated" | "ended_elsewhere" = "submitted") => {
      if (modeVariant === "exam_tab" && onAttemptFinished) {
        onAttemptFinished(activeAttemptId, outcome);
        return;
      }
      if (activeAttemptId) {
        router.replace(`/attempts/${activeAttemptId}/result`);
      }
    },
    [activeAttemptId, modeVariant, onAttemptFinished, router],
  );

  const handleApiConflict = useCallback(
    (err: unknown): boolean => {
      if (!(err instanceof ApiError)) return false;
      if (err.code === "ATTEMPT_TAB_REPLACED") {
        if (onEnforcementError) {
          onEnforcementError("ATTEMPT_TAB_REPLACED");
        } else {
          setBlockedKind("ATTEMPT_TAB_REPLACED");
          setState("blocked");
        }
        return true;
      }
      if (err.code === "ATTEMPT_ON_ANOTHER_DEVICE") {
        if (onEnforcementError) {
          onEnforcementError("ATTEMPT_ON_ANOTHER_DEVICE");
        } else {
          setBlockedKind("ATTEMPT_ON_ANOTHER_DEVICE");
          setState("blocked");
        }
        return true;
      }
      if (err.code === "EXAM_TAB_REQUIRED") {
        if (onEnforcementError) {
          onEnforcementError("EXAM_TAB_REQUIRED");
        } else {
          setBlockedKind("EXAM_TAB_REQUIRED");
          setState("blocked");
        }
        return true;
      }
      if (err.code === "ATTEMPT_NOT_ACTIVE") {
        const reason = (err.details as { terminationReason?: string } | undefined)?.terminationReason;
        if (reason === "terminated_from_other_device") {
          handleFinish("ended_elsewhere");
          return true;
        }
      }
      return false;
    },
    [handleFinish, onEnforcementError],
  );

  const loadAttempt = useCallback(async () => {
    if (!propAttemptId || initialAttempt) return;
    setErrorMsg("");
    try {
      const data = await quizTakerApi.getAttempt(propAttemptId);
      if (!isTakerAttempt(data)) {
        if (data.terminationReason === "terminated_from_other_device") {
          handleFinish("ended_elsewhere");
          return;
        }
        handleFinish("submitted");
        return;
      }
      if (modeVariant === "standalone" && data.enforcement?.requireNewTab) {
        try {
          const activeRes = await quizTakerApi.getActiveAttempt();
          if (activeRes.active?.quizSlug) {
            setResolvedSlug(activeRes.active.quizSlug);
          }
        } catch {
          // Best-effort lookup for direct quiz link.
        }
        setBlockedKind("EXAM_TAB_REQUIRED");
        setState("blocked");
        return;
      }
      const { hydrated, initialStatuses, initialMarkedIds } =
        hydrateAttemptWithLocalDraft(data);
      latestAnswersRef.current = hydrated.answers;
      markedIdsRef.current = initialMarkedIds;
      setAttempt(hydrated);
      setStatusByQuestion(initialStatuses);
      setMarkedIdsState(initialMarkedIds);
      setState("ready");
    } catch (err) {
      if (err instanceof ApiError && err.code === "EXAM_TAB_REQUIRED" && modeVariant === "standalone") {
        try {
          const activeRes = await quizTakerApi.getActiveAttempt();
          if (activeRes.active?.quizSlug) {
            setResolvedSlug(activeRes.active.quizSlug);
          }
        } catch {
          // Best-effort lookup for direct quiz link.
        }
        setBlockedKind("EXAM_TAB_REQUIRED");
        setState("blocked");
        return;
      }
      if (handleApiConflict(err)) return;
      setErrorMsg(err instanceof ApiError ? err.message : "Failed to load attempt.");
      setState("error");
    }
  }, [handleApiConflict, handleFinish, initialAttempt, modeVariant, propAttemptId]);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      if (!active) return;
      if (!initialAttempt && propAttemptId) {
        void loadAttempt();
      }
      authApi
        .me(true)
        .then((res) => {
          if (active && res?.user?.username) {
            setCandidateHandle(`@${res.user.username.split(" ")[0].toLowerCase()}`);
          }
        })
        .catch(() => {});
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [initialAttempt, loadAttempt, propAttemptId]);

  const handleConflictScreen = useCallback(
    (kind: EnforcementScreenKind) => {
      if (onEnforcementError) {
        onEnforcementError(kind);
        return;
      }
      setBlockedKind(kind);
      setState("blocked");
    },
    [onEnforcementError],
  );

  const proctor = useProctor({
    attempt,
    onAttemptFinalized: useCallback(() => {
      handleFinish("submitted");
    }, [handleFinish]),
    onAttemptConflict: useCallback(
      (code: string, details?: unknown) => {
        if (code === "ATTEMPT_TAB_REPLACED") {
          handleConflictScreen("ATTEMPT_TAB_REPLACED");
          return;
        }
        if (code === "ATTEMPT_ON_ANOTHER_DEVICE") {
          handleConflictScreen("ATTEMPT_ON_ANOTHER_DEVICE");
          return;
        }
        if (code === "EXAM_TAB_REQUIRED") {
          handleConflictScreen("EXAM_TAB_REQUIRED");
          return;
        }
        const reason = (details as { terminationReason?: string } | undefined)
          ?.terminationReason;
        if (reason === "terminated_from_other_device") {
          handleFinish("ended_elsewhere");
          return;
        }
        handleFinish("submitted");
      },
      [handleConflictScreen, handleFinish],
    ),
  });

  const releaseProctorAndScreen = useCallback(
    (kind: EnforcementScreenKind) => {
      void proctor.releaseForFinish();
      handleConflictScreen(kind);
    },
    [handleConflictScreen, proctor],
  );

  const enforcement = useEnforcement({
    attempt: state === "ready" ? attempt : null,
    modeVariant,
    externalDevToolsOpen,
    onViolation: useCallback(
      (type) => {
        proctor.reportEnforcementViolation(type);
      },
      [proctor],
    ),
    onConflictScreen: useCallback(
      (kind) => {
        releaseProctorAndScreen(kind);
      },
      [releaseProctorAndScreen],
    ),
    onEndedElsewhere: useCallback(() => {
      void proctor.releaseForFinish();
      handleFinish("ended_elsewhere");
    }, [handleFinish, proctor]),
    onFinalized: useCallback(() => {
      void proctor.releaseForFinish();
      handleFinish("submitted");
    }, [handleFinish, proctor]),
  });

  // Notify exam_tab container immediately when proctor violation limit terminates the attempt
  useEffect(() => {
    if (modeVariant === "exam_tab" && proctor.uiState === "terminated") {
      const timer = window.setTimeout(() => {
        onAttemptFinished?.(activeAttemptId, "terminated");
      }, 0);
      return () => window.clearTimeout(timer);
    }
  }, [activeAttemptId, modeVariant, onAttemptFinished, proctor.uiState]);

  // Never allow remaining in running state if multi-screen is still active.
  useEffect(() => {
    if (
      state === "ready" &&
      attempt?.status === "in_progress" &&
      enforcement.multiScreenBlocked &&
      proctor.uiState === "running"
    ) {
      const timer = window.setTimeout(() => {
        proctor.reportEnforcementViolation("multi_screen_detected");
      }, 0);
      return () => window.clearTimeout(timer);
    }
  }, [
    attempt?.status,
    enforcement.multiScreenBlocked,
    proctor,
    state,
  ]);

  const markQuestionSavedLocally = useCallback(
    async (questionId: string): Promise<boolean> => {
      if (!activeAttemptId) return true;
      const nextMarked = markedIdsRef.current.includes(questionId)
        ? markedIdsRef.current
        : [...markedIdsRef.current, questionId];
      markedIdsRef.current = nextMarked;
      setMarkedIdsState(nextMarked);
      setStatusByQuestion((prev) => ({ ...prev, [questionId]: "marked" }));
      saveMcqDraft(activeAttemptId, latestAnswersRef.current, nextMarked);
      return true;
    },
    [activeAttemptId],
  );

  const handleTimerExpire = useCallback(async () => {
    if (submitting || !activeAttemptId) return;
    setTimeoutPending(true);
    setSubmitting(true);
    setSubmitSaveError("");
    try {
      const result = await quizTakerApi.autoSubmitAttempt(
        activeAttemptId,
        latestAnswersRef.current,
      );
      if (!result.persistence?.saved || !result.persistence?.verifiedInDb) {
        setSubmitSaveError(
          "Could not verify database save for your answers. Retry submitting.",
        );
        setSubmitting(false);
        return;
      }
      clearMcqDraft(activeAttemptId);
      await proctor.releaseForFinish();
      handleFinish("submitted");
    } catch (err) {
      if (handleApiConflict(err)) return;
      setSubmitSaveError(
        err instanceof ApiError ? err.message : "Failed to save answers and submit.",
      );
      setSubmitting(false);
    }
  }, [activeAttemptId, handleApiConflict, handleFinish, proctor, submitting]);

  const handleSectionExpire = useCallback(async () => {
    if (!activeAttemptId) return;
    try {
      let data = await quizTakerApi.getAttempt(activeAttemptId);
      if (isTakerAttempt(data) && !data.sections?.firstSectionFinished) {
        await new Promise((resolve) => setTimeout(resolve, 1200));
        data = await quizTakerApi.getAttempt(activeAttemptId);
      }
      if (!isTakerAttempt(data)) {
        if (data.terminationReason === "terminated_from_other_device") {
          handleFinish("ended_elsewhere");
          return;
        }
        handleFinish("submitted");
        return;
      }
      setAttempt(data);
    } catch (err) {
      if (handleApiConflict(err)) return;
      if (
        err instanceof ApiError &&
        (err.code === "ATTEMPT_EXPIRED" || err.code === "ATTEMPT_NOT_ACTIVE")
      ) {
        handleFinish("submitted");
      }
    }
  }, [activeAttemptId, handleApiConflict, handleFinish]);

  const isPerSectionFirstPhase = Boolean(
    attempt?.sections?.timingMode === "per_section" &&
      attempt.sections.hasMcq &&
      attempt.sections.hasCoding &&
      !attempt.sections.firstSectionFinished &&
      attempt.sections.currentExpiresAt,
  );

  const primaryExpiresAt = isPerSectionFirstPhase
    ? (attempt?.sections?.currentExpiresAt ?? null)
    : (attempt?.sections?.currentExpiresAt ?? attempt?.expiresAt ?? null);

  const { remainingSeconds } = useServerTimer(
    primaryExpiresAt,
    attempt?.serverNow ?? null,
    () => {
      if (isPerSectionFirstPhase) {
        void handleSectionExpire();
      } else {
        void handleTimerExpire();
      }
    },
  );

  const { remainingSeconds: overallRemainingSeconds } = useServerTimer(
    isPerSectionFirstPhase ? (attempt?.expiresAt ?? null) : null,
    attempt?.serverNow ?? null,
    () => void handleTimerExpire(),
  );

  const hasCoding = Boolean(attempt?.codingQuestions && attempt.codingQuestions.length > 0);
  const runnerActive =
    state === "ready" && hasCoding && proctor.uiState !== "terminated" && !submitting;
  const runner = useRunnerStatus({
    enabled: runnerActive,
    keepWarm: runnerActive,
  });

  // Silent fire-and-forget proctor event listeners ONLY on non-proctored M11 attempts (§8.6)
  const isNonProctoredReady = state === "ready" && attempt?.proctor === null;
  useEffect(() => {
    if (!isNonProctoredReady || !activeAttemptId) return;

    const sendEvent = (type: ProctorEventType) => {
      void quizTakerApi
        .recordEvent(activeAttemptId, type, new Date().toISOString())
        .catch(() => {});
    };

    const onVisibility = () => {
      sendEvent(document.hidden ? "tab_hidden" : "tab_visible");
    };
    const onBlur = () => sendEvent("window_blur");
    const onFocus = () => sendEvent("window_focus");
    const onPaste = () => sendEvent("paste");
    const onCopy = () => sendEvent("copy");

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);
    document.addEventListener("paste", onPaste);
    document.addEventListener("copy", onCopy);

    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("paste", onPaste);
      document.removeEventListener("copy", onCopy);
    };
  }, [activeAttemptId, isNonProctoredReady]);

  const handleSelectOptions = (questionId: string, selectedOptionIds: string[]) => {
    const nextAnswers = {
      ...latestAnswersRef.current,
      [questionId]: selectedOptionIds,
    };
    latestAnswersRef.current = nextAnswers;

    setAttempt((prev) =>
      prev
        ? {
            ...prev,
            answers: nextAnswers,
          }
        : prev,
    );

    if (selectedOptionIds.length === 0) {
      const nextMarked = markedIdsRef.current.filter((id) => id !== questionId);
      markedIdsRef.current = nextMarked;
      setMarkedIdsState(nextMarked);
      setStatusByQuestion((prev) => ({ ...prev, [questionId]: "idle" }));
      if (activeAttemptId) {
        saveMcqDraft(activeAttemptId, nextAnswers, nextMarked);
      }
      return;
    }

    setStatusByQuestion((prev) => ({ ...prev, [questionId]: "local" }));
    if (activeAttemptId) {
      saveMcqDraft(activeAttemptId, nextAnswers, markedIdsRef.current);
    }
  };

  const handleFinishSection = useCallback(
    async (section: "mcq" | "coding"): Promise<boolean> => {
      if (!activeAttemptId || finishingSection) return false;
      setFinishingSection(true);
      setFinishSectionError("");
      try {
        const updated = await quizTakerApi.finishSection(activeAttemptId, section);
        // Keep frontend-marked MCQ answers in memory & sessionStorage until final test submit
        const preservedAnswers = {
          ...latestAnswersRef.current,
          ...(updated.answers ?? {}),
        };
        latestAnswersRef.current = preservedAnswers;
        setAttempt({ ...updated, answers: preservedAnswers });
        return true;
      } catch (err) {
        if (handleApiConflict(err)) return false;
        if (
          err instanceof ApiError &&
          (err.code === "ATTEMPT_EXPIRED" || err.code === "ATTEMPT_NOT_ACTIVE")
        ) {
          handleFinish("submitted");
          return false;
        }
        setFinishSectionError(
          err instanceof ApiError ? err.message : "Failed to finish section.",
        );
        return false;
      } finally {
        setFinishingSection(false);
      }
    },
    [activeAttemptId, finishingSection, handleApiConflict, handleFinish],
  );

  const handleCodingDraftChange = useCallback(
    (cqId: string, language: CodeLanguage, code: string) => {
      setAttempt((prev) =>
        prev
          ? {
              ...prev,
              drafts: {
                ...(prev.drafts ?? {}),
                [cqId]: {
                  ...(prev.drafts?.[cqId] ?? {}),
                  [language]: code,
                },
              },
            }
          : prev,
      );
    },
    [],
  );

  const handleCodingProgressUpdate = useCallback(
    (cqId: string, earnedWeight: number, totalWeight: number) => {
      setAttempt((prev) => {
        if (!prev) return prev;
        const prevEntry = prev.codingProgress?.[cqId];
        const nextBest = Math.max(prevEntry?.bestEarned ?? 0, earnedWeight);
        const nextTotal = totalWeight || prevEntry?.total || 0;
        return {
          ...prev,
          codingProgress: {
            ...prev.codingProgress,
            [cqId]: {
              bestEarned: nextBest,
              total: nextTotal,
              submissions: (prevEntry?.submissions ?? 0) + 1,
            },
          },
        };
      });
    },
    [],
  );

  const handleSubmitExam = async () => {
    if (!activeAttemptId) return;
    setSubmitting(true);
    setSubmitSaveError("");
    try {
      const result = await quizTakerApi.submitAttempt(
        activeAttemptId,
        latestAnswersRef.current,
      );
      if (!result.persistence?.saved || !result.persistence?.verifiedInDb) {
        setSubmitSaveError(
          "Backend could not verify that answers were saved to the database. Please try again.",
        );
        setSubmitting(false);
        return;
      }
      clearMcqDraft(activeAttemptId);
      await proctor.releaseForFinish();
      handleFinish("submitted");
    } catch (err) {
      if (handleApiConflict(err)) return;
      setSubmitSaveError(err instanceof ApiError ? err.message : "Failed to submit attempt.");
      setSubmitting(false);
    }
  };

  if (state === "loading") {
    return <LiveMcqExamSkeleton label="Preparing your exam workspace..." />;
  }

  if (state === "error") {
    return (
      <DoodleBackground className="min-h-[100dvh] pt-12 pb-16 px-4">
        <div className="max-w-xl mx-auto">
          <ErrorState
            message={errorMsg}
            onRetry={() => {
              setState("loading");
              void loadAttempt();
            }}
          />
        </div>
      </DoodleBackground>
    );
  }

  if (state === "blocked") {
    return (
      <DoodleBackground className="min-h-[100dvh] pt-12 pb-16 px-4">
        <EnforcementStatusScreen kind={blockedKind} quizSlug={resolvedSlug} />
      </DoodleBackground>
    );
  }

  if (state === "ready" && attempt && proctor.uiState === "terminated") {
    return (
      <TerminatedScreen
        attemptId={attempt.attemptId}
        maxViolations={proctor.maxViolations}
      />
    );
  }

  if (state === "ready" && attempt && proctor.uiState !== "terminated") {
    return (
      <QuizTakingWorkspace
        attempt={attempt}
        candidateHandle={candidateHandle}
        saveStatusByQuestion={statusByQuestion}
        remainingSeconds={remainingSeconds}
        overallRemainingSeconds={isPerSectionFirstPhase ? overallRemainingSeconds : null}
        submitting={submitting}
        submitSaveError={submitSaveError}
        timedOut={timeoutPending}
        timeoutSaveError={timeoutPending ? submitSaveError : ""}
        runnerStatus={hasCoding ? runner.status : undefined}
        onRetryRunner={hasCoding ? runner.retry : undefined}
        onRunnerUnavailable={hasCoding ? runner.notifyUnavailable : undefined}
        finishingSection={finishingSection}
        finishSectionError={finishSectionError}
        onFinishSection={handleFinishSection}
        onAttemptConflict={handleApiConflict}
        onAttemptEnded={() => handleFinish("submitted")}
        onSectionLockedError={() => {
          void quizTakerApi.getAttempt(activeAttemptId).then((res) => {
            if (isTakerAttempt(res)) setAttempt(res);
          }).catch(() => {});
        }}
        onCodingDraftChange={handleCodingDraftChange}
        onCodingProgressUpdate={handleCodingProgressUpdate}
        flushQuestion={markQuestionSavedLocally}
        proctor={
          attempt.proctor
            ? {
                active: proctor.uiState !== "inert",
                mode: proctor.mode,
                violationCount: proctor.violationCount,
                maxViolations: proctor.maxViolations,
                isRecording: proctor.isRecording,
                isContentBlocked: proctor.isContentBlocked,
                overlayVariant:
                  proctor.uiState === "gate" || proctor.uiState === "warning"
                    ? proctor.uiState
                    : null,
                warningKind: proctor.warningKind,
                actionError: proctor.actionError,
                disableWarningContinue:
                  enforcement.devToolsOpen || enforcement.multiScreenBlocked,
                blockingReason: enforcement.multiScreenBlocked
                  ? "multi_screen"
                  : enforcement.devToolsOpen
                  ? "devtools"
                  : null,
                onResumeFromGate: () => void proctor.resumeFromGate(),
                onAcknowledgeWarning: () => void proctor.acknowledgeWarning(),
              }
            : undefined
        }
        onSelectOptions={handleSelectOptions}
        onRetrySave={() => {}}
        onSubmitExam={() =>
          void (timeoutPending ? handleTimerExpire() : handleSubmitExam())
        }
      />
    );
  }

  return null;
}
