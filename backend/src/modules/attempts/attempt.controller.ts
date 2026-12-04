import type { RequestHandler } from "express";
import { AttemptService } from "./attempt.service.js";
import { validateBody } from "../../middleware/validate.js";
import { buildMeta } from "../../core/utils/pagination.js";
import {
  AutoSubmitAnswersBodySchema,
  AutosaveAnswerBodySchema,
  PaginationSchema,
} from "../quiz/quiz.schema.js";
import { ProctorEventsBodySchema, StartAttemptBodySchema } from "./proctor.schema.js";
import { QuizValidationError } from "../quiz/quiz.errors.js";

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
    );

    const payload = this.service.buildTakerAttempt(attempt, resumed);
    res.status(resumed ? 200 : 201).json({ data: payload });
  };

  getAttempt: RequestHandler = async (req, res) => {
    const attempt = await this.service.getAttempt(
      req.params.attemptId as string,
      req.user!.id,
    );

    if (attempt.status === "in_progress") {
      res.json({ data: this.service.buildTakerAttempt(attempt) });
    } else {
      res.json({ data: this.service.buildResult(attempt) });
    }
  };

  autosaveAnswer: RequestHandler = async (req, res) => {
    const result = await this.service.autosaveAnswer(
      req.params.attemptId as string,
      req.params.questionId as string,
      req.user!.id,
      req.body.selectedOptionIds,
    );
    res.json({ data: result });
  };

  submitAttempt: RequestHandler = async (req, res) => {
    const result = await this.service.submitAttempt(
      req.params.attemptId as string,
      req.user!.id,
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
}

export const attemptController = new AttemptController();

export const startAttemptHandler = attemptController.startAttempt;
export const getAttemptHandler = attemptController.getAttempt;
export const autosaveAnswerHandler = [
  validateBody(AutosaveAnswerBodySchema),
  attemptController.autosaveAnswer,
];
export const submitAttemptHandler = attemptController.submitAttempt;
export const autoSubmitWithAnswersHandler = attemptController.autoSubmitWithAnswers;
export const listUserAttemptsHandler = attemptController.listUserAttempts;
export const addProctorEventHandler = [attemptController.addProctorEvent];
export const getResultHandler = attemptController.getResult;
