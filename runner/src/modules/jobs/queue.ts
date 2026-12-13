import { randomUUID } from "node:crypto";
import { env } from "../../config/env.js";
import { JobNotFoundError, RunnerBusyError } from "../../core/errors/index.js";
import { logger } from "../../core/logger/logger.js";
import { outputsMatch } from "./compare.js";
import { cppExecutor } from "./executors/cpp.js";
import { javaExecutor } from "./executors/java.js";
import { pythonExecutor } from "./executors/python.js";
import type { LanguageExecutor } from "./executors/types.js";
import {
  cleanupJobDirectory,
  createJobDirectory,
  slotUid,
  type SandboxProcessResult,
} from "./sandbox.js";
import type {
  CodeLanguage,
  CreateRunnerJobRequest,
  RunnerJobResult,
  RunnerJobStatusView,
  Verdict,
} from "./types.js";

const EXECUTORS: Record<CodeLanguage, LanguageExecutor> = {
  python: pythonExecutor,
  java: javaExecutor,
  cpp: cppExecutor,
};

interface QueuedJobEntry {
  jobId: string;
  request: CreateRunnerJobRequest;
  status: "queued" | "running" | "completed";
  result?: RunnerJobResult;
  expiryTimer?: ReturnType<typeof setTimeout>;
}

function mapProcessVerdict(
  proc: SandboxProcessResult,
  expectedOutput?: string,
): Verdict {
  if (proc.outputLimitExceeded) return "output_limit_exceeded";
  if (proc.timedOut) return "time_limit_exceeded";
  if (proc.memoryLimitExceeded) return "memory_limit_exceeded";
  if (proc.exitCode !== 0 || proc.signal !== null) return "runtime_error";
  if (expectedOutput !== undefined && !outputsMatch(proc.stdout, expectedOutput)) {
    return "wrong_answer";
  }
  return "accepted";
}

export class JobQueueManager {
  private jobs = new Map<string, QueuedJobEntry>();
  private waitingQueue: string[] = [];
  private activeCount = 0;
  private slotBusy: boolean[] = Array.from({ length: env.RUNNER_MAX_CONCURRENT }, () => false);

  enqueue(request: CreateRunnerJobRequest): { jobId: string } {
    if (this.waitingQueue.length >= env.RUNNER_MAX_QUEUE) {
      throw new RunnerBusyError("Runner queue is full", {
        queueSize: this.waitingQueue.length,
        maxQueue: env.RUNNER_MAX_QUEUE,
      });
    }

    const jobId = randomUUID();
    const entry: QueuedJobEntry = {
      jobId,
      request,
      status: "queued",
    };

    this.jobs.set(jobId, entry);
    this.waitingQueue.push(jobId);

    logger.info(
      {
        jobId,
        language: request.language,
        kind: request.kind,
        testCount: request.tests?.length ?? 0,
      },
      "Runner job enqueued",
    );

    this.scheduleNext();
    return { jobId };
  }

  getStatus(jobId: string): RunnerJobStatusView {
    const entry = this.jobs.get(jobId);
    if (!entry) {
      throw new JobNotFoundError("Job not found or expired");
    }

    if (entry.status === "queued") {
      const idx = this.waitingQueue.indexOf(jobId);
      return {
        status: "queued",
        queuePosition: idx >= 0 ? idx + 1 : 1,
      };
    }

    if (entry.status === "running") {
      return { status: "running" };
    }

    return {
      status: "completed",
      result: entry.result,
    };
  }

  private scheduleNext(): void {
    while (this.activeCount < env.RUNNER_MAX_CONCURRENT && this.waitingQueue.length > 0) {
      const slotIdx = this.slotBusy.findIndex((busy) => !busy);
      if (slotIdx < 0) break;

      const jobId = this.waitingQueue.shift();
      if (!jobId) break;
      const entry = this.jobs.get(jobId);
      if (!entry) continue;

      this.slotBusy[slotIdx] = true;
      this.activeCount += 1;
      entry.status = "running";

      void this.executeEntry(entry, slotIdx).finally(() => {
        this.slotBusy[slotIdx] = false;
        this.activeCount -= 1;
        this.scheduleNext();
      });
    }
  }

