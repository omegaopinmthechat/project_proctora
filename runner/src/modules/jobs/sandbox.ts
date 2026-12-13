import { execFile, spawn } from "node:child_process";
import { chmod, chown, mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { env } from "../../config/env.js";
import { OUTPUT_MAX_BYTES } from "./constants.js";

const execFileAsync = promisify(execFile);

export interface SandboxProcessOptions {
  command: string;
  args: string[];
  cwd: string;
  uid?: number;
  gid?: number;
  stdin?: string;
  timeoutMs: number;
  maxOutputBytes?: number;
  memoryLimitMb?: number;
  useAsLimit?: boolean;
}

export interface SandboxProcessResult {
  exitCode: number | null;
  signal: NodeJS.Signals | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  outputLimitExceeded: boolean;
  memoryLimitExceeded: boolean;
  timeMs: number;
}

export function isRootUser(): boolean {
  return typeof process.getuid === "function" && process.getuid() === 0;
}

export function slotUid(slotIndex: number): { uid: number; gid: number } | null {
  if (!isRootUser()) return null;
  const uid = env.JOB_UID_BASE + slotIndex;
  return { uid, gid: uid };
}

export async function createJobDirectory(uidGid: { uid: number; gid: number } | null): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "proctora-job-"));
  await chmod(dir, 0o700).catch(() => {});
  if (uidGid) {
    await chown(dir, uidGid.uid, uidGid.gid).catch(() => {});
  }
  return dir;
}

export async function cleanupJobDirectory(
  dir: string,
  uidGid: { uid: number; gid: number } | null,
): Promise<void> {
  if (uidGid && process.platform === "linux") {
    await execFileAsync("pkill", ["-KILL", "-u", String(uidGid.uid)], {
      timeout: 3000,
    }).catch(() => {});
  }
  await rm(dir, { recursive: true, force: true }).catch(() => {});
}

export function buildMinimalEnv(cwd: string): NodeJS.ProcessEnv {
  const pathVal =
    process.platform === "win32"
      ? process.env.PATH ?? ""
      : "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin";
  return {
    PATH: pathVal,
    HOME: cwd,
    LANG: "C.UTF-8",
  };
}

function wrapCommandWithLimits(options: SandboxProcessOptions): {
  command: string;
  args: string[];
} {
  if (process.platform !== "linux") {
    return { command: options.command, args: options.args };
  }

  const cpuSec = Math.max(2, Math.ceil(options.timeoutMs / 1000) + 2);
  const fsizeBytes = 32 * 1024 * 1024;
  const prlimitArgs = [
    `--cpu=${cpuSec}`,
    `--fsize=${fsizeBytes}`,
    "--nofile=64",
    options.useAsLimit ? "--nproc=32" : "--nproc=64",
  ];

  if (options.useAsLimit && options.memoryLimitMb) {
    const asBytes = options.memoryLimitMb * 1024 * 1024;
    prlimitArgs.push(`--as=${asBytes}`);
  }

  return {
    command: "prlimit",
    args: [...prlimitArgs, "--", options.command, ...options.args],
  };
}

function killProcessTree(pid: number | undefined): void {
  if (!pid) return;
  if (process.platform !== "win32") {
    try {
      process.kill(-pid, "SIGKILL");
      return;
    } catch {
      // Fallback to direct kill if process group no longer exists.
    }
  }
  try {
    process.kill(pid, "SIGKILL");
  } catch {
    // Process already exited.
  }
}

export function runSandboxedProcess(
  options: SandboxProcessOptions,
): Promise<SandboxProcessResult> {
  const maxBytes = options.maxOutputBytes ?? OUTPUT_MAX_BYTES;
  const wrapped = wrapCommandWithLimits(options);
  const startedAt = Date.now();

  return new Promise((resolve) => {
    const child = spawn(wrapped.command, wrapped.args, {
      cwd: options.cwd,
      env: buildMinimalEnv(options.cwd),
      detached: process.platform !== "win32",
      stdio: ["pipe", "pipe", "pipe"],
      ...(options.uid !== undefined ? { uid: options.uid } : {}),
      ...(options.gid !== undefined ? { gid: options.gid } : {}),
    });

    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];
    let totalBytes = 0;
    let outputLimitExceeded = false;
    let timedOut = false;
    let settled = false;

    const finish = (exitCode: number | null, signal: NodeJS.Signals | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const timeMs = Date.now() - startedAt;
      const stdout = Buffer.concat(stdoutChunks).toString("utf8");
      const stderr = Buffer.concat(stderrChunks).toString("utf8");
      const memText = `${stderr}`;
      const memoryLimitExceeded =
        !timedOut &&
        !outputLimitExceeded &&
        (signal === "SIGSEGV" ||
          exitCode === 139 ||
          /OutOfMemoryError|bad_alloc|MemoryError|Cannot allocate memory/i.test(memText));

      resolve({
        exitCode,
        signal,
        stdout,
        stderr,
        timedOut,
        outputLimitExceeded,
        memoryLimitExceeded,
        timeMs,
      });
    };

    const appendChunk = (target: Buffer[], chunk: Buffer) => {
      if (outputLimitExceeded) return;
      const remaining = maxBytes - totalBytes;
      if (chunk.length > remaining) {
        if (remaining > 0) {
          target.push(chunk.subarray(0, remaining));
          totalBytes += remaining;
        }
        outputLimitExceeded = true;
        killProcessTree(child.pid);
        return;
      }
      target.push(chunk);
      totalBytes += chunk.length;
    };

    child.stdout.on("data", (chunk: Buffer) => appendChunk(stdoutChunks, chunk));
    child.stderr.on("data", (chunk: Buffer) => appendChunk(stderrChunks, chunk));

    child.on("error", (err) => {
      if (!outputLimitExceeded && !timedOut) {
        stderrChunks.push(Buffer.from(err.message, "utf8"));
      }
      finish(1, null);
    });

    child.on("close", (code, sig) => {
      finish(code, sig);
    });

    const timer = setTimeout(() => {
      timedOut = true;
      killProcessTree(child.pid);
    }, options.timeoutMs);

    try {
      if (options.stdin !== undefined) {
        child.stdin.write(options.stdin);
      }
      child.stdin.end();
    } catch {
      // Child may exit before consuming stdin.
    }
  });
}
