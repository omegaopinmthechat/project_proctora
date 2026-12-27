"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import RequireAuth from "../../../../../components/ui/RequireAuth";
import ServiceGate from "../../../../../components/ui/ServiceGate";
import DoodleBackground from "../../../../../components/ui/DoodleBackground";
import ConfirmDialog from "../../../../../components/ui/ConfirmDialog";
import { EmptyState, ErrorState } from "../../../../../components/ui/StateViews";
import {
  AttemptDetailModalSkeleton,
  EducatorReviewSkeleton,
} from "../../../../../components/ui/PageSkeletons";
import { ApiError } from "../../../../../lib/api";
import { quizCreatorApi } from "../../../../../lib/quizApi";
import { CODE_LANGUAGE_LABELS } from "../../../../../lib/coding/constants";
import { CODING_VERDICT_META } from "../../../../../lib/coding/verdicts";
import type {
  AttemptFlag,
  CreatorAttemptDetail,
  CreatorAttemptSummary,
  PageMeta,
  QuizDetail,
  QuizStats,
} from "../../../../../lib/types";

const FLAG_BADGES: Record<AttemptFlag, { label: string; className: string }> = {
  vm_suspected: {
    label: "VM suspected",
    className: "bg-primary-container text-on-primary-fixed",
  },
  multi_screen: {
    label: "Multiple screens",
    className: "bg-tertiary-container text-on-tertiary-container",
  },
  devtools: {
    label: "DevTools",
    className: "bg-tertiary-container text-on-tertiary-container",
  },
  terminated_other_device: {
    label: "Other device",
    className: "bg-error-container text-on-error-container",
  },
};

export default function CreatorQuizResultsPage() {
  return (
    <ServiceGate service="my_quizzes">
      <CreatorQuizResultsContent />
    </ServiceGate>
  );
}

