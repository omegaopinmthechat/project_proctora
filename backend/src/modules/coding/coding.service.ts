import { env } from "../../config/env.js";
import { logger } from "../../core/logger/logger.js";
import { NotFoundError } from "../../core/errors/index.js";
import {
  AttemptRepository,
  assertActiveAttemptAccess,
} from "../attempts/attempt.repository.js";
import { AttemptService } from "../attempts/attempt.service.js";
import { evaluateAttemptSections } from "../attempts/sectionTiming.js";
import { QuizRepository } from "../quiz/quiz.repository.js";
import {
  AttemptExpiredError,
  AttemptNotActiveError,
  QuizValidationError,
} from "../quiz/quiz.errors.js";
import type { Snapshot } from "../quiz/snapshot.js";
import {
  LANGUAGE_TIME_MULTIPLIERS,
  type CodeLanguage,
} from "./coding.constants.js";
import {
  JobInProgressError,
  JobNotFoundError,
  NoCodingTestsError,
  RunnerBusyError,
  SectionLockedError,
  SectionNotAvailableError,
} from "./coding.errors.js";
import { CodingRepository } from "./coding.repository.js";
import type { JobView } from "./coding.schema.js";
import { runnerClient, type RunnerCreateJobRequest, type RunnerJobRawResult } from "./runnerClient.js";

export interface RunnerStatusResult {
  state: "ready" | "starting";
  checkedAt: string;
  cached: boolean;
  serverNow: string;
}

export class CodingService {
  private repo = new CodingRepository();
  private attemptRepo = new AttemptRepository();
  private attemptService = new AttemptService();
  private quizRepo = new QuizRepository();

  async getRunnerStatus(): Promise<RunnerStatusResult> {
    const now = new Date();
    const cachedRow = await this.repo.getRunnerStatusCache();

    if (
      cachedRow &&
      cachedRow.state === "ready" &&
      env.RUNNER_STATUS_CACHE_MS > 0 &&
      now.getTime() - cachedRow.checkedAt.getTime() < env.RUNNER_STATUS_CACHE_MS
    ) {
      return {
        state: "ready",
        checkedAt: cachedRow.checkedAt.toISOString(),
        cached: true,
        serverNow: now.toISOString(),
      };
    }

    const ready = await runnerClient.probeReady(env.RUNNER_STATUS_TIMEOUT_MS);
    const checkedAt = new Date();

    if (ready) {
      await this.repo.upsertRunnerStatusReady(checkedAt);
      return {
        state: "ready",
        checkedAt: checkedAt.toISOString(),
        cached: false,
        serverNow: checkedAt.toISOString(),
      };
    }

    if (cachedRow) {
      await this.repo.clearRunnerStatusCache().catch(() => undefined);
    }

    return {
      state: "starting",
      checkedAt: checkedAt.toISOString(),
      cached: false,
      serverNow: checkedAt.toISOString(),
    };
  }

