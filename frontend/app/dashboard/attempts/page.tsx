"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import RequireAuth from "../../../components/ui/RequireAuth";
import ServiceGate from "../../../components/ui/ServiceGate";
import DoodleBackground from "../../../components/ui/DoodleBackground";
import { EmptyState, ErrorState } from "../../../components/ui/StateViews";
import { CardsListSkeleton } from "../../../components/ui/PageSkeletons";
import { ApiError } from "../../../lib/api";
import { quizTakerApi } from "../../../lib/quizApi";
import type { AttemptHistoryItem, PageMeta } from "../../../lib/types";

export default function AttemptHistoryPage() {
  return (
    <ServiceGate service="my_attempts">
      <AttemptHistoryPageContent />
    </ServiceGate>
  );
}

function AttemptHistoryPageContent() {
  const [attempts, setAttempts] = useState<AttemptHistoryItem[]>([]);
  const [meta, setMeta] = useState<PageMeta>({ page: 1, pageSize: 20, total: 0 });
  const [page, setPage] = useState(1);
  const [state, setState] = useState<"loading" | "error" | "success">("loading");
  const [errorMsg, setErrorMsg] = useState("");

  const loadHistory = useCallback(async () => {
    setState("loading");
    setErrorMsg("");
    try {
      const res = await quizTakerApi.listHistory(page, 20);
      setAttempts(res.data);
      setMeta(res.meta);
      setState("success");
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError ? err.message : "Failed to load attempt history.",
      );
      setState("error");
    }
  }, [page]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const totalPages = Math.max(1, Math.ceil(meta.total / meta.pageSize));

  return (
    <RequireAuth>
      <DoodleBackground className="pt-28 pb-16 px-4 sm:px-6 lg:px-12">
        <div className="max-w-5xl mx-auto flex flex-col gap-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="font-headline-xl text-headline-xl text-on-surface">
                My Attempts
              </h1>
              <p className="font-body-md text-on-surface-variant mt-1">
                Resume active attempts or review completed results.
              </p>
            </div>
            <Link
              href="/quizzes"
              className="px-5 py-2.5 rounded-full bg-primary-container border-2 border-on-surface shadow-[3px_3px_0px_#1c1a24] font-label-md font-bold"
            >
              Browse Quizzes
            </Link>
          </div>

          {state === "loading" && (
            <CardsListSkeleton label="Loading your attempts..." count={4} />
          )}
          {state === "error" && (
            <ErrorState message={errorMsg} onRetry={() => void loadHistory()} />
          )}

          {state === "success" && attempts.length === 0 && (
            <EmptyState
              icon="history"
              title="No attempts yet"
              description="Once you start or complete a quiz, it will appear here."
              action={
                <Link
                  href="/quizzes"
                  className="inline-block px-5 py-2.5 rounded-full bg-primary-container border-2 border-on-surface font-label-md font-bold"
                >
                  Browse Public Quizzes
                </Link>
              }
            />
          )}

          {state === "success" && attempts.length > 0 && (
            <>
              <div className="space-y-3">
                {attempts.map((a) => (
                  <div
                    key={a.attemptId}
                    className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl shadow-[4px_4px_0px_#1c1a24] p-5 flex flex-wrap items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-2.5 py-0.5 rounded-full border border-on-surface font-label-sm uppercase ${
                            a.status === "in_progress"
                              ? "bg-primary-container"
                              : "bg-green-200"
                          }`}
                        >
                          {a.status.replace("_", " ")}
                        </span>
                        <span className="font-label-sm text-on-surface-variant">
                          Attempt #{a.attemptNumber}
                        </span>
                        {a.terminationReason === "proctor_violation_limit" && (
                          <span className="px-2.5 py-0.5 rounded-full border border-on-surface bg-tertiary-container text-on-tertiary-container font-label-sm font-bold">
                            Terminated by proctoring
                          </span>
                        )}
                      </div>
                      <h2 className="font-headline-sm text-headline-sm">{a.quizTitle}</h2>
                      <p className="font-body-sm text-on-surface-variant">
                        Started {new Date(a.startedAt).toLocaleString()}
                        {a.submittedAt
                          ? ` · Submitted ${new Date(a.submittedAt).toLocaleString()}`
                          : ""}
                      </p>
                    </div>

                    <div className="flex items-center gap-4">
                      {a.status !== "in_progress" && a.score !== undefined && a.maxScore !== undefined && (
                        <div className="text-right">
                          <p className="font-label-sm text-on-surface-variant uppercase">
                            Score
                          </p>
                          <p className="font-headline-sm font-bold">
                            {a.score} / {a.maxScore}
                          </p>
                        </div>
                      )}

                      {a.status === "in_progress" ? (
                        <Link
                          href={`/attempts/${a.attemptId}`}
                          className="px-5 py-2 rounded-full bg-primary-container border-2 border-on-surface shadow-[2px_2px_0px_#1c1a24] font-label-md font-bold"
                        >
                          Resume →
                        </Link>
                      ) : (
                        <Link
                          href={`/attempts/${a.attemptId}/result`}
                          className="px-5 py-2 rounded-full bg-secondary-container text-white border-2 border-on-surface shadow-[2px_2px_0px_#1c1a24] font-label-md font-bold"
                        >
                          View Result
                        </Link>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between bg-surface-container-lowest border-2 border-on-surface rounded-2xl px-5 py-3 shadow-[3px_3px_0px_#1c1a24]">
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
        </div>
      </DoodleBackground>
    </RequireAuth>
  );
}
