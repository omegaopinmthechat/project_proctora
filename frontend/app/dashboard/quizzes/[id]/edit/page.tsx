"use client";

import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import RequireAuth from "../../../../../components/ui/RequireAuth";
import ServiceGate from "../../../../../components/ui/ServiceGate";
import DoodleBackground from "../../../../../components/ui/DoodleBackground";
import QuizBuilder from "../../../../../components/quiz/QuizBuilder";
import { ErrorState } from "../../../../../components/ui/StateViews";
import { EducatorReviewSkeleton } from "../../../../../components/ui/PageSkeletons";
import { ApiError } from "../../../../../lib/api";
import { quizCreatorApi } from "../../../../../lib/quizApi";
import type { QuizDetail } from "../../../../../lib/types";

export default function EditQuizPage() {
  const params = useParams<{ id: string }>();
  const quizId = params.id;

  const [quiz, setQuiz] = useState<QuizDetail | null>(null);
  const [state, setState] = useState<"loading" | "error" | "success">("loading");
  const [errorMsg, setErrorMsg] = useState("");

  const loadQuiz = useCallback(async () => {
    setState("loading");
    setErrorMsg("");
    try {
      const data = await quizCreatorApi.get(quizId);
      setQuiz(data);
      setState("success");
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Failed to load quiz.");
      setState("error");
    }
  }, [quizId]);

  useEffect(() => {
    void loadQuiz();
  }, [loadQuiz]);

  return (
    <ServiceGate service="my_quizzes">
      <RequireAuth>
        {state === "loading" && (
        <DoodleBackground className="pt-28 pb-16 px-4 sm:px-6 lg:px-12">
          <div className="max-w-5xl mx-auto">
            <EducatorReviewSkeleton showKpis={false} label="Loading quiz editor..." rowCount={4} />
          </div>
        </DoodleBackground>
      )}
      {state === "error" && (
        <DoodleBackground className="pt-28 pb-16 px-4">
          <div className="max-w-2xl mx-auto">
            <ErrorState message={errorMsg} onRetry={() => void loadQuiz()} />
          </div>
        </DoodleBackground>
      )}
        {state === "success" && quiz && (
          <QuizBuilder key={`${quiz.id}-${quiz.revision}`} initialQuiz={quiz} onReloadQuiz={loadQuiz} />
        )}
      </RequireAuth>
    </ServiceGate>
  );
}