  async enqueueAttemptJob(params: {
    attemptId: string;
    cqId: string;
    userId: string;
    kind: "run_custom" | "run_samples" | "submit";
    language: CodeLanguage;
    code: string;
    stdin?: string;
    context: { sid?: string; examTabId?: string };
  }): Promise<{ jobId: string }> {
    const attempt = await this.attemptRepo.findByIdForUser(params.attemptId, params.userId);
    if (!attempt) {
      throw new NotFoundError("Attempt not found");
    }

    const now = new Date();
    const expiredNow = await this.attemptService.finalizeIfExpired(attempt, now);
    if (expiredNow) {
      throw new AttemptExpiredError();
    }
    if (attempt.status !== "in_progress") {
      throw new AttemptNotActiveError(
        attempt.terminationReason ? { terminationReason: attempt.terminationReason } : undefined,
      );
    }

    assertActiveAttemptAccess(attempt, params.context);

    const snapshot = attempt.quizVersion.snapshot as unknown as Snapshot;
    const evaluated = evaluateAttemptSections(snapshot, attempt, now);
    if (evaluated.autoFinishNotice) {
      await this.attemptRepo.applySectionAutoFinishIfNeeded(
        attempt.id,
        evaluated.autoFinishNotice.firstSectionFinishedAt,
        evaluated.autoFinishNotice.updatedExpiresAt,
      );
    }

    if (evaluated.locked.has("coding")) {
      throw new SectionLockedError();
    }
    if (evaluated.unavailable.has("coding")) {
      throw new SectionNotAvailableError();
    }

    const cq = snapshot.codingQuestions?.find((c) => c.id === params.cqId);
    if (!cq) {
      throw new QuizValidationError("Coding question not found in this attempt");
    }

    const timeLimitMs = cq.timeLimitMs * LANGUAGE_TIME_MULTIPLIERS[params.language];
    const memoryLimitMb = cq.memoryLimitMb;

    let runnerReq: RunnerCreateJobRequest;
    let totalWeight: number | null = null;

    if (params.kind === "run_custom") {
      runnerReq = {
        language: params.language,
        code: params.code,
        kind: "custom",
        stdin: params.stdin ?? "",
        returnOutput: true,
        timeLimitMs,
        memoryLimitMb,
      };
    } else if (params.kind === "run_samples") {
      const sampleTests = [...cq.tests]
        .filter((t) => t.isSample)
        .sort((a, b) => a.position - b.position);
      if (sampleTests.length === 0) {
        throw new QuizValidationError("This coding question has no sample test cases");
      }
      runnerReq = {
        language: params.language,
        code: params.code,
        kind: "tests",
        tests: sampleTests.map((t) => ({
          id: t.id,
          input: t.input,
          expectedOutput: t.expectedOutput,
        })),
        returnOutput: true,
        timeLimitMs,
        memoryLimitMb,
      };
    } else {
      const allTests = [...cq.tests].sort((a, b) => a.position - b.position);
      if (allTests.length === 0) {
        throw new NoCodingTestsError();
      }
      totalWeight = allTests.reduce((acc, t) => acc + t.weight, 0);

      const inFlight = await this.repo.findInFlightSubmitJob(attempt.id, cq.id);
      if (inFlight) {
        throw new JobInProgressError();
      }

      runnerReq = {
        language: params.language,
        code: params.code,
        kind: "tests",
        tests: allTests.map((t) => ({
          id: t.id,
          input: t.input,
          expectedOutput: t.expectedOutput,
        })),
        returnOutput: false,
        timeLimitMs,
        memoryLimitMb,
      };
    }

    const jobRow = await this.repo.createCodeJob({
      attemptId: attempt.id,
      quizId: attempt.quizId,
      userId: params.userId,
      codingQuestionId: cq.id,
      language: params.language,
      kind: params.kind,
      code: params.kind === "submit" ? params.code : null,
      totalWeight,
    });

    try {
      const { runnerJobId } = await runnerClient.createJob(runnerReq);
      await this.repo.setRunnerJobId(jobRow.id, runnerJobId);
      logger.info(
        { jobId: jobRow.id, attemptId: attempt.id, cqId: cq.id, kind: params.kind, language: params.language },
        "Coding job dispatched",
      );
      return { jobId: jobRow.id };
    } catch (err) {
      const reason = err instanceof RunnerBusyError ? "runner_busy" : "runner_unavailable";
      await this.repo.markJobFailed(jobRow.id, reason).catch(() => undefined);
      throw err;
    }
  }

