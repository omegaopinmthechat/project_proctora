"use client";

import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import RequireAuth from "../../../components/ui/RequireAuth";
import DoodleBackground from "../../../components/ui/DoodleBackground";
import QuizTakingWorkspace from "../../../components/quiz/QuizTakingWorkspace";
import { ErrorState, LoadingState } from "../../../components/ui/StateViews";
import { ApiError } from "../../../lib/api";
import { authApi, quizTakerApi } from "../../../lib/quizApi";
import { useAutosave } from "../../../lib/useAutosave";
import { useServerTimer } from "../../../lib/useServerTimer";
import type { ProctorEventType, TakerAttempt } from "../../../lib/types";

function isTakerAttempt(data: unknown): data is TakerAttempt {
  return Boolean(data && typeof data === "object" && (data as TakerAttempt).status === "in_progress");
}

export default function TakeAttemptPage() {
  const params = useParams<{ attemptId: string }>();
  const router = useRouter();
  const attemptId = params.attemptId;

  const [attempt, setAttempt] = useState<TakerAttempt | null>(null);
  const [candidateHandle, setCandidateHandle] = useState("Candidate");
  const [state, setState] = useState<"loading" | "error" | "ready">("loading");
  const [errorMsg, setErrorMsg] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const loadAttempt = useCallback(async () => {
    setState("loading");
    setErrorMsg("");
    try {
      const data = await quizTakerApi.getAttempt(attemptId);
      if (!isTakerAttempt(data)) {
        // Already submitted or auto_submitted -> redirect to result
        router.replace(`/attempts/${attemptId}/result`);
        return;
      }
      setAttempt(data);
      setState("ready");
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Failed to load attempt.");
      setState("error");
    }
  }, [attemptId, router]);

  useEffect(() => {
    void loadAttempt();
    authApi
      .me(true)
      .then((res) => {
        if (res?.user?.username) {
          setCandidateHandle(`@${res.user.username.split(" ")[0].toLowerCase()}`);
        }
      })
      .catch(() => {});
  }, [loadAttempt]);

  // At timer 0, ask the server (never auto-submit from client alone §8.6)
  const handleTimerExpire = useCallback(async () => {
    try {
      const data = await quizTakerApi.getAttempt(attemptId);
      if (!isTakerAttempt(data)) {
        router.replace(`/attempts/${attemptId}/result`);
      } else {
        setAttempt(data);
      }
    } catch {
      // ignore transient poll failure
    }
  }, [attemptId, router]);

  const { remainingSeconds } = useServerTimer(
    attempt?.expiresAt ?? null,
    attempt?.serverNow ?? null,
    () => {
      void handleTimerExpire();
    },
  );

  // Debounced autosave (<= 300ms)
  const { statusByQuestion, scheduleSave, retrySave, flushAllPending } = useAutosave(
    async (questionId, selectedOptionIds) => {
      try {
        await quizTakerApi.autosaveAnswer(attemptId, questionId, selectedOptionIds);
      } catch (err) {
        if (
          err instanceof ApiError &&
          (err.code === "ATTEMPT_EXPIRED" || err.code === "ATTEMPT_NOT_ACTIVE")
        ) {
          router.replace(`/attempts/${attemptId}/result`);
          return;
        }
        throw err;
      }
    },
    250,
  );

  // Silent fire-and-forget proctor event listeners ONLY on the taking page (§8.6)
  useEffect(() => {
    if (state !== "ready") return;

    const sendEvent = (type: ProctorEventType) => {
      void quizTakerApi
        .recordEvent(attemptId, type, new Date().toISOString())
        .catch(() => {});
    };

    const onVisibility = () => {
      sendEvent(document.hidden ? "tab_hidden" : "tab_visible");
    };
    const onBlur = () => sendEvent("window_blur");
    const onFocus = () => sendEvent("window_focus");
    const onPaste = () => sendEvent("paste");
    const onCopy = () => sendEvent("copy");

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);
    document.addEventListener("paste", onPaste);
    document.addEventListener("copy", onCopy);

    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("paste", onPaste);
      document.removeEventListener("copy", onCopy);
    };
  }, [attemptId, state]);

  const handleSelectOptions = (questionId: string, selectedOptionIds: string[]) => {
    setAttempt((prev) =>
      prev
        ? {
            ...prev,
            answers: { ...prev.answers, [questionId]: selectedOptionIds },
          }
        : prev,
    );
    scheduleSave(questionId, selectedOptionIds);
  };

  const handleSubmitExam = async () => {
    setSubmitting(true);
    try {
      await flushAllPending();
      await quizTakerApi.submitAttempt(attemptId);
      router.replace(`/attempts/${attemptId}/result`);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Failed to submit attempt.");
      setSubmitting(false);
    }
  };

  return (
    <RequireAuth>
      {state === "loading" && (
        <DoodleBackground className="pt-28 pb-16 px-4">
          <LoadingState label="Preparing your exam workspace..." />
        </DoodleBackground>
      )}
      {state === "error" && (
        <DoodleBackground className="pt-28 pb-16 px-4">
          <div className="max-w-xl mx-auto">
            <ErrorState message={errorMsg} onRetry={() => void loadAttempt()} />
          </div>
        </DoodleBackground>
      )}
      {state === "ready" && attempt && (
        <QuizTakingWorkspace
          attempt={attempt}
          candidateHandle={candidateHandle}
          saveStatusByQuestion={statusByQuestion}
          remainingSeconds={remainingSeconds}
          submitting={submitting}
          onSelectOptions={handleSelectOptions}
          onRetrySave={retrySave}
          onSubmitExam={() => void handleSubmitExam()}
        />
      )}
    </RequireAuth>
  );
}
