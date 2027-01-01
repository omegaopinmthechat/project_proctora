"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import type { CodeLanguage, JobView, ProctorMode, TakerAttempt } from "../../lib/types";
import type { WarningKind } from "../../lib/proctor/useProctor";
import DoodleBackground from "../ui/DoodleBackground";
import { CodingExamSkeleton } from "../ui/PageSkeletons";
import ProctorBadge from "../proctor/ProctorBadge";
import ProctorOverlay from "../proctor/ProctorOverlay";
import { RunnerGate } from "../coding/RunnerGate";
import type { RunnerGateStatus } from "../../lib/coding/useRunnerStatus";

const CodingWorkspace = dynamic(() => import("../coding/CodingWorkspace"), {
  ssr: false,
  loading: () => <CodingExamSkeleton label="Loading coding exam workspace..." />,
});

export type SaveStatus = "idle" | "local" | "marked" | "saving" | "saved" | "failed";

export interface ProctorWorkspaceProps {
  active: boolean;
  mode: ProctorMode | null;
  violationCount: number;
  maxViolations: number;
  isRecording: boolean;
  isContentBlocked: boolean;
  overlayVariant: "gate" | "warning" | null;
  warningKind: WarningKind;
  actionError: string | null;
  disableWarningContinue?: boolean;
  blockingReason?: "devtools" | "multi_screen" | null;
  onResumeFromGate: () => void;
  onAcknowledgeWarning: () => void;
}

interface QuizTakingWorkspaceProps {
  attempt: TakerAttempt;
  candidateHandle?: string;
  saveStatusByQuestion: Record<string, SaveStatus>;
  remainingSeconds: number | null;
  overallRemainingSeconds?: number | null;
  submitting?: boolean;
  submitSaveError?: string;
  timedOut?: boolean;
  timeoutSaveError?: string;
  runnerStatus?: RunnerGateStatus;
  onRetryRunner?: () => void;
  onRunnerUnavailable?: () => void;
  finishingSection?: boolean;
  finishSectionError?: string;
  onFinishSection?: (section: "mcq" | "coding") => Promise<boolean>;
  onAttemptConflict?: (err: unknown) => boolean;
  onAttemptEnded?: () => void;
  onSectionLockedError?: () => void;
  onCodingDraftChange?: (cqId: string, language: CodeLanguage, code: string) => void;
  onCodingProgressUpdate?: (cqId: string, earnedWeight: number, totalWeight: number) => void;
  proctor?: ProctorWorkspaceProps;
  onSelectOptions: (questionId: string, selectedOptionIds: string[]) => void;
  flushQuestion: (questionId: string) => Promise<boolean>;
  onRetrySave: (questionId: string) => void;
  onSubmitExam: () => void;
}

const OPTION_LETTERS = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L"];

