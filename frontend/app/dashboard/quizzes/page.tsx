"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import RequireAuth from "../../../components/ui/RequireAuth";
import ServiceGate from "../../../components/ui/ServiceGate";
import ConfirmDialog from "../../../components/ui/ConfirmDialog";
import DoodleBackground from "../../../components/ui/DoodleBackground";
import QuizQrModal, {
  buildQrFilename,
  triggerBlobDownload,
} from "../../../components/ui/QuizQrModal";
import {
  EmptyState,
  ErrorState,
  RevisionConflictBanner,
} from "../../../components/ui/StateViews";
import { CardsListSkeleton } from "../../../components/ui/PageSkeletons";
import { ApiError, generateIdempotencyKey } from "../../../lib/api";
import { quizCreatorApi } from "../../../lib/quizApi";
import { summarizeQuestionCounts } from "../../../lib/coding/questionCount";
import type { PageMeta, QuizStatus, QuizSummary } from "../../../lib/types";

type PendingAction = {
  type: "publish" | "unpublish" | "archive" | "delete";
  quiz: QuizSummary;
  idempotencyKey?: string;
};

const STATUS_STYLES: Record<QuizStatus, string> = {
  draft: "bg-surface-container-highest text-on-surface",
  published: "bg-green-300 text-on-surface",
  unpublished: "bg-primary-container text-on-surface",
  archived: "bg-surface-dim text-on-surface-variant",
};

function formatDuration(seconds: number | null): string {
  if (seconds === null) return "Untimed";
  const mins = Math.round(seconds / 60);
  return `${mins} min`;
}

export default function CreatorQuizzesDashboardPage() {
  return (
    <ServiceGate service="my_quizzes">
      <CreatorQuizzesDashboardContent />
    </ServiceGate>
  );
}

