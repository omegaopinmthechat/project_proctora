"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SaveStatus } from "../components/quiz/QuizTakingWorkspace";

/**
 * Debounced per-question autosave state machine (<= 300ms debounce, last write wins).
 */
export function useAutosave(
  saveFn: (questionId: string, selectedOptionIds: string[]) => Promise<void>,
  debounceMs = 250,
) {
  const [statusByQuestion, setStatusByQuestion] = useState<Record<string, SaveStatus>>({});
  const timersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const latestPayloadRef = useRef<Record<string, string[]>>({});
  const seqRef = useRef<Record<string, number>>({});
  const saveFnRef = useRef(saveFn);
  saveFnRef.current = saveFn;

  useEffect(() => {
    return () => {
      Object.values(timersRef.current).forEach(clearTimeout);
    };
  }, []);

  const flushQuestion = useCallback(async (questionId: string, optionIds: string[]) => {
    const nextSeq = (seqRef.current[questionId] ?? 0) + 1;
    seqRef.current[questionId] = nextSeq;
    setStatusByQuestion((prev) => ({ ...prev, [questionId]: "saving" }));

    try {
      await saveFnRef.current(questionId, optionIds);
      if (seqRef.current[questionId] === nextSeq) {
        setStatusByQuestion((prev) => ({ ...prev, [questionId]: "saved" }));
      }
    } catch {
      if (seqRef.current[questionId] === nextSeq) {
        setStatusByQuestion((prev) => ({ ...prev, [questionId]: "failed" }));
      }
    }
  }, []);

  const scheduleSave = useCallback(
    (questionId: string, selectedOptionIds: string[]) => {
      latestPayloadRef.current[questionId] = selectedOptionIds;
      if (timersRef.current[questionId]) {
        clearTimeout(timersRef.current[questionId]);
      }
      setStatusByQuestion((prev) => ({ ...prev, [questionId]: "saving" }));
      timersRef.current[questionId] = setTimeout(() => {
        delete timersRef.current[questionId];
        void flushQuestion(questionId, latestPayloadRef.current[questionId] ?? []);
      }, debounceMs);
    },
    [debounceMs, flushQuestion],
  );

  const retrySave = useCallback(
    (questionId: string) => {
      const payload = latestPayloadRef.current[questionId] ?? [];
      void flushQuestion(questionId, payload);
    },
    [flushQuestion],
  );

  const flushAllPending = useCallback(async () => {
    const entries = Object.entries(timersRef.current);
    entries.forEach(([qId, t]) => {
      clearTimeout(t);
      delete timersRef.current[qId];
    });
    await Promise.all(
      entries.map(([qId]) =>
        flushQuestion(qId, latestPayloadRef.current[qId] ?? []),
      ),
    );
  }, [flushQuestion]);

  return { statusByQuestion, scheduleSave, retrySave, flushAllPending };
}
