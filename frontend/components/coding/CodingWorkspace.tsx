"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import CodeEditor from "@/components/coding/CodeEditor";
import PythonInputGuide, {
  getPythonStderrHint,
} from "@/components/coding/PythonInputGuide";
import { ApiError } from "@/lib/api";
import {
  CODE_LANGUAGES,
  CODE_LANGUAGE_LABELS,
  CODE_MAX_BYTES,
  JOB_POLL_MS,
  LANGUAGE_TIME_MULTIPLIERS,
  STDIN_MAX_BYTES,
  type EditorThemeMode,
} from "@/lib/coding/constants";
import { DEFAULT_STARTER_TEMPLATES } from "@/lib/coding/templates";
import { loadEditorTheme, saveEditorTheme } from "@/lib/coding/themes";
import { CODING_VERDICT_META } from "@/lib/coding/verdicts";
import { quizTakerApi, codingApi } from "@/lib/quizApi";
import type {
  CodeJobKind,
  CodeLanguage,
  JobView,
  TakerAttemptCodingQuestion,
} from "@/lib/types";

export interface CodingProgressEntry {
  bestEarned: number;
  total: number;
  submissions: number;
}

export interface CodingWorkspaceProps {
  attemptId: string;
  questions: TakerAttemptCodingQuestion[];
  initialDrafts: Record<string, Partial<Record<CodeLanguage, string>>>;
  codingProgress: Record<string, CodingProgressEntry>;
  sectionLocked: boolean;
  runnerReady: boolean;
  onDraftChange?: (cqId: string, language: CodeLanguage, code: string) => void;
  initialActiveIdx?: number;
  onActiveIdxChange?: (idx: number) => void;
  initialVisited?: number[];
  onVisitedChange?: (visited: number[]) => void;
  initialReviewIds?: string[];
  onReviewIdsChange?: (ids: string[]) => void;
  initialLangByQ?: Record<string, CodeLanguage>;
  onLangChange?: (cqId: string, language: CodeLanguage) => void;
  initialCustomInputByQ?: Record<string, string>;
  onCustomInputChange?: (cqId: string, stdin: string) => void;
  initialOutputTab?: "custom" | "output" | "results";
  onOutputTabChange?: (tab: "custom" | "output" | "results") => void;
  initialLatestJobByQ?: Record<string, JobView | null>;
  onLatestJobChange?: (cqId: string, job: JobView | null) => void;
  initialLastRunAtByQ?: Record<string, number>;
  onLastRunAtChange?: (cqId: string, timestampMs: number) => void;
  onRunnerUnavailable: () => void;
  onRetryRunner: () => void;
  onAttemptConflict: (err: unknown) => boolean;
  onAttemptEnded: () => void;
  onSectionLockedError: () => void;
  onProgressUpdate: (cqId: string, earnedWeight: number, totalWeight: number) => void;
}

type DraftSaveState = "idle" | "saving" | "saved" | "failed";

const LANGUAGE_FILENAMES: Record<CodeLanguage, string> = {
  python: "solution.py",
  java: "Main.java",
  cpp: "solution.cpp",
};

function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

function getInitialCodeFor(
  cq: TakerAttemptCodingQuestion,
  lang: CodeLanguage,
  initialDrafts: Record<string, Partial<Record<CodeLanguage, string>>>,
): string {
  const saved = initialDrafts[cq.id]?.[lang];
  if (typeof saved === "string") return saved;
  const starter = cq.starterCode?.[lang];
  if (typeof starter === "string" && starter.length > 0) return starter;
  return DEFAULT_STARTER_TEMPLATES[lang];
}

function getEffectiveCustomInput(
  cq: TakerAttemptCodingQuestion,
  customInputByQ: Record<string, string>,
): string {
  const saved = customInputByQ[cq.id];
  if (saved !== undefined) return saved;
  return cq.sampleTests[0]?.input ?? "";
}

function formatRelativeSeconds(lastRunMs: number | undefined, nowMs: number): string {
  if (!lastRunMs || !nowMs) return "Not run yet";
  const diffSec = Math.max(0, Math.floor((nowMs - lastRunMs) / 1000));
  if (diffSec < 3) return "Just now";
  if (diffSec < 60) return `${diffSec}s ago`;
  const mins = Math.floor(diffSec / 60);
  return `${mins}m ago`;
}