function CreatorQuizzesDashboardContent() {
  const [quizzes, setQuizzes] = useState<QuizSummary[]>([]);
  const [meta, setMeta] = useState<PageMeta>({ page: 1, pageSize: 20, total: 0 });
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<QuizStatus | "all">("all");
  const [includeArchived, setIncludeArchived] = useState(false);

  const [loadState, setLoadState] = useState<"loading" | "error" | "success">("loading");
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [hasRevisionConflict, setHasRevisionConflict] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [qrQuiz, setQrQuiz] = useState<QuizSummary | null>(null);
  const [downloadingQrId, setDownloadingQrId] = useState<string | null>(null);

  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  const loadQuizzes = useCallback(async () => {
    setLoadState("loading");
    setLoadError("");
    try {
      const effectiveIncludeArchived =
        statusFilter === "archived" ? true : includeArchived;
      const res = await quizCreatorApi.list({
        page,
        pageSize: 20,
        ...(statusFilter !== "all" ? { status: statusFilter } : {}),
        includeArchived: effectiveIncludeArchived,
      });
      setQuizzes(res.data);
      setMeta(res.meta);
      setLoadState("success");
    } catch (err) {
      setLoadError(
        err instanceof ApiError ? err.message : "Could not load your quizzes.",
      );
      setLoadState("error");
    }
  }, [includeArchived, page, statusFilter]);

  useEffect(() => {
    loadQuizzes();
  }, [loadQuizzes]);

  const handleCopyLink = async (quiz: QuizSummary) => {
    if (typeof window === "undefined") return;
    const url = `${window.location.origin}/q/${quiz.shareSlug}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(quiz.id);
      setTimeout(() => {
        setCopiedId((prev) => (prev === quiz.id ? null : prev));
      }, 2000);
    } catch {
      setActionError(`Share link: ${url}`);
    }
  };

  const handleDownloadQr = async (quiz: QuizSummary) => {
    setActionError("");
    setDownloadingQrId(quiz.id);
    try {
      const blob = await quizCreatorApi.getQrBlob(quiz.id, true);
      triggerBlobDownload(blob, buildQrFilename(quiz.title, quiz.shareSlug));
    } catch (err) {
      setActionError(
        err instanceof ApiError ? err.message : "Failed to download QR code.",
      );
    } finally {
      setDownloadingQrId((prev) => (prev === quiz.id ? null : prev));
    }
  };

  const openAction = (type: PendingAction["type"], quiz: QuizSummary) => {
    setActionError("");
    setHasRevisionConflict(false);
    setPendingAction({
      type,
      quiz,
      ...(type === "publish" ? { idempotencyKey: generateIdempotencyKey() } : {}),
    });
  };

  const executePendingAction = async () => {
    if (!pendingAction) return;
    setActionLoading(true);
    setActionError("");
    setHasRevisionConflict(false);

    const { type, quiz, idempotencyKey } = pendingAction;

    try {
      if (type === "publish") {
        await quizCreatorApi.publish(
          quiz.id,
          quiz.revision,
          idempotencyKey ?? generateIdempotencyKey(),
        );
      } else if (type === "unpublish") {
        await quizCreatorApi.unpublish(quiz.id, quiz.revision);
      } else if (type === "archive") {
        await quizCreatorApi.archive(quiz.id, quiz.revision);
      } else if (type === "delete") {
        await quizCreatorApi.delete(quiz.id, quiz.revision);
      }
      setPendingAction(null);
      await loadQuizzes();
    } catch (err) {
      if (err instanceof ApiError && err.code === "REVISION_CONFLICT") {
        setHasRevisionConflict(true);
        setPendingAction(null);
      } else {
        setActionError(
          err instanceof ApiError ? err.message : "Action failed. Please try again.",
        );
        setPendingAction(null);
      }
    } finally {
      setActionLoading(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(meta.total / meta.pageSize));

  const confirmCopy: Record<
    PendingAction["type"],
    { title: string; description: string; confirmLabel: string; destructive?: boolean }
  > = {
    publish: {
      title: "Publish Quiz?",
      description:
        "Publishing creates an immutable quiz version snapshot. Eligible takers will be able to access it.",
      confirmLabel: "Publish Quiz",
    },
    unpublish: {
      title: "Unpublish Quiz?",
      description:
        "Unpublishing stops new attempts while keeping existing attempt results readable.",
      confirmLabel: "Unpublish",
    },
    archive: {
      title: "Archive Quiz?",
      description:
        "Archiving hides this quiz from the default dashboard list and prevents new attempts.",
      confirmLabel: "Archive",
    },
    delete: {
      title: "Delete Quiz?",
      description:
        "This soft-deletes the quiz and hides it everywhere. Existing attempt records remain stored.",
      confirmLabel: "Delete Quiz",
      destructive: true,
    },
  };

  return (
    <RequireAuth>
      <DoodleBackground className="pt-28 pb-16 px-4 sm:px-6 lg:px-12">
        <div className="max-w-6xl mx-auto flex flex-col gap-6">
          {/* Header */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="font-headline-xl text-headline-xl text-on-surface leading-tight">
                My Quizzes
              </h1>
              <p className="font-body-md text-body-md text-on-surface-variant mt-1">
                Create, manage lifecycle status, share links, and inspect results.
              </p>
            </div>
            <Link
              href="/dashboard/quizzes/new"
              className="bg-primary-container text-on-surface font-label-lg text-label-lg font-bold px-6 py-3 rounded-full border-2 border-on-surface shadow-[3px_3px_0px_#1c1a24] hover:shadow-[1px_1px_0px_#1c1a24] hover:translate-x-[1px] hover:translate-y-[1px] transition-all flex items-center gap-2"
            >
              <span className="material-symbols-outlined text-[20px]">add_circle</span>
              New Quiz
            </Link>
          </div>

          {/* Filter & Archived Toggle Bar */}
          <div className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl shadow-[4px_4px_0px_#1c1a24] p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2">
              {(["all", "draft", "published", "unpublished", "archived"] as const).map(
                (status) => {
                  const active = statusFilter === status;
                  return (
                    <button
                      key={status}
                      type="button"
                      onClick={() => {
                        setStatusFilter(status);
                        setPage(1);
                        if (status === "archived") setIncludeArchived(true);
                      }}
                      className={`px-4 py-1.5 rounded-full font-label-md text-label-md capitalize border-2 border-on-surface transition-all cursor-pointer ${
                        active
                          ? "bg-secondary-container text-on-secondary-container shadow-[2px_2px_0px_#1c1a24]"
                          : "bg-surface-container text-on-surface hover:bg-surface-container-high"
                      }`}
                    >
                      {status}
                    </button>
                  );
                },
              )}
            </div>

            <label className="flex items-center gap-2 font-label-md text-label-md text-on-surface cursor-pointer select-none">
              <input
                type="checkbox"
                checked={statusFilter === "archived" ? true : includeArchived}
                disabled={statusFilter === "archived"}
                onChange={(e) => {
                  setIncludeArchived(e.target.checked);
                  setPage(1);
                }}
                className="w-4 h-4 accent-[#5003C0]"
              />
              <span>Show archived</span>
            </label>
          </div>

          {/* Revision conflict / mutation errors */}
          {hasRevisionConflict && <RevisionConflictBanner onReload={loadQuizzes} />}

          {actionError && (
            <div
              role="alert"
              className="bg-red-100 border-2 border-on-surface rounded-2xl p-4 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2 text-on-surface font-body-md text-body-md">
                <span className="material-symbols-outlined text-error">error</span>
                <span>{actionError}</span>
              </div>
              <button
                type="button"
                onClick={() => setActionError("")}
                className="font-label-sm text-label-sm underline cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* 4-State Body */}
          {loadState === "loading" && (
            <CardsListSkeleton label="Loading your quizzes..." count={3} />
          )}

          {loadState === "error" && (
            <ErrorState message={loadError} onRetry={loadQuizzes} />
          )}

          {loadState === "success" && quizzes.length === 0 && (
            <EmptyState
              icon="quiz"
              title={
                statusFilter === "all"
                  ? "No quizzes yet"
                  : `No ${statusFilter} quizzes`
              }
              description={
                statusFilter === "all"
                  ? "Build your first proctored assessment with custom timing, shuffling, and access rules."
                  : "Try switching your status filter or creating a new quiz."
              }
              action={
                <Link
                  href="/dashboard/quizzes/new"
                  className="inline-flex items-center gap-2 bg-primary-container text-on-surface font-label-md text-label-md font-bold px-5 py-2.5 rounded-full border-2 border-on-surface shadow-[3px_3px_0px_#1c1a24]"
                >
                  <span className="material-symbols-outlined text-[18px]">add</span>
                  Create Quiz
                </Link>
              }
            />
          )}

          {loadState === "success" && quizzes.length > 0 && (
            <>
              <div className="grid grid-cols-1 gap-4">
                {quizzes.map((quiz) => (
                  <article
                    key={quiz.id}
                    className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl shadow-[4px_4px_0px_#1c1a24] p-5 flex flex-col gap-4"
                  >
                    <div className="flex flex-col gap-2 min-w-0">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`px-3 py-0.5 rounded-full border border-on-surface font-label-sm text-label-sm uppercase tracking-wider ${STATUS_STYLES[quiz.status]}`}
                          >
                            {quiz.status}
                          </span>

                          {quiz.hasUnpublishedChanges && (
                            <span className="px-3 py-0.5 rounded-full border border-on-surface bg-tertiary-container text-on-tertiary-container font-label-sm text-label-sm uppercase tracking-wider">
                              Unpublished changes
                            </span>
                          )}

                          {quiz.topic && (
                            <span className="px-2.5 py-0.5 rounded-full bg-surface-container text-on-surface-variant font-label-sm text-label-sm">
                              {quiz.topic}
                            </span>
                          )}

                          {quiz.difficulty && (
                            <span className="px-2.5 py-0.5 rounded-full bg-surface-container text-on-surface-variant font-label-sm text-label-sm capitalize">
                              {quiz.difficulty}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2 text-on-surface-variant font-label-sm text-label-sm">
                          {quiz.currentVersionNumber !== null && (
                            <span className="px-2.5 py-0.5 rounded-full bg-surface-container text-on-surface-variant">
                              v{quiz.currentVersionNumber}
                            </span>
                          )}
                          <span className="px-2.5 py-0.5 rounded-full bg-surface-container text-on-surface-variant">
                            rev {quiz.revision}
                          </span>
                        </div>
                      </div>

                      <h2 className="font-headline-sm text-headline-sm text-on-surface break-words">
                        {quiz.title}
                      </h2>

                      {quiz.description && (
                        <p className="font-body-sm text-body-sm text-on-surface-variant line-clamp-2">
                          {quiz.description}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-on-surface-variant font-body-sm text-body-sm pt-1">
                        <span className="flex items-center gap-1.5">
                          <span className="material-symbols-outlined text-[16px]">
                            help_outline
                          </span>
                          {(() => {
                            const qc = summarizeQuestionCounts(
                              quiz._count.questions,
                              quiz._count.codingQuestions ?? 0,
                            );
                            return (
                              <>
                                {qc.total} {qc.total === 1 ? "question" : "questions"}
                                {qc.breakdown ? ` (${qc.breakdown})` : ""}
                              </>
                            );
                          })()}
                        </span>
                        <span className="flex items-center gap-1.5">
                          <span className="material-symbols-outlined text-[16px]">timer</span>
                          {formatDuration(quiz.durationSeconds)}
                        </span>
                        <span className="flex items-center gap-1.5">
                          <span className="material-symbols-outlined text-[16px]">group</span>
                          {quiz._count.attempts}{" "}
                          {quiz._count.attempts === 1 ? "attempt" : "attempts"}
                        </span>
                      </div>
                    </div>

                    {/* Action Controls */}
                    <div className="pt-3.5 border-t border-outline-variant/60 flex flex-wrap items-center justify-between gap-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleCopyLink(quiz)}
                          className="px-3.5 py-2 rounded-full bg-surface-container text-on-surface border border-on-surface hover:bg-surface-container-high font-label-sm text-label-sm flex items-center gap-1.5 cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-[16px]">
                            {copiedId === quiz.id ? "check" : "link"}
                          </span>
                          {copiedId === quiz.id ? "Copied!" : "Copy Share Link"}
                        </button>

                        <button
                          type="button"
                          onClick={() => setQrQuiz(quiz)}
                          className="px-3.5 py-2 rounded-full bg-surface-container text-on-surface border border-on-surface hover:bg-surface-container-high font-label-sm text-label-sm flex items-center gap-1.5 cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-[16px]">qr_code_2</span>
                          Share QR
                        </button>

                        <button
                          type="button"
                          disabled={downloadingQrId === quiz.id}
                          onClick={() => void handleDownloadQr(quiz)}
                          className="px-3.5 py-2 rounded-full bg-surface-container text-on-surface border border-on-surface hover:bg-surface-container-high font-label-sm text-label-sm flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                        >
                          <span className="material-symbols-outlined text-[16px]">download</span>
                          {downloadingQrId === quiz.id ? "Downloading..." : "Download QR"}
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/dashboard/quizzes/${quiz.id}/edit`}
                          className="px-3.5 py-2 rounded-full bg-surface-container text-on-surface border border-on-surface hover:bg-surface-container-high font-label-sm text-label-sm"
                        >
                          Edit
                        </Link>

                        <Link
                          href={`/dashboard/quizzes/${quiz.id}/preview`}
                          className="px-3.5 py-2 rounded-full bg-surface-container text-on-surface border border-on-surface hover:bg-surface-container-high font-label-sm text-label-sm"
                        >
                          Preview
                        </Link>

                        <Link
                          href={`/dashboard/quizzes/${quiz.id}/results`}
                          className="px-3.5 py-2 rounded-full bg-surface-container text-on-surface border border-on-surface hover:bg-surface-container-high font-label-sm text-label-sm"
                        >
                          Results
                        </Link>

                        {(quiz.status === "draft" ||
                          quiz.status === "unpublished" ||
                          quiz.hasUnpublishedChanges) && (
                          <button
                            type="button"
                            onClick={() => openAction("publish", quiz)}
                            className="px-4 py-2 rounded-full bg-primary-container text-on-surface border-2 border-on-surface shadow-[2px_2px_0px_#1c1a24] font-label-sm text-label-sm font-bold cursor-pointer"
                          >
                            {quiz.hasUnpublishedChanges ? "Republish" : "Publish"}
                          </button>
                        )}

                        {(quiz.status === "published" || quiz.status === "archived") && (
                          <button
                            type="button"
                            onClick={() => openAction("unpublish", quiz)}
                            className="px-3.5 py-2 rounded-full bg-secondary-fixed text-on-secondary-fixed border border-on-surface font-label-sm text-label-sm cursor-pointer"
                          >
                            Unpublish
                          </button>
                        )}

                        {(quiz.status === "published" || quiz.status === "unpublished") && (
                          <button
                            type="button"
                            onClick={() => openAction("archive", quiz)}
                            className="px-3.5 py-2 rounded-full bg-surface-container-highest text-on-surface border border-on-surface font-label-sm text-label-sm cursor-pointer"
                          >
                            Archive
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => openAction("delete", quiz)}
                          className="px-3.5 py-2 rounded-full bg-error-container text-on-error-container border border-on-surface font-label-sm text-label-sm cursor-pointer"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>

              {/* Pagination */}
              <div className="flex items-center justify-between bg-surface-container-lowest border-2 border-on-surface rounded-2xl px-5 py-3 shadow-[3px_3px_0px_#1c1a24]">
                <span className="font-body-sm text-body-sm text-on-surface-variant">
                  Page {meta.page} of {totalPages} ({meta.total} total)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="px-4 py-1.5 rounded-full bg-surface-container border border-on-surface font-label-sm text-label-sm disabled:opacity-50 cursor-pointer"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => p + 1)}
                    className="px-4 py-1.5 rounded-full bg-surface-container border border-on-surface font-label-sm text-label-sm disabled:opacity-50 cursor-pointer"
                  >
                    Next
                  </button>
                </div>
              </div>
            </>
          )}
        </div>

        <ConfirmDialog
          open={pendingAction !== null}
          title={pendingAction ? confirmCopy[pendingAction.type].title : ""}
          description={
            pendingAction ? confirmCopy[pendingAction.type].description : ""
          }
          confirmLabel={
            pendingAction ? confirmCopy[pendingAction.type].confirmLabel : "Confirm"
          }
          destructive={
            pendingAction ? confirmCopy[pendingAction.type].destructive : false
          }
          loading={actionLoading}
          onConfirm={executePendingAction}
          onCancel={() => setPendingAction(null)}
        />

        <QuizQrModal quiz={qrQuiz} onClose={() => setQrQuiz(null)} />
      </DoodleBackground>
    </RequireAuth>
  );
}
