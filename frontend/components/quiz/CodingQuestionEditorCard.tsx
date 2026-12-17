"use client";

import { useEffect, useRef, useState } from "react";
import { ApiError } from "../../lib/api";
import { codingApi, quizCreatorApi } from "../../lib/quizApi";
import type { BuilderCodingQuestionInput } from "../../lib/quizValidation";
import {
  CODE_LANGUAGES,
  CODE_LANGUAGE_LABELS,
  JOB_POLL_MS,
  MEMORY_LIMIT_MB_MAX,
  MEMORY_LIMIT_MB_MIN,
  TIME_LIMIT_MS_MAX,
  TIME_LIMIT_MS_MIN,
  type CodeLanguage,
  type EditorThemeMode,
} from "../../lib/coding/constants";
import { DEFAULT_STARTER_TEMPLATES } from "../../lib/coding/templates";
import { loadEditorTheme, saveEditorTheme } from "../../lib/coding/themes";
import type { JobView } from "../../lib/types";
import CodeEditor from "../coding/CodeEditor";
import PythonInputGuide from "../coding/PythonInputGuide";
import ConfirmDialog from "../ui/ConfirmDialog";

export function totalCodingQuestionPoints(cq: BuilderCodingQuestionInput): number {
  return cq.tests.reduce((sum, t) => {
    const w = Number(t.weight.trim());
    return sum + (Number.isInteger(w) && w > 0 ? w : 0);
  }, 0);
}

export function toCodingQuestionPayload(cq: BuilderCodingQuestionInput): Record<string, unknown> {
  const starterCode: Partial<Record<CodeLanguage, string>> = {};
  for (const lang of CODE_LANGUAGES) {
    const code = cq.starterCode[lang];
    if (code && code.length > 0) {
      starterCode[lang] = code;
    }
  }

  return {
    title: cq.title.trim(),
    statement: cq.statement.replace(/\r\n/g, "\n").trim(),
    inputFormat: cq.inputFormat.replace(/\r\n/g, "\n").trim(),
    outputFormat: cq.outputFormat.replace(/\r\n/g, "\n").trim(),
    constraints: cq.constraints.replace(/\r\n/g, "\n").trim() || null,
    timeLimitMs: Number(cq.timeLimitMs.trim()),
    memoryLimitMb: Number(cq.memoryLimitMb.trim()),
    starterCode,
    referenceSolution:
      cq.referenceLanguage && cq.referenceCode.trim().length > 0
        ? { language: cq.referenceLanguage, code: cq.referenceCode.replace(/\r\n/g, "\n") }
        : null,
    tests: cq.tests.map((t) => ({
      input: t.input.replace(/\r\n/g, "\n"),
      expectedOutput: t.expectedOutput.replace(/\r\n/g, "\n"),
      isSample: t.isSample,
      weight: Number(t.weight.trim()),
    })),
  };
}