  private async executeEntry(entry: QueuedJobEntry, slotIdx: number): Promise<void> {
    const { request, jobId } = entry;
    const executor = EXECUTORS[request.language];
    const uidGid = slotUid(slotIdx);
    const jobDir = await createJobDirectory(uidGid);
    const wallStart = Date.now();

    try {
      const compile = await executor.prepareAndCompile({
        jobDir,
        code: request.code,
        uidGid,
        timeoutMs: env.COMPILE_TIMEOUT_MS,
      });

      if (!compile.ok) {
        if (request.kind === "custom") {
          entry.result = {
            compile,
            custom: {
              verdict: "compile_error",
              stdout: "",
              stderr: "",
              exitCode: null,
              timeMs: 0,
            },
          };
        } else {
          entry.result = {
            compile,
            tests: (request.tests ?? []).map((t) => ({
              id: t.id,
              verdict: "compile_error" as Verdict,
              timeMs: 0,
            })),
          };
        }
        return;
      }

      if (request.kind === "custom") {
        const proc = await executor.runSingle({
          jobDir,
          stdin: request.stdin ?? "",
          uidGid,
          timeLimitMs: request.timeLimitMs,
          memoryLimitMb: request.memoryLimitMb,
        });
        entry.result = {
          compile,
          custom: {
            verdict: mapProcessVerdict(proc),
            stdout: proc.stdout,
            stderr: proc.stderr,
            exitCode: proc.exitCode,
            timeMs: proc.timeMs,
          },
        };
        return;
      }

      const testsOut: NonNullable<RunnerJobResult["tests"]> = [];
      for (const testCase of request.tests ?? []) {
        const elapsed = Date.now() - wallStart;
        if (elapsed >= env.JOB_WALL_MAX_MS) {
          testsOut.push({
            id: testCase.id,
            verdict: "time_limit_exceeded",
            timeMs: 0,
          });
          continue;
        }

        const proc = await executor.runSingle({
          jobDir,
          stdin: testCase.input,
          uidGid,
          timeLimitMs: request.timeLimitMs,
          memoryLimitMb: request.memoryLimitMb,
        });

        const verdict = mapProcessVerdict(proc, testCase.expectedOutput);
        testsOut.push({
          id: testCase.id,
          verdict,
          timeMs: proc.timeMs,
          ...(request.returnOutput
            ? { stdout: proc.stdout, stderr: proc.stderr }
            : {}),
        });
      }

      entry.result = {
        compile,
        tests: testsOut,
      };
    } catch (err) {
      logger.error(
        { jobId, error: err instanceof Error ? err.message : "unknown_runner_error" },
        "Runner job internal failure",
      );
      entry.result = {
        compile: { ok: false, output: "Runner execution failed." },
        ...(request.kind === "custom"
          ? {
              custom: {
                verdict: "internal_error" as Verdict,
                stdout: "",
                stderr: "",
                exitCode: null,
                timeMs: 0,
              },
            }
          : {
              tests: (request.tests ?? []).map((t) => ({
                id: t.id,
                verdict: "internal_error" as Verdict,
                timeMs: 0,
              })),
            }),
      };
    } finally {
      await cleanupJobDirectory(jobDir, uidGid);
      entry.status = "completed";
      // Drop sensitive in-memory code/tests immediately once completed.
      entry.request = {
        ...entry.request,
        code: "",
        stdin: undefined,
        tests: undefined,
      };
      entry.expiryTimer = setTimeout(() => {
        this.jobs.delete(jobId);
      }, env.JOB_TTL_MS);
      entry.expiryTimer.unref();

      logger.info(
        {
          jobId,
          status: entry.status,
          durationMs: Date.now() - wallStart,
        },
        "Runner job completed",
      );
    }
  }
}
