"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import RequireAuth from "../../../components/ui/RequireAuth";
import DoodleBackground from "../../../components/ui/DoodleBackground";
import { ErrorState, LoadingState } from "../../../components/ui/StateViews";
import RulesScreen from "../../../components/proctor/RulesScreen";
import { ApiError } from "../../../lib/api";
import { quizTakerApi } from "../../../lib/quizApi";
import {
  exitAppFullscreen,
  isFullscreenSupported,
  markProctorStartHandoff,
  requestAppFullscreen,
} from "../../../lib/proctor/fullscreen";
import type { TakerQuizInfo } from "../../../lib/types";

const BLOCKED_LABELS: Record<string, string> = {
  QUIZ_NOT_OPEN: "This quiz has not opened yet.",
  QUIZ_CLOSED: "The availability window for this quiz has closed.",
  MAX_ATTEMPTS_REACHED: "You have reached the maximum number of attempts for this quiz.",
};

export default function QuizEntryPage() {
  const params = useParams<{ slug: string }>();
  const router = useRouter();
  const slug = params.slug;

  const [info, setInfo] = useState<TakerQuizInfo | null>(null);
  const [state, setState] = useState<"loading" | "error" | "forbidden" | "success">("loading");
  const [errorMsg, setErrorMsg] = useState("");
  const [starting, setStarting] = useState(false);

  const loadInfo = useCallback(async () => {
    setState("loading");
    setErrorMsg("");
    try {
      const data = await quizTakerApi.getBySlug(slug);
      setInfo(data);
      setState("success");
    } catch (err) {
      if (err instanceof ApiError && err.code === "NOT_ELIGIBLE") {
        setState("forbidden");
      } else {
        setErrorMsg(err instanceof ApiError ? err.message : "Failed to load quiz.");
        setState("error");
      }
    }
  }, [slug]);

  useEffect(() => {
    void loadInfo();
  }, [loadInfo]);

  const handleStartOrResume = async () => {
    if (!info) return;
    setErrorMsg("");

    if (!info.proctored) {
      setStarting(true);
      try {
        const attempt = await quizTakerApi.startAttempt(info.id);
        router.push(`/attempts/${attempt.attemptId}`);
      } catch (err) {
        setErrorMsg(err instanceof ApiError ? err.message : "Could not start attempt.");
        setStarting(false);
      }
      return;
    }

    // Proctored flow (§6.1): requestFullscreen synchronously FIRST before any network call on supported devices.
    const fullscreenSupported = isFullscreenSupported();
    setStarting(true);
    if (fullscreenSupported) {
      const entered = await requestAppFullscreen();
      if (!entered) {
        setErrorMsg("Couldn't enter fullscreen. Tap to try again.");
        setStarting(false);
        return;
      }
    }

    try {
      const attempt = await quizTakerApi.startAttempt(info.id, {
        fullscreenSupported,
        proctoringAcknowledged: true,
      });
      markProctorStartHandoff(attempt.attemptId, {
        isCreatedMonitorOnly: !fullscreenSupported && !attempt.resumed,
      });
      router.push(`/attempts/${attempt.attemptId}`);
    } catch (err) {
      if (fullscreenSupported) {
        await exitAppFullscreen();
      }
      setErrorMsg(err instanceof ApiError ? err.message : "Could not start attempt.");
      setStarting(false);
    }
  };

  const attemptsLeft =
    info && info.maxAttempts !== null
      ? Math.max(0, info.maxAttempts - info.attemptsUsed)
      : null;

  return (
    <RequireAuth>
      <DoodleBackground className="pt-28 pb-16 px-4 sm:px-6">
        <div className={info?.proctored ? "max-w-[1040px] mx-auto" : "max-w-2xl mx-auto"}>
          {state === "loading" && <LoadingState label="Checking quiz access..." />}

          {state === "forbidden" && (
            <div className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl shadow-[5px_5px_0px_#1c1a24] p-8 text-center space-y-4">
              <span className="material-symbols-outlined text-4xl text-tertiary">lock</span>
              <h1 className="font-headline-md text-headline-md text-on-surface">
                Not Eligible
              </h1>
              <p className="font-body-md text-on-surface-variant">
                Your email address is not on the allow-list for this quiz.
              </p>
              <Link
                href="/quizzes"
                className="inline-block px-5 py-2.5 rounded-full bg-primary-container border-2 border-on-surface font-label-md font-bold"
              >
                Browse Public Quizzes
              </Link>
            </div>
          )}

          {state === "error" && (
            <ErrorState message={errorMsg} onRetry={() => void loadInfo()} />
          )}

          {state === "success" && info && info.proctored && (
            <RulesScreen
              info={info}
              blockedMessage={
                !info.canStart
                  ? BLOCKED_LABELS[info.blockedReason ?? ""] ??
                    "This quiz cannot be started right now."
                  : null
              }
              errorMsg={errorMsg}
              starting={starting}
              onStart={() => void handleStartOrResume()}
            />
          )}

          {state === "success" && info && !info.proctored && (
            <div className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl shadow-[5px_5px_0px_#1c1a24] p-8 space-y-6">
              <div className="flex flex-wrap items-center gap-2">
                {info.topic && (
                  <span className="px-3 py-0.5 rounded-full bg-secondary-fixed text-on-secondary-fixed font-label-sm">
                    {info.topic}
                  </span>
                )}
                {info.difficulty && (
                  <span className="px-3 py-0.5 rounded-full bg-surface-container font-label-sm capitalize">
                    {info.difficulty}
                  </span>
                )}
              </div>

              <div>
                <h1 className="font-headline-xl text-headline-xl text-on-surface">
                  {info.title}
                </h1>
                {info.description && (
                  <p className="font-body-lg text-on-surface-variant mt-2">
                    {info.description}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-surface-container p-4 rounded-xl border border-on-surface/30">
                <div>
                  <p className="font-label-sm text-on-surface-variant uppercase">Timing</p>
                  <p className="font-label-lg font-bold">
                    {info.timed && info.durationSeconds
                      ? `${Math.round(info.durationSeconds / 60)} min`
                      : "Untimed"}
                  </p>
                </div>
                <div>
                  <p className="font-label-sm text-on-surface-variant uppercase">Questions</p>
                  <p className="font-label-lg font-bold">{info.questionCount}</p>
                </div>
                <div>
                  <p className="font-label-sm text-on-surface-variant uppercase">
                    Attempts Used
                  </p>
                  <p className="font-label-lg font-bold">{info.attemptsUsed}</p>
                </div>
                <div>
                  <p className="font-label-sm text-on-surface-variant uppercase">
                    Attempts Left
                  </p>
                  <p className="font-label-lg font-bold">
                    {attemptsLeft === null ? "Unlimited" : attemptsLeft}
                  </p>
                </div>
              </div>

              {(info.opensAt || info.closesAt) && (
                <div className="font-body-sm text-on-surface-variant space-y-1">
                  {info.opensAt && (
                    <p>Opens: {new Date(info.opensAt).toLocaleString()}</p>
                  )}
                  {info.closesAt && (
                    <p>Closes: {new Date(info.closesAt).toLocaleString()}</p>
                  )}
                </div>
              )}

              {!info.canStart && (
                <div
                  role="alert"
                  className="bg-error-container border-2 border-on-surface rounded-xl p-4 font-label-md text-on-error-container"
                >
                  {BLOCKED_LABELS[info.blockedReason ?? ""] ??
                    "This quiz cannot be started right now."}
                </div>
              )}

              {errorMsg && (
                <div className="bg-red-100 border-2 border-on-surface rounded-xl p-3 font-body-sm">
                  {errorMsg}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <Link
                  href="/quizzes"
                  className="px-5 py-2.5 rounded-full bg-surface-container border-2 border-on-surface font-label-md"
                >
                  ← Back to Quizzes
                </Link>

                <button
                  type="button"
                  disabled={!info.canStart || starting}
                  onClick={() => void handleStartOrResume()}
                  className="px-7 py-3 rounded-full bg-primary-container text-on-surface border-2 border-on-surface shadow-[3px_3px_0px_#1c1a24] font-label-lg font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {starting
                    ? "Starting..."
                    : info.hasActiveAttempt
                    ? "Resume Attempt →"
                    : "Start Quiz →"}
                </button>
              </div>
            </div>
          )}
        </div>
      </DoodleBackground>
    </RequireAuth>
  );
}
