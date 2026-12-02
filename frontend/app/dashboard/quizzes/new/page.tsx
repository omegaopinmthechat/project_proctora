"use client";

import RequireAuth from "../../../../components/ui/RequireAuth";
import QuizBuilder from "../../../../components/quiz/QuizBuilder";

export default function NewQuizPage() {
  return (
    <RequireAuth>
      <QuizBuilder />
    </RequireAuth>
  );
}
