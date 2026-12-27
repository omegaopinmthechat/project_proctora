"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import RequireAuth from "../../../../../components/ui/RequireAuth";
import ServiceGate from "../../../../../components/ui/ServiceGate";
import ConfirmDialog from "../../../../../components/ui/ConfirmDialog";
import DoodleBackground from "../../../../../components/ui/DoodleBackground";
import {
  ErrorState,
  RevisionConflictBanner,
} from "../../../../../components/ui/StateViews";
import { CardsListSkeleton } from "../../../../../components/ui/PageSkeletons";
import { ApiError, generateIdempotencyKey } from "../../../../../lib/api";
import { quizCreatorApi } from "../../../../../lib/quizApi";
import type { QuizDetail } from "../../../../../lib/types";

export default function PreviewQuizPage() {
  return (
    <ServiceGate service="my_quizzes">
      <PreviewQuizContent />
    </ServiceGate>
  );
}

function PreviewQuizContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const quizId = params.id;

  const [quiz, setQuiz] = useState<QuizDetail | null>(null);
  const [state, setState] = useState<"loading" | "error" | "success">("loading");
  const [errorMsg, setErrorMsg] = useState("");
  const [publishError, setPublishError] = useState("");
  const [revisionConflict, setRevisionConflict] = useState(false);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const idempotencyKeyRef = useRef<string | null>(null);

  const loadQuiz = useCallback(async () => {
    setState("loading");
    setErrorMsg("");
    setRevisionConflict(false);
    try {
      const data = await quizCreatorApi.get(quizId);
      setQuiz(data);
      setState("success");
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Failed to load quiz preview.");
      setState("error");
    }
  }, [quizId]);

  useEffect(() => {
    void loadQuiz();
  }, [loadQuiz]);

  const handleOpenPublishDialog = () => {
    setPublishError("");
    setRevisionConflict(false);
    idempotencyKeyRef.current = generateIdempotencyKey();
    setConfirmOpen(true);
  };

  const handleConfirmPublish = async () => {
    if (!quiz) return;
    setPublishing(true);
    setPublishError("");
    setRevisionConflict(false);

    try {
      const key = idempotencyKeyRef.current ?? generateIdempotencyKey();
      idempotencyKeyRef.current = key;
      await quizCreatorApi.publish(quiz.id, quiz.revision, key);
      setConfirmOpen(false);
      router.push("/dashboard/quizzes");
    } catch (err) {
      setConfirmOpen(false);
      if (err instanceof ApiError && err.code === "REVISION_CONFLICT") {
        setRevisionConflict(true);
      } else {
        setPublishError(
          err instanceof ApiError ? err.message : "Failed to publish quiz.",
        );
      }
    } finally {
      setPublishing(false);
    }
  };

  const sortedQuestions = quiz
    ? [...quiz.questions].sort((a, b) => a.position - b.position)
    : [];
  const sortedCodingQuestions = quiz?.codingQuestions
    ? [...quiz.codingQuestions].sort((a, b) => a.position - b.position)
    : [];

  return (
    <RequireAuth>
      <DoodleBackground className="pt-28 pb-16 px-4 sm:px-6 lg:px-12">
        <div className="max-w-4xl mx-auto flex flex-col gap-6">
          {state === "loading" && (
            <CardsListSkeleton label="Loading quiz preview..." count={3} />
          )}

          {state === "error" && (
            <ErrorState message={errorMsg} onRetry={() => void loadQuiz()} />
          )}

          {state === "success" && quiz && (
            <>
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
                    Preview: {quiz.title}
                  </h1>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <Link
                    href={`/dashboard/quizzes/${quiz.id}/edit`}
                    className="px-5 py-2.5 rounded-full bg-surface-container-lowest border-2 border-on-surface shadow-[3px_3px_0px_#1c1a24] font-label-md font-bold"
                  >
                    Edit
                  </Link>
                  <button
                    type="button"
                    onClick={handleOpenPublishDialog}
                    className="px-6 py-2.5 rounded-full bg-primary-container text-on-surface border-2 border-on-surface shadow-[3px_3px_0px_#1c1a24] font-label-md font-bold cursor-pointer"
                  >
                    Create Quiz
                  </button>
                </div>
              </div>

              {revisionConflict && (
                <RevisionConflictBanner onReload={() => void loadQuiz()} />
              )}

              {publishError && (
                <div
                  role="alert"
                  className="bg-red-100 border-2 border-on-surface rounded-2xl p-4 text-on-surface font-body-md"
                >
                  {publishError}
                </div>
              )}

              {/* Settings Summary */}
              <div className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl shadow-[4px_4px_0px_#1c1a24] p-5 grid grid-cols-2 md:grid-cols-4 gap-3 font-body-sm">
                <div>
                  <strong>Status:</strong> {quiz.status}
                </div>
                <div>
                  <strong>Timing:</strong>{" "}
                  {quiz.durationSeconds !== null
                    ? `${Math.round(quiz.durationSeconds / 60)} min`
                    : "Untimed"}
                </div>
                <div>
                  <strong>MCQ Questions:</strong> {sortedQuestions.length}
                </div>
                <div>
                  <strong>Coding Questions:</strong> {sortedCodingQuestions.length}
                </div>
                <div>
                  <strong>Result Policy:</strong> {quiz.resultDisplay}
                </div>
              </div>

              {/* Questions Preview */}
              {sortedQuestions.length === 0 && sortedCodingQuestions.length === 0 ? (
                <div className="bg-primary-fixed border-2 border-on-surface rounded-2xl p-6 font-body-md">
                  This draft has 0 questions. Click <strong>Edit</strong> to add at least 1
                  question before publishing.
                </div>
              ) : (
                <div className="space-y-4">
                  {sortedQuestions.map((q, idx) => (
                    <div
                      key={q.id}
                      className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl shadow-[4px_4px_0px_#1c1a24] p-5 space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-label-sm uppercase tracking-wider text-secondary font-bold">
                          Question {idx + 1} ·{" "}
                          {q.type === "single_choice" ? "Single Choice" : "Multiple Choice"}
                        </span>
                        <span className="font-label-sm font-bold text-primary">
                          {q.points} {q.points === 1 ? "pt" : "pts"}
                        </span>
                      </div>
                      <h2 className="font-headline-sm text-headline-sm text-on-surface">
                        {q.prompt}
                      </h2>
                      <div className="space-y-2">
                        {q.options.map((opt, oIdx) => (
                          <div
                            key={opt.id}
                            className={`p-3 rounded-xl border flex items-center justify-between ${
                              opt.isCorrect
                                ? "bg-green-100 border-on-surface font-semibold"
                                : "bg-surface-container border-transparent"
                            }`}
                          >
                            <span>
                              {String.fromCharCode(65 + oIdx)}. {opt.text}
                            </span>
                            {opt.isCorrect && (
                              <span className="font-label-sm text-green-800 uppercase">
                                Correct
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}

                  {sortedCodingQuestions.map((cq, idx) => {
                    const totalPts = cq.tests.reduce((acc, t) => acc + t.weight, 0);
                    return (
                      <div
                        key={cq.id}
                        className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl shadow-[4px_4px_0px_#1c1a24] p-5 space-y-2"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-label-sm uppercase tracking-wider text-secondary font-bold">
                            Coding Question {idx + 1} · {cq.tests.length} tests ({cq.timeLimitMs} ms · {cq.memoryLimitMb} MB)
                          </span>
                          <span className="font-label-sm font-bold text-primary">
                            {totalPts} {totalPts === 1 ? "pt" : "pts"}
                          </span>
                        </div>
                        <h2 className="font-headline-sm text-headline-sm text-on-surface">
                          {cq.title}
                        </h2>
                        <p className="font-body-sm text-on-surface-variant whitespace-pre-wrap">
                          {cq.statement}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>

        <ConfirmDialog
          open={confirmOpen}
          title="Confirm & Publish Quiz"
          description="Publishing creates a new immutable QuizVersion snapshot and makes this quiz live for eligible takers."
          confirmLabel="Confirm & Publish"
          loading={publishing}
          onConfirm={() => void handleConfirmPublish()}
          onCancel={() => setConfirmOpen(false)}
        />
      </DoodleBackground>
    </RequireAuth>
  );
}
