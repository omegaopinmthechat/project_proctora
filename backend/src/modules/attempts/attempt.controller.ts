import type { Request, RequestHandler } from "express";
import { z } from "zod";
import { AttemptService } from "./attempt.service.js";
import { validateBody } from "../../middleware/validate.js";
import { buildMeta } from "../../core/utils/pagination.js";
import {
  AutoSubmitAnswersBodySchema,
  AutosaveAnswerBodySchema,
  PaginationSchema,
  SubmitAttemptBodySchema,
} from "../quiz/quiz.schema.js";
import { ProctorEventsBodySchema, StartAttemptBodySchema } from "./proctor.schema.js";
import { TerminateAttemptBodySchema } from "./enforcement.schema.js";
import { EXAM_TAB_HEADER } from "./enforcement.constants.js";
import { QuizValidationError } from "../quiz/quiz.errors.js";
import {
  CodeLanguageParamSchema,
  FinishSectionBodySchema,
  SaveCodeDraftBodySchema,
} from "../coding/coding.schema.js";

const examTabUuidSchema = z.string().uuid();

function extractExamTabId(req: Request): string | undefined {
  const raw = req.header(EXAM_TAB_HEADER)?.trim();
  if (!raw) return undefined;
  return examTabUuidSchema.safeParse(raw).success ? raw : undefined;
}

function extractDeviceHeaders(req: Request) {
  return {
    userAgent: req.header("user-agent") ?? undefined,
    secChUaMobile: req.header("sec-ch-ua-mobile") ?? undefined,
  };
}

export class AttemptController {
  private service = new AttemptService();

  startAttempt: RequestHandler = async (req, res) => {
    const rawBody = req.body === undefined ? {} : req.body;
    const parsed = StartAttemptBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new QuizValidationError("Invalid start attempt body", parsed.error.issues);
    }

    const { attempt, resumed } = await this.service.startAttempt(
      req.params.id as string,
      req.user!.id,
      parsed.data,
      {
        sid: req.user!.sid,
        examTabId: extractExamTabId(req),
        headers: extractDeviceHeaders(req),
      },
    );

