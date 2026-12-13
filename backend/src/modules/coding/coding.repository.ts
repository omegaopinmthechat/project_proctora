import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../config/database.js";
import {
  RUNNER_STATUS_CACHE_ID,
  type CodeJobKind,
  type CodeLanguage,
} from "./coding.constants.js";
import { JobInProgressError } from "./coding.errors.js";

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "P2002"
  );
}

export class CodingRepository {
  async getRunnerStatusCache() {
    return prisma.runnerStatusCache.findUnique({
      where: { id: RUNNER_STATUS_CACHE_ID },
    });
  }

  async upsertRunnerStatusReady(checkedAt: Date) {
    return prisma.runnerStatusCache.upsert({
      where: { id: RUNNER_STATUS_CACHE_ID },
      update: { state: "ready", checkedAt },
      create: { id: RUNNER_STATUS_CACHE_ID, state: "ready", checkedAt },
    });
  }

  async clearRunnerStatusCache() {
    await prisma.runnerStatusCache.deleteMany({
      where: { id: RUNNER_STATUS_CACHE_ID },
    });
  }

  async findInFlightSubmitJob(attemptId: string, codingQuestionId: string) {
    return prisma.codeJob.findFirst({
      where: {
        attemptId,
        codingQuestionId,
        kind: "submit",
        status: { in: ["queued", "running"] },
      },
      select: { id: true },
    });
  }

  async createCodeJob(data: {
    attemptId: string | null;
    quizId: string;
    userId: string;
    codingQuestionId: string;
    language: CodeLanguage;
    kind: CodeJobKind;
    code: string | null;
    totalWeight: number | null;
  }) {
    try {
      return await prisma.codeJob.create({
        data: {
          attemptId: data.attemptId,
          quizId: data.quizId,
          userId: data.userId,
          codingQuestionId: data.codingQuestionId,
          language: data.language,
          kind: data.kind,
          code: data.code,
          totalWeight: data.totalWeight,
          status: "queued",
        },
      });
    } catch (error) {
      if (isUniqueViolation(error) && data.kind === "submit") {
        throw new JobInProgressError();
      }
      throw error;
    }
  }

  async setRunnerJobId(jobId: string, runnerJobId: string) {
    return prisma.codeJob.update({
      where: { id: jobId },
      data: { runnerJobId },
    });
  }

  async markJobFailed(
    jobId: string,
    error: "runner_restarted" | "runner_unavailable" | "timeout" | "runner_busy",
  ) {
    return prisma.codeJob.updateMany({
      where: { id: jobId, status: { in: ["queued", "running"] } },
      data: {
        status: "failed",
        error,
        completedAt: new Date(),
      },
    });
  }

  async markJobRunning(jobId: string) {
    await prisma.codeJob.updateMany({
      where: { id: jobId, status: "queued" },
      data: { status: "running" },
    });
  }

  async markJobCompleted(
    jobId: string,
    data: {
      result: unknown;
      earnedWeight: number | null;
      totalWeight: number | null;
    },
  ) {
    await prisma.codeJob.updateMany({
      where: { id: jobId, status: { in: ["queued", "running"] } },
      data: {
        status: "completed",
        result: data.result as Prisma.InputJsonValue,
        earnedWeight: data.earnedWeight,
        totalWeight: data.totalWeight,
        completedAt: new Date(),
      },
    });
  }

  async findCodeJobById(jobId: string) {
    return prisma.codeJob.findUnique({
      where: { id: jobId },
    });
  }

  async findAttemptSnapshotForJob(attemptId: string) {
    return prisma.attempt.findUnique({
      where: { id: attemptId },
      select: {
        quizVersion: { select: { snapshot: true } },
      },
    });
  }

  async findCodingQuestionWithTests(codingQuestionId: string) {
    return prisma.codingQuestion.findUnique({
      where: { id: codingQuestionId },
      include: { tests: { orderBy: { position: "asc" } } },
    });
  }
}
