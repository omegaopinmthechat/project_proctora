"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Pure helper to compute clock offset `serverNow - clientNow` (ms).
 */
export function computeServerOffsetMs(serverNowIso: string, clientNowMs = Date.now()): number {
  const serverMs = new Date(serverNowIso).getTime();
  if (!Number.isFinite(serverMs)) return 0;
  return serverMs - clientNowMs;
}

/**
 * Pure helper to compute remaining whole seconds using server clock offset (§8.2).
 */
export function computeRemainingSeconds(
  expiresAtIso: string | null,
  offsetMs: number,
  clientNowMs = Date.now(),
): number | null {
  if (!expiresAtIso) return null;
  const expiresMs = new Date(expiresAtIso).getTime();
  if (!Number.isFinite(expiresMs)) return null;
  const serverNow = clientNowMs + offsetMs;
  return Math.max(0, Math.ceil((expiresMs - serverNow) / 1000));
}

/**
 * Countdown hook anchored to server time via `offset = serverNow - Date.now()`.
 * Fires `onExpire` once when remaining time hits 0 so the caller can query
 * `GET /api/attempts/:attemptId` and let the server decide (§8.6).
 */
export function useServerTimer(
  expiresAtIso: string | null,
  serverNowIso: string | null,
  onExpire?: () => void,
) {
  const offsetRef = useRef(0);
  const expiredCalledRef = useRef(false);
  const onExpireRef = useRef(onExpire);
  onExpireRef.current = onExpire;

  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(() => {
    if (!expiresAtIso || !serverNowIso) return null;
    const offset = computeServerOffsetMs(serverNowIso);
    return computeRemainingSeconds(expiresAtIso, offset);
  });

  useEffect(() => {
    if (!expiresAtIso || !serverNowIso) {
      setRemainingSeconds(null);
      return;
    }

    offsetRef.current = computeServerOffsetMs(serverNowIso);
    expiredCalledRef.current = false;

    const tick = () => {
      const rem = computeRemainingSeconds(expiresAtIso, offsetRef.current);
      setRemainingSeconds(rem);
      if (rem !== null && rem <= 0 && !expiredCalledRef.current) {
        expiredCalledRef.current = true;
        onExpireRef.current?.();
      }
    };

    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [expiresAtIso, serverNowIso]);

  return { remainingSeconds, offsetMs: offsetRef.current };
}