export default function CodingQuestionEditorCard({
  index,
  totalCount,
  cq,
  isEditMode,
  quizId,
  saving,
  runnerReady,
  runnerTimedOut = false,
  runnerStatusText,
  onChange,
  onMove,
  onRemove,
  onSaveSingle,
  onEnsureSavedForReferenceRun,
  onRefreshRunnerStatus,
}: {
  index: number;
  totalCount: number;
  cq: BuilderCodingQuestionInput;
  isEditMode: boolean;
  quizId?: string;
  saving: boolean;
  runnerReady: boolean;
  runnerTimedOut?: boolean;
  runnerStatusText: string;
  onChange: (updater: (prev: BuilderCodingQuestionInput) => BuilderCodingQuestionInput) => void;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
  onSaveSingle: () => void;
  onEnsureSavedForReferenceRun: () => Promise<string | null>;
  onRefreshRunnerStatus: () => void;
}) {
  const [starterLang, setStarterLang] = useState<CodeLanguage>("python");
  const [editorTheme, setEditorTheme] = useState<EditorThemeMode>("dark");
  const [showStarter, setShowStarter] = useState(false);

  const [refRunning, setRefRunning] = useState(false);
  const [refError, setRefError] = useState("");
  const [refJob, setRefJob] = useState<JobView | null>(null);
  const [applyConfirmOpen, setApplyConfirmOpen] = useState(false);
  const pollTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setEditorTheme(loadEditorTheme()), 0);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    return () => {
      if (pollTimerRef.current !== null) {
        window.clearTimeout(pollTimerRef.current);
      }
    };
  }, []);

  const prefix = `coding-${index}`;
  const points = totalCodingQuestionPoints(cq);

  const handleToggleTheme = (next: EditorThemeMode) => {
    setEditorTheme(next);
    saveEditorTheme(next);
  };

  const pollJobUntilDone = (jobId: string) => {
    const tick = async () => {
      try {
        const view = await codingApi.getJobStatus(jobId);
        setRefJob(view);
        if (view.status === "completed" || view.status === "failed") {
          setRefRunning(false);
          if (view.status === "failed") {
            setRefError(
              view.error === "runner_restarted"
                ? "The code runner restarted while running. Please retry."
                : "Reference run failed. Retry.",
            );
          }
          return;
        }
        pollTimerRef.current = window.setTimeout(() => void tick(), JOB_POLL_MS);
      } catch (err) {
        setRefRunning(false);
        setRefError(err instanceof ApiError ? err.message : "Failed to poll reference job.");
      }
    };
    pollTimerRef.current = window.setTimeout(() => void tick(), JOB_POLL_MS);
  };

  const handleRunReference = async () => {
    if (!quizId || !isEditMode) return;
    setRefError("");
    setRefJob(null);
    if (!cq.referenceLanguage || !cq.referenceCode.trim()) {
      setRefError("Select a language and write a reference solution first.");
      return;
    }
    if (cq.tests.length === 0) {
      setRefError("Add at least one test case before running reference solution.");
      return;
    }

    setRefRunning(true);
    try {
      const targetCqId = await onEnsureSavedForReferenceRun();
      if (!targetCqId) {
        setRefRunning(false);
        return;
      }
      const { jobId } = await quizCreatorApi.referenceRun(quizId, targetCqId);
      setRefJob({ jobId, kind: "reference_check", status: "queued" });
      pollJobUntilDone(jobId);
    } catch (err) {
      setRefRunning(false);
      onRefreshRunnerStatus();
      setRefError(err instanceof ApiError ? err.message : "Failed to start reference run.");
    }
  };

  const applyOutputsAsExpected = () => {
    const testResults = refJob?.result?.tests;
    if (!testResults || testResults.length === 0) return;

    onChange((prev) => ({
      ...prev,
      tests: prev.tests.map((test, tIdx) => {
        const res = testResults.find((r) => r.index === tIdx);
        if (!res || res.stdout === undefined) return test;
        return {
          ...test,
          expectedOutput: res.stdout,
        };
      }),
    }));
    setApplyConfirmOpen(false);
  };

  const canRunReference =
    Boolean(isEditMode && quizId) &&
    runnerReady &&
    Boolean(cq.referenceLanguage && cq.referenceCode.trim()) &&
    cq.tests.length > 0 &&
    !refRunning &&
    !saving;

  return (
    <div className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl shadow-[4px_4px_0px_#1c1a24] p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-surface-container-highest">
        <div className="flex items-center gap-3">
          <span className="font-headline-sm text-headline-sm text-secondary">
            Coding Question {index + 1}
          </span>
          <span className="font-label-sm px-2.5 py-0.5 rounded-lg bg-surface-container border border-on-surface/30 text-on-surface">
            {points} {points === 1 ? "pt" : "pts"}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={index === 0 || saving}
            onClick={() => onMove(-1)}
            className="px-2.5 py-1 rounded-lg bg-surface-container border border-on-surface font-label-sm disabled:opacity-40 cursor-pointer"
          >
            ↑ Up
          </button>
          <button
            type="button"
            disabled={index === totalCount - 1 || saving}
            onClick={() => onMove(1)}
            className="px-2.5 py-1 rounded-lg bg-surface-container border border-on-surface font-label-sm disabled:opacity-40 cursor-pointer"
          >
            ↓ Down
          </button>
          {isEditMode && (
            <button
              type="button"
              disabled={saving}
              onClick={onSaveSingle}
              className="px-3 py-1 rounded-lg bg-secondary-container text-white border border-on-surface font-label-sm cursor-pointer disabled:opacity-50"
            >
              {cq.serverId ? "Update Question" : "Save New Question"}
            </button>
          )}
          <button
            type="button"
            disabled={saving}
            onClick={onRemove}
            className="px-3 py-1 rounded-lg bg-error-container text-on-error-container border border-on-surface font-label-sm cursor-pointer"
          >
            Remove
          </button>
        </div>
      </div>

      {/* Title & Limits */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
        <div className="md:col-span-2">
          <label htmlFor={`${prefix}-title`} className="block font-label-sm mb-1">
            Title *
          </label>
          <input
            id={`${prefix}-title`}
            type="text"
            value={cq.title}
            onChange={(e) => onChange((p) => ({ ...p, title: e.target.value }))}
            placeholder="e.g. Two Sum"
            className="w-full px-3.5 py-2 bg-surface border-2 border-on-surface rounded-xl font-body-md"
          />
        </div>

        <div>
          <label htmlFor={`${prefix}-time-limit`} className="block font-label-sm mb-1">
            Base Time Limit (ms) *
          </label>
          <input
            id={`${prefix}-time-limit`}
            type="number"
            min={TIME_LIMIT_MS_MIN}
            max={TIME_LIMIT_MS_MAX}
            step={100}
            value={cq.timeLimitMs}
            onChange={(e) => onChange((p) => ({ ...p, timeLimitMs: e.target.value }))}
            className="w-full px-3 py-2 bg-surface border-2 border-on-surface rounded-xl font-body-md"
          />
        </div>

        <div>
          <label htmlFor={`${prefix}-memory-limit`} className="block font-label-sm mb-1">
            Memory Limit (MB) *
          </label>
          <input
            id={`${prefix}-memory-limit`}
            type="number"
            min={MEMORY_LIMIT_MB_MIN}
            max={MEMORY_LIMIT_MB_MAX}
            step={16}
            value={cq.memoryLimitMb}
            onChange={(e) => onChange((p) => ({ ...p, memoryLimitMb: e.target.value }))}
            className="w-full px-3 py-2 bg-surface border-2 border-on-surface rounded-xl font-body-md"
          />
        </div>
      </div>

      {/* Statement, Input Format, Output Format, Constraints */}
      <div>
        <label htmlFor={`${prefix}-statement`} className="block font-label-sm mb-1">
          Problem Statement * (plain text, line breaks preserved)
        </label>
        <textarea
          id={`${prefix}-statement`}
          rows={4}
          value={cq.statement}
          onChange={(e) => onChange((p) => ({ ...p, statement: e.target.value }))}
          placeholder="Describe the task, edge cases, and expected behavior..."
          className="w-full px-3.5 py-2.5 bg-surface border-2 border-on-surface rounded-xl font-body-md"
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div>
          <label htmlFor={`${prefix}-input-format`} className="block font-label-sm mb-1">
            Input Format *
          </label>
          <textarea
            id={`${prefix}-input-format`}
            rows={2}
            value={cq.inputFormat}
            onChange={(e) => onChange((p) => ({ ...p, inputFormat: e.target.value }))}
            placeholder="First line contains integer N..."
            className="w-full px-3.5 py-2 bg-surface border-2 border-on-surface rounded-xl font-body-sm"
          />
        </div>
        <div>
          <label htmlFor={`${prefix}-output-format`} className="block font-label-sm mb-1">
            Output Format *
          </label>
          <textarea
            id={`${prefix}-output-format`}
            rows={2}
            value={cq.outputFormat}
            onChange={(e) => onChange((p) => ({ ...p, outputFormat: e.target.value }))}
            placeholder="Print a single integer..."
            className="w-full px-3.5 py-2 bg-surface border-2 border-on-surface rounded-xl font-body-sm"
          />
        </div>
      </div>

      <div>
        <label htmlFor={`${prefix}-constraints`} className="block font-label-sm mb-1">
          Constraints (optional)
        </label>
        <textarea
          id={`${prefix}-constraints`}
          rows={2}
          value={cq.constraints}
          onChange={(e) => onChange((p) => ({ ...p, constraints: e.target.value }))}
          placeholder="1 <= N <= 10^5"
          className="w-full px-3.5 py-2 bg-surface border-2 border-on-surface rounded-xl font-body-sm"
        />
      </div>

      {/* Tests Table */}
      <div id={`${prefix}-tests`} className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-label-md font-bold text-on-surface">
            Test Cases ({cq.tests.length}) — Total {points} points
          </span>
          <button
            type="button"
            onClick={() =>
              onChange((p) => ({
                ...p,
                tests: [
                  ...p.tests,
                  {
                    localId: `${Date.now()}-${Math.random()}`,
                    input: "",
                    expectedOutput: "",
                    isSample: p.tests.length === 0,
                    weight: "1",
                  },
                ],
              }))
            }
            className="px-3 py-1 rounded-lg bg-surface-container border border-on-surface font-label-sm cursor-pointer"
          >
            + Add Test Case
          </button>
        </div>

        {cq.tests.length === 0 ? (
          <div className="p-4 rounded-xl bg-surface-container border border-on-surface/30 font-body-sm text-on-surface-variant">
            No test cases yet. Add at least one test case before publishing.
          </div>
        ) : (
          <div className="space-y-2">
            {cq.tests.map((test, tIdx) => (
              <div
                key={test.localId}
                id={`${prefix}-test-${tIdx}`}
                className="p-3 rounded-xl bg-surface-container border border-on-surface/40 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-label-sm font-bold text-on-surface">
                    Test #{tIdx + 1}
                  </span>
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        onChange((p) => ({
                          ...p,
                          tests: p.tests.map((it, i) =>
                            i === tIdx ? { ...it, isSample: !it.isSample } : it,
                          ),
                        }))
                      }
                      className={`px-2.5 py-0.5 rounded-lg border font-label-sm cursor-pointer ${
                        test.isSample
                          ? "bg-primary-container border-on-surface text-on-surface font-bold"
                          : "bg-surface-container-lowest border-on-surface/40 text-on-surface-variant"
                      }`}
                    >
                      {test.isSample ? "Sample" : "Hidden"}
                    </button>

                    <label className="inline-flex items-center gap-1.5 font-label-sm">
                      <span>Weight:</span>
                      <input
                        id={`${prefix}-test-${tIdx}-weight`}
                        type="number"
                        min={1}
                        step={1}
                        value={test.weight}
                        onChange={(e) =>
                          onChange((p) => ({
                            ...p,
                            tests: p.tests.map((it, i) =>
                              i === tIdx ? { ...it, weight: e.target.value } : it,
                            ),
                          }))
                        }
                        className="w-16 px-2 py-0.5 bg-surface border border-on-surface rounded-lg font-body-sm"
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() =>
                        onChange((p) => ({
                          ...p,
                          tests: p.tests.filter((_, i) => i !== tIdx),
                        }))
                      }
                      className="text-error font-label-sm hover:underline cursor-pointer"
                    >
                      Delete
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-body-sm text-xs text-on-surface-variant mb-0.5">
                      Input (stdin)
                    </label>
                    <textarea
                      rows={2}
                      value={test.input}
                      onChange={(e) =>
                        onChange((p) => ({
                          ...p,
                          tests: p.tests.map((it, i) =>
                            i === tIdx ? { ...it, input: e.target.value } : it,
                          ),
                        }))
                      }
                      placeholder="stdin text"
                      className="w-full px-2.5 py-1.5 bg-surface border border-on-surface/50 rounded-lg font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="block font-body-sm text-xs text-on-surface-variant mb-0.5">
                      Expected Output (stdout)
                    </label>
                    <textarea
                      rows={2}
                      value={test.expectedOutput}
                      onChange={(e) =>
                        onChange((p) => ({
                          ...p,
                          tests: p.tests.map((it, i) =>
                            i === tIdx ? { ...it, expectedOutput: e.target.value } : it,
                          ),
                        }))
                      }
                      placeholder="expected stdout"
                      className="w-full px-2.5 py-1.5 bg-surface border border-on-surface/50 rounded-lg font-mono text-xs"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Starter Code Editors (optional per language) */}
      <div id={`${prefix}-starter`} className="border border-on-surface/40 rounded-xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-surface-container border-b border-on-surface/20">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowStarter((s) => !s)}
              className="font-label-md font-bold text-on-surface cursor-pointer"
            >
              {showStarter ? "▼ Starter Code (optional)" : "▶ Starter Code (optional)"}
            </button>
            <span className="font-body-sm text-xs text-on-surface-variant">
              Blank languages use built-in templates. Java: keep class named <code>Main</code>.
            </span>
          </div>

          {showStarter && (
            <div className="flex items-center gap-1.5">
              {CODE_LANGUAGES.map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => setStarterLang(lang)}
                  className={`px-2.5 py-1 rounded-lg font-label-sm border cursor-pointer ${
                    starterLang === lang
                      ? "bg-primary-container border-on-surface text-on-surface font-bold"
                      : "bg-surface-container-lowest border-on-surface/30 text-on-surface-variant"
                  }`}
                >
                  {CODE_LANGUAGE_LABELS[lang]}
                </button>
              ))}
              <button
                type="button"
                onClick={() =>
                  onChange((p) => ({
                    ...p,
                    starterCode: {
                      ...p.starterCode,
                      [starterLang]: DEFAULT_STARTER_TEMPLATES[starterLang],
                    },
                  }))
                }
                className="px-2 py-1 rounded-lg bg-surface-container-lowest border border-on-surface/30 font-body-sm text-xs cursor-pointer"
              >
                Prefill template
              </button>
            </div>
          )}
        </div>

        {showStarter && (
          <>
            <CodeEditor
              value={cq.starterCode[starterLang] ?? ""}
              onChange={(val) =>
                onChange((p) => ({
                  ...p,
                  starterCode: { ...p.starterCode, [starterLang]: val },
                }))
              }
              language={starterLang}
              theme={editorTheme}
              height="180px"
              allowShortcuts={false}
              ariaLabel={`Starter code (${CODE_LANGUAGE_LABELS[starterLang]})`}
            />
            {starterLang === "python" && (
              <div className="p-3 bg-surface border-t border-on-surface/20">
                <PythonInputGuide id={`${prefix}-starter-python-guide`} defaultExpanded={false} />
              </div>
            )}
          </>
        )}
      </div>

      {/* Reference Solution + Run reference */}
      <div id={`${prefix}-reference`} className="border-2 border-on-surface rounded-xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-surface-container border-b border-on-surface/30">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-label-md font-bold text-on-surface">
              Reference Solution (creator only)
            </span>
            <select
              value={cq.referenceLanguage}
              onChange={(e) => {
                const nextLang = e.target.value as "" | CodeLanguage;
                onChange((p) => ({
                  ...p,
                  referenceLanguage: nextLang,
                  referenceCode:
                    nextLang && !p.referenceCode.trim()
                      ? DEFAULT_STARTER_TEMPLATES[nextLang]
                      : p.referenceCode,
                }));
              }}
              className="px-2.5 py-1 bg-surface border border-on-surface rounded-lg font-label-sm"
            >
              <option value="">None</option>
              {CODE_LANGUAGES.map((lang) => (
                <option key={lang} value={lang}>
                  {CODE_LANGUAGE_LABELS[lang]}
                </option>
              ))}
            </select>

            <div className="inline-flex rounded-lg border border-on-surface/40 bg-surface-container-lowest p-0.5">
              <button
                type="button"
                onClick={() => handleToggleTheme("dark")}
                className={`px-2 py-0.5 rounded font-body-sm text-xs cursor-pointer ${
                  editorTheme === "dark" ? "bg-on-surface text-surface font-bold" : "text-on-surface-variant"
                }`}
              >
                Dark
              </button>
              <button
                type="button"
                onClick={() => handleToggleTheme("light")}
                className={`px-2 py-0.5 rounded font-body-sm text-xs cursor-pointer ${
                  editorTheme === "light" ? "bg-primary-container text-on-surface font-bold" : "text-on-surface-variant"
                }`}
              >
                Bright
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isEditMode ? (
              <span className="font-body-sm text-xs text-on-surface-variant">
                Save quiz draft to run reference
              </span>
            ) : (
              <>
                {!runnerReady && (
                  <span className="font-body-sm text-xs text-on-surface-variant inline-flex items-center gap-1.5">
                    <span>{runnerStatusText}</span>
                    {runnerTimedOut && (
                      <button
                        type="button"
                        onClick={onRefreshRunnerStatus}
                        className="underline font-bold text-secondary cursor-pointer"
                      >
                        Retry
                      </button>
                    )}
                  </span>
                )}
                <button
                  type="button"
                  disabled={!canRunReference}
                  onClick={() => void handleRunReference()}
                  className="px-3.5 py-1.5 rounded-full bg-primary-container text-on-surface border-2 border-on-surface font-label-sm font-bold cursor-pointer disabled:opacity-50"
                >
                  {refRunning ? "Running reference..." : "Run reference"}
                </button>
              </>
            )}
          </div>
        </div>

        {cq.referenceLanguage && (
          <CodeEditor
            value={cq.referenceCode}
            onChange={(val) => onChange((p) => ({ ...p, referenceCode: val }))}
            language={cq.referenceLanguage}
            theme={editorTheme}
            height="220px"
            allowShortcuts={false}
            ariaLabel={`Reference solution (${CODE_LANGUAGE_LABELS[cq.referenceLanguage]})`}
          />
        )}

        {cq.referenceLanguage === "python" && (
          <div className="p-3 bg-surface border-t border-on-surface/20">
            <PythonInputGuide id={`${prefix}-ref-python-guide`} />
          </div>
        )}

        {refError && (
          <div className="px-3.5 py-2 bg-error-container text-on-error-container font-body-sm border-t border-on-surface/20">
            {refError}
          </div>
        )}

        {refJob && (
          <div className="p-3.5 bg-surface border-t border-on-surface/20 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-label-sm font-bold text-on-surface">
                Reference Run Status: {refJob.status}
                {refJob.queuePosition ? ` (Queue #${refJob.queuePosition})` : ""}
                {refJob.status === "completed" &&
                  refJob.earnedWeight !== undefined &&
                  refJob.totalWeight !== undefined
                  ? ` — ${refJob.earnedWeight} / ${refJob.totalWeight} pts`
                  : ""}
              </span>
              {refJob.status === "completed" &&
                refJob.result?.tests &&
                refJob.result.tests.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setApplyConfirmOpen(true)}
                    className="px-3 py-1 rounded-full bg-secondary-container text-white border border-on-surface font-label-sm font-bold cursor-pointer"
                  >
                    Apply outputs as expected
                  </button>
                )}
            </div>

            {refJob.result?.compile && !refJob.result.compile.ok && (
              <pre className="p-2.5 rounded-lg bg-error-container text-on-error-container text-xs overflow-auto font-mono whitespace-pre-wrap">
                {refJob.result.compile.output || "Compilation failed"}
              </pre>
            )}

            {refJob.result?.tests && refJob.result.tests.length > 0 && (
              <div className="space-y-1.5">
                {refJob.result.tests.map((t) => (
                  <div
                    key={t.index}
                    className="p-2.5 rounded-lg bg-surface-container border border-on-surface/25 text-xs font-mono space-y-1"
                  >
                    <div className="flex items-center justify-between font-sans font-semibold">
                      <span>Test #{t.index + 1}</span>
                      <span
                        className={
                          t.verdict === "accepted" ? "text-green-700" : "text-error"
                        }
                      >
                        {t.verdict} ({t.timeMs} ms)
                      </span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      <div>
                        <span className="font-sans text-on-surface-variant block">
                          Expected:
                        </span>
                        <pre className="bg-surface-container-lowest p-1.5 rounded border border-on-surface/15 overflow-auto whitespace-pre-wrap">
                          {t.expectedOutput ?? ""}
                        </pre>
                      </div>
                      <div>
                        <span className="font-sans text-on-surface-variant block">
                          Actual:
                        </span>
                        <pre className="bg-surface-container-lowest p-1.5 rounded border border-on-surface/15 overflow-auto whitespace-pre-wrap">
                          {t.stdout ?? ""}
                        </pre>
                        {t.stderr && (
                          <pre className="mt-1 bg-error-container/50 p-1.5 rounded text-on-error-container overflow-auto whitespace-pre-wrap">
                            {t.stderr}
                          </pre>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={applyConfirmOpen}
        title="Apply reference outputs as expected outputs?"
        description="This will overwrite the Expected Output fields in this unsaved question form with the actual stdout from the reference run. Click Update Question to save changes."
        confirmLabel="Apply outputs"
        onCancel={() => setApplyConfirmOpen(false)}
        onConfirm={applyOutputsAsExpected}
      />
    </div>
  );
}
