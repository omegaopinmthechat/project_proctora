import type { RequestHandler } from "express";
import { QuizDiscoveryService } from "./quiz.discovery.service.js";
import { buildMeta } from "../../core/utils/pagination.js";
import { PaginationSchema } from "./quiz.schema.js";
import { QuizValidationError } from "./quiz.errors.js";

export class QuizDiscoveryController {
  private service = new QuizDiscoveryService();

  getQuizBySlug: RequestHandler = async (req, res) => {
    const quiz = await this.service.getQuizBySlug(
      req.params.slug as string,
      req.user!.id,
    );
    res.json({ data: quiz });
  };

  listPublicQuizzes: RequestHandler = async (req, res) => {
    const parsed = PaginationSchema.safeParse(req.query);
    if (!parsed.success) {
      throw new QuizValidationError("Invalid pagination parameters", parsed.error.issues);
    }
    const { page, pageSize } = parsed.data;
    const { quizzes, total } = await this.service.listPublicQuizzes(
      req.user!.id,
      { page, pageSize },
    );
    res.json({
      data: quizzes,
      meta: buildMeta(page, pageSize, total),
    });
  };
}

export const quizDiscoveryController = new QuizDiscoveryController();

export const getQuizBySlugHandler = quizDiscoveryController.getQuizBySlug;
export const listPublicQuizzesHandler = quizDiscoveryController.listPublicQuizzes;
