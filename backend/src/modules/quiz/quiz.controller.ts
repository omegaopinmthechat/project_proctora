import type { RequestHandler } from "express";
import { QuizService } from "./quiz.service.js";
import { validateBody } from "../../middleware/validate.js";
import {
  CreateQuizBodySchema,
  PatchQuizBodySchema,
  AddQuestionsBodySchema,
  PatchQuestionBodySchema,
  ReorderQuestionsBodySchema,
  QuizListQuerySchema,
  RevisionBodySchema,
} from "./quiz.schema.js";
import { buildMeta } from "../../core/utils/pagination.js";
import { prisma } from "../../config/database.js";

export class QuizController {
  private service = new QuizService();

  createQuiz: RequestHandler = async (req, res) => {
    const userId = req.user!.id;
    const body = req.body;
    const { questions = [], ...settings } = body;

    const quiz = await this.service.createQuiz(
      userId,
      settings,
      questions,
      res.locals.idempotencyKey
        ? {
            key: res.locals.idempotencyKey as string,
            route: res.locals.idempotencyRoute as string,
            requestHash: res.locals.idempotencyBodyHash as string,
            responseStatus: 201,
            responseBody: { data: null }, // Placeholder, will be updated in transaction
          }
        : undefined,
    );

    res.status(201).json({ data: quiz });
  };

  getQuiz: RequestHandler = async (req, res) => {
    const quiz = await this.service.getQuiz(req.params.id as string, req.user!.id);
    res.json({
      data: {
        ...quiz,
        hasUnpublishedChanges:
          quiz.publishedRevision !== null && quiz.revision > quiz.publishedRevision,
      },
    });
  };

  listQuizzes: RequestHandler = async (req, res) => {
    const { page, pageSize, status, includeArchived } = QuizListQuerySchema.parse(req.query);
    const { quizzes, total } = await this.service.listQuizzes(req.user!.id, {
      page,
      pageSize,
      status,
      includeArchived,
    });

    const enriched = quizzes.map((q) => ({
      ...q,
      hasUnpublishedChanges: q.publishedRevision !== null && q.revision > q.publishedRevision,
    }));

    res.json({
      data: enriched,
      meta: buildMeta(page, pageSize, total),
    });
  };

  updateQuiz: RequestHandler = async (req, res) => {
    const quiz = await this.service.updateQuiz(
      req.params.id as string,
      req.user!.id,
      req.body,
    );
    res.json({ data: quiz });
  };

  deleteQuiz: RequestHandler = async (req, res) => {
    const result = await this.service.deleteQuiz(
      req.params.id as string,
      req.user!.id,
      req.body.revision,
    );
    res.json({ data: result });
  };

  addQuestions: RequestHandler = async (req, res) => {
    const quiz = await this.service.addQuestions(
      req.params.id as string,
      req.user!.id,
      req.body,
    );
    res.status(201).json({ data: quiz });
  };

  updateQuestion: RequestHandler = async (req, res) => {
    const quiz = await this.service.updateQuestion(
      req.params.id as string,
      req.params.questionId as string,
      req.user!.id,
      req.body,
    );
    res.json({ data: quiz });
  };

  deleteQuestion: RequestHandler = async (req, res) => {
    const quiz = await this.service.deleteQuestion(
      req.params.id as string,
      req.params.questionId as string,
      req.user!.id,
      req.body.revision,
    );
    res.json({ data: quiz });
  };

  reorderQuestions: RequestHandler = async (req, res) => {
    const quiz = await this.service.reorderQuestions(
      req.params.id as string,
      req.user!.id,
      req.body,
    );
    res.json({ data: quiz });
  };
}

export const quizController = new QuizController();

// Route handlers with validation
export const createQuizHandler = [
  validateBody(CreateQuizBodySchema),
  quizController.createQuiz,
];

export const getQuizHandler = quizController.getQuiz;

export const listQuizzesHandler = [
  (req: any, res: any, next: any) => {
    const result = QuizListQuerySchema.safeParse(req.query);
    if (!result.success) {
      return res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Invalid query parameters" } });
    }
    next();
  },
  quizController.listQuizzes,
];

export const updateQuizHandler = [
  validateBody(PatchQuizBodySchema),
  quizController.updateQuiz,
];

export const deleteQuizHandler = [
  validateBody(RevisionBodySchema),
  quizController.deleteQuiz,
];

export const addQuestionsHandler = [
  validateBody(AddQuestionsBodySchema),
  quizController.addQuestions,
];

export const updateQuestionHandler = [
  validateBody(PatchQuestionBodySchema),
  quizController.updateQuestion,
];

export const deleteQuestionHandler = [
  validateBody(RevisionBodySchema),
  quizController.deleteQuestion,
];

export const reorderQuestionsHandler = [
  validateBody(ReorderQuestionsBodySchema),
  quizController.reorderQuestions,
];
