"use client";

import { useParams } from "next/navigation";
import RequireAuth from "../../../components/ui/RequireAuth";
import AttemptTakingClient from "../../../components/quiz/AttemptTakingClient";

export default function TakeAttemptPage() {
  const params = useParams<{ attemptId: string }>();
  const attemptId = params.attemptId;

  return (
    <RequireAuth>
      <AttemptTakingClient attemptId={attemptId} />
    </RequireAuth>
  );
}
