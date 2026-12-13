import { env } from "../../config/env.js";
import { logger } from "../../core/logger/logger.js";
import type { CodeLanguage, Verdict } from "./coding.constants.js";
import { RUNNER_REQUEST_TIMEOUT_MS } from "./coding.constants.js";
import { RunnerBusyError, RunnerUnavailableError } from "./coding.errors.js";
import { QuizValidationError } from "../quiz/quiz.errors.js";

export interface RunnerTestInput {
  id: string;
  input: string;
  expectedOutput: string;
}

export interface RunnerCreateJobRequest {
  language: CodeLanguage;
  code: string;
  kind: "custom" | "tests";
  stdin?: string;
  tests?: RunnerTestInput[];
  returnOutput: boolean;
  timeLimitMs: number;
  memoryLimitMb: number;
}

export interface RunnerJobRawResult {
  compile: {
    ok: boolean;
    output: string;
  };
  custom?: {
    verdict: Verdict;
    stdout: string;
    stderr: string;
    exitCode: number | null;
    timeMs: number;
  };
  tests?: Array<{
    id: string;
    verdict: Verdict;
    timeMs: number;
    stdout?: string;
    stderr?: string;
  }>;
}

export interface RunnerJobStatusPayload {
  status: "queued" | "running" | "completed";
  queuePosition?: number;
  result?: RunnerJobRawResult;
}

export type RunnerJobPollResult =
  | { found: true; data: RunnerJobStatusPayload }
  | { found: false };

function runnerConfigOrThrow(): { baseUrl: string; secret: string } {
  if (!env.RUNNER_URL || !env.RUNNER_SECRET) {
    throw new RunnerUnavailableError();
  }
  return { baseUrl: env.RUNNER_URL, secret: env.RUNNER_SECRET };
}

function parseRetryAfterSeconds(res: Response, body: unknown): number {
  const headerVal = Number(res.headers.get("retry-after"));
  if (Number.isFinite(headerVal) && headerVal > 0) {
    return Math.ceil(headerVal);
  }
  if (
    typeof body === "object" &&
    body !== null &&
    "error" in body &&
    typeof (body as { error?: { details?: { retryAfterSeconds?: unknown } } }).error?.details
      ?.retryAfterSeconds === "number"
  ) {
    return Math.max(
      1,
      Math.ceil(
        (body as { error: { details: { retryAfterSeconds: number } } }).error.details
          .retryAfterSeconds,
      ),
    );
  }
  return 5;
}

/**
 * Server-only HTTP client for the stateless Render runner service.
 * Never logs code, stdin, test inputs/outputs, or RUNNER_SECRET.
 */
export class RunnerClient {
  async probeReady(timeoutMs = env.RUNNER_STATUS_TIMEOUT_MS): Promise<boolean> {
    if (!env.RUNNER_URL) {
      return false;
    }

    try {
      const res = await fetch(`${env.RUNNER_URL}/ready`, {
        method: "GET",
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) {
        return false;
      }
      const json = (await res.json()) as { data?: { ready?: unknown } };
      return json?.data?.ready === true;
    } catch {
      return false;
    }
  }

  async createJob(payload: RunnerCreateJobRequest): Promise<{ runnerJobId: string }> {
    const { baseUrl, secret } = runnerConfigOrThrow();

    let res: Response;
    try {
      res = await fetch(`${baseUrl}/jobs`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Runner-Secret": secret,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(RUNNER_REQUEST_TIMEOUT_MS),
      });
    } catch (err) {
      logger.warn({ errName: err instanceof Error ? err.name : "Error" }, "Runner createJob request failed");
      throw new RunnerUnavailableError();
    }

    let body: unknown = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }

    if (res.status === 202) {
      const jobId =
        typeof body === "object" &&
        body !== null &&
        "data" in body &&
        typeof (body as { data?: { jobId?: unknown } }).data?.jobId === "string"
          ? (body as { data: { jobId: string } }).data.jobId
          : null;
      if (!jobId) {
        throw new RunnerUnavailableError();
      }
      return { runnerJobId: jobId };
    }

    if (res.status === 503) {
      const code =
        typeof body === "object" && body !== null && "error" in body
          ? (body as { error?: { code?: unknown } }).error?.code
          : undefined;
      if (code === "RUNNER_BUSY") {
        throw new RunnerBusyError(parseRetryAfterSeconds(res, body));
      }
      throw new RunnerUnavailableError();
    }

    if (res.status === 422 || res.status === 400) {
      throw new QuizValidationError("Runner rejected execution payload");
    }

    logger.warn({ status: res.status }, "Runner createJob returned unexpected status");
    throw new RunnerUnavailableError();
  }

  async getJob(runnerJobId: string): Promise<RunnerJobPollResult> {
    const { baseUrl, secret } = runnerConfigOrThrow();

    let res: Response;
    try {
      res = await fetch(`${baseUrl}/jobs/${encodeURIComponent(runnerJobId)}`, {
        method: "GET",
        headers: {
          "X-Runner-Secret": secret,
        },
        signal: AbortSignal.timeout(RUNNER_REQUEST_TIMEOUT_MS),
      });
    } catch (err) {
      logger.warn({ errName: err instanceof Error ? err.name : "Error" }, "Runner getJob request failed");
      throw new RunnerUnavailableError();
    }

    if (res.status === 404) {
      return { found: false };
    }

    if (!res.ok) {
      logger.warn({ status: res.status }, "Runner getJob returned non-OK status");
      throw new RunnerUnavailableError();
    }

    const body = (await res.json()) as { data?: RunnerJobStatusPayload };
    if (!body?.data || typeof body.data.status !== "string") {
      throw new RunnerUnavailableError();
    }

    return { found: true, data: body.data };
  }
}

export const runnerClient = new RunnerClient();