  async enqueueReferenceRun(params: {
    quizId: string;
    cqId: string;
    ownerId: string;
  }): Promise<{ jobId: string }> {
    const quiz = await this.quizRepo.findByIdForOwner(params.quizId, params.ownerId);
    if (!quiz) {
      throw new NotFoundError("Quiz not found");
    }

    const cq = quiz.codingQuestions.find((c) => c.id === params.cqId);
    if (!cq) {
      throw new NotFoundError("Coding question not found");
    }

    const ref = cq.referenceSolution as { language?: CodeLanguage; code?: string } | null;
    if (!ref || !ref.language || !ref.code || ref.code.trim().length === 0) {
      throw new QuizValidationError("Reference solution is required to run reference check");
    }

    const allTests = [...cq.tests].sort((a, b) => a.position - b.position);
    if (allTests.length === 0) {
      throw new NoCodingTestsError();
    }

    const totalWeight = allTests.reduce((acc, t) => acc + t.weight, 0);
    const timeLimitMs = cq.timeLimitMs * LANGUAGE_TIME_MULTIPLIERS[ref.language];

    const jobRow = await this.repo.createCodeJob({
      attemptId: null,
      quizId: quiz.id,
      userId: params.ownerId,
      codingQuestionId: cq.id,
      language: ref.language,
      kind: "reference_check",
      code: ref.code,
      totalWeight,
    });

    try {
      const { runnerJobId } = await runnerClient.createJob({
        language: ref.language,
        code: ref.code,
        kind: "tests",
        tests: allTests.map((t) => ({
          id: t.id,
          input: t.input,
          expectedOutput: t.expectedOutput,
        })),
        returnOutput: true,
        timeLimitMs,
        memoryLimitMb: cq.memoryLimitMb,
      });
      await this.repo.setRunnerJobId(jobRow.id, runnerJobId);
      logger.info(
        { jobId: jobRow.id, quizId: quiz.id, cqId: cq.id, kind: "reference_check", language: ref.language },
        "Reference check job dispatched",
      );
      return { jobId: jobRow.id };
    } catch (err) {
      const reason = err instanceof RunnerBusyError ? "runner_busy" : "runner_unavailable";
      await this.repo.markJobFailed(jobRow.id, reason).catch(() => undefined);
      throw err;
    }
  }

  async getJobStatus(jobId: string, userId: string): Promise<JobView> {
    const job = await this.repo.findCodeJobById(jobId);
    if (!job || job.userId !== userId) {
      throw new JobNotFoundError();
    }

    if (job.status === "completed" || job.status === "failed") {
      return {
        jobId: job.id,
        kind: job.kind,
        status: job.status,
        language: job.language,
        ...(job.error ? { error: job.error as JobView["error"] } : {}),
        ...(job.earnedWeight !== null ? { earnedWeight: job.earnedWeight } : {}),
        ...(job.totalWeight !== null ? { totalWeight: job.totalWeight } : {}),
        ...(job.result ? { result: job.result as unknown as JobView["result"] } : {}),
      };
    }

    if (!job.runnerJobId) {
      if (Date.now() - job.createdAt.getTime() > 30_000) {
        await this.repo.markJobFailed(job.id, "runner_unavailable");
        return {
          jobId: job.id,
          kind: job.kind,
          status: "failed",
          language: job.language,
          error: "runner_unavailable",
        };
      }
      return {
        jobId: job.id,
        kind: job.kind,
        status: "queued",
        language: job.language,
      };
    }

    const poll = await runnerClient.getJob(job.runnerJobId);
    if (!poll.found) {
      await this.repo.markJobFailed(job.id, "runner_restarted");
      return {
        jobId: job.id,
        kind: job.kind,
        status: "failed",
        language: job.language,
        error: "runner_restarted",
      };
    }

    if (poll.data.status === "queued") {
      return {
        jobId: job.id,
        kind: job.kind,
        status: "queued",
        language: job.language,
        ...(poll.data.queuePosition !== undefined ? { queuePosition: poll.data.queuePosition } : {}),
      };
    }

    if (poll.data.status === "running") {
      await this.repo.markJobRunning(job.id);
      return {
        jobId: job.id,
        kind: job.kind,
        status: "running",
        language: job.language,
      };
    }

    // Completed on runner — map to student-safe result & score
    const mapped = await this.buildAndSaveCompletedResult(
      job,
      poll.data.result!,
    );
    return mapped;
  }

