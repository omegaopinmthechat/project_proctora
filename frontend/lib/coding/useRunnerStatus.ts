"use client";

import { useCallback, useEffect, useState } from "react";
import { codingApi } from "@/lib/quizApi";
import {
  RUNNER_KEEPWARM_MS,
  RUNNER_POLL_JITTER_MS,
  RUNNER_POLL_MS,
  RUNNER_WAIT_MAX_MS,
} from "./constants";

export type RunnerGateStatus = "idle" | "starting" | "ready" | "timeout";

export interface UseRunnerStatusOptions {
  enabled: boolean;
  keepWarm?: boolean;
  maxWaitMs?: number;
}

export interface UseRunnerStatusResult {
  status: RunnerGateStatus;
  lastCheckedAt: string | null;
  serverNow: string | null;
  retry: () => void;
  notifyUnavailable: () => void;
}

function getPollDelayMs(): number {
  const delta = (Math.random() * 2 - 1) * RUNNER_POLL_JITTER_MS;
  return Math.max(1_000, Math.round(RUNNER_POLL_MS + delta));
}

export function useRunnerStatus({
  enabled,
  keepWarm = false,
  maxWaitMs = RUNNER_WAIT_MAX_MS,
}: UseRunnerStatusOptions): UseRunnerStatusResult {
  const [pollStatus, setPollStatus] = useState<"starting" | "ready" | "timeout">("starting");
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);
  const [serverNow, setServerNow] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);

  const retry = useCallback(() => {
    setPollStatus("starting");
    setRetryNonce((n) => n + 1);
  }, []);

  const notifyUnavailable = useCallback(() => {
    setPollStatus("starting");
    setRetryNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!enabled) {
      return;
    }

    let cancelled = false;
    const startedAt = Date.now();
    let timer: ReturnType<typeof setTimeout> | null = null;

    const runCheck = async () => {
      if (cancelled) return;
      try {
        const res = await codingApi.getRunnerStatus();
        if (cancelled) return;
        setLastCheckedAt(res.checkedAt);
        setServerNow(res.serverNow);
        if (res.state === "ready") {
          setPollStatus("ready");
          return;
        }
      } catch {
        if (cancelled) return;
      }

      if (Date.now() - startedAt >= maxWaitMs) {
        setPollStatus("timeout");
        return;
      }

      setPollStatus("starting");
      timer = setTimeout(() => {
        void runCheck();
      }, getPollDelayMs());
    };

    timer = setTimeout(() => {
      void runCheck();
    }, 0);

    return () => {
      cancelled = true;
      if (timer !== null) {
        clearTimeout(timer);
      }
    };
  }, [enabled, maxWaitMs, retryNonce]);

  useEffect(() => {
    if (!enabled || !keepWarm || pollStatus !== "ready") {
      return;
    }

    let cancelled = false;
    const interval = setInterval(async () => {
      try {
        const res = await codingApi.getRunnerStatus();
        if (cancelled) return;
        setLastCheckedAt(res.checkedAt);
        setServerNow(res.serverNow);
        if (res.state !== "ready") {
          setPollStatus("starting");
          setRetryNonce((n) => n + 1);
        }
      } catch {
        // Transient keep-warm error; Run/Submit or next ping will re-check.
      }
    }, RUNNER_KEEPWARM_MS);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [enabled, keepWarm, pollStatus]);

  return {
    status: enabled ? pollStatus : "idle",
    lastCheckedAt,
    serverNow,
    retry,
    notifyUnavailable,
  };
}