function CreatorQuizResultsContent() {
  const params = useParams<{ id: string }>();
  const quizId = params.id;

  const [quiz, setQuiz] = useState<QuizDetail | null>(null);
  const [selectedVersion, setSelectedVersion] = useState<number | undefined>(undefined);
  const [stats, setStats] = useState<QuizStats | null>(null);
  const [attempts, setAttempts] = useState<CreatorAttemptSummary[]>([]);
  const [meta, setMeta] = useState<PageMeta>({ page: 1, pageSize: 20, total: 0 });
  const [page, setPage] = useState(1);

  const [state, setState] = useState<"loading" | "not_found" | "error" | "success">("loading");
  const [errorMsg, setErrorMsg] = useState("");

  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [attemptDetail, setAttemptDetail] = useState<CreatorAttemptDetail | null>(null);
  const [reviewConfirmOpen, setReviewConfirmOpen] = useState(false);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewError, setReviewError] = useState("");
  const [markReviewLoading, setMarkReviewLoading] = useState(false);
  const [markReviewError, setMarkReviewError] = useState("");

  const [grantTarget, setGrantTarget] = useState<{
    attemptId: string;
    username: string;
  } | null>(null);
  const [grantLoading, setGrantLoading] = useState(false);
  const [grantSuccess, setGrantSuccess] = useState("");
  const [grantError, setGrantError] = useState("");

  const loadData = useCallback(async () => {
    setState("loading");
    setErrorMsg("");
    try {
      const [quizData, statsData, attemptsRes] = await Promise.all([
        quizCreatorApi.get(quizId),
        quizCreatorApi.getStats(quizId, selectedVersion),
        quizCreatorApi.listAttempts(quizId, page, 20, selectedVersion),
      ]);
      setQuiz(quizData);
      setStats(statsData);
      setAttempts(attemptsRes.data);
      setMeta(attemptsRes.meta);
      setState("success");
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setState("not_found");
      } else {
        setErrorMsg(
          err instanceof ApiError ? err.message : "Failed to load quiz results.",
        );
        setState("error");
      }
    }
  }, [page, quizId, selectedVersion]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openAttemptDetail = async (attemptId: string) => {
    setDetailOpen(true);
    setDetailLoading(true);
    setDetailError("");
    setReviewError("");
    setReviewConfirmOpen(false);
    setMarkReviewError("");
    setGrantError("");
    setGrantSuccess("");
    setAttemptDetail(null);
    try {
      const detail = await quizCreatorApi.getAttemptDetail(quizId, attemptId);
      setAttemptDetail(detail);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setDetailError("Attempt not found, or you do not own this quiz.");
      } else {
        setDetailError(
          err instanceof ApiError ? err.message : "Failed to load attempt detail.",
        );
      }
    } finally {
      setDetailLoading(false);
    }
  };

  const handleConfirmDismissFlag = async () => {
    if (!attemptDetail) return;
    setReviewLoading(true);
    setReviewError("");
    try {
      const updated = await quizCreatorApi.reviewProctorAttempt(
        quizId,
        attemptDetail.attemptId,
      );
      setAttemptDetail(updated);
      setAttempts((prev) =>
        prev.map((item) =>
          item.attemptId === updated.attemptId
            ? {
                ...item,
                proctorFlagged: updated.proctorFlagged,
                flagDismissedAt: updated.flagDismissedAt,
              }
            : item,
        ),
      );
      setReviewConfirmOpen(false);
    } catch (err) {
      setReviewConfirmOpen(false);
      if (err instanceof ApiError) {
        if (err.code === "PROCTOR_REVIEW_ALREADY_DONE") {
          setReviewError("This attempt's proctoring flag has already been dismissed.");
        } else if (err.code === "PROCTOR_REVIEW_NOT_APPLICABLE") {
          setReviewError("Proctor review is only available for flagged attempts.");
        } else if (err.status === 404) {
          setReviewError("Attempt not found, or you do not have permission to review it.");
        } else {
          setReviewError(err.message);
        }
      } else {
        setReviewError("Failed to dismiss proctoring flag.");
      }
    } finally {
      setReviewLoading(false);
    }
  };

  const handleMarkFlagsReviewed = async () => {
    if (!attemptDetail) return;
    setMarkReviewLoading(true);
    setMarkReviewError("");
    try {
      const updated = await quizCreatorApi.reviewProctorAttempt(
        quizId,
        attemptDetail.attemptId,
        "mark_reviewed",
      );
      setAttemptDetail(updated);
      setAttempts((prev) =>
        prev.map((item) =>
          item.attemptId === updated.attemptId
            ? {
                ...item,
                flagsReviewedAt: updated.flagsReviewedAt,
                flags: updated.flags,
              }
            : item,
        ),
      );
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === "PROCTOR_REVIEW_ALREADY_DONE") {
          setMarkReviewError("These enforcement flags have already been marked as reviewed.");
        } else if (err.code === "PROCTOR_REVIEW_NOT_APPLICABLE") {
          setMarkReviewError("Mark as reviewed is only available for flagged attempts.");
        } else if (err.status === 404) {
          setMarkReviewError("Attempt not found, or you do not have permission to review it.");
        } else {
          setMarkReviewError(err.message);
        }
      } else {
        setMarkReviewError("Failed to mark attempt as reviewed.");
      }
    } finally {
      setMarkReviewLoading(false);
    }
  };

  const handleConfirmGrantFreshAttempt = async () => {
    if (!grantTarget) return;
    setGrantLoading(true);
    setGrantError("");
    setGrantSuccess("");
    try {
      const res = await quizCreatorApi.grantFreshAttempt(quizId, grantTarget.attemptId);
      setGrantSuccess(
        res.remainingAttempts !== null
          ? `Granted 1 fresh attempt to ${grantTarget.username} (remaining attempts: ${res.remainingAttempts}).`
          : `${grantTarget.username} already has unlimited attempts configured on this quiz.`,
      );
      setGrantTarget(null);
    } catch (err) {
      setGrantTarget(null);
      if (err instanceof ApiError && err.code === "ATTEMPT_NOT_AUTO_SUBMITTED") {
        setGrantError("Fresh attempts can only be granted for auto-submitted attempts.");
      } else {
        setGrantError(
          err instanceof ApiError ? err.message : "Failed to grant fresh attempt.",
        );
      }
    } finally {
      setGrantLoading(false);
    }
  };

  const versionOptions =
    quiz && quiz.currentVersionNumber
      ? Array.from({ length: quiz.currentVersionNumber }, (_, i) => i + 1)
      : [];

  const totalPages = Math.max(1, Math.ceil(meta.total / meta.pageSize));

  return (
    <RequireAuth>
      <DoodleBackground className="pt-28 pb-16 px-4 sm:px-6 lg:px-12">
        <div className="max-w-6xl mx-auto flex flex-col gap-6">
          {state === "loading" && (
            <EducatorReviewSkeleton label="Loading quiz analytics..." />
          )}

          {state === "not_found" && (
            <EmptyState
              icon="visibility_off"
              title="Quiz Not Found"
              description="This quiz does not exist or you do not have permission to view its analytics."
              action={
                <Link
                  href="/dashboard/quizzes"
                  className="inline-block px-5 py-2.5 rounded-full bg-primary-container border-2 border-on-surface font-label-md font-bold"
                >
                  Back to My Quizzes
                </Link>
              }
            />
          )}

          {state === "error" && (
            <ErrorState message={errorMsg} onRetry={() => void loadData()} />
          )}

          {state === "success" && quiz && stats && (
            <>
              {/* Header */}
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <Link
                    href="/dashboard/quizzes"
                    className="inline-flex items-center gap-1 font-label-sm text-secondary hover:underline mb-1"
                  >
                    <span className="material-symbols-outlined text-[16px]">arrow_back</span>
                    Back to My Quizzes
                  </Link>
                  <h1 className="font-headline-xl text-headline-xl text-on-surface">
                    Results &amp; Analytics: {quiz.title}
                  </h1>
                </div>

                {versionOptions.length > 0 && (
                  <div className="flex items-center gap-2 bg-surface-container-lowest border-2 border-on-surface rounded-full px-4 py-2 shadow-[2px_2px_0px_#1c1a24]">
                    <label
                      htmlFor="version-select"
                      className="font-label-sm text-on-surface-variant"
                    >
                      Version:
                    </label>
                    <select
                      id="version-select"
                      value={selectedVersion ?? stats.versionNumber ?? quiz.currentVersionNumber ?? ""}
                      onChange={(e) => {
                        setPage(1);
                        setSelectedVersion(Number(e.target.value));
                      }}
                      className="bg-transparent font-label-md font-bold focus:outline-none cursor-pointer"
                    >
                      {versionOptions.map((v) => (
                        <option key={v} value={v}>
                          v{v}
                          {v === quiz.currentVersionNumber ? " (current)" : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* Summary Metrics */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl shadow-[4px_4px_0px_#1c1a24] p-5">
                  <p className="font-label-sm uppercase text-on-surface-variant">
                    Total Attempts (v{stats.versionNumber ?? "—"})
                  </p>
                  <p className="font-headline-lg text-headline-lg font-bold mt-1">
                    {stats.attemptCount}
                  </p>
                </div>
                <div className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl shadow-[4px_4px_0px_#1c1a24] p-5">
                  <p className="font-label-sm uppercase text-on-surface-variant">
                    Finalized Attempts
                  </p>
                  <p className="font-headline-lg text-headline-lg font-bold mt-1">
                    {stats.submittedCount}
                  </p>
                </div>
                <div className="bg-primary-container border-2 border-on-surface rounded-2xl shadow-[4px_4px_0px_#1c1a24] p-5">
                  <p className="font-label-sm uppercase text-on-surface-variant">
                    Average Score
                  </p>
                  <p className="font-headline-lg text-headline-lg font-bold mt-1">
                    {stats.averageScore !== null ? stats.averageScore : "—"}
                  </p>
                </div>
              </div>

              {/* Per-Question Stats Table */}
              <section className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl shadow-[4px_4px_0px_#1c1a24] p-6 space-y-4">
                <h2 className="font-headline-md text-headline-md">Per-Question Performance</h2>

                {stats.perQuestion.length === 0 &&
                (!stats.codingPerQuestion || stats.codingPerQuestion.length === 0) ? (
                  <p className="font-body-md text-on-surface-variant">
                    No published version statistics available yet.
                  </p>
                ) : stats.perQuestion.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b-2 border-on-surface font-label-sm uppercase text-on-surface-variant">
                          <th className="py-2 pr-4">#</th>
                          <th className="py-2 pr-4">Prompt</th>
                          <th className="py-2 pr-4">Answered</th>
                          <th className="py-2 pr-4">Correct</th>
                          <th className="py-2 pr-4">Correct Rate</th>
                          <th className="py-2">Option Distribution</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-surface-container-highest font-body-sm">
                        {stats.perQuestion.map((q) => (
                          <tr key={q.questionId}>
                            <td className="py-3 pr-4 font-bold">{q.position + 1}</td>
                            <td className="py-3 pr-4 max-w-md">{q.prompt}</td>
                            <td className="py-3 pr-4">{q.answeredCount}</td>
                            <td className="py-3 pr-4">{q.correctCount}</td>
                            <td className="py-3 pr-4 font-bold">
                              {Math.round(q.correctRate * 100)}%
                            </td>
                            <td className="py-3">
                              <div className="flex flex-wrap gap-1.5">
                                {Object.entries(q.optionCounts).map(([optId, count], idx) => (
                                  <span
                                    key={optId}
                                    className="px-2 py-0.5 rounded bg-surface-container font-label-sm"
                                  >
                                    Opt {idx + 1}: {count}
                                  </span>
                                ))}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="font-body-sm text-on-surface-variant">
                    No MCQ questions in this version.
                  </p>
                )}

                {stats.codingPerQuestion && stats.codingPerQuestion.length > 0 && (
                  <div className="pt-4 border-t border-surface-container-highest space-y-3">
                    <h3 className="font-headline-sm text-headline-sm">
                      Coding Question Performance
                    </h3>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b-2 border-on-surface font-label-sm uppercase text-on-surface-variant">
                            <th className="py-2 pr-4">#</th>
                            <th className="py-2 pr-4">Title</th>
                            <th className="py-2 pr-4">Attempted</th>
                            <th className="py-2 pr-4">Avg Earned</th>
                            <th className="py-2">Max Points</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-surface-container-highest font-body-sm">
                          {stats.codingPerQuestion.map((cq, idx) => (
                            <tr key={cq.codingQuestionId}>
                              <td className="py-3 pr-4 font-bold">{idx + 1}</td>
                              <td className="py-3 pr-4 font-semibold">{cq.title}</td>
                              <td className="py-3 pr-4">{cq.attempted}</td>
                              <td className="py-3 pr-4 font-bold">
                                {Number.isFinite(cq.averageEarned)
                                  ? cq.averageEarned.toFixed(2)
                                  : "0.00"}
                              </td>
                              <td className="py-3">{cq.total}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </section>

              {/* Attempts List */}
              <section className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl shadow-[4px_4px_0px_#1c1a24] p-6 space-y-4">
                <h2 className="font-headline-md text-headline-md">
                  Taker Attempts (v{stats.versionNumber ?? "—"})
                </h2>

                {grantSuccess && (
                  <div
                    role="status"
                    className="bg-green-100 border-2 border-on-surface rounded-xl px-4 py-3 font-body-sm font-semibold text-green-900"
                  >
                    {grantSuccess}
                  </div>
                )}

                {grantError && (
                  <div
                    role="alert"
                    className="bg-error-container text-on-error-container border-2 border-on-surface rounded-xl px-4 py-3 font-body-sm font-semibold"
                  >
                    {grantError}
                  </div>
                )}

                {attempts.length === 0 ? (
                  <p className="font-body-md text-on-surface-variant">
                    {stats.versionNumber !== null
                      ? `No takers have attempted version v${stats.versionNumber} yet.`
                      : "No takers have attempted this quiz yet."}
                  </p>
                ) : (
                  <>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b-2 border-on-surface font-label-sm uppercase text-on-surface-variant">
                            <th className="py-2 pr-4">Taker</th>
                            <th className="py-2 pr-4">Attempt</th>
                            <th className="py-2 pr-4">Status</th>
                            <th className="py-2 pr-4">Warnings</th>
                            <th className="py-2 pr-4">Score</th>
                            <th className="py-2 pr-4">Submitted</th>
                            <th className="py-2">Detail</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-surface-container-highest font-body-sm">
                          {attempts.map((a) => (
                            <tr key={a.attemptId}>
                              <td className="py-3 pr-4">
                                <div className="font-semibold">{a.user.username}</div>
                                <div className="text-on-surface-variant text-xs">
                                  {a.user.email}
                                </div>
                              </td>
                              <td className="py-3 pr-4">#{a.attemptNumber}</td>
                              <td className="py-3 pr-4">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="capitalize">
                                    {a.status.replace("_", " ")}
                                  </span>
                                  {a.terminationReason === "proctor_violation_limit" && (
                                    <span className="px-2 py-0.5 rounded-full border border-on-surface bg-tertiary-container text-on-tertiary-container font-label-sm font-bold">
                                      Terminated by proctoring
                                    </span>
                                  )}
                                  {a.terminationReason === "terminated_from_other_device" && (
                                    <span className="px-2 py-0.5 rounded-full border border-on-surface bg-error-container text-on-error-container font-label-sm font-bold">
                                      Ended on another device
                                    </span>
                                  )}
                                  {(a.flags ?? []).map((flag) => (
                                    <span
                                      key={flag}
                                      className={`px-2 py-0.5 rounded-full border border-on-surface font-label-sm font-bold ${FLAG_BADGES[flag].className}`}
                                    >
                                      {FLAG_BADGES[flag].label}
                                    </span>
                                  ))}
                                  {a.flagsReviewedAt && (
                                    <span className="px-2 py-0.5 rounded-full border border-on-surface bg-green-100 text-green-900 font-label-sm font-bold">
                                      Reviewed
                                    </span>
                                  )}
                                  {a.flagDismissedAt && (
                                    <span className="px-2 py-0.5 rounded-full border border-on-surface bg-secondary-fixed text-on-secondary-fixed font-label-sm">
                                      Flag dismissed
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="py-3 pr-4 tabular-nums">
                                {a.proctorMode !== null && a.maxViolations !== null ? (
                                  <span className="font-label-sm font-bold">
                                    {a.violationCount} / {a.maxViolations}
                                  </span>
                                ) : (
                                  "—"
                                )}
                              </td>
                              <td className="py-3 pr-4 font-bold">
                                <div>
                                  {a.score !== null && a.maxScore !== null
                                    ? `${a.score} / ${a.maxScore}`
                                    : "—"}
                                </div>
                                {(a.sections?.mcq || a.sections?.coding) && (
                                  <div className="font-label-sm text-[11px] font-normal text-on-surface-variant">
                                    {a.sections.mcq
                                      ? `MCQ ${a.sections.mcq.score ?? 0}/${a.sections.mcq.max ?? 0}`
                                      : ""}
                                    {a.sections.mcq && a.sections.coding ? " · " : ""}
                                    {a.sections.coding
                                      ? `Code ${a.sections.coding.score ?? 0}/${a.sections.coding.max ?? 0}`
                                      : ""}
                                  </div>
                                )}
                              </td>
                              <td className="py-3 pr-4">
                                {a.submittedAt
                                  ? new Date(a.submittedAt).toLocaleString()
                                  : "In progress"}
                              </td>
                              <td className="py-3">
                                <div className="flex flex-wrap items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => void openAttemptDetail(a.attemptId)}
                                    className="px-3.5 py-1.5 rounded-full bg-primary-container border border-on-surface font-label-sm font-bold cursor-pointer"
                                  >
                                    Inspect
                                  </button>
                                  {a.status === "auto_submitted" && quiz?.maxAttempts !== null && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setGrantError("");
                                        setGrantSuccess("");
                                        setGrantTarget({
                                          attemptId: a.attemptId,
                                          username: a.user.username,
                                        });
                                      }}
                                      className="px-3.5 py-1.5 rounded-full bg-surface-container-lowest border border-on-surface font-label-sm font-bold text-secondary hover:bg-secondary-fixed cursor-pointer"
                                    >
                                      Grant Fresh Attempt
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="flex items-center justify-between pt-3 border-t border-surface-container-highest">
                      <span className="font-body-sm text-on-surface-variant">
                        Page {meta.page} of {totalPages} ({meta.total} total)
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={page <= 1}
                          onClick={() => setPage((p) => Math.max(1, p - 1))}
                          className="px-4 py-1.5 rounded-full bg-surface-container border border-on-surface font-label-sm disabled:opacity-50 cursor-pointer"
                        >
                          Previous
                        </button>
                        <button
                          type="button"
                          disabled={page >= totalPages}
                          onClick={() => setPage((p) => p + 1)}
                          className="px-4 py-1.5 rounded-full bg-surface-container border border-on-surface font-label-sm disabled:opacity-50 cursor-pointer"
                        >
                          Next
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </section>
            </>
          )}
        </div>

        {/* Attempt Detail Modal (Answers + Proctor Events) */}
        {detailOpen && (
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-on-surface/50 backdrop-blur-sm"
          >
            <div className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl shadow-[6px_6px_0px_#1c1a24] max-w-3xl w-full max-h-[85vh] overflow-y-auto p-6 space-y-5">
              <div className="flex items-center justify-between border-b border-surface-container-highest pb-3">
                <h3 className="font-headline-md text-headline-md">Attempt Detail</h3>
                <button
                  type="button"
                  onClick={() => setDetailOpen(false)}
                  className="p-1 rounded-full hover:bg-surface-container cursor-pointer"
                >
                  <span className="material-symbols-outlined">close</span>
                </button>
              </div>

              {detailLoading && <AttemptDetailModalSkeleton />}
              {detailError && <ErrorState message={detailError} />}

              {attemptDetail && (() => {
                const timelineEvents = attemptDetail.events ?? attemptDetail.proctorEvents;
                return (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-surface-container p-4 rounded-xl font-body-sm">
                    <div>
                      <strong>Taker:</strong> {attemptDetail.user.username}
                    </div>
                    <div>
                      <strong>Version:</strong> v{attemptDetail.versionNumber}
                    </div>
                    <div>
                      <strong>Status:</strong> {attemptDetail.status.replace("_", " ")}
                    </div>
                    <div>
                      <strong>Score:</strong>{" "}
                      {attemptDetail.score !== null && attemptDetail.maxScore !== null
                        ? `${attemptDetail.score} / ${attemptDetail.maxScore}`
                        : "—"}
                      {(attemptDetail.sections?.mcq || attemptDetail.sections?.coding) && (
                        <span className="ml-2 text-xs text-on-surface-variant">
                          (
                          {attemptDetail.sections.mcq
                            ? `MCQ: ${attemptDetail.sections.mcq.score ?? 0}/${attemptDetail.sections.mcq.max ?? 0}`
                            : ""}
                          {attemptDetail.sections.mcq && attemptDetail.sections.coding ? " · " : ""}
                          {attemptDetail.sections.coding
                            ? `Coding: ${attemptDetail.sections.coding.score ?? 0}/${attemptDetail.sections.coding.max ?? 0}`
                            : ""}
                          )
                        </span>
                      )}
                    </div>
                    {attemptDetail.proctorMode !== null && (
                      <>
                        <div>
                          <strong>Proctor Mode:</strong>{" "}
                          {attemptDetail.proctorMode === "fullscreen"
                            ? "Fullscreen"
                            : "Monitor only"}
                        </div>
                        <div>
                          <strong>Warnings:</strong> {attemptDetail.violationCount} /{" "}
                          {attemptDetail.maxViolations ?? "—"}
                        </div>
                        {attemptDetail.terminationReason === "proctor_violation_limit" && (
                          <div className="col-span-2">
                            <span className="inline-block px-2.5 py-0.5 rounded-full border border-on-surface bg-tertiary text-on-tertiary font-label-sm font-bold">
                              Terminated by proctoring
                            </span>
                          </div>
                        )}
                        {attemptDetail.terminationReason === "terminated_from_other_device" && (
                          <div className="col-span-2">
                            <span className="inline-block px-2.5 py-0.5 rounded-full border border-on-surface bg-error-container text-on-error-container font-label-sm font-bold">
                              Ended on another device
                            </span>
                          </div>
                        )}
                        {attemptDetail.vmVerdict !== null && (
                          <div>
                            <strong>VM Verdict:</strong>{" "}
                            <span className="capitalize">{attemptDetail.vmVerdict}</span>
                          </div>
                        )}
                      </>
                    )}
                  </div>

                  {/* Enforcement Flag Badges & Review (creator-only §4.7 / EN13) */}
                  {((attemptDetail.flags?.length ?? 0) > 0 ||
                    attemptDetail.flagsReviewedAt !== null ||
                    markReviewError) && (
                    <div className="bg-surface-container-low border-2 border-on-surface rounded-xl p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="space-y-1">
                          <h4 className="font-headline-sm text-headline-sm text-on-surface">
                            Environment &amp; Enforcement Flags
                          </h4>
                          {(attemptDetail.flags?.length ?? 0) > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {attemptDetail.flags.map((flag) => (
                                <span
                                  key={flag}
                                  className={`px-2.5 py-0.5 rounded-full border border-on-surface font-label-sm font-bold ${FLAG_BADGES[flag].className}`}
                                >
                                  {FLAG_BADGES[flag].label}
                                </span>
                              ))}
                              {attemptDetail.flagsReviewedAt && (
                                <span className="px-2.5 py-0.5 rounded-full border border-on-surface bg-green-100 text-green-900 font-label-sm font-bold">
                                  Reviewed {new Date(attemptDetail.flagsReviewedAt).toLocaleString()}
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        {(attemptDetail.flags?.length ?? 0) > 0 && !attemptDetail.flagsReviewedAt && (
                          <button
                            type="button"
                            disabled={markReviewLoading}
                            onClick={() => void handleMarkFlagsReviewed()}
                            className="min-h-[44px] px-5 py-2 rounded-full bg-secondary text-on-secondary border-2 border-on-surface shadow-[3px_3px_0px_#1c1a24] font-label-md font-bold cursor-pointer disabled:opacity-50"
                          >
                            {markReviewLoading ? "Saving..." : "Mark as reviewed"}
                          </button>
                        )}
                      </div>

                      {markReviewError && (
                        <div
                          role="alert"
                          className="bg-error-container text-on-error-container border border-on-surface rounded-xl p-3 font-body-sm font-semibold"
                        >
                          {markReviewError}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Educator Proctor Flag Review & Grant Card (§5.7 / PM10) */}
                  {(attemptDetail.proctorFlagged || attemptDetail.flagDismissedAt || reviewError) && (
                    <div className="bg-surface-container-low border-2 border-on-surface rounded-xl p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="space-y-0.5">
                          <h4 className="font-headline-sm text-headline-sm text-on-surface">
                            Proctoring Integrity Review
                          </h4>
                          {attemptDetail.flagDismissedAt ? (
                            <p className="font-body-sm text-on-surface-variant">
                              Flag dismissed on{" "}
                              <strong className="text-on-surface">
                                {new Date(attemptDetail.flagDismissedAt).toLocaleString()}
                              </strong>
                              .
                            </p>
                          ) : (
                            <p className="font-body-sm text-on-surface-variant">
                              This attempt was flagged after exceeding the allowed warning limit.
                              Dismissing clears the flag and grants 1 extra attempt without
                              changing the recorded score.
                            </p>
                          )}
                        </div>

                        {attemptDetail.proctorFlagged && !attemptDetail.flagDismissedAt && (
                          <button
                            type="button"
                            disabled={reviewLoading}
                            onClick={() => {
                              setReviewError("");
                              setReviewConfirmOpen(true);
                            }}
                            className="min-h-[44px] px-5 py-2.5 rounded-full bg-primary-container text-on-primary-fixed border-2 border-on-surface shadow-[3px_3px_0px_#1c1a24] font-label-md font-bold cursor-pointer disabled:opacity-50 touch-manipulation"
                          >
                            Dismiss flag and grant another attempt
                          </button>
                        )}
                      </div>

                      {reviewError && (
                        <div
                          role="alert"
                          className="bg-error-container text-on-error-container border border-on-surface rounded-xl p-3 font-body-sm font-semibold"
                        >
                          {reviewError}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Grant Fresh Attempt Card for ANY auto-submitted attempt */}
                  {attemptDetail.status === "auto_submitted" &&
                    !(attemptDetail.proctorFlagged && !attemptDetail.flagDismissedAt) && (
                      <div className="bg-surface-container-low border-2 border-on-surface rounded-xl p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="space-y-0.5">
                            <h4 className="font-headline-sm text-headline-sm text-on-surface">
                              Auto-Submitted Attempt Recovery
                            </h4>
                            <p className="font-body-sm text-on-surface-variant">
                              {quiz?.maxAttempts === null
                                ? "This quiz has unlimited attempts enabled, so this taker can already start a fresh attempt."
                                : "Grant this taker 1 fresh new attempt without changing their recorded attempt or score."}
                            </p>
                          </div>

                          {quiz?.maxAttempts !== null && (
                            <button
                              type="button"
                              disabled={grantLoading}
                              onClick={() => {
                                setGrantError("");
                                setGrantSuccess("");
                                setGrantTarget({
                                  attemptId: attemptDetail.attemptId,
                                  username: attemptDetail.user.username,
                                });
                              }}
                              className="min-h-[44px] px-5 py-2.5 rounded-full bg-primary-container text-on-primary-fixed border-2 border-on-surface shadow-[3px_3px_0px_#1c1a24] font-label-md font-bold cursor-pointer disabled:opacity-50 touch-manipulation"
                            >
                              Grant Fresh Attempt
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                  {/* Proctor Events Timeline */}
                  <div className="space-y-2">
                    <h4 className="font-headline-sm text-headline-sm">
                      Proctor Events ({timelineEvents.length})
                    </h4>
                    {timelineEvents.length === 0 ? (
                      <p className="font-body-sm text-on-surface-variant">
                        No proctor events logged for this attempt.
                      </p>
                    ) : (
                      <div className="max-h-60 overflow-y-auto border border-on-surface/30 rounded-xl p-4 bg-surface-container">
                        <div className="relative pl-6 space-y-3 before:absolute before:left-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-surface-variant">
                          {timelineEvents.map((ev) => (
                            <div key={ev.id} className="relative">
                              <span
                                className={`absolute -left-[22px] top-1.5 w-3.5 h-3.5 rounded-full border border-on-surface ${
                                  ev.counted ? "bg-tertiary" : "bg-surface-container-lowest"
                                }`}
                              />
                              <div className="bg-surface-container-lowest border border-on-surface/20 rounded-lg p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-label-sm font-bold uppercase text-secondary">
                                    {ev.type.replace(/_/g, " ")}
                                  </span>
                                  <span
                                    className={`px-2 py-0.5 rounded-full font-label-sm font-bold ${
                                      ev.counted
                                        ? "bg-tertiary text-on-tertiary"
                                        : "bg-surface-container-highest text-on-surface-variant"
                                    }`}
                                  >
                                    {ev.counted ? "Counted" : "Not counted"}
                                  </span>
                                  {ev.detail && (
                                    <code className="bg-surface-container-high px-1.5 py-0.5 rounded font-mono text-on-surface">
                                      {ev.detail}
                                    </code>
                                  )}
                                </div>
                                <span className="text-on-surface-variant font-mono">
                                  {new Date(ev.createdAt).toLocaleString()}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Per-Question Answers */}
                  {attemptDetail.questions.length > 0 && (
                  <div className="space-y-3">
                    <h4 className="font-headline-sm text-headline-sm">Responses</h4>
                    {attemptDetail.questions.map((q, idx) => (
                      <div
                        key={q.id}
                        className="border border-on-surface/30 rounded-xl p-4 space-y-2"
                      >
                        <div className="flex items-center justify-between text-sm">
                          <span className="font-bold">Q{idx + 1}: {q.prompt}</span>
                          {q.isCorrect !== null && (
                            <span
                              className={`px-2.5 py-0.5 rounded-full font-label-sm ${
                                q.isCorrect ? "bg-green-200" : "bg-red-200"
                              }`}
                            >
                              {q.pointsAwarded ?? 0} / {q.points} pts
                            </span>
                          )}
                        </div>
                        <div className="space-y-1 text-sm">
                          {q.options.map((opt) => {
                            const selected = q.selectedOptionIds.includes(opt.id);
                            return (
                              <div
                                key={opt.id}
                                className={`px-3 py-1.5 rounded-lg flex items-center justify-between ${
                                  opt.isCorrect
                                    ? "bg-green-100"
                                    : selected
                                    ? "bg-red-100"
                                    : "bg-surface-container"
                                }`}
                              >
                                <span>{opt.text}</span>
                                <span className="font-label-sm">
                                  {selected ? "Selected" : ""}{" "}
                                  {opt.isCorrect ? "(Correct)" : ""}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                  )}

                  {/* Coding Submissions */}
                  {attemptDetail.codingQuestions && attemptDetail.codingQuestions.length > 0 && (
                    <div className="space-y-3">
                      <h4 className="font-headline-sm text-headline-sm">Coding Submissions</h4>
                      {attemptDetail.codingQuestions.map((cq) => (
                        <div
                          key={cq.id}
                          className="border border-on-surface/30 rounded-xl p-4 space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                            <span className="font-bold">
                              C{cq.position + 1}: {cq.title}
                            </span>
                            <span className="px-2.5 py-0.5 rounded-full border border-on-surface bg-primary-container font-label-sm font-bold">
                              {cq.earned ?? 0} / {cq.points} pts
                            </span>
                          </div>

                          {cq.submissions.length === 0 ? (
                            <p className="font-body-sm text-on-surface-variant">
                              No submissions recorded.
                            </p>
                          ) : (
                            <div className="space-y-3">
                              {cq.submissions.map((sub, subIdx) => (
                                <div
                                  key={sub.jobId}
                                  className="rounded-xl border border-on-surface/20 bg-surface-container-low p-3 space-y-2"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="font-label-sm font-bold text-on-surface">
                                        Submission #{subIdx + 1}
                                      </span>
                                      <span className="px-2 py-0.5 rounded-full border border-on-surface bg-surface-container-lowest font-label-sm font-bold">
                                        {CODE_LANGUAGE_LABELS[sub.language]}
                                      </span>
                                      <span className="px-2 py-0.5 rounded-full border border-on-surface bg-secondary-fixed text-on-secondary-fixed font-label-sm font-bold">
                                        {sub.earnedWeight} / {sub.totalWeight} pts
                                      </span>
                                      <span className="font-mono text-on-surface-variant">
                                        {sub.timeMs} ms · {sub.status}
                                      </span>
                                    </div>
                                    <span className="font-mono text-on-surface-variant">
                                      {new Date(sub.createdAt).toLocaleString()}
                                    </span>
                                  </div>

                                  {sub.tests.length > 0 && (
                                    <div className="flex flex-wrap gap-1.5">
                                      {sub.tests.map((test) => {
                                        const meta = CODING_VERDICT_META[test.verdict];
                                        return (
                                          <span
                                            key={test.index}
                                            className={`px-2 py-0.5 rounded-full border font-label-sm font-bold ${meta.className}`}
                                          >
                                            Test {test.index + 1}: {meta.label} ({test.timeMs} ms)
                                          </span>
                                        );
                                      })}
                                    </div>
                                  )}

                                  {sub.compile?.output && sub.compile.output.trim().length > 0 && (
                                    <pre className="rounded-lg border border-on-surface/20 bg-surface-container-lowest p-2.5 font-mono text-xs whitespace-pre-wrap break-words">
                                      {sub.compile.output}
                                    </pre>
                                  )}

                                  <pre className="rounded-lg border border-on-surface bg-[#272822] text-[#F8F8F2] p-3 font-mono text-xs overflow-x-auto max-h-64 whitespace-pre">
                                    {sub.code}
                                  </pre>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </>
                );
              })()}
            </div>
          </div>
        )}

        <ConfirmDialog
          open={reviewConfirmOpen}
          title="Dismiss Proctor Flag & Grant Attempt"
          description="Dismissing clears the proctoring flag and grants this taker 1 extra attempt (if limited). Their recorded score stays unchanged."
          confirmLabel="Dismiss & Grant Attempt"
          loading={reviewLoading}
          onConfirm={() => void handleConfirmDismissFlag()}
          onCancel={() => setReviewConfirmOpen(false)}
        />

        <ConfirmDialog
          open={grantTarget !== null}
          title="Grant Fresh New Attempt"
          description={
            grantTarget
              ? `Grant ${grantTarget.username} 1 fresh new attempt because their previous attempt was auto-submitted? Their recorded attempt and score stay unchanged.`
              : ""
          }
          confirmLabel="Grant Fresh Attempt"
          loading={grantLoading}
          onConfirm={() => void handleConfirmGrantFreshAttempt()}
          onCancel={() => setGrantTarget(null)}
        />
      </DoodleBackground>
    </RequireAuth>
  );
}
