import type { RequestHandler } from "express";
import { QuizAnalyticsService } from "./quiz.analytics.service.js";
import { buildMeta } from "../../core/utils/pagination.js";
import { QuizAttemptsQuerySchema, StatsQuerySchema } from "./quiz.schema.js";
import { ExtendedProctorReviewBodySchema } from "../attempts/enforcement.schema.js";
import { QuizValidationError } from "./quiz.errors.js";

export class QuizAnalyticsController {
  private service = new QuizAnalyticsService();

  listQuizAttempts: RequestHandler = async (req, res) => {
    const parsed = QuizAttemptsQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw new QuizValidationError("Invalid query parameters", parsed.error.issues);
    }
    const { page, pageSize, versionNumber } = parsed.data;
    const { attempts, total } = await this.service.listQuizAttempts(
      req.params.id as string,
      req.user!.id,
      { page, pageSize, versionNumber },
    );

    res.json({
      data: attempts,
      meta: buildMeta(page, pageSize, total),
    });
  };

  getQuizAttemptDetail: RequestHandler = async (req, res) => {
    const detail = await this.service.getQuizAttemptDetail(
      req.params.id as string,
      req.params.attemptId as string,
      req.user!.id,
    );
    res.json({ data: detail });
  };

  getQuizStats: RequestHandler = async (req, res) => {
    const parsed = StatsQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw new QuizValidationError("Invalid stats query parameters", parsed.error.issues);
    }
    const stats = await this.service.getQuizStats(
      req.params.id as string,
      req.user!.id,
      parsed.data.versionNumber,
    );
    res.json({ data: stats });
  };

  reviewProctorAttempt: RequestHandler = async (req, res) => {
    const parsed = ExtendedProctorReviewBodySchema.safeParse(req.body);
    if (!parsed.success) {
      throw new QuizValidationError("Invalid proctor review body", parsed.error.issues);
    }
    const detail = await this.service.reviewProctorAttempt(
      req.params.id as string,
      req.params.attemptId as string,
      req.user!.id,
      parsed.data.action,
    );
    res.json({ data: detail });
  };

  grantFreshAttempt: RequestHandler = async (req, res) => {
    const result = await this.service.grantFreshAttempt(
      req.params.id as string,
      req.params.attemptId as string,
      req.user!.id,
    );
    res.json({ data: result });
  };
}

export const quizAnalyticsController = new QuizAnalyticsController();

export const listQuizAttemptsHandler = quizAnalyticsController.listQuizAttempts;
export const getQuizAttemptDetailHandler = quizAnalyticsController.getQuizAttemptDetail;
export const getQuizStatsHandler = quizAnalyticsController.getQuizStats;
export const reviewProctorAttemptHandler = quizAnalyticsController.reviewProctorAttempt;
export const grantFreshAttemptHandler = quizAnalyticsController.grantFreshAttempt;
