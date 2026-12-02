import type { RequestHandler } from "express";
import { AttemptService } from "./attempt.service.js";
import { validateBody } from "../../middleware/validate.js";
import { buildMeta } from "../../core/utils/pagination.js";
import {
  AutosaveAnswerBodySchema,
  ProctorEventBodySchema,
  PaginationSchema,
} from "../quiz/quiz.schema.js";
import { QuizValidationError } from "../quiz/quiz.errors.js";

export class AttemptController {
  private service = new AttemptService();

  startAttempt: RequestHandler = async (req, res) => {
    const { attempt, resumed } = await this.service.startAttempt(
      req.params.id as string,
      req.user!.id,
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
    const result = await this.service.addProctorEvent(
      req.params.attemptId as string,
      req.user!.id,
      req.body.type,
      req.body.clientOccurredAt ? new Date(req.body.clientOccurredAt) : undefined,
    );
    res.status(202).json({ data: result });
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
export const listUserAttemptsHandler = attemptController.listUserAttempts;
export const addProctorEventHandler = [
  validateBody(ProctorEventBodySchema),
  attemptController.addProctorEvent,
];
export const getResultHandler = attemptController.getResult;
