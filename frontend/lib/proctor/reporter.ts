// Reliable FIFO proctor event reporter with retry/backoff, 409 stop, and keepalive flush (§6.3).

import { ApiError, generateIdempotencyKey } from "../api";
import { quizTakerApi } from "../quizApi";
import type { ProctorEventResponseProctor, ProctorEventType } from "../types";

const BACKOFF_MS = [1000, 2000, 4000, 8000, 10000] as const;

interface QueuedEvent {
  eventId: string;
  type: ProctorEventType;
  detail?: string;
  clientOccurredAt: string;
}

export interface AttemptInactiveInfo {
  code: string;
  details?: unknown;
}

export interface ProctorReporter {
  report: (type: ProctorEventType, detail?: string) => void;
  flushKeepalive: () => void;
  stop: () => void;
}

function isTerminationOrSessionConflict(err: ApiError): boolean {
  return (
    err.status === 409 &&
    (err.code === "ATTEMPT_NOT_ACTIVE" ||
      err.code === "ATTEMPT_EXPIRED" ||
      err.code === "CONFLICT" ||
      err.code === "ATTEMPT_ON_ANOTHER_DEVICE" ||
      err.code === "ATTEMPT_TAB_REPLACED" ||
      err.code === "EXAM_TAB_REQUIRED")
  );
}

export function createProctorReporter(options: {
  attemptId: string;
  onProctorUpdate: (proctor: ProctorEventResponseProctor) => void;
  onAttemptInactive: (info?: AttemptInactiveInfo) => void;
}): ProctorReporter {
  const queue: QueuedEvent[] = [];
  let inFlight = false;
  let stopped = false;
  let retryAttempt = 0;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;

  const clearTimer = () => {
    if (retryTimer !== null) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
  };

  const stop = () => {
    stopped = true;
    queue.length = 0;
    clearTimer();
  };

  const handleResponseProctor = (proctor: ProctorEventResponseProctor | null) => {
    if (!proctor) return;
    options.onProctorUpdate(proctor);
    if (proctor.terminated) {
      stop();
    }
  };

  const scheduleRetry = () => {
    if (stopped || retryTimer !== null) return;
    const delay = BACKOFF_MS[Math.min(retryAttempt, BACKOFF_MS.length - 1)];
    retryAttempt += 1;
    retryTimer = setTimeout(() => {
      retryTimer = null;
      void drain();
    }, delay);
  };

  const drain = async (forceKeepalive = false): Promise<void> => {
    if (stopped || inFlight || queue.length === 0) return;
    clearTimer();
    inFlight = true;

    try {
      while (!stopped && queue.length > 0) {
        const head = queue[0];
        const useKeepalive =
          forceKeepalive ||
          (typeof document !== "undefined" && document.visibilityState === "hidden");

        try {
          const res = await quizTakerApi.recordEvent(options.attemptId, {
            eventId: head.eventId,
            type: head.type,
            ...(head.detail !== undefined ? { detail: head.detail } : {}),
            clientOccurredAt: head.clientOccurredAt,
            ...(useKeepalive ? { keepalive: true } : {}),
          });
          queue.shift();
          retryAttempt = 0;
          handleResponseProctor(res.proctor);
        } catch (err) {
          if (err instanceof ApiError) {
            if (isTerminationOrSessionConflict(err)) {
              stop();
              options.onAttemptInactive({ code: err.code, details: err.details });
              return;
            }
            // Retry on 429 and 5xx indefinitely while attempt is active; drop non-retryable 4xx.
            if (err.status === 429 || err.status >= 500) {
              scheduleRetry();
              return;
            }
            if (err.status === 401 || err.status === 403 || err.status === 404) {
              stop();
              return;
            }
            // Non-retryable 400/422 payload error -> drop single item and keep draining.
            queue.shift();
            retryAttempt = 0;
            continue;
          }

          // Network / transient failure -> keep head with same eventId and retry with backoff.
          scheduleRetry();
          return;
        }
      }
    } finally {
      inFlight = false;
    }
  };

  const report = (type: ProctorEventType, detail?: string) => {
    if (stopped) return;
    queue.push({
      eventId: generateIdempotencyKey(),
      type,
      ...(detail !== undefined ? { detail } : {}),
      clientOccurredAt: new Date().toISOString(),
    });
    void drain();
  };

  const flushKeepalive = () => {
    if (stopped || queue.length === 0) return;

    // On pagehide/hidden, ensure queued events are dispatched with keepalive: true via quizTakerApi.
    if (inFlight) {
      // Snapshot remaining queued items (after index 0 already in flight) so unload doesn't drop them.
      const pending = queue.splice(1);
      for (const item of pending) {
        void quizTakerApi
          .recordEvent(options.attemptId, {
            eventId: item.eventId,
            type: item.type,
            ...(item.detail !== undefined ? { detail: item.detail } : {}),
            clientOccurredAt: item.clientOccurredAt,
            keepalive: true,
          })
          .then((res) => handleResponseProctor(res.proctor))
          .catch(() => {});
      }
      return;
    }

    void drain(true);
  };

  return { report, flushKeepalive, stop };
}
