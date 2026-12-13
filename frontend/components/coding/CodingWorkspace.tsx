"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import CodeEditor from "@/components/coding/CodeEditor";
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
  initialLangByQ?: Record<string, CodeLanguage>;
  onLangChange?: (cqId: string, language: CodeLanguage) => void;
  initialCustomInputByQ?: Record<string, string>;
  onCustomInputChange?: (cqId: string, stdin: string) => void;
  initialOutputTab?: "custom" | "output" | "results";
  onOutputTabChange?: (tab: "custom" | "output" | "results") => void;
  initialLatestJobByQ?: Record<string, JobView | null>;
  onLatestJobChange?: (cqId: string, job: JobView | null) => void;
  onRunnerUnavailable: () => void;
  onRetryRunner: () => void;
  onAttemptConflict: (err: unknown) => boolean;
  onAttemptEnded: () => void;
  onSectionLockedError: () => void;
  onProgressUpdate: (cqId: string, earnedWeight: number, totalWeight: number) => void;
}

type DraftSaveState = "idle" | "saving" | "saved" | "failed";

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
  initialLangByQ,
  onLangChange,
  initialCustomInputByQ,
  onCustomInputChange,
  initialOutputTab = "custom",
  onOutputTabChange,
  initialLatestJobByQ,
  onLatestJobChange,
  onRunnerUnavailable,
  onRetryRunner,
  onAttemptConflict,
  onAttemptEnded,
  onSectionLockedError,
  onProgressUpdate,
}: CodingWorkspaceProps) {
  const [activeIdx, setActiveIdx] = useState(initialActiveIdx);
  const [mobileTab, setMobileTab] = useState<"problem" | "code" | "output">("problem");
  const [outputTab, setOutputTab] = useState<"custom" | "output" | "results">(initialOutputTab);
  const [editorTheme, setEditorTheme] = useState<EditorThemeMode>(() => loadEditorTheme());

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
      // Skip saving unmodified starter template unless user already modified/saved before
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
    if (activeCq) {
      void flushDraft(activeCq, activeLang);
    }
    setCodeLimitError("");
    setActiveIdx(nextIdx);
    onActiveIdxChange?.(nextIdx);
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
          // Transient poll hiccup: keep polling once more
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
      setKindPending,
      updateLatestJob,
      updateOutputTab,
    ],
  );

  const dispatchJob = useCallback(
    async (cq: TakerAttemptCodingQuestion, lang: CodeLanguage, kind: CodeJobKind) => {
      if (sectionLocked || !runnerReady) return;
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
        setOutputTab("custom");
        onOutputTabChange?.("custom");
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
      flushDraft,
      getCode,
      onAttemptConflict,
      onAttemptEnded,
      onOutputTabChange,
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

  return (
    <div className="w-full max-w-[1440px] mx-auto px-3 sm:px-5 pt-3 pb-4 flex flex-col gap-3">
      {sectionLocked && (
        <div
          role="status"
          className="bg-surface-container-lowest border-2 border-on-surface rounded-xl px-4 py-3 flex items-center gap-2.5 shadow-[3px_3px_0px_#1c1a24]"
        >
          <span className="material-symbols-outlined text-secondary">lock</span>
          <span className="font-label-lg font-bold text-on-surface">
            This section is finished. Code is read-only.
          </span>
        </div>
      )}

      {/* Narrow-screen stacked navigation tabs (§8.7) */}
      <div
        role="tablist"
        aria-label="Coding workspace views"
        className="flex lg:hidden items-center gap-2 bg-surface-container-lowest border-2 border-on-surface rounded-xl p-1.5"
      >
        {(
          [
            ["problem", "Problem"],
            ["code", "Code"],
            ["output", "Output"],
          ] as const
        ).map(([tabKey, tabLabel]) => (
          <button
            key={tabKey}
            type="button"
            role="tab"
            aria-selected={mobileTab === tabKey}
            onClick={() => setMobileTab(tabKey)}
            className={`flex-1 min-h-[40px] rounded-lg font-label-md font-bold transition-colors cursor-pointer ${
              mobileTab === tabKey
                ? "bg-secondary text-on-secondary border-2 border-on-surface shadow-[2px_2px_0px_#1c1a24]"
                : "text-on-surface-variant hover:bg-surface-container"
            }`}
          >
            {tabLabel}
          </button>
        ))}
      </div>

      {/* Main Split-Pane Workspace (`frontend/public/coding_round/code.html` layout + Proctora theme) */}
      <div className="flex flex-col lg:flex-row lg:h-[calc(100dvh-11rem)] lg:min-h-[580px] border-2 border-on-surface rounded-2xl bg-surface-container-lowest shadow-[5px_5px_0px_#1c1a24] overflow-hidden">
        {/* Left Pane: Problem Statement & Sample Tests */}
        <section
          aria-label="Problem Statement"
          className={`lg:w-[42%] lg:h-full lg:border-r-2 border-on-surface bg-surface flex-col min-h-0 ${
            mobileTab === "problem" ? "flex" : "hidden lg:flex"
          }`}
        >
          {questions.length > 1 && (
            <div className="px-4 py-3 border-b-2 border-on-surface bg-surface-container-lowest flex items-center gap-2 shrink-0 overflow-x-auto">
              {questions.map((q, idx) => {
                const prog = codingProgress[q.id];
                const isSelected = idx === safeIdx;
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => handleSelectProblem(idx)}
                    className={`px-3 py-1.5 rounded-full border-2 border-on-surface font-label-sm font-bold whitespace-nowrap cursor-pointer transition-all ${
                      isSelected
                        ? "bg-secondary text-on-secondary shadow-[2px_2px_0px_#1c1a24]"
                        : "bg-surface-container text-on-surface hover:bg-surface-variant"
                    }`}
                  >
                    Q{idx + 1}: {q.title}
                    {prog && prog.submissions > 0 ? ` (${prog.bestEarned}/${prog.total})` : ""}
                  </button>
                );
              })}
            </div>
          )}

          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
            <div className="space-y-2.5 pb-4 border-b border-on-surface/20">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h1 className="font-headline-md text-headline-md text-on-surface font-bold leading-snug">
                  Q{safeIdx + 1}. {activeCq.title}
                </h1>
                <span className="shrink-0 px-3 py-1 rounded-lg border-2 border-on-surface bg-primary-container text-on-primary-container font-label-sm font-bold">
                  Best: {activeProgress.bestEarned} / {activeProgress.total} points
                </span>
              </div>
              <div className="inline-flex flex-wrap items-center gap-2 px-3 py-1 rounded-lg border border-on-surface/30 bg-surface-container-lowest font-mono text-xs text-on-surface-variant">
                <span>
                  {effectiveTimeMs} ms ({CODE_LANGUAGE_LABELS[activeLang]})
                </span>
                <span>·</span>
                <span>{activeCq.memoryLimitMb} MB</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <h2 className="font-label-sm font-bold uppercase tracking-wider text-secondary">
                Problem Statement
              </h2>
              <p className="font-body-md text-body-md text-on-surface leading-relaxed whitespace-pre-wrap">
                {activeCq.statement}
              </p>
            </div>

            <div className="space-y-1.5">
              <h2 className="font-label-sm font-bold uppercase tracking-wider text-secondary">
                Input Format
              </h2>
              <p className="font-body-sm text-on-surface leading-relaxed whitespace-pre-wrap">
                {activeCq.inputFormat}
              </p>
            </div>

            <div className="space-y-1.5">
              <h2 className="font-label-sm font-bold uppercase tracking-wider text-secondary">
                Output Format
              </h2>
              <p className="font-body-sm text-on-surface leading-relaxed whitespace-pre-wrap">
                {activeCq.outputFormat}
              </p>
            </div>

            {activeCq.constraints && activeCq.constraints.trim().length > 0 && (
              <div className="space-y-1.5">
                <h2 className="font-label-sm font-bold uppercase tracking-wider text-secondary">
                  Constraints
                </h2>
                <pre className="font-mono text-xs text-on-surface bg-surface-container rounded-xl border border-on-surface/30 p-3 whitespace-pre-wrap">
                  {activeCq.constraints}
                </pre>
              </div>
            )}

            {activeCq.sampleTests.length > 0 && (
              <div className="space-y-3 pt-1">
                <h2 className="font-label-sm font-bold uppercase tracking-wider text-secondary">
                  Sample Tests
                </h2>
                {activeCq.sampleTests.map((sample, sIdx) => (
                  <div
                    key={sIdx}
                    className="rounded-xl border-2 border-on-surface bg-surface-container-lowest overflow-hidden"
                  >
                    <div className="px-3 py-1.5 bg-surface-container border-b-2 border-on-surface font-label-sm font-bold text-on-surface">
                      Sample {sIdx + 1}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 sm:divide-x-2 divide-y-2 sm:divide-y-0 divide-on-surface">
                      <div className="p-3 space-y-1">
                        <div className="font-label-sm text-[11px] uppercase text-on-surface-variant">
                          Input
                        </div>
                        <pre className="font-mono text-xs text-on-surface whitespace-pre-wrap break-words leading-relaxed">
                          {sample.input || "(empty)"}
                        </pre>
                      </div>
                      <div className="p-3 space-y-1">
                        <div className="font-label-sm text-[11px] uppercase text-on-surface-variant">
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
          </div>
        </section>

        {/* Right Pane: Toolbar + Code Editor + Output & Test Results */}
        <section
          aria-label="Code Editor and Results"
          className={`lg:w-[58%] lg:h-full flex-col min-h-0 bg-surface ${
            mobileTab === "code" || mobileTab === "output" ? "flex" : "hidden lg:flex"
          }`}
        >
          {/* Editor Toolbar */}
          <div className="px-4 py-2.5 bg-surface-container-lowest border-b-2 border-on-surface flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="flex flex-wrap items-center gap-3">
              <select
                aria-label="Programming Language"
                value={activeLang}
                disabled={sectionLocked}
                onChange={(e) => handleLanguageChange(e.target.value as CodeLanguage)}
                className="min-h-[38px] rounded-lg border-2 border-on-surface bg-surface px-2.5 py-1 font-label-sm font-bold text-on-surface cursor-pointer disabled:opacity-60"
              >
                {CODE_LANGUAGES.map((lang) => (
                  <option key={lang} value={lang}>
                    {CODE_LANGUAGE_LABELS[lang]}
                  </option>
                ))}
              </select>

              <span className="font-body-sm text-xs text-on-surface-variant">
                Java: keep the class named <code className="font-mono font-bold text-on-surface">Main</code>.
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Editor Theme"
                className="inline-flex rounded-lg border-2 border-on-surface overflow-hidden font-label-sm font-bold"
              >
                <button
                  type="button"
                  onClick={() => handleThemeToggle("dark")}
                  className={`px-2.5 py-1.5 cursor-pointer ${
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
                  className={`px-2.5 py-1.5 cursor-pointer ${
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
                disabled={sectionLocked || !runnerReady || Boolean(pendingState.run_custom)}
                onClick={() => void dispatchJob(activeCq, activeLang, "run_custom")}
                className="min-h-[38px] px-3 py-1.5 rounded-lg border-2 border-on-surface bg-surface-container-lowest text-on-surface hover:bg-surface-container font-label-sm font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {pendingState.run_custom ? "Running…" : "Run"}
              </button>

              <button
                type="button"
                disabled={
                  sectionLocked ||
                  !runnerReady ||
                  Boolean(pendingState.run_samples) ||
                  activeCq.sampleTests.length === 0
                }
                onClick={() => void dispatchJob(activeCq, activeLang, "run_samples")}
                className="min-h-[38px] px-3 py-1.5 rounded-lg border-2 border-on-surface bg-surface-container-lowest text-on-surface hover:bg-surface-container font-label-sm font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {pendingState.run_samples ? "Testing…" : "Run samples"}
              </button>

              <button
                type="button"
                disabled={sectionLocked || !runnerReady || Boolean(pendingState.submit)}
                onClick={() => void dispatchJob(activeCq, activeLang, "submit")}
                className="min-h-[38px] px-4 py-1.5 rounded-lg border-2 border-on-surface bg-secondary text-on-secondary shadow-[2px_2px_0px_#1c1a24] font-label-sm font-bold cursor-pointer hover:opacity-95 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {pendingState.submit ? "Submitting…" : "Submit"}
              </button>
            </div>
          </div>

          {/* Code Editor Surface */}
          <div
            className={`relative flex-1 min-h-[280px] ${
              mobileTab === "output" ? "hidden lg:block" : "block"
            }`}
            onBlurCapture={() => {
              void flushDraft(activeCq, activeLang);
            }}
          >
            <div className="pointer-events-none absolute top-2 right-4 z-10 flex items-center gap-2">
              {activeSaveState === "saving" && (
                <span className="rounded border border-on-surface/40 bg-surface-container-lowest/90 px-2 py-0.5 font-mono text-[11px] text-on-surface">
                  Saving…
                </span>
              )}
              {activeSaveState === "saved" && (
                <span className="rounded border border-on-surface/40 bg-surface-container-lowest/90 px-2 py-0.5 font-mono text-[11px] text-emerald-800">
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

            {codeLimitError && (
              <div
                role="alert"
                className="bg-error-container text-on-error-container border-b-2 border-on-surface px-4 py-1.5 font-label-sm font-bold"
              >
                {codeLimitError}
              </div>
            )}

            <CodeEditor
              value={currentCode}
              onChange={handleCodeChange}
              language={activeLang}
              theme={editorTheme}
              readOnly={sectionLocked}
              height="100%"
              allowShortcuts
              ariaLabel={`${activeCq.title} (${CODE_LANGUAGE_LABELS[activeLang]}) editor`}
            />
          </div>

          {/* Bottom Output & Test Results Panel */}
          <div
            className={`lg:h-60 shrink-0 border-t-2 border-on-surface bg-surface-container-lowest flex-col min-h-[220px] ${
              mobileTab === "code" ? "hidden lg:flex" : "flex"
            }`}
          >
            <div
              role="tablist"
              aria-label="Execution output tabs"
              className="px-4 border-b-2 border-on-surface bg-surface flex flex-wrap items-center justify-between gap-2 shrink-0"
            >
              <div className="flex items-center gap-1">
                {(
                  [
                    ["custom", "Custom input"],
                    ["output", "Output"],
                    ["results", "Test results"],
                  ] as const
                ).map(([tabKey, tabLabel]) => (
                  <button
                    key={tabKey}
                    type="button"
                    role="tab"
                    aria-selected={outputTab === tabKey}
                    onClick={() => updateOutputTab(tabKey)}
                    className={`px-3 py-2 font-label-sm font-bold border-b-2 cursor-pointer transition-colors ${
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
                <div className="flex items-center gap-2 py-1 font-label-sm font-bold text-secondary">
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

            <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
              {activeError && (
                <div
                  role="alert"
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-on-surface bg-error-container px-3.5 py-2.5 text-on-error-container"
                >
                  <span className="font-body-sm font-medium">{activeError.message}</span>
                  {activeError.retryable && (
                    <button
                      type="button"
                      onClick={() => {
                        onRetryRunner();
                        if (runnerReady) {
                          void dispatchJob(activeCq, activeLang, activeError.kind);
                        }
                      }}
                      className="rounded-full border-2 border-on-surface bg-surface-container-lowest px-3.5 py-1 font-label-sm font-bold text-on-surface cursor-pointer"
                    >
                      Retry
                    </button>
                  )}
                </div>
              )}

              {outputTab === "custom" && (
                <div className="space-y-2 h-full flex flex-col">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor={`custom-stdin-${activeCq.id}`}
                      className="font-label-sm font-bold text-on-surface-variant"
                    >
                      Standard input (stdin) for Run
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
                        className="font-label-sm font-bold text-secondary underline cursor-pointer disabled:opacity-50"
                      >
                        Use Sample 1 input
                      </button>
                    )}
                  </div>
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
                    rows={5}
                    className="w-full flex-1 rounded-xl border-2 border-on-surface bg-surface p-2.5 font-mono text-xs text-on-surface select-text focus:outline-none focus:ring-2 focus:ring-secondary"
                  />
                </div>
              )}

              {outputTab === "output" && (
                <div className="space-y-2.5">
                  {!latestJob && !activeError && (
                    <p className="font-body-sm text-on-surface-variant">
                      Run your code with custom input, run samples, or submit to view compiler and
                      program output here.
                    </p>
                  )}

                  {latestJob && latestJob.result && (
                    <>
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-2.5 py-0.5 rounded-full border font-label-sm font-bold ${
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
                              className={`px-2.5 py-0.5 rounded-full border font-label-sm font-bold ${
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
                        <div className="space-y-1">
                          <div className="font-label-sm font-bold text-on-surface-variant">
                            Compiler Output
                          </div>
                          <pre className="rounded-xl border border-on-surface/30 bg-surface p-2.5 font-mono text-xs text-on-surface whitespace-pre-wrap break-words">
                            {latestJob.result.compile.output}
                          </pre>
                        </div>
                      )}

                      {latestJob.result.custom && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div className="space-y-1">
                            <div className="font-label-sm font-bold text-on-surface-variant">
                              Stdout
                            </div>
                            <pre className="rounded-xl border border-on-surface/30 bg-surface p-2.5 font-mono text-xs text-on-surface whitespace-pre-wrap break-words min-h-[60px]">
                              {latestJob.result.custom.stdout || "(empty)"}
                            </pre>
                          </div>
                          {latestJob.result.custom.stderr.trim().length > 0 && (
                            <div className="space-y-1">
                              <div className="font-label-sm font-bold text-error">Stderr</div>
                              <pre className="rounded-xl border border-red-300 bg-red-50 p-2.5 font-mono text-xs text-red-950 whitespace-pre-wrap break-words min-h-[60px]">
                                {latestJob.result.custom.stderr}
                              </pre>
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
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-on-surface bg-surface px-3 py-2 font-label-sm font-bold text-on-surface">
                    <span>
                      Best: {activeProgress.bestEarned} / {activeProgress.total} points
                    </span>
                    {latestJob?.result?.tests && (
                      <span className="font-mono text-on-surface-variant">
                        {
                          latestJob.result.tests.filter((t) => t.verdict === "accepted")
                            .length
                        }{" "}
                        / {latestJob.result.tests.length} tests passed (
                        {latestJob.kind === "run_samples" ? "Samples" : "Latest submission"})
                      </span>
                    )}
                  </div>

                  {!latestJob?.result?.tests && (
                    <p className="font-body-sm text-on-surface-variant">
                      Click <strong>Run samples</strong> to test against visible sample cases, or{" "}
                      <strong>Submit</strong> to evaluate all tests.
                    </p>
                  )}

                  {latestJob?.result?.tests && latestJob.result.tests.length > 0 && (
                    <div className="divide-y divide-on-surface/20 rounded-xl border-2 border-on-surface overflow-hidden">
                      {latestJob.result.tests.map((test) => {
                        const meta = CODING_VERDICT_META[test.verdict];
                        return (
                          <div key={test.index} className="bg-surface-container-lowest p-3 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-label-sm font-bold text-on-surface">
                                {latestJob.kind === "run_samples"
                                  ? `Sample ${test.index + 1}`
                                  : `Test ${test.index + 1}`}
                              </span>
                              <div className="flex items-center gap-2">
                                <span
                                  className={`px-2 py-0.5 rounded-full border font-label-sm font-bold ${meta.className}`}
                                >
                                  {meta.label}
                                </span>
                                <span className="font-mono text-xs text-on-surface-variant">
                                  {test.timeMs} ms
                                </span>
                              </div>
                            </div>

                            {latestJob.kind === "run_samples" && (
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                                <div className="rounded border border-on-surface/20 bg-surface p-2">
                                  <div className="font-label-sm text-[10px] uppercase text-on-surface-variant mb-0.5">
                                    Input
                                  </div>
                                  <pre className="font-mono whitespace-pre-wrap break-words">
                                    {test.input ?? ""}
                                  </pre>
                                </div>
                                <div className="rounded border border-on-surface/20 bg-surface p-2">
                                  <div className="font-label-sm text-[10px] uppercase text-on-surface-variant mb-0.5">
                                    Expected
                                  </div>
                                  <pre className="font-mono whitespace-pre-wrap break-words">
                                    {test.expectedOutput ?? ""}
                                  </pre>
                                </div>
                                <div className="rounded border border-on-surface/20 bg-surface p-2">
                                  <div className="font-label-sm text-[10px] uppercase text-on-surface-variant mb-0.5">
                                    Actual
                                  </div>
                                  <pre className="font-mono whitespace-pre-wrap break-words">
                                    {test.stdout ?? ""}
                                  </pre>
                                  {test.stderr && test.stderr.trim().length > 0 && (
                                    <pre className="font-mono text-error whitespace-pre-wrap break-words mt-1 pt-1 border-t border-red-200">
                                      {test.stderr}
                                    </pre>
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
    </div>
  );
}
