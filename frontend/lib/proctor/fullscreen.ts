// Browser fullscreen capability detection, entry/exit, and Start-tap handoff helpers (§6.1, §6.4).

interface WebkitDocument extends Document {
  webkitFullscreenEnabled?: boolean;
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
}

interface WebkitElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

const HANDOFF_STORAGE_PREFIX = "proctora:start-handoff:";
const HANDOFF_MEMORY_TTL_MS = 1500;
const consumedMemoryHandoffs = new Map<string, { consumedAt: number; shouldReportInitialEnter: boolean; shouldReportUnsupported: boolean }>();

export function isFullscreenSupported(): boolean {
  if (typeof document === "undefined") return false;
  const doc = document as WebkitDocument;
  const root = document.documentElement as WebkitElement;

  const standardSupported =
    doc.fullscreenEnabled === true && typeof root.requestFullscreen === "function";
  if (standardSupported) return true;

  return (
    doc.webkitFullscreenEnabled === true && typeof root.webkitRequestFullscreen === "function"
  );
}

export function getFullscreenElement(): Element | null {
  if (typeof document === "undefined") return null;
  const doc = document as WebkitDocument;
  return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
}

/**
 * Call `requestFullscreen({ navigationUI: "hide" })` synchronously in the tap handler stack (§6.1).
 * Never runs any await before invoking the browser fullscreen method.
 */
export function requestAppFullscreen(): Promise<boolean> {
  if (typeof document === "undefined") return Promise.resolve(false);
  if (getFullscreenElement() !== null) return Promise.resolve(true);

  const root = document.documentElement as WebkitElement;

  try {
    if (typeof root.requestFullscreen === "function") {
      const promise = root.requestFullscreen({ navigationUI: "hide" });
      return Promise.resolve(promise)
        .then(() => getFullscreenElement() !== null || true)
        .catch(() => false);
    }

    if (typeof root.webkitRequestFullscreen === "function") {
      const maybePromise = root.webkitRequestFullscreen();
      if (maybePromise && typeof (maybePromise as Promise<void>).then === "function") {
        return (maybePromise as Promise<void>)
          .then(() => getFullscreenElement() !== null)
          .catch(() => false);
      }

      // Legacy WebKit returns void and dispatches webkitfullscreenchange/webkitfullscreenerror asynchronously.
      return new Promise<boolean>((resolve) => {
        if (getFullscreenElement() !== null) {
          resolve(true);
          return;
        }
        const doc = document as WebkitDocument;
        let settled = false;
        const finish = (ok: boolean) => {
          if (settled) return;
          settled = true;
          doc.removeEventListener("webkitfullscreenchange", onChange);
          doc.removeEventListener("webkitfullscreenerror", onError);
          clearTimeout(timer);
          resolve(ok);
        };
        const onChange = () => finish(getFullscreenElement() !== null);
        const onError = () => finish(false);
        const timer = window.setTimeout(() => finish(getFullscreenElement() !== null), 500);
        doc.addEventListener("webkitfullscreenchange", onChange);
        doc.addEventListener("webkitfullscreenerror", onError);
      });
    }
  } catch {
    return Promise.resolve(false);
  }

  return Promise.resolve(false);
}

export async function exitAppFullscreen(): Promise<void> {
  if (typeof document === "undefined") return;
  if (!getFullscreenElement()) return;

  const doc = document as WebkitDocument;
  try {
    if (typeof doc.exitFullscreen === "function") {
      await doc.exitFullscreen();
    } else if (typeof doc.webkitExitFullscreen === "function") {
      await Promise.resolve(doc.webkitExitFullscreen());
    }
  } catch {
    // Ignore errors when fullscreen was already exited externally.
  }
}

export function markProctorStartHandoff(
  attemptId: string,
  opts: { isCreatedMonitorOnly?: boolean } = {},
): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      `${HANDOFF_STORAGE_PREFIX}${attemptId}`,
      JSON.stringify({
        ts: Date.now(),
        isCreatedMonitorOnly: Boolean(opts.isCreatedMonitorOnly),
      }),
    );
  } catch {
    // Ignore sessionStorage restrictions cleanly.
  }
}

export function consumeProctorStartHandoff(attemptId: string): {
  arrivedFromStart: boolean;
  shouldReportUnsupported: boolean;
} {
  if (typeof window === "undefined") {
    return { arrivedFromStart: false, shouldReportUnsupported: false };
  }

  const cached = consumedMemoryHandoffs.get(attemptId);
  if (cached && Date.now() - cached.consumedAt <= HANDOFF_MEMORY_TTL_MS) {
    return {
      arrivedFromStart: true,
      shouldReportUnsupported: cached.shouldReportUnsupported,
    };
  }
  consumedMemoryHandoffs.delete(attemptId);

  try {
    const key = `${HANDOFF_STORAGE_PREFIX}${attemptId}`;
    const raw = window.sessionStorage.getItem(key);
    if (!raw) {
      return { arrivedFromStart: false, shouldReportUnsupported: false };
    }
    window.sessionStorage.removeItem(key);
    const parsed = JSON.parse(raw) as { isCreatedMonitorOnly?: boolean };
    const shouldReportUnsupported = Boolean(parsed?.isCreatedMonitorOnly);
    consumedMemoryHandoffs.set(attemptId, {
      consumedAt: Date.now(),
      shouldReportInitialEnter: true,
      shouldReportUnsupported,
    });
    return { arrivedFromStart: true, shouldReportUnsupported };
  } catch {
    return { arrivedFromStart: false, shouldReportUnsupported: false };
  }
}
