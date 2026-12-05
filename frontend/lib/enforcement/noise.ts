// Rate-capped synthetic console noise emitter (§6.5.2).
// Never logs any application data, tokens, answers, user state, or HTML.

import {
  LOCKDOWN_CLEAR_EVERY_BATCHES,
  LOCKDOWN_FLOOD_BATCH,
  LOCKDOWN_FLOOD_INTERVAL_MS,
  LOCKDOWN_INITIAL_BURST,
  LOCKDOWN_MAX_MESSAGES_PER_SEC,
  NOISE_PAYLOAD_MAX_CHARS,
  NOISE_PAYLOAD_MIN_CHARS,
} from "./constants";

export interface OriginalConsoleFns {
  log: (...args: unknown[]) => void;
  warn: (...args: unknown[]) => void;
  error: (...args: unknown[]) => void;
  dir: (...args: unknown[]) => void;
  table: (...args: unknown[]) => void;
  group: (...args: unknown[]) => void;
  groupEnd: () => void;
  clear: () => void;
}

const HEX_CHARS = "0123456789abcdef";
const B64_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const FAKE_MESSAGES = [
  "[runtime-telemetry] frame buffer resynchronization variance detected",
  "[scheduler] synthetic worker idle slice budget exceeded",
  "[subsystem] transient pointer stream entropy check complete",
  "[watchdog] render pipeline calibration sample discarded",
] as const;

function randomInt(min: number, max: number): number {
  return min + Math.floor(Math.random() * (max - min + 1));
}

function randomNoiseString(alphabet: string, length: number): string {
  let out = "";
  for (let i = 0; i < length; i++) {
    out += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return out;
}

function randomNestedObject(depth = 3): Record<string, unknown> {
  if (depth <= 0) {
    return { v: randomNoiseString(HEX_CHARS, 32), n: randomInt(100, 9999) };
  }
  return {
    node: randomNoiseString(B64_CHARS, 24),
    childA: randomNestedObject(depth - 1),
    childB: randomNestedObject(depth - 1),
  };
}

function randomTableMatrix(): Array<Record<string, string>> {
  const rows: Array<Record<string, string>> = [];
  for (let r = 0; r < 20; r++) {
    const row: Record<string, string> = {};
    for (let c = 0; c < 10; c++) {
      row[`c${c}`] = randomNoiseString(HEX_CHARS, 12);
    }
    rows.push(row);
  }
  return rows;
}

function emitOneNoiseMessage(orig: OriginalConsoleFns, index: number): void {
  const kind = index % 5;
  if (kind === 0) {
    const len = randomInt(NOISE_PAYLOAD_MIN_CHARS, NOISE_PAYLOAD_MAX_CHARS);
    const alphabet = index % 2 === 0 ? HEX_CHARS : B64_CHARS;
    orig.log(randomNoiseString(alphabet, len));
    return;
  }
  if (kind === 1) {
    const msg = FAKE_MESSAGES[index % FAKE_MESSAGES.length];
    if (index % 2 === 0) {
      orig.log(`[warn] ${msg}`, randomNoiseString(HEX_CHARS, 128));
    } else {
      orig.log(`[error] ${msg}`, randomNoiseString(B64_CHARS, 128));
    }
    return;
  }
  if (kind === 2) {
    orig.dir(randomNestedObject(4));
    return;
  }
  if (kind === 3) {
    orig.table(randomTableMatrix());
    return;
  }
  const depth = 4;
  for (let g = 0; g < depth; g++) {
    orig.group(randomNoiseString(HEX_CHARS, 24));
  }
  orig.log(randomNoiseString(B64_CHARS, NOISE_PAYLOAD_MIN_CHARS));
  for (let g = 0; g < depth; g++) {
    orig.groupEnd();
  }
}

export function emitInitialConsoleBurst(orig: OriginalConsoleFns): void {
  try {
    for (let i = 0; i < LOCKDOWN_INITIAL_BURST; i++) {
      emitOneNoiseMessage(orig, i);
    }
  } catch {
    // Ignore console host failures.
  }
}

export function createConsoleFlooder(orig: OriginalConsoleFns): {
  start: () => void;
  stop: () => void;
} {
  let timer: ReturnType<typeof setInterval> | null = null;
  let batchCount = 0;
  let seq = 0;
  const recentTimestamps: number[] = [];

  const tick = () => {
    const now = Date.now();
    while (recentTimestamps.length > 0 && now - recentTimestamps[0] >= 1000) {
      recentTimestamps.shift();
    }

    const availableBudget = Math.max(0, LOCKDOWN_MAX_MESSAGES_PER_SEC - recentTimestamps.length);
    const count = Math.min(LOCKDOWN_FLOOD_BATCH, availableBudget);
    for (let i = 0; i < count; i++) {
      emitOneNoiseMessage(orig, seq++);
      recentTimestamps.push(now);
    }

    batchCount += 1;
    if (batchCount % LOCKDOWN_CLEAR_EVERY_BATCHES === 0) {
      orig.clear();
    }
  };

  return {
    start() {
      if (timer !== null) return;
      timer = setInterval(tick, LOCKDOWN_FLOOD_INTERVAL_MS);
    },
    stop() {
      if (timer !== null) {
        clearInterval(timer);
        timer = null;
      }
      batchCount = 0;
    },
  };
}