  private async buildAndSaveCompletedResult(
    job: {
      id: string;
      attemptId: string | null;
      codingQuestionId: string;
      language: CodeLanguage;
      kind: JobView["kind"];
      totalWeight: number | null;
    },
    raw: RunnerJobRawResult,
  ): Promise<JobView> {
    if (job.kind === "run_custom") {
      const result: NonNullable<JobView["result"]> = {
        compile: raw.compile,
        ...(raw.custom ? { custom: raw.custom } : {}),
      };
      await this.repo.markJobCompleted(job.id, {
        result,
        earnedWeight: null,
        totalWeight: null,
      });
      return {
        jobId: job.id,
        kind: job.kind,
        status: "completed",
        language: job.language,
        result,
      };
    }

    // Reconstruct ordered tests for scoring / sample display
    let origTests: Array<{
      id: string;
      input: string;
      expectedOutput: string;
      isSample: boolean;
      weight: number;
    }> = [];

    if (job.attemptId) {
      const att = await this.repo.findAttemptSnapshotForJob(job.attemptId);
      const snap = att?.quizVersion.snapshot as unknown as Snapshot | undefined;
      const cq = snap?.codingQuestions?.find((c) => c.id === job.codingQuestionId);
      if (cq) {
        const sorted = [...cq.tests].sort((a, b) => a.position - b.position);
        origTests = job.kind === "run_samples" ? sorted.filter((t) => t.isSample) : sorted;
      }
    } else {
      const cq = await this.repo.findCodingQuestionWithTests(job.codingQuestionId);
      if (cq) {
        origTests = [...cq.tests].sort((a, b) => a.position - b.position);
      }
    }

    const runnerTests = raw.tests ?? [];
    if (job.kind === "submit") {
      let earnedWeight = 0;
      let totalWeight = job.totalWeight ?? 0;
      if (totalWeight === 0 && origTests.length > 0) {
        totalWeight = origTests.reduce((acc, t) => acc + t.weight, 0);
      }

      const tests = runnerTests.map((rt, index) => {
        const orig = origTests[index];
        if (rt.verdict === "accepted" && orig) {
          earnedWeight += orig.weight;
        }
        // Student-safe: index, verdict, timeMs ONLY (§5.3, §6.3)
        return {
          index,
          verdict: rt.verdict,
          timeMs: rt.timeMs,
        };
      });

      const result: NonNullable<JobView["result"]> = {
        compile: raw.compile,
        tests,
      };
      await this.repo.markJobCompleted(job.id, {
        result,
        earnedWeight,
        totalWeight,
      });
      logger.info(
        { jobId: job.id, kind: job.kind, earnedWeight, totalWeight },
        "Coding submit job completed",
      );
      return {
        jobId: job.id,
        kind: job.kind,
        status: "completed",
        language: job.language,
        earnedWeight,
        totalWeight,
        result,
      };
    }

    // run_samples or reference_check: include input, expectedOutput, stdout, stderr
    let earnedWeight: number | null = null;
    let totalWeight: number | null = job.totalWeight;
    if (job.kind === "reference_check") {
      earnedWeight = 0;
      if (totalWeight === null) {
        totalWeight = origTests.reduce((acc, t) => acc + t.weight, 0);
      }
    }

    const tests = runnerTests.map((rt, index) => {
      const orig = origTests[index];
      if (job.kind === "reference_check" && rt.verdict === "accepted" && orig) {
        earnedWeight = (earnedWeight ?? 0) + orig.weight;
      }
      return {
        index,
        verdict: rt.verdict,
        timeMs: rt.timeMs,
        input: orig?.input ?? "",
        expectedOutput: orig?.expectedOutput ?? "",
        stdout: rt.stdout ?? "",
        stderr: rt.stderr ?? "",
      };
    });

    const result: NonNullable<JobView["result"]> = {
      compile: raw.compile,
      tests,
    };
    await this.repo.markJobCompleted(job.id, {
      result,
      earnedWeight,
      totalWeight,
    });
    return {
      jobId: job.id,
      kind: job.kind,
      status: "completed",
      language: job.language,
      ...(earnedWeight !== null ? { earnedWeight } : {}),
      ...(totalWeight !== null ? { totalWeight } : {}),
      result,
    };
  }
}
