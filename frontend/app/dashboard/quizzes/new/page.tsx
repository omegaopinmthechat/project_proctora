"use client";

import RequireAuth from "../../../../components/ui/RequireAuth";
import ServiceGate from "../../../../components/ui/ServiceGate";
import QuizBuilder from "../../../../components/quiz/QuizBuilder";

export default function NewQuizPage() {
  return (
    <ServiceGate service="my_quizzes">
      <RequireAuth>
        <QuizBuilder />
      </RequireAuth>
    </ServiceGate>
  );
}
