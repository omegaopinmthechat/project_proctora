import type { Request, RequestHandler } from "express";
import { z } from "zod";
import { EXAM_TAB_HEADER } from "../attempts/enforcement.constants.js";
import { QuizValidationError } from "../quiz/quiz.errors.js";
import { CodingService } from "./coding.service.js";
import {
  EmptyStrictBodySchema,
  RunCustomBodySchema,
  RunTestsBodySchema,
} from "./coding.schema.js";

const examTabUuidSchema = z.string().uuid();

function extractExamTabId(req: Request): string | undefined {
  const raw = req.header(EXAM_TAB_HEADER)?.trim();
  if (!raw) return undefined;
  return examTabUuidSchema.safeParse(raw).success ? raw : undefined;
}

export class CodingController {
  private service = new CodingService();

  getRunnerStatus: RequestHandler = async (_req, res) => {
    const status = await this.service.getRunnerStatus();
    res.json({ data: status });
  };

  getJobStatus: RequestHandler = async (req, res) => {
    const data = await this.service.getJobStatus(
      req.params.jobId as string,
      req.user!.id,
    );
    res.json({ data });
  };

  runCustom: RequestHandler = async (req, res) => {
    const parsed = RunCustomBodySchema.safeParse(req.body);
    if (!parsed.success) {
      throw new QuizValidationError(
        parsed.error.issues[0]?.message ?? "Invalid run request",
        parsed.error.issues,
      );
    }
    const data = await this.service.enqueueAttemptJob({
      attemptId: req.params.attemptId as string,
      cqId: req.params.cqId as string,
      userId: req.user!.id,
      kind: "run_custom",
      language: parsed.data.language,
      code: parsed.data.code,
      stdin: parsed.data.stdin,
      context: { sid: req.user!.sid, examTabId: extractExamTabId(req) },
    });
    res.status(202).json({ data });
  };

  runSamples: RequestHandler = async (req, res) => {
    const parsed = RunTestsBodySchema.safeParse(req.body);
    if (!parsed.success) {
      throw new QuizValidationError(
        parsed.error.issues[0]?.message ?? "Invalid sample-run request",
        parsed.error.issues,
      );
    }
    const data = await this.service.enqueueAttemptJob({
      attemptId: req.params.attemptId as string,
      cqId: req.params.cqId as string,
      userId: req.user!.id,
      kind: "run_samples",
      language: parsed.data.language,
      code: parsed.data.code,
      context: { sid: req.user!.sid, examTabId: extractExamTabId(req) },
    });
    res.status(202).json({ data });
  };

  submitCode: RequestHandler = async (req, res) => {
    const parsed = RunTestsBodySchema.safeParse(req.body);
    if (!parsed.success) {
      throw new QuizValidationError(
        parsed.error.issues[0]?.message ?? "Invalid submission request",
        parsed.error.issues,
      );
    }
    const data = await this.service.enqueueAttemptJob({
      attemptId: req.params.attemptId as string,
      cqId: req.params.cqId as string,
      userId: req.user!.id,
      kind: "submit",
      language: parsed.data.language,
      code: parsed.data.code,
      context: { sid: req.user!.sid, examTabId: extractExamTabId(req) },
    });
    res.status(202).json({ data });
  };

  referenceRun: RequestHandler = async (req, res) => {
    const parsed = EmptyStrictBodySchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      throw new QuizValidationError("reference-run body must be empty", parsed.error.issues);
    }
    const data = await this.service.enqueueReferenceRun({
      quizId: req.params.id as string,
      cqId: req.params.cqId as string,
      ownerId: req.user!.id,
    });
    res.status(202).json({ data });
  };
}

export const codingController = new CodingController();

export const getRunnerStatusHandler = codingController.getRunnerStatus;
export const getJobStatusHandler = codingController.getJobStatus;
export const runCustomHandler = codingController.runCustom;
export const runSamplesHandler = codingController.runSamples;
export const submitCodeHandler = codingController.submitCode;
export const referenceRunHandler = codingController.referenceRun;
