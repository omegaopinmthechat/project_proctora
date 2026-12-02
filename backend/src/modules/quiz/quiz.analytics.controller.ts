import type { RequestHandler } from "express";
import { QuizAnalyticsService } from "./quiz.analytics.service.js";
import { buildMeta } from "../../core/utils/pagination.js";
import { PaginationSchema, StatsQuerySchema } from "./quiz.schema.js";
import { QuizValidationError } from "./quiz.errors.js";

export class QuizAnalyticsController {
  private service = new QuizAnalyticsService();

  listQuizAttempts: RequestHandler = async (req, res) => {
    const parsed = PaginationSchema.safeParse(req.query);
    if (!parsed.success) {
      throw new QuizValidationError("Invalid pagination parameters", parsed.error.issues);
    }
    const { page, pageSize } = parsed.data;
    const { attempts, total } = await this.service.listQuizAttempts(
      req.params.id as string,
      req.user!.id,
      { page, pageSize },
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
}

export const quizAnalyticsController = new QuizAnalyticsController();

export const listQuizAttemptsHandler = quizAnalyticsController.listQuizAttempts;
export const getQuizAttemptDetailHandler = quizAnalyticsController.getQuizAttemptDetail;
export const getQuizStatsHandler = quizAnalyticsController.getQuizStats;