function formatMmSs(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

/**
 * React implementation of the Stitch quiz-taking workspace (`stitch_proctored_quiz_platform_landing_page/code.html`),
 * wired to typed `TakerAttempt` props for M11 integration.
 */
export default function QuizTakingWorkspace({
  attempt,
  candidateHandle = "Candidate",
  saveStatusByQuestion,
  remainingSeconds,
  overallRemainingSeconds = null,
  submitting = false,
  submitSaveError = "",
  timedOut = false,
  timeoutSaveError = "",
  runnerStatus,
  onRetryRunner,
  onRunnerUnavailable,
  finishingSection = false,
  finishSectionError = "",
  onFinishSection,
  onAttemptConflict,
  onAttemptEnded,
  onSectionLockedError,
  onCodingDraftChange,
  onCodingProgressUpdate,
  proctor,
  onSelectOptions,
  flushQuestion,
  onRetrySave,
  onSubmitExam,
}: QuizTakingWorkspaceProps) {
  const questions = attempt.questions;
  const totalQuestions = questions.length;
  const codingQuestions = useMemo(() => attempt.codingQuestions ?? [], [attempt.codingQuestions]);
  const sections = attempt.sections;
  const hasMcq = sections ? sections.hasMcq : totalQuestions > 0;
  const hasCoding = sections ? sections.hasCoding : codingQuestions.length > 0;

  const phaseKey = sections
    ? `${sections.mode}:${sections.current}:${sections.firstSectionFinished}`
    : hasMcq
    ? "mcq-only"
    : "coding-only";
  const defaultSection: "mcq" | "coding" =
    sections && sections.current !== "both"
      ? sections.current
      : hasMcq
      ? "mcq"
      : "coding";

  const [sectionTabState, setSectionTabState] = useState<{
    phaseKey: string;
    section: "mcq" | "coding";
  } | null>(null);
  const activeSection: "mcq" | "coding" =
    sectionTabState?.phaseKey === phaseKey ? sectionTabState.section : defaultSection;

  const [currentIdx, setCurrentIdx] = useState(0);
  const [visited, setVisited] = useState<Set<number>>(() => new Set([0]));
  const [markedForReview, setMarkedForReview] = useState<Set<string>>(() => new Set());
  const [flagged, setFlagged] = useState<Set<string>>(() => new Set());
  const [questionSeconds, setQuestionSeconds] = useState(0);
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [showFinishSectionModal, setShowFinishSectionModal] = useState(false);
  const [savingBeforeNext, setSavingBeforeNext] = useState(false);
  const [codingActiveIdx, setCodingActiveIdx] = useState(0);
  const [codingVisited, setCodingVisited] = useState<number[]>([0]);
  const [codingReviewIds, setCodingReviewIds] = useState<string[]>([]);
  const [codingLangByQ, setCodingLangByQ] = useState<Record<string, CodeLanguage>>({});
  const [codingCustomInputByQ, setCodingCustomInputByQ] = useState<Record<string, string>>({});
  const [codingOutputTab, setCodingOutputTab] = useState<"custom" | "output" | "results">("custom");
  const [codingLatestJobByQ, setCodingLatestJobByQ] = useState<Record<string, JobView | null>>({});
  const [codingLastRunAtByQ, setCodingLastRunAtByQ] = useState<Record<string, number>>({});

  // Per-question pace timer (local display only; master timer uses server offset via props)
  useEffect(() => {
    setQuestionSeconds(0);
    const id = setInterval(() => {
      setQuestionSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(id);
  }, [currentIdx]);

  // Aria-live announcement at 5 min / 1 min / 10 s milestones (§8.6)
  const timerAnnouncement = useMemo(() => {
    if (remainingSeconds === null) return "";
    if (remainingSeconds === 300) return "5 minutes remaining";
    if (remainingSeconds === 60) return "1 minute remaining";
    if (remainingSeconds === 10) return "10 seconds remaining";
    return "";
  }, [remainingSeconds]);

  const currentQuestion = questions[currentIdx];
  const currentSelected = currentQuestion ? (attempt.answers[currentQuestion.id] ?? []) : [];
  const currentSaveStatus = currentQuestion
    ? (saveStatusByQuestion[currentQuestion.id] ?? "idle")
    : "idle";

  const stats = useMemo(() => {
    let answered = 0;
    let review = 0;
    let visitedUnattempted = 0;
    let unvisited = 0;

    questions.forEach((q, idx) => {
      const isAns = (attempt.answers[q.id]?.length ?? 0) > 0;
      const isRev = markedForReview.has(q.id);
      const isVis = visited.has(idx);

      if (isRev) review++;
      if (isAns) answered++;
      else if (isVis) visitedUnattempted++;
      else unvisited++;
    });

    const unansweredCount = questions.filter(
      (q) => (attempt.answers[q.id]?.length ?? 0) === 0,
    ).length;

    return { answered, review, visitedUnattempted, unvisited, unansweredCount };
  }, [attempt.answers, markedForReview, questions, visited]);

  const unsubmittedCoding = useMemo(() => {
    const prog = attempt.codingProgress ?? {};
    return codingQuestions.filter((cq) => (prog[cq.id]?.submissions ?? 0) === 0);
  }, [attempt.codingProgress, codingQuestions]);

  const totalCodingPoints = useMemo(
    () => codingQuestions.reduce((acc, q) => acc + q.points, 0),
    [codingQuestions],
  );

  const firstSequentialSection: "mcq" | "coding" | null =
    sections?.mode === "sequential" && hasMcq && hasCoding
      ? sections.order === "coding_first"
        ? "coding"
        : "mcq"
      : null;

  const secondSequentialSection: "mcq" | "coding" | null =
    firstSequentialSection === "mcq"
      ? "coding"
      : firstSequentialSection === "coding"
      ? "mcq"
      : null;

  const isSectionLocked = (sec: "mcq" | "coding"): boolean => {
    if (!sections || sections.mode !== "sequential") return false;
    if (!sections.firstSectionFinished) {
      return sec === secondSequentialSection;
    }
    return sec === firstSequentialSection;
  };

  const canFinishFirstSection = Boolean(
    sections?.mode === "sequential" &&
      hasMcq &&
      hasCoding &&
      !sections.firstSectionFinished &&
      sections.current !== "both",
  );

  const isMcqLocked = isSectionLocked("mcq");
  const isCodingLocked = isSectionLocked("coding");

  const jumpToQuestion = (idx: number) => {
    if (idx < 0 || idx >= totalQuestions) return;
    setCurrentIdx(idx);
    setVisited((prev) => {
      const next = new Set(prev);
      next.add(idx);
      return next;
    });
  };

  const handleToggleOption = (optionId: string) => {
    if (!currentQuestion || isMcqLocked) return;
    if (currentQuestion.type === "single_choice") {
      onSelectOptions(currentQuestion.id, [optionId]);
    } else {
      const exists = currentSelected.includes(optionId);
      const next = exists
        ? currentSelected.filter((id) => id !== optionId)
        : [...currentSelected, optionId];
      onSelectOptions(currentQuestion.id, next);
    }
  };

  const handleClear = () => {
    if (!currentQuestion || isMcqLocked) return;
    onSelectOptions(currentQuestion.id, []);
  };

  const handleMarkForReviewAndNext = () => {
    if (!currentQuestion || isMcqLocked) return;
    setMarkedForReview((prev) => {
      const next = new Set(prev);
      next.add(currentQuestion.id);
      return next;
    });
    if (currentIdx < totalQuestions - 1) {
      jumpToQuestion(currentIdx + 1);
    } else if (canFinishFirstSection && sections?.current === "mcq") {
      setShowFinishSectionModal(true);
    } else {
      setShowSubmitModal(true);
    }
  };

  const handleSaveAndNext = async () => {
    if (!currentQuestion || savingBeforeNext) return;
    if (isMcqLocked) {
      if (currentIdx < totalQuestions - 1) {
        jumpToQuestion(currentIdx + 1);
      }
      return;
    }
    setSavingBeforeNext(true);
    try {
      const saved = await flushQuestion(currentQuestion.id);
      if (!saved) return;
      if (currentIdx < totalQuestions - 1) {
        jumpToQuestion(currentIdx + 1);
      } else if (canFinishFirstSection && sections?.current === "mcq") {
        setShowFinishSectionModal(true);
      } else {
        setShowSubmitModal(true);
      }
    } finally {
      setSavingBeforeNext(false);
    }
  };

  const toggleFlag = () => {
    if (!currentQuestion) return;
    setFlagged((prev) => {
      const next = new Set(prev);
      if (next.has(currentQuestion.id)) next.delete(currentQuestion.id);
      else next.add(currentQuestion.id);
      return next;
    });
  };

  if (activeSection === "mcq" && !currentQuestion && hasCoding) {
    // Safety fallback if quiz has only coding questions
  } else if (!currentQuestion && !hasCoding) {
    return null;
  }

  const isContentBlocked = Boolean(proctor?.isContentBlocked);

  const isCodingLayoutActive = activeSection === "coding" && hasCoding && !isContentBlocked;

  return (
    <DoodleBackground
      className={`overscroll-none select-none pt-0 ${
        isCodingLayoutActive
          ? "min-h-[100dvh] lg:h-[100dvh] lg:overflow-hidden flex flex-col pb-24 lg:pb-0"
          : "min-h-[100dvh] pb-[max(3rem,env(safe-area-inset-bottom))]"
      }`}
    >
      {/* Screen-reader milestone announcements (§8.6) */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {timerAnnouncement}
      </div>

      {timedOut && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-surface/90 backdrop-blur-sm p-6">
          <div className="flex max-w-md flex-col items-center gap-4 rounded-2xl bg-surface p-8 text-center shadow-xl">
            {submitting && (
              <span className="material-symbols-outlined animate-spin text-4xl text-primary">
                progress_activity
              </span>
            )}
            <h2 className="font-headline-sm text-headline-sm font-bold text-on-surface">
              {submitting ? "Time is up. Saving your answers..." : "Time is up"}
            </h2>
            <p className="font-body-md text-on-surface-variant">
              {timeoutSaveError || "Your exam is frozen while we save your final answers and submit."}
            </p>
            {!submitting && (
              <button
                type="button"
                onClick={onSubmitExam}
                className="rounded-full bg-primary-container px-6 py-3 font-label-md font-bold text-on-primary-container"
              >
                Retry save &amp; submit
              </button>
            )}
          </div>
        </div>
      )}

      {/* Persistent Blocking Overlay when in gate or warning (§6.4 / §6.5) */}
      {isContentBlocked && proctor?.overlayVariant && proctor.mode && (
        <ProctorOverlay
          variant={proctor.overlayVariant}
          mode={proctor.mode}
          warningKind={proctor.warningKind}
          violationCount={proctor.violationCount}
          maxViolations={proctor.maxViolations}
          isRecording={proctor.isRecording}
          actionError={proctor.actionError}
          disableContinue={Boolean(proctor.disableWarningContinue)}
          blockingReason={proctor.blockingReason ?? null}
          candidateHandle={candidateHandle}
          remainingSeconds={remainingSeconds}
          onAction={
            proctor.overlayVariant === "gate"
              ? proctor.onResumeFromGate
              : proctor.onAcknowledgeWarning
          }
        />
      )}

      {/* Top Control HUD */}
      {isCodingLayoutActive ? (
        <>
          {/* Mobile Compact 2-Row Coding Header (`coding_ui_mobile`) */}
          <header className="lg:hidden bg-secondary text-on-secondary sticky top-0 z-40 shrink-0 border-b-2 border-on-surface">
            <div className="flex justify-between items-center w-full px-4 py-2 gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="flex items-center gap-1.5 mr-1 shrink-0">
                  <span className="material-symbols-outlined text-primary-container text-xl">
                    terminal
                  </span>
                  <span className="font-headline-sm text-lg font-bold text-on-secondary tracking-tight">
                    Proctora
                  </span>
                </div>

                {hasMcq && hasCoding ? (
                  <div
                    role="tablist"
                    aria-label="Exam Sections"
                    className="flex items-center bg-on-surface/30 rounded-full p-0.5 border border-white/25"
                  >
                    {(["mcq", "coding"] as const).map((sec) => {
                      const lockedBeforeOpen =
                        sections?.mode === "sequential" &&
                        !sections.firstSectionFinished &&
                        sec === secondSequentialSection;
                      const finishedLocked =
                        sections?.mode === "sequential" &&
                        sections.firstSectionFinished &&
                        sec === firstSequentialSection;
                      const isSelected = activeSection === sec;
                      return (
                        <button
                          key={sec}
                          type="button"
                          role="tab"
                          aria-selected={isSelected}
                          disabled={lockedBeforeOpen}
                          onClick={() => setSectionTabState({ phaseKey, section: sec })}
                          className={`px-2.5 py-0.5 rounded-full font-label-sm text-xs transition-colors cursor-pointer disabled:opacity-50 ${
                            isSelected
                              ? "bg-secondary-container text-on-secondary-container border border-on-surface shadow-[2px_2px_0px_#1c1a24] font-bold"
                              : "text-white/80 hover:text-white"
                          }`}
                        >
                          {lockedBeforeOpen || finishedLocked ? "🔒 " : ""}
                          {sec === "mcq" ? "MCQ" : "Coding"}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <span className="px-2.5 py-0.5 rounded-full font-label-sm text-xs bg-secondary-container text-on-secondary-container border border-on-surface shadow-[2px_2px_0px_#1c1a24] font-bold">
                    Coding
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={finishingSection || submitting}
                  onClick={() =>
                    canFinishFirstSection && sections
                      ? setShowFinishSectionModal(true)
                      : setShowSubmitModal(true)
                  }
                  className="bg-primary-container text-on-primary-fixed font-label-sm font-bold text-xs px-3 py-1 rounded-full border-2 border-on-surface shadow-[2px_2px_0px_#1c1a24] cursor-pointer disabled:opacity-50"
                >
                  {canFinishFirstSection ? "Finish Section" : "Finish"}
                </button>
                {canFinishFirstSection && (
                  <button
                    type="button"
                    aria-label="End Exam"
                    onClick={() => setShowSubmitModal(true)}
                    className="p-1 rounded-full bg-surface-container-lowest text-on-surface border border-on-surface cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-sm leading-none">flag</span>
                  </button>
                )}
              </div>
            </div>

            <div className="flex justify-between items-center w-full px-4 py-1.5 bg-on-surface/25 gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {runnerStatus && runnerStatus !== "idle" && onRetryRunner && (
                  <RunnerGate status={runnerStatus} onRetry={onRetryRunner} compact />
                )}
                {proctor?.active && (
                  <ProctorBadge
                    violationCount={proctor.violationCount}
                    maxViolations={proctor.maxViolations}
                    isRecording={proctor.isRecording}
                  />
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="font-body-sm text-xs text-secondary-fixed truncate max-w-[100px]">
                  {candidateHandle}
                </span>
                <div className="flex items-center gap-1 bg-surface-container-lowest text-on-surface px-2.5 py-0.5 rounded-full border border-on-surface">
                  <span className="material-symbols-outlined text-sm text-tertiary">timer</span>
                  <span className="font-label-sm text-xs font-bold tabular-nums">
                    {remainingSeconds !== null ? formatMmSs(remainingSeconds) : "Untimed"}
                  </span>
                  {overallRemainingSeconds !== null && (
                    <span className="font-body-sm text-[11px] text-on-surface-variant tabular-nums">
                      · {formatMmSs(overallRemainingSeconds)}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </header>

          {/* Desktop Edge-to-Edge Control Strip (`new_coding_ui`) */}
          <header className="hidden lg:flex min-h-14 shrink-0 bg-surface-container-lowest border-b-2 border-on-surface px-4 py-2 items-center justify-between gap-3 z-30">
          {/* Left: Section Switcher Tabs */}
          <div className="flex items-center gap-2">
            {hasMcq && hasCoding ? (
              <div
                role="tablist"
                aria-label="Exam Sections"
                className="flex items-center gap-2"
              >
                {(["mcq", "coding"] as const).map((sec) => {
                  const lockedBeforeOpen =
                    sections?.mode === "sequential" &&
                    !sections.firstSectionFinished &&
                    sec === secondSequentialSection;
                  const finishedLocked =
                    sections?.mode === "sequential" &&
                    sections.firstSectionFinished &&
                    sec === firstSequentialSection;
                  const isSelected = activeSection === sec;
                  const label = sec === "mcq" ? "MCQ" : "Coding";

                  return (
                    <button
                      key={sec}
                      type="button"
                      role="tab"
                      aria-selected={isSelected}
                      disabled={lockedBeforeOpen}
                      title={
                        lockedBeforeOpen
                          ? "Finish the first section to unlock"
                          : finishedLocked
                          ? "This section is finished"
                          : undefined
                      }
                      onClick={() => setSectionTabState({ phaseKey, section: sec })}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-sm font-semibold rounded border-2 border-on-surface transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                        isSelected
                          ? "bg-secondary text-white shadow-[2px_2px_0px_#1c1a24]"
                          : "bg-surface text-on-surface hover:bg-surface-container"
                      }`}
                    >
                      {(lockedBeforeOpen || finishedLocked) && (
                        <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                          lock
                        </span>
                      )}
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <span className="px-3.5 py-1.5 text-sm font-semibold rounded border-2 border-on-surface bg-secondary text-white shadow-[2px_2px_0px_#1c1a24]">
                Coding
              </span>
            )}
          </div>

          {/* Center: Candidate Handle, Code Runner Status & Proctor Badge */}
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm font-semibold tracking-tight text-on-surface">
              {candidateHandle}
            </span>
            {runnerStatus && runnerStatus !== "idle" && onRetryRunner && (
              <RunnerGate status={runnerStatus} onRetry={onRetryRunner} compact />
            )}
            {proctor?.active && (
              <ProctorBadge
                violationCount={proctor.violationCount}
                maxViolations={proctor.maxViolations}
                isRecording={proctor.isRecording}
              />
            )}
          </div>

          {/* Right: Countdown Timer & Section / End Exam Actions */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="text-right leading-tight">
              <div className="font-mono text-base font-bold text-on-surface tracking-tight tabular-nums">
                {remainingSeconds !== null ? formatMmSs(remainingSeconds) : "Untimed"}
              </div>
              {remainingSeconds !== null && (
                <div className="text-[11px] font-medium text-on-surface-variant">
                  {overallRemainingSeconds !== null
                    ? `Coding Section · ${formatMmSs(overallRemainingSeconds)} total`
                    : sections?.timingMode === "per_section"
                    ? "Coding Section"
                    : `${codingQuestions.length} ${codingQuestions.length === 1 ? "Problem" : "Problems"} · ${totalCodingPoints} pts`}
                </div>
              )}
            </div>

            {canFinishFirstSection && sections && (
              <button
                type="button"
                disabled={finishingSection || submitting}
                onClick={() => setShowFinishSectionModal(true)}
                className="px-3.5 py-1.5 text-sm font-semibold rounded border-2 border-on-surface bg-primary-container text-on-surface hover:opacity-90 shadow-[2px_2px_0px_#1c1a24] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer disabled:opacity-50 touch-manipulation"
              >
                Finish {sections.current === "mcq" ? "MCQ" : "Coding"} Section
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowSubmitModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-sm font-semibold rounded border-2 border-on-surface bg-secondary-container text-on-secondary-container hover:opacity-90 shadow-[2px_2px_0px_#1c1a24] cursor-pointer touch-manipulation"
            >
              <span>End Exam</span>
              <span className="material-symbols-outlined text-[16px]">flag</span>
            </button>
          </div>
          </header>
        </>
      ) : (
      <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 px-6 py-2.5 bg-surface shadow-md border-b border-surface-container-highest">
        <div className="flex flex-wrap items-center gap-3">
          {hasMcq && hasCoding && (
            <div
              role="tablist"
              aria-label="Exam sections"
              className="inline-flex items-center gap-1.5"
            >
              {(["mcq", "coding"] as const).map((sec) => {
                const lockedBeforeOpen =
                  sections?.mode === "sequential" &&
                  !sections.firstSectionFinished &&
                  sec === secondSequentialSection;
                const finishedLocked =
                  sections?.mode === "sequential" &&
                  sections.firstSectionFinished &&
                  sec === firstSequentialSection;
                const isSelected = activeSection === sec;
                const label = sec === "mcq" ? "MCQ" : "Coding";

                return (
                  <button
                    key={sec}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    disabled={lockedBeforeOpen}
                    title={
                      lockedBeforeOpen
                        ? "Finish the first section to unlock"
                        : finishedLocked
                        ? "This section is finished"
                        : undefined
                    }
                    onClick={() => setSectionTabState({ phaseKey, section: sec })}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border-2 border-on-surface font-label-sm font-bold transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                      isSelected
                        ? "bg-secondary text-on-secondary shadow-[2px_2px_0px_#1c1a24]"
                        : "bg-surface-container-lowest text-on-surface hover:bg-surface-container"
                    }`}
                  >
                    {(lockedBeforeOpen || finishedLocked) && (
                      <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                        lock
                      </span>
                    )}
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          )}

          {activeSection === "mcq" && currentQuestion ? (
            <div className="flex items-center gap-2 bg-surface-container-highest px-3 py-1.5 rounded-full">
              <span className="w-2 h-2 rounded-full bg-primary animate-pulse" />
              <span className="font-label-sm text-label-sm text-on-surface uppercase tracking-wider">
                {currentQuestion.type === "single_choice"
                  ? "Single Choice Question"
                  : "Multiple Choice Question"}
              </span>
              <span className="font-label-sm text-label-sm text-on-surface-variant font-bold">·</span>
              <span className="font-label-sm text-label-sm text-primary font-bold">
                +{currentQuestion.points} {currentQuestion.points === 1 ? "Point" : "Points"}
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-2 bg-surface-container-highest px-3 py-1.5 rounded-full">
              <span className="w-2 h-2 rounded-full bg-secondary animate-pulse" />
              <span className="font-label-sm text-label-sm text-on-surface uppercase tracking-wider">
                Coding Section
              </span>
              <span className="font-label-sm text-label-sm text-on-surface-variant font-bold">·</span>
              <span className="font-label-sm text-label-sm text-primary font-bold">
                {codingQuestions.length} {codingQuestions.length === 1 ? "Problem" : "Problems"} ·{" "}
                {totalCodingPoints} Points
              </span>
            </div>
          )}
        </div>

        <div className="hidden sm:flex items-center gap-2 bg-surface-container px-3.5 py-1.5 rounded-full shadow-sm text-on-surface">
          <span className="material-symbols-outlined text-[18px] text-secondary">
            account_circle
          </span>
          <span className="font-label-md text-label-md font-bold">{candidateHandle}</span>
          <span className="w-1.5 h-1.5 rounded-full bg-primary" />
          <span className="font-label-sm text-[11px] text-on-surface-variant uppercase tracking-wider">
            Candidate
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {runnerStatus && runnerStatus !== "idle" && onRetryRunner && (
            <RunnerGate status={runnerStatus} onRetry={onRetryRunner} compact />
          )}

          {proctor?.active && (
            <ProctorBadge
              violationCount={proctor.violationCount}
              maxViolations={proctor.maxViolations}
              isRecording={proctor.isRecording}
            />
          )}

          {activeSection === "mcq" && currentQuestion && (
            <div className="hidden md:flex items-center gap-2 bg-surface-container px-3 py-1.5 rounded-full">
              <span className="material-symbols-outlined text-[18px] text-on-surface-variant">
                timelapse
              </span>
              <span className="font-label-sm text-label-sm text-on-surface-variant">
                Time on this question:
              </span>
              <span className="font-label-md text-label-md text-on-surface tabular-nums">
                {formatMmSs(questionSeconds)}
              </span>
            </div>
          )}

          {remainingSeconds !== null ? (
            <div className="flex items-center gap-2.5 bg-primary-container px-4 py-2 rounded-full shadow-md">
              <div className="relative flex items-center justify-center w-5 h-5">
                <span className="absolute inline-flex h-full w-full rounded-full bg-primary-fixed-dim opacity-75 animate-ping" />
                <span className="material-symbols-outlined text-[20px] text-on-primary-container">
                  timer
                </span>
              </div>
              <div className="flex flex-col">
                <span className="font-label-sm text-[10px] uppercase tracking-wider text-on-primary-container leading-none font-bold">
                  {sections?.timingMode === "per_section" && hasMcq && hasCoding
                    ? sections.current === "mcq"
                      ? "MCQ Section Time"
                      : "Coding Section Time"
                    : "Time Remaining"}
                </span>
                <span className="font-label-lg text-label-lg font-bold text-on-primary-container tabular-nums leading-tight">
                  {formatMmSs(remainingSeconds)}
                </span>
                {overallRemainingSeconds !== null && (
                  <span className="font-label-sm text-[10px] text-on-primary-container/80 tabular-nums leading-none">
                    Overall: {formatMmSs(overallRemainingSeconds)}
                  </span>
                )}
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2 bg-surface-container px-4 py-2 rounded-full">
              <span className="material-symbols-outlined text-[18px] text-secondary">
                all_inclusive
              </span>
              <span className="font-label-md text-label-md text-on-surface">Untimed</span>
            </div>
          )}

          {canFinishFirstSection && sections && (
            <button
              type="button"
              disabled={finishingSection || submitting}
              onClick={() => setShowFinishSectionModal(true)}
              className="flex items-center gap-1.5 min-h-[48px] bg-primary-container text-on-primary-container border-2 border-on-surface px-4 py-2 rounded-full font-label-md font-bold shadow-[2px_2px_0px_#1c1a24] hover:opacity-95 cursor-pointer disabled:opacity-50 touch-manipulation"
            >
              <span>
                Finish {sections.current === "mcq" ? "MCQ" : "Coding"} section
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowSubmitModal(true)}
            className="flex items-center gap-1.5 min-h-[48px] bg-secondary-container text-on-secondary-container px-4 py-2 rounded-full font-label-md text-label-md shadow-md hover:opacity-90 active:scale-95 transition-all cursor-pointer touch-manipulation"
          >
            <span>End Exam</span>
            <span className="material-symbols-outlined text-[18px]">flag</span>
          </button>
        </div>
      </header>
      )}

      {/* Content Blocking (§6.5): unmount question/option DOM in gate/warning and render non-informative blurred blocks */}
      {isContentBlocked ? (
        <div
          aria-hidden="true"
          className="max-w-6xl mx-auto px-4 lg:px-6 mt-6 space-y-6 blur-md pointer-events-none select-none opacity-40"
        >
          <div className="h-14 w-2/3 rounded-xl bg-surface-container-highest" />
          <div className="h-36 w-full rounded-2xl bg-surface-container-high" />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="h-20 rounded-xl bg-surface-container-high" />
            <div className="h-20 rounded-xl bg-surface-container-high" />
            <div className="h-20 rounded-xl bg-surface-container-high" />
            <div className="h-20 rounded-xl bg-surface-container-high" />
          </div>
        </div>
      ) : (
        <>
      {/* Main Exam Workspace Layout */}
      {activeSection === "coding" && hasCoding ? (
        <CodingWorkspace
          attemptId={attempt.attemptId}
          questions={codingQuestions}
          initialDrafts={attempt.drafts ?? {}}
          codingProgress={attempt.codingProgress ?? {}}
          sectionLocked={isCodingLocked}
          runnerReady={runnerStatus === "ready"}
          onDraftChange={(cqId, lang, code) => onCodingDraftChange?.(cqId, lang, code)}
          initialActiveIdx={codingActiveIdx}
          onActiveIdxChange={setCodingActiveIdx}
          initialVisited={codingVisited}
          onVisitedChange={setCodingVisited}
          initialReviewIds={codingReviewIds}
          onReviewIdsChange={setCodingReviewIds}
          initialLangByQ={codingLangByQ}
          onLangChange={(cqId, lang) =>
            setCodingLangByQ((prev) => ({ ...prev, [cqId]: lang }))
          }
          initialCustomInputByQ={codingCustomInputByQ}
          onCustomInputChange={(cqId, stdin) =>
            setCodingCustomInputByQ((prev) => ({ ...prev, [cqId]: stdin }))
          }
          initialOutputTab={codingOutputTab}
          onOutputTabChange={setCodingOutputTab}
          initialLatestJobByQ={codingLatestJobByQ}
          onLatestJobChange={(cqId, job) =>
            setCodingLatestJobByQ((prev) => ({ ...prev, [cqId]: job }))
          }
          initialLastRunAtByQ={codingLastRunAtByQ}
          onLastRunAtChange={(cqId, ts) =>
            setCodingLastRunAtByQ((prev) => ({ ...prev, [cqId]: ts }))
          }
          onRunnerUnavailable={() => onRunnerUnavailable?.()}
          onRetryRunner={() => onRetryRunner?.()}
          onAttemptConflict={(err) => onAttemptConflict?.(err) ?? false}
          onAttemptEnded={() => onAttemptEnded?.()}
          onSectionLockedError={() => onSectionLockedError?.()}
          onProgressUpdate={(cqId, earned, total) => onCodingProgressUpdate?.(cqId, earned, total)}
        />
      ) : currentQuestion ? (
      <div className="flex flex-col lg:flex-row flex-1 w-full max-w-7xl mx-auto px-4 lg:px-6 gap-6 mt-4">
        {/* Left Sidebar: Question Palette */}
        <aside className="w-full lg:w-80 flex flex-col bg-surface rounded-xl shadow-md p-4 flex-shrink-0 self-start">
          <div className="flex items-center justify-between pb-2 mb-2 border-b border-surface-container-highest">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[20px] text-secondary">apps</span>
              <span className="font-label-lg text-label-lg text-on-surface font-bold">
                Question Palette
              </span>
            </div>
            <span className="font-label-sm text-label-sm text-on-surface-variant">
              {totalQuestions} {totalQuestions === 1 ? "Question" : "Questions"}
            </span>
          </div>

          {/* 4-Stat Summary */}
          <div className="grid grid-cols-4 gap-1.5 py-2 mb-2 bg-surface-container rounded-lg px-2">
            <div className="flex flex-col items-center">
              <span className="font-label-lg text-label-lg font-bold text-on-surface">
                {stats.answered}
              </span>
              <span className="font-label-sm text-[9px] text-on-surface-variant uppercase tracking-wider text-center">
                Answered
              </span>
            </div>
            <div className="flex flex-col items-center">
              <span
                className="font-label-lg text-label-lg font-bold tabular-nums"
                style={{ color: "rgb(80, 3, 192)" }}
              >
                {stats.review}
              </span>
              <span className="font-label-sm text-[9px] text-on-surface-variant uppercase tracking-wider text-center">
                Review
              </span>
            </div>
            <div className="flex flex-col items-center">
              <span
                className="font-label-lg text-label-lg font-bold tabular-nums"
                style={{ color: "#BE185D" }}
              >
                {stats.visitedUnattempted}
              </span>
              <span className="font-label-sm text-[9px] text-on-surface-variant uppercase tracking-wider text-center">
                Visited
              </span>
            </div>
            <div className="flex flex-col items-center">
              <span className="font-label-lg text-label-lg font-bold text-on-surface-variant">
                {stats.unvisited}
              </span>
              <span className="font-label-sm text-[9px] text-on-surface-variant uppercase tracking-wider text-center">
                Remaining
              </span>
            </div>
          </div>

          {/* Number Matrix */}
          <div className="grid grid-cols-5 gap-2.5 my-2">
            {questions.map((q, idx) => {
              const isCurrent = idx === currentIdx;
              const isAnswered = (attempt.answers[q.id]?.length ?? 0) > 0;
              const isRev = markedForReview.has(q.id);
              const isVis = visited.has(idx);

              let colorClass =
                "bg-surface-container-highest text-on-surface-variant hover:bg-surface-container-high";
              let style: React.CSSProperties | undefined;

              if (isRev) {
                colorClass = "text-white shadow-sm";
                style = { backgroundColor: "rgb(80, 3, 192)", color: "#ffffff" };
              } else if (isAnswered) {
                colorClass = "bg-primary-container text-on-primary-container shadow-sm";
              } else if (isVis) {
                colorClass = "text-white shadow-sm";
                style = { backgroundColor: "#BE185D", color: "#ffffff" };
              }

              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => jumpToQuestion(idx)}
                  style={style}
                  className={`w-10 h-10 rounded-lg flex items-center justify-center font-label-md text-label-md font-bold transition-all cursor-pointer ${colorClass} ${
                    isCurrent ? "scale-105 font-black ring-2 ring-on-surface" : ""
                  }`}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>

          {/* Legend */}
          <div className="mt-4 pt-4 border-t border-surface-container-highest flex flex-col gap-2">
            <span className="font-label-sm text-[11px] uppercase tracking-wider text-on-surface-variant font-bold">
              Legend Matrix
            </span>
            <div className="flex items-center gap-2.5">
              <div className="w-6 h-6 rounded-md bg-primary-container flex items-center justify-center font-label-sm text-on-primary-container font-bold shadow-sm">
                ✓
              </div>
              <span className="font-body-sm text-body-sm text-on-surface">
                Attempted / Answered
              </span>
            </div>
            <div className="flex items-center gap-2.5">
              <div
                className="w-6 h-6 rounded-md flex items-center justify-center font-label-sm text-white font-bold shadow-sm"
                style={{ backgroundColor: "rgb(80, 3, 192)" }}
              >
                ·
              </div>
              <span className="font-body-sm text-body-sm text-on-surface">Marked for Review</span>
            </div>
            <div className="flex items-center gap-2.5">
              <div
                className="w-6 h-6 rounded-md flex items-center justify-center font-label-sm text-white font-bold shadow-sm"
                style={{ backgroundColor: "#BE185D" }}
              >
                •
              </div>
              <span className="font-body-sm text-body-sm text-on-surface">
                Visited (Unattempted)
              </span>
            </div>
            <div className="flex items-center gap-2.5">
              <div className="w-6 h-6 rounded-md bg-surface-container-highest flex items-center justify-center font-label-sm text-on-surface-variant font-bold">
                0
              </div>
              <span className="font-body-sm text-body-sm text-on-surface-variant">Not Visited</span>
            </div>
          </div>
        </aside>

        {/* Main Exam Question Card */}
        <main className="flex-1 flex flex-col gap-4">
          {isMcqLocked && (
            <div
              role="status"
              className="bg-surface-container-lowest border-2 border-on-surface rounded-xl px-4 py-3 flex items-center gap-2.5 shadow-[3px_3px_0px_#1c1a24]"
            >
              <span className="material-symbols-outlined text-secondary">lock</span>
              <span className="font-label-lg font-bold text-on-surface">
                This section is finished. MCQ answers are read-only.
              </span>
            </div>
          )}
          <section className="bg-surface rounded-xl shadow-md p-6 flex flex-col relative">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-4 border-b border-surface-container-highest">
              <div className="flex items-baseline gap-2">
                <span className="font-headline-md text-headline-md text-secondary font-bold">
                  Question {String(currentIdx + 1).padStart(2, "0")}
                </span>
                <span className="font-body-md text-body-md text-on-surface-variant">
                  of {totalQuestions}
                </span>
              </div>

              <div className="flex items-center gap-3">
                {/* Per-question local mark indicator (MCQ saves to DB only on final submit) */}
                {currentSaveStatus === "local" && (
                  <span className="font-label-sm text-label-sm text-on-surface-variant">
                    Selected locally · saves on submit
                  </span>
                )}
                {currentSaveStatus === "marked" && (
                  <span className="font-label-sm text-label-sm text-secondary font-semibold">
                    Marked · saves on submit
                  </span>
                )}
                {currentSaveStatus === "saving" && (
                  <span className="font-label-sm text-label-sm text-on-surface-variant">
                    Saving...
                  </span>
                )}
                {currentSaveStatus === "saved" && (
                  <span className="font-label-sm text-label-sm text-green-700">Saved</span>
                )}
                {currentSaveStatus === "failed" && (
                  <button
                    type="button"
                    onClick={() => onRetrySave(currentQuestion.id)}
                    className="font-label-sm text-label-sm text-error underline cursor-pointer"
                  >
                    Save failed — retry
                  </button>
                )}

                <button
                  type="button"
                  onClick={toggleFlag}
                  className="flex items-center gap-1 font-label-sm text-label-sm text-on-surface-variant hover:text-secondary px-2 py-1 rounded transition-colors cursor-pointer"
                >
                  <span
                    className={`material-symbols-outlined text-[18px] ${
                      flagged.has(currentQuestion.id) ? "text-secondary" : ""
                    }`}
                  >
                    {flagged.has(currentQuestion.id) ? "bookmark" : "bookmark_border"}
                  </span>
                  <span>{flagged.has(currentQuestion.id) ? "Flagged" : "Flag"}</span>
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-4">
              <h2 className="font-headline-sm text-headline-sm text-on-surface leading-snug">
                {currentQuestion.prompt}
              </h2>

              <p className="inline-flex items-center gap-1.5 font-body-sm text-body-sm text-on-surface-variant -mt-1">
                <span className="material-symbols-outlined text-[16px] opacity-75">
                  {currentQuestion.type === "single_choice"
                    ? "radio_button_checked"
                    : "check_box"}
                </span>
                <span>
                  {currentQuestion.type === "single_choice"
                    ? "Single answer — select one option"
                    : "Multiple answer — select one or more options"}
                </span>
              </p>

              <div
                role={currentQuestion.type === "single_choice" ? "radiogroup" : "group"}
                aria-label={currentQuestion.prompt}
                className="flex flex-col gap-3 mt-2"
              >
                {currentQuestion.options.map((opt, optIdx) => {
                  const isSelected = currentSelected.includes(opt.id);
                  const letter = OPTION_LETTERS[optIdx] ?? String(optIdx + 1);

                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={isMcqLocked}
                      role={currentQuestion.type === "single_choice" ? "radio" : "checkbox"}
                      aria-checked={isSelected}
                      onClick={() => handleToggleOption(opt.id)}
                      className={`group flex items-start gap-4 p-4 rounded-xl text-left transition-all ${
                        isMcqLocked ? "cursor-not-allowed opacity-80" : "cursor-pointer"
                      } ${
                        isSelected
                          ? "bg-primary-container shadow-md"
                          : "bg-surface-container-low hover:bg-surface-container shadow-sm"
                      }`}
                    >
                      <div
                        className={`w-8 h-8 rounded-lg flex items-center justify-center font-label-md text-label-md font-bold flex-shrink-0 transition-colors ${
                          isSelected
                            ? "bg-primary text-on-primary"
                            : "bg-surface-container-highest text-on-surface group-hover:bg-surface-container-high"
                        }`}
                      >
                        {letter}
                      </div>
                      <div className="flex flex-col flex-1 pt-0.5">
                        <span className="font-body-md text-body-md text-on-surface font-medium leading-normal">
                          {opt.text}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Bottom Action Buttons */}
            <div className="flex flex-wrap items-center justify-between gap-2 mt-10 pt-4 border-t border-surface-container-highest">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isMcqLocked}
                  onClick={handleClear}
                  className="px-4 py-2 rounded-full bg-surface-container text-on-surface hover:bg-surface-container-highest font-label-md text-label-md transition-colors shadow-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Clear Selection
                </button>
                <button
                  type="button"
                  disabled={isMcqLocked}
                  onClick={handleMarkForReviewAndNext}
                  style={{ color: "rgb(80, 3, 192)", border: "1.5px solid rgb(80, 3, 192)" }}
                  className="px-4 py-2 rounded-full bg-surface-container font-label-md text-label-md hover:bg-secondary-fixed transition-colors shadow-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Mark for Review &amp; Next
                </button>
              </div>

              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={() => jumpToQuestion(currentIdx - 1)}
                  disabled={currentIdx === 0}
                  className="flex items-center gap-1 px-4 py-2 rounded-full bg-surface-container text-on-surface hover:bg-surface-container-highest font-label-md text-label-md transition-colors shadow-sm cursor-pointer disabled:opacity-50"
                >
                  <span className="material-symbols-outlined text-[18px]">chevron_left</span>
                  <span>Previous</span>
                </button>
                <button
                  type="button"
                  onClick={handleSaveAndNext}
                  disabled={
                    savingBeforeNext || submitting || currentSaveStatus === "saving"
                  }
                  className="flex items-center gap-1.5 px-6 py-2.5 rounded-full bg-primary-container text-on-primary-container hover:opacity-95 active:scale-95 font-label-md text-label-md font-bold shadow-md transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  <span>
                    {savingBeforeNext
                      ? "Saving..."
                      : currentIdx < totalQuestions - 1
                        ? "Save & Next"
                        : canFinishFirstSection && sections?.current === "mcq"
                        ? "Finish MCQ section"
                        : "Review & Submit"}
                  </span>
                  <span className="material-symbols-outlined text-[18px]">chevron_right</span>
                </button>
              </div>
            </div>
          </section>
        </main>
      </div>
      ) : null}

      {/* Finish Section Confirmation Modal (Sequential mode, P6) */}
      {showFinishSectionModal && sections && (sections.current === "mcq" || sections.current === "coding") && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-on-surface/40 backdrop-blur-sm"
        >
          <div className="bg-surface rounded-2xl shadow-xl max-w-lg w-full p-6 flex flex-col gap-4 border-2 border-on-surface">
            <div className="flex items-center justify-between">
              <h3 className="font-headline-sm text-headline-sm text-on-surface font-bold">
                Finish {sections.current === "mcq" ? "MCQ" : "Coding"} section?
              </h3>
              <button
                type="button"
                onClick={() => setShowFinishSectionModal(false)}
                className="text-on-surface-variant hover:text-on-surface p-1 rounded-full cursor-pointer"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            {sections.current === "mcq" ? (
              <p className="font-body-md text-on-surface-variant">
                You have <strong className="text-on-surface">{stats.unansweredCount}</strong>{" "}
                unanswered {stats.unansweredCount === 1 ? "MCQ question" : "MCQ questions"}. Once
                finished, the MCQ section is locked and cannot be edited.
              </p>
            ) : (
              <div className="space-y-2">
                <p className="font-body-md text-on-surface-variant">
                  {unsubmittedCoding.length > 0 ? (
                    <>
                      You have{" "}
                      <strong className="text-on-surface">{unsubmittedCoding.length}</strong> coding{" "}
                      {unsubmittedCoding.length === 1 ? "question" : "questions"} with no
                      submission:
                    </>
                  ) : (
                    "All coding questions have at least one submission."
                  )}
                </p>
                {unsubmittedCoding.length > 0 && (
                  <ul className="list-disc list-inside rounded-xl border border-on-surface/30 bg-surface-container p-3 font-body-sm text-on-surface space-y-1">
                    {unsubmittedCoding.map((cq) => (
                      <li key={cq.id}>{cq.title}</li>
                    ))}
                  </ul>
                )}
                <p className="font-body-sm text-on-surface-variant">
                  Once finished, the Coding section is locked and cannot be edited.
                </p>
              </div>
            )}

            {finishSectionError && (
              <p role="alert" className="font-body-sm text-error">
                {finishSectionError}
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={finishingSection}
                onClick={() => setShowFinishSectionModal(false)}
                className="px-5 py-2.5 rounded-full bg-surface-container text-on-surface hover:bg-surface-container-highest font-label-md font-bold cursor-pointer"
              >
                Continue Section
              </button>
              <button
                type="button"
                disabled={finishingSection}
                onClick={() => {
                  const currentSec = sections.current;
                  if (currentSec !== "mcq" && currentSec !== "coding") return;
                  void onFinishSection?.(currentSec).then((ok) => {
                    if (ok) setShowFinishSectionModal(false);
                  });
                }}
                className="px-6 py-2.5 rounded-full bg-secondary text-on-secondary border-2 border-on-surface shadow-[2px_2px_0px_#1c1a24] font-label-md font-bold cursor-pointer disabled:opacity-60"
              >
                {finishingSection ? "Finishing..." : "Confirm & Continue"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Submission Confirmation Modal */}
      {showSubmitModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-on-surface/40 backdrop-blur-sm"
        >
          <div className="bg-surface rounded-2xl shadow-xl max-w-lg w-full p-6 flex flex-col gap-4 border-2 border-on-surface">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-10 h-10 rounded-full bg-secondary-container text-on-secondary-container flex items-center justify-center">
                  <span className="material-symbols-outlined">quiz</span>
                </div>
                <h3 className="font-headline-sm text-headline-sm text-on-surface font-bold">
                  Ready to submit?
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowSubmitModal(false)}
                className="text-on-surface-variant hover:text-on-surface p-1 rounded-full cursor-pointer"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            {hasMcq && (
              <p className="font-body-md text-body-md text-on-surface-variant">
                You have{" "}
                <strong className="text-on-surface">{stats.unansweredCount}</strong> unanswered{" "}
                {stats.unansweredCount === 1 ? "MCQ question" : "MCQ questions"}.
              </p>
            )}
            {hasCoding && (
              <div className="space-y-1.5">
                <p className="font-body-md text-body-md text-on-surface-variant">
                  {unsubmittedCoding.length > 0 ? (
                    <>
                      Coding questions with no submission:{" "}
                      <strong className="text-on-surface">{unsubmittedCoding.length}</strong> (unsubmitted
                      code scores 0).
                    </>
                  ) : (
                    "All coding questions have at least one submission."
                  )}
                </p>
                {unsubmittedCoding.length > 0 && (
                  <ul className="list-disc list-inside rounded-xl border border-on-surface/30 bg-surface-container p-2.5 font-body-sm text-on-surface space-y-0.5">
                    {unsubmittedCoding.map((cq) => (
                      <li key={cq.id}>{cq.title}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            <p className="font-body-sm text-on-surface-variant">
              All marked MCQ answers will be saved and verified in the database when you submit. You cannot modify answers or code after submission.
            </p>
            {submitSaveError && (
              <p role="alert" className="font-body-sm text-error">
                {submitSaveError}
              </p>
            )}

            {hasMcq && (
            <div className="grid grid-cols-4 gap-2 bg-surface-container p-4 rounded-xl">
              <div className="flex flex-col items-center text-center p-2 rounded bg-surface shadow-sm">
                <span className="font-headline-md text-headline-md font-bold text-primary">
                  {stats.answered}
                </span>
                <span className="font-label-sm text-[10px] text-on-surface-variant uppercase">
                  Answered
                </span>
              </div>
              <div className="flex flex-col items-center text-center p-2 rounded bg-surface shadow-sm">
                <span
                  className="font-headline-md text-headline-md font-bold tabular-nums"
                  style={{ color: "rgb(80, 3, 192)" }}
                >
                  {stats.review}
                </span>
                <span className="font-label-sm text-[10px] text-on-surface-variant uppercase">
                  Review
                </span>
              </div>
              <div className="flex flex-col items-center text-center p-2 rounded bg-surface shadow-sm">
                <span
                  className="font-headline-md text-headline-md font-bold tabular-nums"
                  style={{ color: "#BE185D" }}
                >
                  {stats.visitedUnattempted}
                </span>
                <span className="font-label-sm text-[10px] text-on-surface-variant uppercase">
                  Visited
                </span>
              </div>
              <div className="flex flex-col items-center text-center p-2 rounded bg-surface shadow-sm">
                <span className="font-headline-md text-headline-md font-bold text-on-surface-variant">
                  {stats.unvisited}
                </span>
                <span className="font-label-sm text-[10px] text-on-surface-variant uppercase">
                  Unvisited
                </span>
              </div>
            </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowSubmitModal(false)}
                disabled={submitting}
                className="px-5 py-2.5 rounded-full bg-surface-container text-on-surface hover:bg-surface-container-highest font-label-md text-label-md transition-colors cursor-pointer"
              >
                Resume Exam
              </button>
              <button
                type="button"
                onClick={onSubmitExam}
                disabled={submitting}
                className="px-6 py-2.5 rounded-full bg-secondary-container text-on-secondary-container hover:opacity-90 font-label-md text-label-md font-bold shadow-md transition-all cursor-pointer disabled:opacity-60"
              >
                {submitting ? "Submitting..." : "Confirm & End Exam"}
              </button>
            </div>
          </div>
        </div>
      )}
        </>
      )}
    </DoodleBackground>
  );
}