export default function CodingWorkspace({
  attemptId,
  questions,
  initialDrafts,
  codingProgress,
  sectionLocked,
  runnerReady,
  onDraftChange,
  initialActiveIdx = 0,
  onActiveIdxChange,
  initialVisited = [0],
  onVisitedChange,
  initialReviewIds = [],
  onReviewIdsChange,
  initialLangByQ,
  onLangChange,
  initialCustomInputByQ,
  onCustomInputChange,
  initialOutputTab = "custom",
  onOutputTabChange,
  initialLatestJobByQ,
  onLatestJobChange,
  initialLastRunAtByQ,
  onLastRunAtChange,
  onRunnerUnavailable,
  onRetryRunner,
  onAttemptConflict,
  onAttemptEnded,
  onSectionLockedError,
  onProgressUpdate,
}: CodingWorkspaceProps) {
  const [activeIdx, setActiveIdx] = useState(initialActiveIdx);
  const [visitedSet, setVisitedSet] = useState<Set<number>>(() => new Set(initialVisited));
  const [reviewSet, setReviewSet] = useState<Set<string>>(() => new Set(initialReviewIds));
  const [mobileTab, setMobileTab] = useState<"problem" | "code" | "output">("code");
  const [outputTab, setOutputTab] = useState<"custom" | "output" | "results">(initialOutputTab);
  const [editorTheme, setEditorTheme] = useState<EditorThemeMode>(() => loadEditorTheme());
  const [editorReady, setEditorReady] = useState(false);

  const [langByQ, setLangByQ] = useState<Record<string, CodeLanguage>>(
    () => ({ ...(initialLangByQ ?? {}) }),
  );
  const [buffers, setBuffers] = useState<Record<string, Partial<Record<CodeLanguage, string>>>>(
    () => ({ ...initialDrafts }),
  );
  const buffersRef = useRef(buffers);
  const [saveStatusByKey, setSaveStatusByKey] = useState<Record<string, DraftSaveState>>({});
  const [customInputByQ, setCustomInputByQ] = useState<Record<string, string>>(
    () => ({ ...(initialCustomInputByQ ?? {}) }),
  );

  const [pendingByQ, setPendingByQ] = useState<Record<string, Partial<Record<CodeJobKind, boolean>>>>(
    {},
  );
  const [latestJobByQ, setLatestJobByQ] = useState<Record<string, JobView | null>>(
    () => ({ ...(initialLatestJobByQ ?? {}) }),
  );
  const [lastRunAtByQ, setLastRunAtByQ] = useState<Record<string, number>>(
    () => ({ ...(initialLastRunAtByQ ?? {}) }),
  );
  const [nowMs, setNowMs] = useState<number>(0);
  const [jobErrorByQ, setJobErrorByQ] = useState<
    Record<string, { message: string; retryable: boolean; kind: CodeJobKind } | null>
  >({});
  const [codeLimitError, setCodeLimitError] = useState<string>("");

  const saveTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const lastSavedTextRef = useRef<Record<string, string>>({});
  const dirtyDraftsRef = useRef<
    Record<string, { cqId: string; lang: CodeLanguage; code: string }>
  >({});
  const attemptIdRef = useRef(attemptId);
  const sectionLockedRef = useRef(sectionLocked);
  const pollTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const mountedRef = useRef(true);

  useEffect(() => {
    attemptIdRef.current = attemptId;
    sectionLockedRef.current = sectionLocked;
  }, [attemptId, sectionLocked]);

  useEffect(() => {
    const syncTimer = setTimeout(() => setNowMs(Date.now()), 0);
    const tick = setInterval(() => {
      if (mountedRef.current) {
        setNowMs(Date.now());
      }
    }, 5_000);
    return () => {
      clearTimeout(syncTimer);
      clearInterval(tick);
    };
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    const saveTimers = saveTimersRef.current;
    const pollTimers = pollTimersRef.current;
    const lastSavedText = lastSavedTextRef.current;
    return () => {
      mountedRef.current = false;
      Object.values(saveTimers).forEach((t) => clearTimeout(t));
      Object.values(pollTimers).forEach((t) => clearTimeout(t));
      if (!sectionLockedRef.current) {
        const pending = Object.values(dirtyDraftsRef.current);
        for (const item of pending) {
          const key = `${item.cqId}:${item.lang}`;
          if (lastSavedText[key] !== item.code) {
            lastSavedText[key] = item.code;
            void quizTakerApi
              .saveCodeDraft(attemptIdRef.current, item.cqId, item.lang, item.code)
              .catch(() => {});
          }
        }
        dirtyDraftsRef.current = {};
      }
    };
  }, []);

  const safeIdx = Math.min(activeIdx, Math.max(0, questions.length - 1));
  const activeCq = questions[safeIdx];
  const activeLang: CodeLanguage = activeCq ? langByQ[activeCq.id] ?? "python" : "python";

  const paletteStats = useMemo(() => {
    let attempted = 0;
    let review = 0;
    let visitedUnattempted = 0;
    let remaining = 0;

    questions.forEach((q, idx) => {
      const isAtt = (codingProgress[q.id]?.submissions ?? 0) > 0;
      const isRev = reviewSet.has(q.id);
      const isVis = visitedSet.has(idx);

      if (isRev) review++;
      if (isAtt) attempted++;
      else if (isVis) visitedUnattempted++;
      else remaining++;
    });

    return { attempted, review, visitedUnattempted, remaining };
  }, [codingProgress, questions, reviewSet, visitedSet]);

  const getCode = useCallback(
    (cq: TakerAttemptCodingQuestion, lang: CodeLanguage): string => {
      const existing = buffersRef.current[cq.id]?.[lang];
      if (typeof existing === "string") return existing;
      return getInitialCodeFor(cq, lang, initialDrafts);
    },
    [initialDrafts],
  );

  const currentCode = useMemo(() => {
    if (!activeCq) return "";
    const stateVal = buffers[activeCq.id]?.[activeLang];
    if (typeof stateVal === "string") return stateVal;
    return getInitialCodeFor(activeCq, activeLang, initialDrafts);
  }, [activeCq, activeLang, buffers, initialDrafts]);

  const activeProgress = activeCq
    ? codingProgress[activeCq.id] ?? { bestEarned: 0, total: activeCq.points, submissions: 0 }
    : { bestEarned: 0, total: 0, submissions: 0 };

  const flushDraft = useCallback(
    async (cq: TakerAttemptCodingQuestion, lang: CodeLanguage) => {
      if (sectionLocked) return;
      const key = `${cq.id}:${lang}`;
      const timer = saveTimersRef.current[key];
      if (timer) {
        clearTimeout(timer);
        delete saveTimersRef.current[key];
      }

      const code = getCode(cq, lang);
      if (utf8ByteLength(code) > CODE_MAX_BYTES) {
        return;
      }
      if (lastSavedTextRef.current[key] === code) {
        return;
      }
      if (
        lastSavedTextRef.current[key] === undefined &&
        buffersRef.current[cq.id]?.[lang] === undefined
      ) {
        return;
      }

      if (mountedRef.current) {
        setSaveStatusByKey((prev) => ({ ...prev, [key]: "saving" }));
      }
      try {
        await quizTakerApi.saveCodeDraft(attemptId, cq.id, lang, code);
        lastSavedTextRef.current[key] = code;
        if (dirtyDraftsRef.current[key]?.code === code) {
          delete dirtyDraftsRef.current[key];
        }
        if (mountedRef.current) {
          setSaveStatusByKey((prev) => ({ ...prev, [key]: "saved" }));
        }
      } catch (err) {
        if (onAttemptConflict(err)) return;
        if (err instanceof ApiError) {
          if (err.code === "SECTION_LOCKED") {
            onSectionLockedError();
            return;
          }
          if (err.code === "ATTEMPT_EXPIRED" || err.code === "ATTEMPT_NOT_ACTIVE") {
            onAttemptEnded();
            return;
          }
        }
        if (mountedRef.current) {
          setSaveStatusByKey((prev) => ({ ...prev, [key]: "failed" }));
        }
      }
    },
    [
      attemptId,
      getCode,
      onAttemptConflict,
      onAttemptEnded,
      onSectionLockedError,
      sectionLocked,
    ],
  );

  const scheduleDraftSave = useCallback(
    (cq: TakerAttemptCodingQuestion, lang: CodeLanguage, nextCode: string) => {
      if (sectionLocked) return;
      const key = `${cq.id}:${lang}`;
      if (saveTimersRef.current[key]) {
        clearTimeout(saveTimersRef.current[key]);
      }

      if (utf8ByteLength(nextCode) > CODE_MAX_BYTES) {
        setCodeLimitError("Code exceeds the 64 KB limit.");
        return;
      }
      setCodeLimitError("");

      saveTimersRef.current[key] = setTimeout(() => {
        void flushDraft(cq, lang);
      }, 1000);
    },
    [flushDraft, sectionLocked],
  );

  const updateOutputTab = useCallback(
    (next: "custom" | "output" | "results") => {
      setOutputTab(next);
      onOutputTabChange?.(next);
    },
    [onOutputTabChange],
  );

  const updateLatestJob = useCallback(
    (cqId: string, job: JobView | null) => {
      setLatestJobByQ((prev) => ({ ...prev, [cqId]: job }));
      onLatestJobChange?.(cqId, job);
    },
    [onLatestJobChange],
  );

  const recordRunTimestamp = useCallback(
    (cqId: string) => {
      const ts = Date.now();
      setNowMs(ts);
      setLastRunAtByQ((prev) => ({ ...prev, [cqId]: ts }));
      onLastRunAtChange?.(cqId, ts);
    },
    [onLastRunAtChange],
  );

  const handleCodeChange = useCallback(
    (nextCode: string) => {
      if (!activeCq || sectionLocked) return;
      const nextBuffers = {
        ...buffersRef.current,
        [activeCq.id]: {
          ...buffersRef.current[activeCq.id],
          [activeLang]: nextCode,
        },
      };
      buffersRef.current = nextBuffers;
      setBuffers(nextBuffers);
      onDraftChange?.(activeCq.id, activeLang, nextCode);
      if (utf8ByteLength(nextCode) <= CODE_MAX_BYTES) {
        dirtyDraftsRef.current[`${activeCq.id}:${activeLang}`] = {
          cqId: activeCq.id,
          lang: activeLang,
          code: nextCode,
        };
      }
      scheduleDraftSave(activeCq, activeLang, nextCode);
    },
    [activeCq, activeLang, onDraftChange, scheduleDraftSave, sectionLocked],
  );

  const handleSelectProblem = (nextIdx: number) => {
    if (nextIdx < 0 || nextIdx >= questions.length) return;
    if (activeCq) {
      void flushDraft(activeCq, activeLang);
    }
    setCodeLimitError("");
    setActiveIdx(nextIdx);
    onActiveIdxChange?.(nextIdx);
    setVisitedSet((prev) => {
      if (prev.has(nextIdx)) return prev;
      const next = new Set(prev);
      next.add(nextIdx);
      onVisitedChange?.(Array.from(next));
      return next;
    });
  };

  const handleToggleMarkForReview = () => {
    if (!activeCq) return;
    setReviewSet((prev) => {
      const next = new Set(prev);
      if (next.has(activeCq.id)) next.delete(activeCq.id);
      else next.add(activeCq.id);
      onReviewIdsChange?.(Array.from(next));
      return next;
    });
  };

  const handleMarkForReviewAndNext = () => {
    if (!activeCq) return;
    setReviewSet((prev) => {
      const next = new Set(prev);
      next.add(activeCq.id);
      onReviewIdsChange?.(Array.from(next));
      return next;
    });
    if (safeIdx < questions.length - 1) {
      handleSelectProblem(safeIdx + 1);
    }
  };

  const handleLanguageChange = (nextLang: CodeLanguage) => {
    if (!activeCq || nextLang === activeLang) return;
    void flushDraft(activeCq, activeLang);
    setCodeLimitError("");
    setLangByQ((prev) => ({ ...prev, [activeCq.id]: nextLang }));
    onLangChange?.(activeCq.id, nextLang);
  };

  const handleThemeToggle = (mode: EditorThemeMode) => {
    setEditorTheme(mode);
    saveEditorTheme(mode);
  };

  const setKindPending = useCallback((cqId: string, kind: CodeJobKind, pending: boolean) => {
    if (!mountedRef.current) return;
    setPendingByQ((prev) => ({
      ...prev,
      [cqId]: {
        ...prev[cqId],
        [kind]: pending,
      },
    }));
  }, []);

  const pollJobUntilDone = useCallback(
    (cq: TakerAttemptCodingQuestion, jobId: string, kind: CodeJobKind) => {
      const pollKey = `${cq.id}:${kind}`;
      if (pollTimersRef.current[pollKey]) {
        clearTimeout(pollTimersRef.current[pollKey]);
      }

      const pollOnce = async () => {
        if (!mountedRef.current) return;
        try {
          const view = await codingApi.getJobStatus(jobId);
          if (!mountedRef.current) return;

          updateLatestJob(cq.id, view);

          if (view.status === "queued" || view.status === "running") {
            pollTimersRef.current[pollKey] = setTimeout(() => {
              void pollOnce();
            }, JOB_POLL_MS);
            return;
          }

          setKindPending(cq.id, kind, false);
          delete pollTimersRef.current[pollKey];
          recordRunTimestamp(cq.id);

          if (view.status === "failed") {
            if (view.error === "runner_restarted" || view.error === "runner_unavailable") {
              onRunnerUnavailable();
              setJobErrorByQ((prev) => ({
                ...prev,
                [cq.id]: {
                  message: "The code runner isn't responding. Retry.",
                  retryable: true,
                  kind,
                },
              }));
            } else if (view.error === "runner_busy") {
              setJobErrorByQ((prev) => ({
                ...prev,
                [cq.id]: {
                  message: "The code runner is busy right now. Retry.",
                  retryable: true,
                  kind,
                },
              }));
            } else {
              setJobErrorByQ((prev) => ({
                ...prev,
                [cq.id]: {
                  message: "Execution failed before finishing.",
                  retryable: true,
                  kind,
                },
              }));
            }
            updateOutputTab("output");
            setMobileTab("output");
            return;
          }

          setJobErrorByQ((prev) => ({ ...prev, [cq.id]: null }));

          if (kind === "run_custom") {
            updateOutputTab("output");
          } else if (view.result && !view.result.compile.ok) {
            updateOutputTab("output");
          } else {
            updateOutputTab("results");
          }
          setMobileTab("output");

          if (
            kind === "submit" &&
            typeof view.earnedWeight === "number" &&
            typeof view.totalWeight === "number"
          ) {
            onProgressUpdate(cq.id, view.earnedWeight, view.totalWeight);
          }
        } catch (err) {
          if (!mountedRef.current) return;
          if (onAttemptConflict(err)) {
            setKindPending(cq.id, kind, false);
            return;
          }
          if (err instanceof ApiError) {
            if (err.code === "ATTEMPT_EXPIRED" || err.code === "ATTEMPT_NOT_ACTIVE") {
              setKindPending(cq.id, kind, false);
              onAttemptEnded();
              return;
            }
          }
          pollTimersRef.current[pollKey] = setTimeout(() => {
            void pollOnce();
          }, JOB_POLL_MS);
        }
      };

      void pollOnce();
    },
    [
      onAttemptConflict,
      onAttemptEnded,
      onProgressUpdate,
      onRunnerUnavailable,
      recordRunTimestamp,
      setKindPending,
      updateLatestJob,
      updateOutputTab,
    ],
  );

  const dispatchJob = useCallback(
    async (cq: TakerAttemptCodingQuestion, lang: CodeLanguage, kind: CodeJobKind) => {
      if (sectionLocked || !runnerReady || !editorReady) return;
      const code = getCode(cq, lang);
      if (utf8ByteLength(code) > CODE_MAX_BYTES) {
        setCodeLimitError("Code exceeds the 64 KB limit.");
        return;
      }
      const stdin = getEffectiveCustomInput(cq, customInputByQ);
      if (kind === "run_custom" && utf8ByteLength(stdin) > STDIN_MAX_BYTES) {
        setJobErrorByQ((prev) => ({
          ...prev,
          [cq.id]: {
            message: "Custom input exceeds the 64 KB limit.",
            retryable: false,
            kind,
          },
        }));
        updateOutputTab("custom");
        setMobileTab("output");
        return;
      }

      setCodeLimitError("");
      setJobErrorByQ((prev) => ({ ...prev, [cq.id]: null }));
      setKindPending(cq.id, kind, true);
      void flushDraft(cq, lang);

      updateLatestJob(cq.id, {
        jobId: "",
        kind,
        status: "queued",
        language: lang,
        queuePosition: 1,
      });
      updateOutputTab(kind === "run_custom" ? "output" : "results");
      setMobileTab("output");

      try {
        const { jobId } =
          kind === "run_custom"
            ? await quizTakerApi.runCustom(attemptId, cq.id, { language: lang, code, stdin })
            : kind === "run_samples"
            ? await quizTakerApi.runSamples(attemptId, cq.id, { language: lang, code })
            : await quizTakerApi.submitCoding(attemptId, cq.id, { language: lang, code });

        if (!mountedRef.current) return;
        pollJobUntilDone(cq, jobId, kind);
      } catch (err) {
        if (!mountedRef.current) return;
        setKindPending(cq.id, kind, false);
        updateLatestJob(cq.id, null);

        if (onAttemptConflict(err)) return;

        if (err instanceof ApiError) {
          if (err.code === "SECTION_LOCKED") {
            onSectionLockedError();
            return;
          }
          if (err.code === "ATTEMPT_EXPIRED" || err.code === "ATTEMPT_NOT_ACTIVE") {
            onAttemptEnded();
            return;
          }
          if (err.code === "RUNNER_UNAVAILABLE") {
            onRunnerUnavailable();
            setJobErrorByQ((prev) => ({
              ...prev,
              [cq.id]: {
                message: "The code runner isn't responding. Retry.",
                retryable: true,
                kind,
              },
            }));
            updateOutputTab("output");
            return;
          }
          if (err.code === "RUNNER_BUSY") {
            const details = err.details as { retryAfterSeconds?: unknown } | undefined;
            const retrySecs =
              details && typeof details.retryAfterSeconds === "number"
                ? details.retryAfterSeconds
                : null;
            setJobErrorByQ((prev) => ({
              ...prev,
              [cq.id]: {
                message: retrySecs
                  ? `The code runner is busy. Try again in ${retrySecs}s.`
                  : "The code runner is busy. Try again.",
                retryable: true,
                kind,
              },
            }));
            updateOutputTab("output");
            return;
          }
          setJobErrorByQ((prev) => ({
            ...prev,
            [cq.id]: { message: err.message, retryable: false, kind },
          }));
          updateOutputTab("output");
          return;
        }

        setJobErrorByQ((prev) => ({
          ...prev,
          [cq.id]: {
            message: "Failed to contact the code runner. Retry.",
            retryable: true,
            kind,
          },
        }));
        updateOutputTab("output");
      }
    },
    [
      attemptId,
      customInputByQ,
      editorReady,
      flushDraft,
      getCode,
      onAttemptConflict,
      onAttemptEnded,
      onRunnerUnavailable,
      onSectionLockedError,
      pollJobUntilDone,
      runnerReady,
      sectionLocked,
      setKindPending,
      updateLatestJob,
      updateOutputTab,
    ],
  );

  if (!activeCq) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-8">
        <div className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl p-6 text-center font-body-md text-on-surface-variant">
          No coding questions in this quiz.
        </div>
      </div>
    );
  }

  const activeSaveKey = `${activeCq.id}:${activeLang}`;
  const activeSaveState = saveStatusByKey[activeSaveKey] ?? "idle";
  const pendingState = pendingByQ[activeCq.id] ?? {};
  const anyJobRunning = Boolean(
    pendingState.run_custom || pendingState.run_samples || pendingState.submit,
  );
  const latestJob = latestJobByQ[activeCq.id] ?? null;
  const activeError = jobErrorByQ[activeCq.id] ?? null;
  const effectiveTimeMs = activeCq.timeLimitMs * LANGUAGE_TIME_MULTIPLIERS[activeLang];
  const customInput = getEffectiveCustomInput(activeCq, customInputByQ);
  const isMarkedForReview = reviewSet.has(activeCq.id);
  const lastRunText = formatRelativeSeconds(lastRunAtByQ[activeCq.id], nowMs);
  const runControlsDisabled = sectionLocked || !runnerReady || !editorReady;

  return (
    <div className="flex-1 flex flex-col min-h-0 w-full">
      {sectionLocked && (
        <div
          role="status"
          className="bg-primary-container text-on-surface border-b-2 border-on-surface px-4 py-2 flex items-center gap-2 font-label-md font-bold shrink-0"
        >
          <span className="material-symbols-outlined text-lg">lock</span>
          <span>This section is finished. Code is read-only.</span>
        </div>
      )}

      {/* Mobile Question Selector Strip & Score/Review Bar (`coding_ui_mobile`) */}
      <section className="lg:hidden bg-surface-container-low px-4 py-3 border-b-2 border-on-surface shrink-0">
        <div className="flex items-center gap-2 overflow-x-auto pb-2">
          {questions.map((q, idx) => {
            const prog = codingProgress[q.id] ?? { bestEarned: 0, total: q.points, submissions: 0 };
            const isSelected = idx === safeIdx;
            const isRev = reviewSet.has(q.id);
            const isAtt = prog.submissions > 0;
            const isVis = visitedSet.has(idx);

            let dotClass = "bg-outline-variant";
            if (isRev) dotClass = "bg-secondary";
            else if (isAtt) dotClass = "bg-on-surface";
            else if (isVis) dotClass = "bg-tertiary";

            return (
              <button
                key={q.id}
                type="button"
                onClick={() => handleSelectProblem(idx)}
                className={`flex-shrink-0 flex items-center gap-2 px-3 py-1.5 rounded-full font-label-sm text-xs cursor-pointer transition-all ${
                  isSelected
                    ? "bg-primary-container text-on-primary-fixed border-2 border-on-surface shadow-[2px_2px_0px_#1c1a24] font-bold"
                    : isVis || isRev || isAtt
                    ? "bg-surface-container-lowest text-on-surface border-2 border-on-surface font-semibold"
                    : "bg-surface-container text-on-surface-variant border border-outline font-medium"
                }`}
              >
                <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${dotClass}`} />
                <span>
                  Q{idx + 1}: {q.title}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <div className="inline-flex items-center gap-1.5 bg-primary-fixed text-on-primary-fixed px-3 py-1 rounded-full border border-on-surface">
            <span className="material-symbols-outlined text-sm">workspace_premium</span>
            <span className="font-label-sm text-xs font-bold">
              Best: {activeProgress.bestEarned} / {activeProgress.total} pts
            </span>
          </div>

          <button
            type="button"
            onClick={handleToggleMarkForReview}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border-2 border-on-surface shadow-[2px_2px_0px_#1c1a24] font-label-sm text-xs font-bold transition-all cursor-pointer ${
              isMarkedForReview
                ? "bg-secondary-fixed text-on-secondary-fixed"
                : "bg-surface-container-lowest text-on-surface"
            }`}
          >
            <span className="material-symbols-outlined text-sm text-secondary">bookmark</span>
            <span>{isMarkedForReview ? "Marked" : "Mark for Review"}</span>
          </button>
        </div>
      </section>

      {/* Main Split Workspace */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 w-full lg:overflow-hidden">
        {/* Desktop Column 1: MCQ-style Left Question Palette (`new_coding_ui` + MCQ Palette) */}
        <aside
          aria-label="Question Palette"
          className="hidden lg:flex w-72 shrink-0 h-full border-r-2 border-on-surface bg-surface-container-lowest flex-col min-h-0"
        >
          <div className="px-4 py-3 border-b-2 border-on-surface bg-surface shrink-0 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[18px] text-secondary">apps</span>
              <h2 className="text-xs font-bold uppercase tracking-wider text-on-surface">
                Question Palette
              </h2>
            </div>
            <span className="text-[11px] font-medium text-on-surface-variant">
              {questions.length} {questions.length === 1 ? "Question" : "Questions"}
            </span>
          </div>

          {/* 4-Stat Summary Bar */}
          <div className="grid grid-cols-4 gap-1 py-2 mx-3 mt-3 bg-surface-container rounded-lg px-2 border border-on-surface/15 shrink-0">
            <div className="flex flex-col items-center">
              <span className="font-label-md font-bold text-on-surface tabular-nums">
                {paletteStats.attempted}
              </span>
              <span className="text-[9px] text-on-surface-variant uppercase tracking-wider text-center font-semibold">
                Attempted
              </span>
            </div>
            <div className="flex flex-col items-center">
              <span
                className="font-label-md font-bold tabular-nums"
                style={{ color: "rgb(80, 3, 192)" }}
              >
                {paletteStats.review}
              </span>
              <span className="text-[9px] text-on-surface-variant uppercase tracking-wider text-center font-semibold">
                Review
              </span>
            </div>
            <div className="flex flex-col items-center">
              <span
                className="font-label-md font-bold tabular-nums"
                style={{ color: "#BE185D" }}
              >
                {paletteStats.visitedUnattempted}
              </span>
              <span className="text-[9px] text-on-surface-variant uppercase tracking-wider text-center font-semibold">
                Visited
              </span>
            </div>
            <div className="flex flex-col items-center">
              <span className="font-label-md font-bold text-on-surface-variant tabular-nums">
                {paletteStats.remaining}
              </span>
              <span className="text-[9px] text-on-surface-variant uppercase tracking-wider text-center font-semibold">
                Remaining
              </span>
            </div>
          </div>

          {/* Number Matrix */}
          <div className="grid grid-cols-5 gap-2 px-3 pt-3 shrink-0">
            {questions.map((q, idx) => {
              const isCurrent = idx === safeIdx;
              const isAtt = (codingProgress[q.id]?.submissions ?? 0) > 0;
              const isRev = reviewSet.has(q.id);
              const isVis = visitedSet.has(idx);

              let colorClass =
                "bg-surface-container-highest text-on-surface-variant hover:bg-surface-container-high";
              let style: React.CSSProperties | undefined;

              if (isRev) {
                colorClass = "text-white shadow-sm";
                style = { backgroundColor: "rgb(80, 3, 192)", color: "#ffffff" };
              } else if (isAtt) {
                colorClass = "bg-primary-container text-on-primary-container shadow-sm";
              } else if (isVis) {
                colorClass = "text-white shadow-sm";
                style = { backgroundColor: "#BE185D", color: "#ffffff" };
              }

              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => handleSelectProblem(idx)}
                  style={style}
                  title={`Q${idx + 1}: ${q.title}`}
                  className={`h-9 rounded-lg flex items-center justify-center font-label-md text-xs font-bold transition-all cursor-pointer ${colorClass} ${
                    isCurrent ? "scale-105 font-black ring-2 ring-on-surface" : ""
                  }`}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>

          {/* Detailed Question Cards List */}
          <div className="flex-1 overflow-y-auto p-3 space-y-2 mt-1">
            {questions.map((q, idx) => {
              const prog = codingProgress[q.id] ?? { bestEarned: 0, total: q.points, submissions: 0 };
              const isSelected = idx === safeIdx;
              const isRev = reviewSet.has(q.id);
              const isAtt = prog.submissions > 0;
              const isVis = visitedSet.has(idx);

              let badgeClass = "bg-surface-container-highest text-on-surface-variant";
              let badgeStyle: React.CSSProperties | undefined;
              let statusLabel = "Not Visited";
              let statusTextClass = "text-on-surface-variant";

              if (isRev) {
                badgeClass = "text-white";
                badgeStyle = { backgroundColor: "rgb(80, 3, 192)", color: "#ffffff" };
                statusLabel = "Marked for Review";
                statusTextClass = "text-[#5003C0]";
              } else if (isAtt) {
                badgeClass = "bg-primary-container text-on-primary-container";
                statusLabel = `Attempted · ${prog.bestEarned}/${prog.total}`;
                statusTextClass = "text-emerald-700";
              } else if (isVis) {
                badgeClass = "text-white";
                badgeStyle = { backgroundColor: "#BE185D", color: "#ffffff" };
                statusLabel = "Visited (Unattempted)";
                statusTextClass = "text-[#BE185D]";
              }

              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => handleSelectProblem(idx)}
                  className={`w-full text-left p-2.5 rounded border-2 flex items-center gap-2.5 transition-colors cursor-pointer ${
                    isSelected
                      ? "border-on-surface bg-surface shadow-[2px_2px_0px_#1c1a24]"
                      : "border-on-surface/20 bg-surface-container-lowest hover:bg-surface-container"
                  }`}
                >
                  <span
                    style={badgeStyle}
                    className={`w-6 h-6 shrink-0 rounded border border-on-surface text-xs font-bold flex items-center justify-center ${badgeClass}`}
                  >
                    {idx + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div
                      className={`text-xs text-on-surface truncate ${
                        isSelected ? "font-bold" : "font-semibold"
                      }`}
                    >
                      Q{idx + 1}: {q.title}
                    </div>
                    <div className={`text-[11px] font-medium truncate ${statusTextClass}`}>
                      {statusLabel}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Legend Matrix */}
          <div className="p-3 border-t-2 border-on-surface bg-surface space-y-1.5 shrink-0">
            <div className="text-[10px] font-bold uppercase tracking-wider text-on-surface-variant mb-1">
              Legend Matrix
            </div>
            <div className="flex items-center gap-2 text-[11px] font-medium text-on-surface">
              <span className="w-5 h-5 rounded bg-primary-container flex items-center justify-center text-[10px] font-bold text-on-primary-container shrink-0">
                ✓
              </span>
              <span>Attempted / Submitted</span>
            </div>
            <div className="flex items-center gap-2 text-[11px] font-medium text-on-surface">
              <span
                className="w-5 h-5 rounded flex items-center justify-center text-[10px] font-bold text-white shrink-0"
                style={{ backgroundColor: "rgb(80, 3, 192)" }}
              >
                ·
              </span>
              <span>Marked for Review</span>
            </div>
            <div className="flex items-center gap-2 text-[11px] font-medium text-on-surface">
              <span
                className="w-5 h-5 rounded flex items-center justify-center text-[10px] font-bold text-white shrink-0"
                style={{ backgroundColor: "#BE185D" }}
              >
                •
              </span>
              <span>Visited (Unattempted)</span>
            </div>
            <div className="flex items-center gap-2 text-[11px] font-medium text-on-surface-variant">
              <span className="w-5 h-5 rounded bg-surface-container-highest flex items-center justify-center text-[10px] font-bold text-on-surface-variant shrink-0">
                0
              </span>
              <span>Not Visited</span>
            </div>
          </div>
        </aside>

        {/* Middle Problem Statement Pane (Desktop Split + Mobile "Problem" tab) */}
        <section
          aria-label="Problem Statement"
          className={`flex-1 lg:h-full lg:border-r-2 border-on-surface bg-surface flex-col min-h-0 ${
            mobileTab === "problem" ? "flex" : "hidden lg:flex"
          }`}
        >
          <div className="flex-1 lg:overflow-y-auto p-4 sm:p-6 space-y-5">
            {/* Compact Mobile Question Palette Card when viewing Problem tab */}
            {questions.length > 1 && (
              <div className="lg:hidden rounded-xl border-2 border-on-surface bg-surface-container-lowest p-3 space-y-2.5 shadow-[3px_3px_0px_#1c1a24]">
                <div className="grid grid-cols-4 gap-1 py-1.5 bg-surface-container rounded-lg px-2 text-center">
                  <div>
                    <div className="font-label-md font-bold text-on-surface text-xs">
                      {paletteStats.attempted}
                    </div>
                    <div className="text-[9px] uppercase text-on-surface-variant">Attempted</div>
                  </div>
                  <div>
                    <div className="font-label-md font-bold text-xs" style={{ color: "rgb(80, 3, 192)" }}>
                      {paletteStats.review}
                    </div>
                    <div className="text-[9px] uppercase text-on-surface-variant">Review</div>
                  </div>
                  <div>
                    <div className="font-label-md font-bold text-xs" style={{ color: "#BE185D" }}>
                      {paletteStats.visitedUnattempted}
                    </div>
                    <div className="text-[9px] uppercase text-on-surface-variant">Visited</div>
                  </div>
                  <div>
                    <div className="font-label-md font-bold text-on-surface-variant text-xs">
                      {paletteStats.remaining}
                    </div>
                    <div className="text-[9px] uppercase text-on-surface-variant">Remaining</div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {questions.map((q, idx) => {
                    const isAtt = (codingProgress[q.id]?.submissions ?? 0) > 0;
                    const isRev = reviewSet.has(q.id);
                    const isVis = visitedSet.has(idx);
                    let cls = "bg-surface-container-highest text-on-surface-variant";
                    let st: React.CSSProperties | undefined;
                    if (isRev) st = { backgroundColor: "rgb(80, 3, 192)", color: "#fff" };
                    else if (isAtt) cls = "bg-primary-container text-on-primary-container";
                    else if (isVis) st = { backgroundColor: "#BE185D", color: "#fff" };
                    return (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => handleSelectProblem(idx)}
                        style={st}
                        className={`w-8 h-8 rounded-lg font-label-sm text-xs font-bold cursor-pointer ${cls} ${
                          idx === safeIdx ? "ring-2 ring-on-surface scale-105" : ""
                        }`}
                      >
                        {idx + 1}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Problem Header */}
            <div className="space-y-3 pb-4 border-b-2 border-on-surface/15">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <h1 className="font-headline-md text-2xl font-bold text-on-surface leading-tight">
                  Q{safeIdx + 1}. {activeCq.title}
                </h1>
                <div className="hidden lg:flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleToggleMarkForReview}
                    className={`px-2.5 py-1 text-xs font-semibold rounded border-2 border-on-surface transition-colors cursor-pointer ${
                      isMarkedForReview
                        ? "bg-[#5003C0] text-white"
                        : "bg-surface-container-lowest text-secondary hover:bg-surface-container"
                    }`}
                  >
                    {isMarkedForReview ? "Marked for Review" : "Mark for Review"}
                  </button>
                  {questions.length > 1 && safeIdx < questions.length - 1 && (
                    <button
                      type="button"
                      onClick={handleMarkForReviewAndNext}
                      className="px-2.5 py-1 text-xs font-semibold rounded border-2 border-on-surface bg-surface-container-lowest text-[#5003C0] hover:bg-surface-container transition-colors cursor-pointer"
                    >
                      Mark for Review &amp; Next
                    </button>
                  )}
                  <span className="shrink-0 px-2.5 py-1 text-xs font-bold rounded border-2 border-on-surface bg-primary-container text-on-surface">
                    Best: {activeProgress.bestEarned} / {activeProgress.total} pts
                  </span>
                </div>
              </div>
              <div className="inline-flex items-center gap-2 px-2.5 py-1 text-xs font-mono font-medium rounded border border-on-surface/30 bg-surface-container-lowest text-on-surface-variant">
                <span>
                  {effectiveTimeMs} ms ({CODE_LANGUAGE_LABELS[activeLang]})
                </span>
                <span>·</span>
                <span>{activeCq.memoryLimitMb} MB</span>
              </div>
            </div>

            <div className="space-y-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-secondary">
                Problem Statement
              </h2>
              <p className="text-sm leading-relaxed text-on-surface whitespace-pre-wrap">
                {activeCq.statement}
              </p>
            </div>

            <div className="space-y-1.5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-secondary">
                Input Format
              </h2>
              <p className="text-sm leading-relaxed text-on-surface whitespace-pre-wrap">
                {activeCq.inputFormat}
              </p>
            </div>

            <div className="space-y-1.5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-secondary">
                Output Format
              </h2>
              <p className="text-sm leading-relaxed text-on-surface whitespace-pre-wrap">
                {activeCq.outputFormat}
              </p>
            </div>

            {activeCq.constraints && activeCq.constraints.trim().length > 0 && (
              <div className="space-y-1.5">
                <h2 className="text-xs font-bold uppercase tracking-wider text-secondary">
                  Constraints
                </h2>
                <pre className="text-sm font-mono text-on-surface bg-surface-container-lowest rounded border border-on-surface/25 p-3 whitespace-pre-wrap">
                  {activeCq.constraints}
                </pre>
              </div>
            )}

            {activeCq.sampleTests.length > 0 && (
              <div className="space-y-3 pt-1">
                <h2 className="text-xs font-bold uppercase tracking-wider text-secondary">
                  Sample Tests
                </h2>
                {activeCq.sampleTests.map((sample, sIdx) => (
                  <div
                    key={sIdx}
                    className="rounded border-2 border-on-surface bg-surface-container-lowest overflow-hidden"
                  >
                    <div className="px-3 py-1.5 bg-surface-container border-b-2 border-on-surface text-xs font-bold text-on-surface">
                      Sample {sIdx + 1}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 sm:divide-x-2 divide-y-2 sm:divide-y-0 divide-on-surface">
                      <div className="p-3">
                        <div className="text-[11px] font-semibold uppercase text-on-surface-variant mb-1">
                          Input
                        </div>
                        <pre className="font-mono text-xs text-on-surface whitespace-pre-wrap break-words leading-relaxed">
                          {sample.input || "(empty)"}
                        </pre>
                      </div>
                      <div className="p-3">
                        <div className="text-[11px] font-semibold uppercase text-on-surface-variant mb-1">
                          Expected Output
                        </div>
                        <pre className="font-mono text-xs text-on-surface whitespace-pre-wrap break-words leading-relaxed">
                          {sample.expectedOutput || "(empty)"}
                        </pre>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {activeLang === "python" && <PythonInputGuide id="python-input-guide" />}
          </div>
        </section>

        {/* Right Code Editor + Bottom Output Panel (Responsive: `coding_ui_mobile` on `< lg`, `new_coding_ui` on `lg:`) */}
        <section
          aria-label="Code Editor and Results"
          className={`w-full lg:w-[48%] lg:h-full flex-col min-h-0 bg-surface ${
            mobileTab === "code" || mobileTab === "output"
              ? "flex flex-1 px-4 py-3 gap-3 lg:p-0 lg:gap-0"
              : "hidden lg:flex"
          }`}
        >
          {/* Mobile Editor Toolbar Card (`coding_ui_mobile`) */}
          {mobileTab === "code" && (
            <div className="lg:hidden bg-surface-container-lowest border-2 border-on-surface rounded-xl p-2.5 shadow-[3px_3px_0px_#1c1a24] flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2">
                <select
                  aria-label="Programming Language"
                  value={activeLang}
                  disabled={sectionLocked || !editorReady}
                  onChange={(e) => handleLanguageChange(e.target.value as CodeLanguage)}
                  className="bg-surface-container-low text-on-surface font-label-sm text-xs pl-3 pr-7 py-1.5 rounded-lg border-2 border-on-surface cursor-pointer disabled:opacity-60"
                >
                  {CODE_LANGUAGES.map((lang) => (
                    <option key={lang} value={lang}>
                      {CODE_LANGUAGE_LABELS[lang]}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => handleThemeToggle(editorTheme === "dark" ? "light" : "dark")}
                  className="inline-flex items-center gap-1 bg-surface-container text-on-surface px-2.5 py-1.5 rounded-lg border border-on-surface font-label-sm text-xs cursor-pointer"
                >
                  <span className="material-symbols-outlined text-sm">
                    {editorTheme === "dark" ? "dark_mode" : "light_mode"}
                  </span>
                  <span>{editorTheme === "dark" ? "Dark" : "Bright"}</span>
                </button>
              </div>

              <div className="flex items-center gap-2 font-label-sm text-xs">
                {!editorReady && (
                  <span className="text-on-surface-variant">Loading editor…</span>
                )}
                {editorReady && activeSaveState === "saving" && (
                  <span className="text-on-surface-variant">Saving…</span>
                )}
                {editorReady && activeSaveState === "saved" && (
                  <span className="inline-flex items-center gap-1 text-on-surface-variant">
                    <span className="material-symbols-outlined text-sm text-secondary">
                      check_circle
                    </span>
                    Saved
                  </span>
                )}
                {editorReady && activeSaveState === "failed" && (
                  <button
                    type="button"
                    onClick={() => void flushDraft(activeCq, activeLang)}
                    className="text-error underline font-bold cursor-pointer"
                  >
                    Retry save
                  </button>
                )}
              </div>

              <div className="w-full text-on-surface-variant font-body-sm text-xs pt-1 border-t border-outline-variant/50 flex flex-wrap items-center justify-between gap-2">
                {activeLang === "python" ? (
                  <>
                    <span>
                      Python: <code className="font-mono text-on-surface">input()</code> reads one
                      full line
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileTab("problem");
                        window.setTimeout(() => {
                          document
                            .getElementById("python-input-guide")
                            ?.scrollIntoView({ behavior: "smooth", block: "nearest" });
                        }, 60);
                      }}
                      className="px-2 py-0.5 rounded bg-primary-container text-on-surface border border-on-surface font-semibold cursor-pointer"
                    >
                      Python Input &amp; Exceptions Guide
                    </button>
                  </>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-sm text-tertiary">info</span>
                    <span>
                      Java: keep class named <strong className="text-on-surface">Main</strong>
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Desktop Editor Toolbar (`new_coding_ui`) */}
          <div className="hidden lg:flex px-4 py-2.5 bg-surface-container-lowest border-b-2 border-on-surface flex-wrap items-center justify-between gap-2.5 shrink-0">
            <div className="flex flex-wrap items-center gap-3">
              <select
                aria-label="Programming Language"
                value={activeLang}
                disabled={sectionLocked || !editorReady}
                onChange={(e) => handleLanguageChange(e.target.value as CodeLanguage)}
                className="text-xs font-semibold rounded border-2 border-on-surface bg-surface py-1.5 pl-2.5 pr-7 text-on-surface cursor-pointer disabled:opacity-60"
              >
                {CODE_LANGUAGES.map((lang) => (
                  <option key={lang} value={lang}>
                    {CODE_LANGUAGE_LABELS[lang]}
                  </option>
                ))}
              </select>

              {activeLang === "python" ? (
                <button
                  type="button"
                  onClick={() => {
                    document
                      .getElementById("python-input-guide")
                      ?.scrollIntoView({ behavior: "smooth", block: "nearest" });
                  }}
                  className="px-2.5 py-1 rounded border border-on-surface bg-primary-container text-on-surface text-xs font-semibold cursor-pointer hover:opacity-90 transition-opacity"
                >
                  Python Input &amp; Exceptions Guide
                </button>
              ) : (
                <span className="text-xs text-on-surface-variant font-medium hidden xl:inline">
                  Java: keep the class named <code className="font-mono text-on-surface">Main</code>
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Editor Theme"
                className="inline-flex rounded border-2 border-on-surface overflow-hidden text-xs font-semibold"
              >
                <button
                  type="button"
                  onClick={() => handleThemeToggle("dark")}
                  className={`px-2.5 py-1 cursor-pointer ${
                    editorTheme === "dark"
                      ? "bg-on-surface text-surface"
                      : "bg-surface-container-lowest text-on-surface hover:bg-surface-container"
                  }`}
                >
                  Dark
                </button>
                <button
                  type="button"
                  onClick={() => handleThemeToggle("light")}
                  className={`px-2.5 py-1 cursor-pointer ${
                    editorTheme === "light"
                      ? "bg-on-surface text-surface"
                      : "bg-surface-container-lowest text-on-surface hover:bg-surface-container"
                  }`}
                >
                  Bright
                </button>
              </div>

              <button
                type="button"
                disabled={runControlsDisabled || Boolean(pendingState.run_custom)}
                onClick={() => void dispatchJob(activeCq, activeLang, "run_custom")}
                className="px-3 py-1.5 text-xs font-semibold rounded border-2 border-on-surface bg-surface-container-lowest text-on-surface hover:bg-surface-container cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {pendingState.run_custom ? "Running…" : "Run"}
              </button>

              <button
                type="button"
                disabled={
                  runControlsDisabled ||
                  Boolean(pendingState.run_samples) ||
                  activeCq.sampleTests.length === 0
                }
                onClick={() => void dispatchJob(activeCq, activeLang, "run_samples")}
                className="px-3 py-1.5 text-xs font-semibold rounded border-2 border-on-surface bg-surface-container-lowest text-on-surface hover:bg-surface-container cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {pendingState.run_samples ? "Testing…" : "Run Samples"}
              </button>

              <button
                type="button"
                disabled={runControlsDisabled || Boolean(pendingState.submit)}
                onClick={() => void dispatchJob(activeCq, activeLang, "submit")}
                className="px-4 py-1.5 text-xs font-semibold rounded border-2 border-on-surface bg-secondary text-white hover:opacity-95 shadow-[2px_2px_0px_#1c1a24] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {pendingState.submit ? "Submitting…" : "Submit"}
              </button>
            </div>
          </div>

          {/* Code Editor Card (Single mounted `<CodeEditor>` instance; card styling on `< lg`, flush on `lg:`) */}
          <div
            className={`relative flex-1 min-h-[280px] flex flex-col border-2 border-on-surface rounded-xl overflow-hidden shadow-[3px_3px_0px_#1c1a24] lg:border-0 lg:rounded-none lg:shadow-none ${
              mobileTab === "output" ? "hidden lg:flex" : "flex"
            }`}
            onBlurCapture={() => {
              void flushDraft(activeCq, activeLang);
            }}
          >
            {/* Mobile File Title Strip (`coding_ui_mobile`: `solution.py` · `UTF-8`) */}
            <div className="lg:hidden flex items-center justify-between px-3 py-2 bg-[#272822] text-[#F8F8F2] border-b border-[#49483E] shrink-0">
              <span className="font-mono text-xs text-primary-container font-semibold">
                {LANGUAGE_FILENAMES[activeLang]}
              </span>
              <span className="font-label-sm text-[11px] text-[#90908A]">UTF-8</span>
            </div>

            {editorReady && (
              <div className="hidden lg:flex pointer-events-none absolute top-2.5 right-4 z-10 items-center gap-2">
                {activeSaveState === "saving" && (
                  <span className="text-[11px] font-mono text-[#90908A] bg-[#272822]/90 px-2 py-0.5 rounded border border-[#3E3D32]">
                    Saving…
                  </span>
                )}
                {activeSaveState === "saved" && (
                  <span className="text-[11px] font-mono text-[#90908A] bg-[#272822]/90 px-2 py-0.5 rounded border border-[#3E3D32]">
                    Autosaved
                  </span>
                )}
                {activeSaveState === "failed" && (
                  <button
                    type="button"
                    onClick={() => void flushDraft(activeCq, activeLang)}
                    className="pointer-events-auto rounded border border-on-surface bg-error-container px-2 py-0.5 font-mono text-[11px] font-bold text-on-error-container cursor-pointer"
                  >
                    Save failed — retry
                  </button>
                )}
              </div>
            )}

            {codeLimitError && (
              <div
                role="alert"
                className="bg-error-container text-on-error-container border-b-2 border-on-surface px-4 py-1.5 text-xs font-bold shrink-0"
              >
                {codeLimitError}
              </div>
            )}

            <div className="flex-1 min-h-[260px]">
              <CodeEditor
                value={currentCode}
                onChange={handleCodeChange}
                language={activeLang}
                theme={editorTheme}
                readOnly={sectionLocked}
                height="100%"
                allowShortcuts
                ariaLabel={`${activeCq.title} (${CODE_LANGUAGE_LABELS[activeLang]}) editor`}
                onReadyChange={setEditorReady}
              />
            </div>
          </div>

          {/* Mobile Action Bar above BottomNavBar (`coding_ui_mobile`) */}
          {mobileTab === "code" && (
            <div className="lg:hidden bg-surface-container-lowest border-2 border-on-surface rounded-xl p-2.5 shadow-[3px_3px_0px_#1c1a24] flex items-center justify-between gap-2 shrink-0">
              <button
                type="button"
                disabled={runControlsDisabled || Boolean(pendingState.run_custom)}
                onClick={() => void dispatchJob(activeCq, activeLang, "run_custom")}
                className="flex-1 inline-flex items-center justify-center gap-1.5 bg-surface-container-lowest text-on-surface font-label-md text-xs font-bold py-2 px-2 rounded-full border-2 border-on-surface shadow-[2px_2px_0px_#1c1a24] cursor-pointer disabled:opacity-50"
              >
                <span className="material-symbols-outlined text-base">play_arrow</span>
                <span>{pendingState.run_custom ? "Running…" : "Run"}</span>
              </button>
              <button
                type="button"
                disabled={
                  runControlsDisabled ||
                  Boolean(pendingState.run_samples) ||
                  activeCq.sampleTests.length === 0
                }
                onClick={() => void dispatchJob(activeCq, activeLang, "run_samples")}
                className="flex-1 inline-flex items-center justify-center gap-1.5 bg-primary-container text-on-primary-fixed font-label-md text-xs font-bold py-2 px-2 rounded-full border-2 border-on-surface shadow-[2px_2px_0px_#1c1a24] cursor-pointer disabled:opacity-50"
              >
                <span className="material-symbols-outlined text-base">bolt</span>
                <span>{pendingState.run_samples ? "Testing…" : "Run Samples"}</span>
              </button>
              <button
                type="button"
                disabled={runControlsDisabled || Boolean(pendingState.submit)}
                onClick={() => void dispatchJob(activeCq, activeLang, "submit")}
                className="flex-1 inline-flex items-center justify-center gap-1.5 bg-secondary text-on-secondary font-label-md text-xs font-bold py-2 px-2 rounded-full border-2 border-on-surface shadow-[2px_2px_0px_#1c1a24] cursor-pointer disabled:opacity-50"
              >
                <span className="material-symbols-outlined text-base">send</span>
                <span>{pendingState.submit ? "Submitting…" : "Submit"}</span>
              </button>
            </div>
          )}

          {/* Bottom Output & Test Results Panel (Card on mobile Output tab; bottom split on desktop) */}
          <div
            className={`lg:h-56 shrink-0 border-2 lg:border-0 lg:border-t-2 border-on-surface rounded-xl lg:rounded-none shadow-[3px_3px_0px_#1c1a24] lg:shadow-none bg-surface-container-lowest flex-col min-h-[260px] lg:min-h-[220px] overflow-hidden ${
              mobileTab === "output" ? "flex flex-1 lg:flex-none" : "hidden lg:flex"
            }`}
          >
            <div
              role="tablist"
              aria-label="Execution output tabs"
              className="px-4 border-b-2 border-on-surface bg-surface flex items-center justify-between gap-2 shrink-0"
            >
              <div className="flex items-center gap-1">
                {(
                  [
                    ["custom", "Custom Input"],
                    ["output", "Output"],
                    ["results", "Test Results"],
                  ] as const
                ).map(([tabKey, tabLabel]) => (
                  <button
                    key={tabKey}
                    type="button"
                    role="tab"
                    aria-selected={outputTab === tabKey}
                    onClick={() => updateOutputTab(tabKey)}
                    className={`px-3 py-2 text-xs font-semibold border-b-2 cursor-pointer transition-colors ${
                      outputTab === tabKey
                        ? "text-secondary border-secondary bg-surface-container-lowest"
                        : "text-on-surface-variant border-transparent hover:text-on-surface"
                    }`}
                  >
                    {tabLabel}
                  </button>
                ))}
              </div>

              {anyJobRunning && latestJob && (
                <div className="flex items-center gap-2 py-1 text-xs font-semibold text-secondary">
                  <span
                    className="h-3 w-3 animate-spin rounded-full border-2 border-secondary border-t-transparent"
                    aria-hidden="true"
                  />
                  <span>
                    {latestJob.status === "queued"
                      ? `Queued (position ${latestJob.queuePosition ?? 1})…`
                      : "Running…"}
                  </span>
                </div>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
              {activeError && (
                <div
                  role="alert"
                  className="flex flex-wrap items-center justify-between gap-2 rounded border-2 border-on-surface bg-error-container px-3 py-2 text-xs text-on-error-container"
                >
                  <span className="font-medium">{activeError.message}</span>
                  {activeError.retryable && (
                    <button
                      type="button"
                      onClick={() => {
                        onRetryRunner();
                        if (runnerReady) {
                          void dispatchJob(activeCq, activeLang, activeError.kind);
                        }
                      }}
                      className="rounded border-2 border-on-surface bg-surface-container-lowest px-3 py-1 font-semibold text-on-surface cursor-pointer"
                    >
                      Retry
                    </button>
                  )}
                </div>
              )}

              {outputTab === "custom" && (
                <div className="space-y-1.5 h-full flex flex-col">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor={`custom-stdin-${activeCq.id}`}
                      className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant"
                    >
                      Custom stdin (passed on Run)
                    </label>
                    {activeCq.sampleTests.length > 0 && (
                      <button
                        type="button"
                        disabled={sectionLocked}
                        onClick={() => {
                          const nextVal = activeCq.sampleTests[0]?.input ?? "";
                          setCustomInputByQ((prev) => ({
                            ...prev,
                            [activeCq.id]: nextVal,
                          }));
                          onCustomInputChange?.(activeCq.id, nextVal);
                        }}
                        className="text-xs font-semibold text-secondary underline cursor-pointer disabled:opacity-50"
                      >
                        Use Sample 1 input
                      </button>
                    )}
                  </div>
                  {activeLang === "python" && (
                    <p className="text-[11px] text-on-surface-variant">
                      Python tip: use <code className="font-mono">map(int, input().split())</code>{" "}
                      for space-separated numbers on one line.
                    </p>
                  )}
                  <textarea
                    id={`custom-stdin-${activeCq.id}`}
                    data-allow-editor-shortcuts="true"
                    readOnly={sectionLocked}
                    value={customInput}
                    onChange={(e) => {
                      const nextVal = e.target.value;
                      setCustomInputByQ((prev) => ({ ...prev, [activeCq.id]: nextVal }));
                      onCustomInputChange?.(activeCq.id, nextVal);
                    }}
                    placeholder="Enter custom stdin here..."
                    rows={4}
                    className="w-full flex-1 font-mono text-xs border-2 border-on-surface rounded p-2 resize-none bg-surface-container-lowest text-on-surface select-text focus:outline-none focus:border-secondary"
                  />
                </div>
              )}

              {outputTab === "output" && (
                <div className="space-y-2.5 font-mono text-xs text-on-surface">
                  {!latestJob && !activeError && (
                    <p className="font-sans text-xs text-on-surface-variant">
                      Run your code with Custom Input, Run Samples, or Submit to view output here.
                    </p>
                  )}

                  {latestJob && latestJob.result && (
                    <>
                      <div className="flex flex-wrap items-center gap-2 font-sans">
                        <span
                          className={`px-2 py-0.5 rounded border text-xs font-semibold ${
                            latestJob.result.compile.ok
                              ? "bg-emerald-100 text-emerald-950 border-emerald-700"
                              : "bg-amber-100 text-amber-950 border-amber-700"
                          }`}
                        >
                          {latestJob.result.compile.ok ? "Compile OK" : "Compilation Error"}
                        </span>
                        {latestJob.result.custom && (
                          <>
                            <span
                              className={`px-2 py-0.5 rounded border text-xs font-semibold ${
                                CODING_VERDICT_META[latestJob.result.custom.verdict].className
                              }`}
                            >
                              {CODING_VERDICT_META[latestJob.result.custom.verdict].label}
                            </span>
                            <span className="font-mono text-xs text-on-surface-variant">
                              {latestJob.result.custom.timeMs} ms
                            </span>
                          </>
                        )}
                      </div>

                      {latestJob.result.compile.output.trim().length > 0 && (
                        <div>
                          <div className="text-on-surface-variant mb-1">{`// Compiler Output`}</div>
                          <pre className="rounded border border-on-surface/25 bg-surface p-2 whitespace-pre-wrap break-words">
                            {latestJob.result.compile.output}
                          </pre>
                        </div>
                      )}

                      {latestJob.result.custom && (
                        <div className="space-y-2">
                          <div>
                            <div className="text-on-surface-variant mb-1">{`// Standard Output`}</div>
                            <pre className="rounded border border-on-surface/25 bg-surface p-2 whitespace-pre-wrap break-words">
                              {latestJob.result.custom.stdout || "(empty)"}
                            </pre>
                          </div>
                          {latestJob.result.custom.stderr.trim().length > 0 && (
                            <div>
                              <div className="text-error mb-1">{`// Standard Error`}</div>
                              <pre className="rounded border border-red-300 bg-red-50/70 p-2 text-red-900 whitespace-pre-wrap break-words">
                                {latestJob.result.custom.stderr}
                              </pre>
                              {latestJob.language === "python" &&
                                getPythonStderrHint(latestJob.result.custom.stderr) && (
                                  <p className="mt-1.5 font-sans text-[11px] font-medium text-on-surface bg-primary-container/50 border border-on-surface/30 rounded px-2 py-1">
                                    {getPythonStderrHint(latestJob.result.custom.stderr)}
                                  </p>
                                )}
                            </div>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {outputTab === "results" && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between px-3 py-1.5 rounded border-2 border-on-surface bg-surface text-xs font-semibold">
                    <span>
                      Best: {activeProgress.bestEarned} / {activeProgress.total} points
                      {latestJob?.result?.tests
                        ? ` · ${
                            latestJob.result.tests.filter((t) => t.verdict === "accepted").length
                          } / ${latestJob.result.tests.length} tests passed`
                        : ""}
                    </span>
                    <span className="font-mono text-on-surface-variant">
                      {lastRunAtByQ[activeCq.id] ? `Last run: ${lastRunText}` : "Not run yet"}
                    </span>
                  </div>

                  {!latestJob?.result?.tests && (
                    <p className="text-xs text-on-surface-variant">
                      Click <strong>Run Samples</strong> to test against visible sample cases, or{" "}
                      <strong>Submit</strong> to evaluate all tests.
                    </p>
                  )}

                  {latestJob?.result?.tests && latestJob.result.tests.length > 0 && (
                    <div className="divide-y divide-on-surface/15 border-2 border-on-surface rounded overflow-hidden text-xs">
                      {latestJob.result.tests.map((test) => {
                        const meta = CODING_VERDICT_META[test.verdict];
                        const isPass = test.verdict === "accepted";
                        return (
                          <div
                            key={test.index}
                            className={`px-3 py-2 space-y-2 ${
                              isPass ? "bg-surface-container-lowest" : "bg-red-50/60"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-on-surface">
                                {latestJob.kind === "run_samples"
                                  ? `Sample ${test.index + 1}`
                                  : `Test ${test.index + 1}`}
                              </span>
                              <span
                                className={`font-mono font-semibold ${
                                  isPass ? "text-emerald-700" : "text-red-700"
                                }`}
                              >
                                {meta.label} · {test.timeMs} ms
                              </span>
                            </div>

                            {latestJob.kind === "run_samples" && (
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                <div className="rounded border border-on-surface/20 bg-surface p-2">
                                  <div className="text-[10px] font-semibold uppercase text-on-surface-variant mb-0.5">
                                    Input
                                  </div>
                                  <pre className="font-mono whitespace-pre-wrap break-words">
                                    {test.input ?? ""}
                                  </pre>
                                </div>
                                <div className="rounded border border-on-surface/20 bg-surface p-2">
                                  <div className="text-[10px] font-semibold uppercase text-on-surface-variant mb-0.5">
                                    Expected
                                  </div>
                                  <pre className="font-mono whitespace-pre-wrap break-words">
                                    {test.expectedOutput ?? ""}
                                  </pre>
                                </div>
                                <div className="rounded border border-on-surface/20 bg-surface p-2">
                                  <div className="text-[10px] font-semibold uppercase text-on-surface-variant mb-0.5">
                                    Actual
                                  </div>
                                  <pre className="font-mono whitespace-pre-wrap break-words">
                                    {test.stdout ?? ""}
                                  </pre>
                                  {test.stderr && test.stderr.trim().length > 0 && (
                                    <div className="mt-1 pt-1 border-t border-red-200 space-y-1">
                                      <pre className="font-mono text-error whitespace-pre-wrap break-words">
                                        {test.stderr}
                                      </pre>
                                      {latestJob.language === "python" &&
                                        getPythonStderrHint(test.stderr) && (
                                          <p className="font-sans text-[11px] font-medium text-on-surface bg-primary-container/50 border border-on-surface/30 rounded px-2 py-1">
                                            {getPythonStderrHint(test.stderr)}
                                          </p>
                                        )}
                                    </div>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Stacked Mobile Bottom NavBar (`coding_ui_mobile`: Problem / Code / Output) */}
      <nav
        aria-label="Mobile coding navigation"
        className="lg:hidden bg-surface border-t-2 border-on-surface fixed bottom-0 left-0 w-full z-50 flex justify-around items-center px-2 py-2"
      >
        {(
          [
            ["problem", "description", "Problem"],
            ["code", "code", "Code"],
            ["output", "terminal", "Output"],
          ] as const
        ).map(([tabKey, icon, label]) => {
          const isActive = mobileTab === tabKey;
          return (
            <button
              key={tabKey}
              type="button"
              onClick={() => setMobileTab(tabKey)}
              className={`flex flex-col items-center justify-center rounded-full px-5 py-1.5 transition-all cursor-pointer ${
                isActive
                  ? "bg-primary-container text-on-primary-fixed border-2 border-on-surface shadow-[2px_2px_0px_#1c1a24]"
                  : "text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface"
              }`}
            >
              <span className="material-symbols-outlined text-xl leading-none">{icon}</span>
              <span className="font-label-sm text-[11px] font-bold mt-0.5">{label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