    const payload = await this.service.buildTakerAttemptWithJobs(attempt, resumed);
    res.status(resumed ? 200 : 201).json({ data: payload });
  };

  getAttempt: RequestHandler = async (req, res) => {
    const attempt = await this.service.getAttempt(
      req.params.attemptId as string,
      req.user!.id,
      {
        sid: req.user!.sid,
        examTabId: extractExamTabId(req),
      },
    );

    if (attempt.status === "in_progress") {
      res.json({ data: await this.service.buildTakerAttemptWithJobs(attempt) });
    } else {
      res.json({ data: await this.service.buildResultWithJobs(attempt) });
    }
  };

  getActiveExamAttempt: RequestHandler = async (req, res) => {
    const data = await this.service.getActiveExamAttempt(
      req.user!.id,
      req.user!.sid,
    );
    res.json({ data });
  };

  terminateAttempt: RequestHandler = async (req, res) => {
    const rawBody = req.body === undefined ? {} : req.body;
    const parsed = TerminateAttemptBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new QuizValidationError("Invalid terminate attempt body", parsed.error.issues);
    }

    const result = await this.service.terminateAttempt(
      req.params.attemptId as string,
      req.user!.id,
      req.user!.sid,
    );
    res.json({ data: result });
  };

  autosaveAnswer: RequestHandler = async (req, res) => {
    const result = await this.service.autosaveAnswer(
      req.params.attemptId as string,
      req.params.questionId as string,
      req.user!.id,
      req.body.selectedOptionIds,
      {
        sid: req.user!.sid,
        examTabId: extractExamTabId(req),
      },
    );
    res.json({ data: result });
  };

  submitAttempt: RequestHandler = async (req, res) => {
    const rawBody = req.body === undefined ? {} : req.body;
    const parsed = SubmitAttemptBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new QuizValidationError("Invalid submit attempt body", parsed.error.issues);
    }

    const result = await this.service.submitAttempt(
      req.params.attemptId as string,
      req.user!.id,
      parsed.data.answers,
      {
        sid: req.user!.sid,
        examTabId: extractExamTabId(req),
      },
    );
    res.json({ data: result });
  };

  autoSubmitWithAnswers: RequestHandler = async (req, res) => {
    const parsed = AutoSubmitAnswersBodySchema.safeParse(req.body);
    if (!parsed.success) {
      throw new QuizValidationError("Invalid auto-submit answers", parsed.error.issues);
    }
    const result = await this.service.autoSubmitWithFinalAnswers(
      req.params.attemptId as string,
      req.user!.id,
      parsed.data.answers,
      {
        sid: req.user!.sid,
        examTabId: extractExamTabId(req),
      },
    );
    res.json({ data: result });
  };

  listUserAttempts: RequestHandler = async (req, res) => {
    const parsed = PaginationSchema.safeParse(req.query);
    if (!parsed.success) {
      throw new QuizValidationError("Invalid pagination parameters", parsed.error.issues);
    }
    const { page, pageSize } = parsed.data;
    const { attempts, total } = await this.service.listUserAttempts(
      req.user!.id,
      { page, pageSize },
    );

    const enriched = attempts.map((attempt) => {
      const isFinalized = attempt.status !== "in_progress";
      return {
        attemptId: attempt.id,
        quizId: attempt.quizId,
        quizTitle: attempt.quiz.title,
        attemptNumber: attempt.attemptNumber,
        status: attempt.status,
        terminationReason: attempt.terminationReason ?? null,
        ...(isFinalized ? { score: attempt.score, maxScore: attempt.maxScore } : {}),
        startedAt: attempt.startedAt.toISOString(),
        ...(attempt.submittedAt ? { submittedAt: attempt.submittedAt.toISOString() } : {}),
      };
    });

    res.json({
      data: enriched,
      meta: buildMeta(page, pageSize, total),
    });
  };

  addProctorEvent: RequestHandler = async (req, res) => {
    const parsed = ProctorEventsBodySchema.safeParse(req.body);
    if (!parsed.success) {
      throw new QuizValidationError("Invalid proctor event body", parsed.error.issues);
    }

    const result = await this.service.addProctorEvent(
      req.params.attemptId as string,
      req.user!.id,
      {
        eventId: parsed.data.eventId,
        type: parsed.data.type,
        detail: parsed.data.detail,
        clientOccurredAt: parsed.data.clientOccurredAt
          ? new Date(parsed.data.clientOccurredAt)
          : undefined,
      },
      {
        sid: req.user!.sid,
        examTabId: extractExamTabId(req),
      },
    );
    res.status(200).json({ data: result });
  };

  getResult: RequestHandler = async (req, res) => {
    const result = await this.service.getAttemptResult(
      req.params.attemptId as string,
      req.user!.id,
    );
    res.json({ data: result });
  };

  finishSection: RequestHandler = async (req, res) => {
    const parsed = FinishSectionBodySchema.safeParse(req.body);
    if (!parsed.success) {
      throw new QuizValidationError("Invalid finish section body", parsed.error.issues);
    }
    const payload = await this.service.finishSection(
      req.params.attemptId as string,
      req.user!.id,
      parsed.data.section,
      {
        sid: req.user!.sid,
        examTabId: extractExamTabId(req),
      },
    );
    res.json({ data: payload });
  };

  saveCodeDraft: RequestHandler = async (req, res) => {
    const langParsed = CodeLanguageParamSchema.safeParse(req.params.language);
    if (!langParsed.success) {
      throw new QuizValidationError("Invalid language parameter");
    }
    const parsed = SaveCodeDraftBodySchema.safeParse(req.body);
    if (!parsed.success) {
      throw new QuizValidationError(
        parsed.error.issues[0]?.message ?? "Invalid code draft body",
        parsed.error.issues,
      );
    }

    const data = await this.service.saveCodeDraft(
      req.params.attemptId as string,
      req.params.cqId as string,
      langParsed.data,
      req.user!.id,
      parsed.data.code,
      {
        sid: req.user!.sid,
        examTabId: extractExamTabId(req),
      },
    );
    res.json({ data });
  };
}

export const attemptController = new AttemptController();

export const startAttemptHandler = attemptController.startAttempt;
export const getActiveExamAttemptHandler = attemptController.getActiveExamAttempt;
export const getAttemptHandler = attemptController.getAttempt;
export const terminateAttemptHandler = attemptController.terminateAttempt;
export const autosaveAnswerHandler = [
  validateBody(AutosaveAnswerBodySchema),
  attemptController.autosaveAnswer,
];
export const submitAttemptHandler = attemptController.submitAttempt;
export const autoSubmitWithAnswersHandler = attemptController.autoSubmitWithAnswers;
export const listUserAttemptsHandler = attemptController.listUserAttempts;
export const addProctorEventHandler = [attemptController.addProctorEvent];
export const getResultHandler = attemptController.getResult;
export const finishSectionHandler = attemptController.finishSection;
export const saveCodeDraftHandler = attemptController.saveCodeDraft;
