// DevTools timing + console getter probes and continuous debugger trap (§6.5.3).
// Never write a literal debugger statement here so minifiers cannot strip it.

import { DEVTOOLS_LOOP_INTERVAL_MS, DEVTOOLS_PAUSE_THRESHOLD_MS } from "./constants";

const DEBUGGER_TRAP: () => void = Function("debugger") as () => void;

export function runDebuggerTimingProbe(): boolean {
  try {
    if (typeof performance === "undefined" || typeof performance.now !== "function") {
      return false;
    }
    const start = performance.now();
    DEBUGGER_TRAP();
    return performance.now() - start > DEVTOOLS_PAUSE_THRESHOLD_MS;
  } catch {
    return false;
  }
}

export function runConsoleGetterProbe(origLog: (...args: unknown[]) => void): boolean {
  try {
    if (typeof document === "undefined") return false;
    let rendered = false;
    const probeEl = document.createElement("div");
    Object.defineProperty(probeEl, "id", {
      configurable: true,
      get() {
        rendered = true;
        return "";
      },
    });
    origLog("%O", probeEl);
    return rendered;
  } catch {
    return false;
  }
}

export function detectDevToolsOpen(origLog: (...args: unknown[]) => void): boolean {
  return runDebuggerTimingProbe() || runConsoleGetterProbe(origLog);
}

/**
 * Starts the continuous debugger pause loop while DevTools is open (§6.5.3).
 * Returns a cleanup callback that clears the loop immediately.
 */
export function startDebuggerLoop(): () => void {
  const timer = setInterval(() => {
    try {
      DEBUGGER_TRAP();
    } catch {
      // Ignore execution errors.
    }
  }, DEVTOOLS_LOOP_INTERVAL_MS);

  return () => {
    clearInterval(timer);
  };
}
