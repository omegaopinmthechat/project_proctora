// Screen Wake Lock manager with silent error handling (§6.6, P6).

export interface WakeLockManager {
  acquire: () => Promise<void>;
  reacquireIfVisible: () => Promise<void>;
  release: () => Promise<void>;
}

export function createWakeLockManager(): WakeLockManager {
  let sentinel: WakeLockSentinel | null = null;
  let desired = false;
  let requesting = false;

  const handleRelease = () => {
    sentinel = null;
  };

  const acquire = async (): Promise<void> => {
    desired = true;
    if (typeof document === "undefined" || typeof navigator === "undefined") return;
    if (document.visibilityState !== "visible") return;
    if (sentinel && !sentinel.released) return;
    if (requesting) return;

    const wakeLockApi = navigator.wakeLock;
    if (!wakeLockApi || typeof wakeLockApi.request !== "function") return;

    requesting = true;
    try {
      const next = await wakeLockApi.request("screen");
      if (!desired) {
        await next.release().catch(() => {});
        return;
      }
      sentinel = next;
      sentinel.addEventListener("release", handleRelease);
    } catch {
      // Wake Lock failures are ignored silently per §6.6.
    } finally {
      requesting = false;
    }
  };

  const reacquireIfVisible = async (): Promise<void> => {
    if (!desired) return;
    if (typeof document !== "undefined" && document.visibilityState === "visible") {
      await acquire();
    }
  };

  const release = async (): Promise<void> => {
    desired = false;
    const current = sentinel;
    sentinel = null;
    if (!current) return;
    try {
      current.removeEventListener("release", handleRelease);
      await current.release();
    } catch {
      // Ignore release errors.
    }
  };

  return { acquire, reacquireIfVisible, release };
}
