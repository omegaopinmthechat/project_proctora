"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import RequireAuth from "../../../../components/ui/RequireAuth";
import DoodleBackground from "../../../../components/ui/DoodleBackground";
import { ErrorState } from "../../../../components/ui/StateViews";
import { EducatorReviewSkeleton } from "../../../../components/ui/PageSkeletons";
import { ApiError } from "../../../../lib/api";
import { quizTakerApi } from "../../../../lib/quizApi";
import { CODE_LANGUAGE_LABELS } from "../../../../lib/coding/constants";
import { CODING_VERDICT_META } from "../../../../lib/coding/verdicts";
import type { AttemptResult } from "../../../../lib/types";

export default function AttemptResultPage() {
  const params = useParams<{ attemptId: string }>();
  const attemptId = params.attemptId;

  const [result, setResult] = useState<AttemptResult | null>(null);
  const [state, setState] = useState<"loading" | "not_submitted" | "error" | "success">(
    "loading",
  );
  const [errorMsg, setErrorMsg] = useState("");

  const loadResult = useCallback(async () => {
    setState("loading");
    setErrorMsg("");
    try {
      const data = await quizTakerApi.getResult(attemptId);
      setResult(data);
      setState("success");
    } catch (err) {
      if (err instanceof ApiError && err.code === "ATTEMPT_NOT_SUBMITTED") {
        setState("not_submitted");
      } else {
        setErrorMsg(err instanceof ApiError ? err.message : "Failed to load result.");
        setState("error");
      }
    }
  }, [attemptId]);

  useEffect(() => {
    void loadResult();
  }, [loadResult]);

  const pct =
    result && result.maxScore > 0
      ? Math.round((result.score / result.maxScore) * 100)
      : 0;

  return (
    <RequireAuth>
      <DoodleBackground className="pt-28 pb-16 px-4 sm:px-6 lg:px-12">
        <div className="max-w-4xl mx-auto flex flex-col gap-6">
          {state === "loading" && (
            <EducatorReviewSkeleton label="Loading your result..." rowCount={3} />
          )}

          {state === "not_submitted" && (
            <div className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl shadow-[5px_5px_0px_#1c1a24] p-8 text-center space-y-4">
              <h1 className="font-headline-md text-headline-md">Attempt Still In Progress</h1>
              <p className="font-body-md text-on-surface-variant">
                This attempt has not been submitted yet.
              </p>
              <Link
                href={`/attempts/${attemptId}`}
                className="inline-block px-6 py-2.5 rounded-full bg-primary-container border-2 border-on-surface font-label-md font-bold"
              >
                Resume Attempt →
              </Link>
            </div>
          )}

          {state === "error" && (
            <ErrorState message={errorMsg} onRetry={() => void loadResult()} />
          )}

          {state === "success" && result && (
            <>
              <div className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl shadow-[5px_5px_0px_#1c1a24] p-6 sm:p-8 flex flex-wrap items-center justify-between gap-6">
                <div className="space-y-1">
                  <span className="px-3 py-0.5 rounded-full bg-secondary-fixed text-on-secondary-fixed font-label-sm uppercase">
                    {result.status === "auto_submitted" ? "Auto-submitted" : "Submitted"}
                  </span>
                  <h1 className="font-headline-xl text-headline-xl text-on-surface">
                    {result.title}
                  </h1>
                  <p className="font-body-sm text-on-surface-variant">
                    Submitted on {new Date(result.submittedAt).toLocaleString()}
                  </p>
                </div>

                <div className="bg-primary-container border-2 border-on-surface rounded-2xl px-6 py-4 text-center shadow-[3px_3px_0px_#1c1a24]">
                  <p className="font-label-sm uppercase text-on-surface-variant">Your Score</p>
                  <p className="font-headline-xl text-headline-xl font-bold text-on-surface">
                    {result.score} / {result.maxScore}
                  </p>
                  <p className="font-label-md font-bold">{pct}%</p>
                </div>
              </div>

              {(result.sections?.mcq || result.sections?.coding) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {result.sections.mcq && (
                    <div className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl shadow-[3px_3px_0px_#1c1a24] p-4 flex items-center justify-between">
                      <span className="font-label-lg font-bold text-on-surface">MCQ Section</span>
                      <span className="font-headline-sm font-bold text-secondary">
                        {result.sections.mcq.score ?? 0} / {result.sections.mcq.max ?? 0}
                      </span>
                    </div>
                  )}
                  {result.sections.coding && (
                    <div className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl shadow-[3px_3px_0px_#1c1a24] p-4 flex items-center justify-between">
                      <span className="font-label-lg font-bold text-on-surface">Coding Section</span>
                      <span className="font-headline-sm font-bold text-secondary">
                        {result.sections.coding.score ?? 0} / {result.sections.coding.max ?? 0}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {(result.terminationReason === "proctor_violation_limit" ||
                result.terminationReason === "terminated_from_other_device") && (
                <div
                  role="alert"
                  className="bg-tertiary-container text-on-tertiary-container border-2 border-on-surface rounded-2xl shadow-[4px_4px_0px_#1c1a24] p-5 flex items-start gap-3"
                >
                  <span className="material-symbols-outlined text-2xl text-tertiary shrink-0">
                    gavel
                  </span>
                  <div className="space-y-1">
                    <p className="font-label-md font-bold uppercase tracking-wider">
                      {result.terminationReason === "terminated_from_other_device"
                        ? "Ended on another device"
                        : "Terminated by proctoring"}
                    </p>
                    <p className="font-body-md">
                      {result.terminationReason === "terminated_from_other_device"
                        ? "Your attempt was ended because it was continued on another device."
                        : "Your quiz was submitted automatically because you exceeded the allowed number of warnings."}
                    </p>
                  </div>
                </div>
              )}

              {result.resultDisplay === "score_only" && (
                <div className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl p-6 font-body-md text-on-surface-variant">
                  This quiz is configured as <strong>Score Only</strong>. Detailed question
                  answers are hidden by the creator.
                </div>
              )}

              {result.resultDisplay === "score_and_answers" &&
                result.questions &&
                result.questions.length > 0 && (
                <div className="space-y-4">
                  <h2 className="font-headline-md text-headline-md text-on-surface">
                    Question Breakdown
                  </h2>
                  {result.questions.map((q, idx) => (
                    <div
                      key={q.id}
                      className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl shadow-[4px_4px_0px_#1c1a24] p-5 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-label-sm uppercase text-secondary font-bold">
                          Question {idx + 1}
                        </span>
                        <span
                          className={`px-3 py-0.5 rounded-full border border-on-surface font-label-sm ${
                            q.isCorrect ? "bg-green-200" : "bg-red-200"
                          }`}
                        >
                          {q.isCorrect ? "Correct" : "Incorrect"} · {q.pointsAwarded} /{" "}
                          {q.points} pts
                        </span>
                      </div>
                      <h3 className="font-headline-sm text-headline-sm">{q.prompt}</h3>
                      <div className="space-y-2">
                        {q.options.map((opt) => {
                          const wasSelected = q.selectedOptionIds.includes(opt.id);
                          const isCorrect = q.correctOptionIds.includes(opt.id);

                          let style = "bg-surface-container border-transparent";
                          if (isCorrect) style = "bg-green-100 border-green-700";
                          else if (wasSelected) style = "bg-red-100 border-red-700";

                          return (
                            <div
                              key={opt.id}
                              className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${style}`}
                            >
                              <span>{opt.text}</span>
                              <div className="flex items-center gap-2 font-label-sm">
                                {wasSelected && <span>Your choice</span>}
                                {isCorrect && (
                                  <span className="text-green-800 font-bold">Correct answer</span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {result.resultDisplay === "score_and_answers" &&
                result.codingQuestions &&
                result.codingQuestions.length > 0 && (
                  <div className="space-y-4">
                    <h2 className="font-headline-md text-headline-md text-on-surface">
                      Coding Breakdown
                    </h2>
                    {result.codingQuestions.map((cq, idx) => (
                      <div
                        key={cq.id}
                        className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl shadow-[4px_4px_0px_#1c1a24] p-5 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-label-sm uppercase text-secondary font-bold">
                            Coding {idx + 1}
                          </span>
                          <span className="px-3 py-0.5 rounded-full border border-on-surface bg-primary-container font-label-sm font-bold text-on-surface">
                            {cq.earned} / {cq.points} pts
                          </span>
                        </div>
                        <h3 className="font-headline-sm text-headline-sm">{cq.title}</h3>

                        {!cq.bestSubmission ? (
                          <p className="font-body-sm text-on-surface-variant">
                            No submission recorded for this question.
                          </p>
                        ) : (
                          <div className="space-y-3">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="px-2.5 py-0.5 rounded-full border border-on-surface bg-surface-container font-label-sm font-bold">
                                {CODE_LANGUAGE_LABELS[cq.bestSubmission.language]}
                              </span>
                              {cq.bestSubmission.tests.map((test) => {
                                const meta = CODING_VERDICT_META[test.verdict];
                                return (
                                  <span
                                    key={test.index}
                                    className={`px-2.5 py-0.5 rounded-full border font-label-sm font-bold ${meta.className}`}
                                  >
                                    Test {test.index + 1}: {meta.label}
                                  </span>
                                );
                              })}
                            </div>
                            <pre className="rounded-xl border-2 border-on-surface bg-[#272822] text-[#F8F8F2] p-4 font-mono text-xs overflow-x-auto max-h-80 whitespace-pre">
                              {cq.bestSubmission.code}
                            </pre>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

              <div className="flex flex-wrap gap-3">
                <Link
                  href="/dashboard/attempts"
                  className="px-5 py-2.5 rounded-full bg-surface-container-lowest border-2 border-on-surface font-label-md font-bold"
                >
                  View Attempt History
                </Link>
                <Link
                  href="/quizzes"
                  className="px-5 py-2.5 rounded-full bg-primary-container border-2 border-on-surface font-label-md font-bold"
                >
                  Browse More Quizzes
                </Link>
              </div>
            </>
          )}
        </div>
      </DoodleBackground>
    </RequireAuth>
  );
}
