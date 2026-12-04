"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SaveStatus } from "../components/quiz/QuizTakingWorkspace";

/**
 * Debounced per-question autosave state machine. Writes for each question are
 * serialized so a slow older request cannot overwrite a newer selection.
 */
export function useAutosave(
  saveFn: (questionId: string, selectedOptionIds: string[]) => Promise<void>,
  debounceMs = 250,
) {
  const [statusByQuestion, setStatusByQuestion] = useState<Record<string, SaveStatus>>({});
  const timersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const latestPayloadRef = useRef<Record<string, string[]>>({});
  const versionRef = useRef<Record<string, number>>({});
  const savedVersionRef = useRef<Record<string, number>>({});
  const inFlightRef = useRef<Record<string, Promise<boolean>>>({});
  const saveFnRef = useRef(saveFn);
  saveFnRef.current = saveFn;

  useEffect(() => {
    return () => {
      Object.values(timersRef.current).forEach(clearTimeout);
    };
  }, []);

  const flushQuestion = useCallback(async (questionId: string): Promise<boolean> => {
    const timer = timersRef.current[questionId];
    if (timer) {
      clearTimeout(timer);
      delete timersRef.current[questionId];
    }

    const existingSave = inFlightRef.current[questionId];
    if (existingSave) return existingSave;

    const saveLatest = async (): Promise<boolean> => {
      while (
        (savedVersionRef.current[questionId] ?? 0) <
        (versionRef.current[questionId] ?? 0)
      ) {
        const version = versionRef.current[questionId];
        const payload = [...(latestPayloadRef.current[questionId] ?? [])];
        setStatusByQuestion((prev) => ({ ...prev, [questionId]: "saving" }));

        try {
          await saveFnRef.current(questionId, payload);
          savedVersionRef.current[questionId] = version;
        } catch {
          setStatusByQuestion((prev) => ({ ...prev, [questionId]: "failed" }));
          return false;
        }
      }

      setStatusByQuestion((prev) => ({ ...prev, [questionId]: "saved" }));
      return true;
    };

    const pending = saveLatest();
    inFlightRef.current[questionId] = pending;
    try {
      return await pending;
    } finally {
      if (inFlightRef.current[questionId] === pending) {
        delete inFlightRef.current[questionId];
      }
    }
  }, []);

  const scheduleSave = useCallback(
    (questionId: string, selectedOptionIds: string[]) => {
      latestPayloadRef.current[questionId] = [...selectedOptionIds];
      versionRef.current[questionId] = (versionRef.current[questionId] ?? 0) + 1;
      if (timersRef.current[questionId]) {
        clearTimeout(timersRef.current[questionId]);
      }
      setStatusByQuestion((prev) => ({ ...prev, [questionId]: "saving" }));
      timersRef.current[questionId] = setTimeout(() => {
        delete timersRef.current[questionId];
        void flushQuestion(questionId);
      }, debounceMs);
    },
    [debounceMs, flushQuestion],
  );

  const retrySave = useCallback(
    (questionId: string) => {
      void flushQuestion(questionId);
    },
    [flushQuestion],
  );

  const flushAllPending = useCallback(async () => {
    const questionIds = new Set([
      ...Object.keys(timersRef.current),
      ...Object.keys(versionRef.current).filter(
        (questionId) =>
          (savedVersionRef.current[questionId] ?? 0) < versionRef.current[questionId],
      ),
      ...Object.keys(inFlightRef.current),
    ]);
    const results = await Promise.all(
      [...questionIds].map((questionId) => flushQuestion(questionId)),
    );
    return results.every(Boolean);
  }, [flushQuestion]);

  return { statusByQuestion, scheduleSave, retrySave, flushQuestion, flushAllPending };
}
