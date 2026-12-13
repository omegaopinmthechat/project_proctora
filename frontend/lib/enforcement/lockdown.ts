// Console lockdown lifecycle coordinator (§6.5).
// Captures original console methods before replacing with no-ops, emits noise only when
// DevTools is detected, blocks right-click/selection (uncounted per D30), and restores all
// originals cleanly on stop().

import { DEVTOOLS_POLL_MS } from "./constants";
import { detectDevToolsOpen, startDebuggerLoop } from "./devtools";
import { isInsideAllowedEditorRegion } from "./editorClipboard";
import {
  createConsoleFlooder,
  emitInitialConsoleBurst,
  type OriginalConsoleFns,
} from "./noise";

const CONSOLE_METHODS = [
  "log",
  "info",
  "warn",
  "error",
  "debug",
  "trace",
  "dir",
  "dirxml",
  "table",
  "group",
  "groupCollapsed",
  "groupEnd",
  "assert",
  "count",
  "countReset",
  "time",
  "timeLog",
  "timeEnd",
  "clear",
  "profile",
  "profileEnd",
  "timeStamp",
] as const;

type ConsoleRecord = Record<string, unknown>;

export interface LockdownController {
  isOpen: () => boolean;
  checkNow: () => boolean;
  stop: () => void;
}

export function startConsoleLockdown(options?: {
  onDevToolsOpenChange?: (open: boolean) => void;
}): LockdownController {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return { isOpen: () => false, checkNow: () => false, stop: () => {} };
  }

  const con = console as unknown as ConsoleRecord;
  const savedMethods: Record<string, unknown> = {};
  for (const name of CONSOLE_METHODS) {
    savedMethods[name] = con[name];
  }

  const bindConsole = <T extends (...args: unknown[]) => unknown>(name: string, fallback: T) => {
    const candidate = savedMethods[name];
    return typeof candidate === "function"
      ? (candidate as (...args: unknown[]) => unknown).bind(console)
      : fallback;
  };

  const noop = () => {};
  const orig: OriginalConsoleFns = {
    log: bindConsole("log", noop),
    warn: bindConsole("warn", noop),
    error: bindConsole("error", noop),
    dir: bindConsole("dir", noop),
    table: bindConsole("table", noop),
    group: bindConsole("group", noop),
    groupEnd: bindConsole("groupEnd", noop) as () => void,
    clear: bindConsole("clear", noop) as () => void,
  };

  for (const name of CONSOLE_METHODS) {
    if (typeof con[name] === "function") {
      con[name] = noop;
    }
  }

  emitInitialConsoleBurst(orig);

  const flooder = createConsoleFlooder(orig);
  let stopDebugLoop: (() => void) | null = null;
  let openState = false;
  let stopped = false;

  const setDevToolsOpenState = (nextOpen: boolean) => {
    if (stopped || nextOpen === openState) return;
    openState = nextOpen;
    if (nextOpen) {
      flooder.start();
      if (!stopDebugLoop) {
        stopDebugLoop = startDebuggerLoop();
      }
    } else {
      flooder.stop();
      if (stopDebugLoop) {
        stopDebugLoop();
        stopDebugLoop = null;
      }
    }
    options?.onDevToolsOpenChange?.(nextOpen);
  };

  // Run initial check and continuous poll every DEVTOOLS_POLL_MS
  setDevToolsOpenState(detectDevToolsOpen(orig.log));
  const pollTimer = setInterval(() => {
    if (stopped) return;
    setDevToolsOpenState(detectDevToolsOpen(orig.log));
  }, DEVTOOLS_POLL_MS);

  // Right-click & selection blocking (§6.5.5, D30: never counted; selection allowed inside editor regions per §8.4 / A5)
  const preventEvent = (e: Event) => {
    e.preventDefault();
  };
  const onSelectStart = (e: Event) => {
    if (isInsideAllowedEditorRegion(e.target)) {
      return;
    }
    e.preventDefault();
  };
  document.addEventListener("contextmenu", preventEvent);
  document.addEventListener("selectstart", onSelectStart);
  document.addEventListener("dragstart", preventEvent);
  const previousUserSelect = document.documentElement.style.userSelect;
  document.documentElement.style.userSelect = "none";

  return {
    isOpen: () => openState,
    checkNow: () => {
      if (stopped) return false;
      setDevToolsOpenState(detectDevToolsOpen(orig.log));
      return openState;
    },
    stop: () => {
      if (stopped) return;
      stopped = true;
      clearInterval(pollTimer);
      flooder.stop();
      if (stopDebugLoop) {
        stopDebugLoop();
        stopDebugLoop = null;
      }
      document.removeEventListener("contextmenu", preventEvent);
      document.removeEventListener("selectstart", onSelectStart);
      document.removeEventListener("dragstart", preventEvent);
      document.documentElement.style.userSelect = previousUserSelect;

      for (const name of CONSOLE_METHODS) {
        if (savedMethods[name] !== undefined) {
          con[name] = savedMethods[name];
        }
      }
    },
  };
}
