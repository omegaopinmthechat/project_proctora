"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import RequireAuth from "../../components/ui/RequireAuth";
import ServiceGate from "../../components/ui/ServiceGate";
import DoodleBackground from "../../components/ui/DoodleBackground";
import { EmptyState, ErrorState } from "../../components/ui/StateViews";
import {
  CardsListSkeleton,
  EducatorReviewSkeleton,
} from "../../components/ui/PageSkeletons";
import { ApiError } from "../../lib/api";
import { quizTakerApi } from "../../lib/quizApi";
import { summarizeQuestionCounts } from "../../lib/coding/questionCount";
import type { PageMeta, TakerQuizSummary } from "../../lib/types";

function PublicQuizzesContent() {
  const searchParams = useSearchParams();
  const initialQuery = searchParams.get("q") ?? "";

  const [quizzes, setQuizzes] = useState<TakerQuizSummary[]>([]);
  const [meta, setMeta] = useState<PageMeta>({ page: 1, pageSize: 20, total: 0 });
  const [page, setPage] = useState(1);
  const [searchTerm, setSearchTerm] = useState(initialQuery);
  const [state, setState] = useState<"loading" | "error" | "success">("loading");
  const [errorMsg, setErrorMsg] = useState("");

  const loadQuizzes = useCallback(async () => {
    setState("loading");
    setErrorMsg("");
    try {
      const res = await quizTakerApi.listPublic(page, 20);
      setQuizzes(res.data);
      setMeta(res.meta);
      setState("success");
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Failed to load quizzes.");
      setState("error");
    }
  }, [page]);

  useEffect(() => {
    void loadQuizzes();
  }, [loadQuizzes]);

  const filtered = quizzes.filter((q) => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return true;
    return (
      q.title.toLowerCase().includes(term) ||
      (q.topic ?? "").toLowerCase().includes(term) ||
      (q.description ?? "").toLowerCase().includes(term)
    );
  });

  const totalPages = Math.max(1, Math.ceil(meta.total / meta.pageSize));

  return (
    <DoodleBackground className="pt-28 pb-16 px-4 sm:px-6 lg:px-12">
      <div className="max-w-5xl mx-auto flex flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-headline-xl text-headline-xl text-on-surface">
              Public Quizzes
            </h1>
            <p className="font-body-md text-body-md text-on-surface-variant mt-1">
              Assessments open and eligible for your account.
            </p>
          </div>
          <Link
            href="/dashboard/attempts"
            className="px-5 py-2.5 rounded-full bg-surface-container-lowest border-2 border-on-surface shadow-[3px_3px_0px_#1c1a24] font-label-md font-bold"
          >
            My Attempts
          </Link>
        </div>

        <div className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl p-3 shadow-[3px_3px_0px_#1c1a24] flex items-center gap-2">
          <span className="material-symbols-outlined text-on-surface-variant ml-2">
            search
          </span>
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Filter visible quizzes by title or topic..."
            className="w-full bg-transparent px-2 py-1 focus:outline-none font-body-md"
          />
        </div>

        {state === "loading" && (
          <CardsListSkeleton label="Loading available quizzes..." count={4} />
        )}

        {state === "error" && (
          <ErrorState message={errorMsg} onRetry={() => void loadQuizzes()} />
        )}

        {state === "success" && filtered.length === 0 && (
          <EmptyState
            icon="explore"
            title="No public quizzes found"
            description={
              searchTerm
                ? "No quizzes on this page match your filter."
                : "There are currently no publicly listed quizzes you are eligible for."
            }
          />
        )}

        {state === "success" && filtered.length > 0 && (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filtered.map((q) => (
                <article
                  key={q.id}
                  className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl shadow-[4px_4px_0px_#1c1a24] p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {q.topic && (
                        <span className="px-2.5 py-0.5 rounded-full bg-secondary-fixed text-on-secondary-fixed font-label-sm">
                          {q.topic}
                        </span>
                      )}
                      {q.difficulty && (
                        <span className="px-2.5 py-0.5 rounded-full bg-surface-container text-on-surface-variant font-label-sm capitalize">
                          {q.difficulty}
                        </span>
                      )}
                      <span className="px-2.5 py-0.5 rounded-full bg-primary-container text-on-surface font-label-sm">
                        {q.timed && q.durationSeconds
                          ? `${Math.round(q.durationSeconds / 60)} min`
                          : "Untimed"}
                      </span>
                    </div>

                    <h2 className="font-headline-sm text-headline-sm text-on-surface">
                      {q.title}
                    </h2>
                    {q.description && (
                      <p className="font-body-sm text-on-surface-variant line-clamp-2">
                        {q.description}
                      </p>
                    )}
                    <p className="font-body-sm text-on-surface-variant">
                      {(() => {
                        const qc = summarizeQuestionCounts(
                          q.questionCount,
                          q.codingQuestionCount ?? 0,
                        );
                        return (
                          <>
                            {qc.total} {qc.total === 1 ? "question" : "questions"}
                            {qc.breakdown ? ` (${qc.breakdown})` : ""}
                          </>
                        );
                      })()}
                      {q.maxAttempts ? ` · Max ${q.maxAttempts} attempts` : " · Unlimited attempts"}
                    </p>
                  </div>

                  <Link
                    href={`/q/${q.shareSlug}`}
                    className="w-full text-center px-5 py-2.5 rounded-full bg-primary-container text-on-surface border-2 border-on-surface shadow-[2px_2px_0px_#1c1a24] font-label-md font-bold"
                  >
                    Open Quiz →
                  </Link>
                </article>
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
  );
}

export default function PublicQuizzesPage() {
  return (
    <ServiceGate service="browse_quizzes">
      <RequireAuth>
        <Suspense
          fallback={
            <DoodleBackground className="pt-28 pb-16 px-4 sm:px-6 lg:px-12">
              <div className="max-w-5xl mx-auto">
                <EducatorReviewSkeleton showKpis={false} rowCount={4} />
              </div>
            </DoodleBackground>
          }
        >
          <PublicQuizzesContent />
        </Suspense>
      </RequireAuth>
    </ServiceGate>
  );
}
