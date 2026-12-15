import type { RequestHandler } from "express";
import type { ZodType } from "zod";
import { QuizService } from "./quiz.service.js";
import { validateBody } from "../../middleware/validate.js";
import { QuizValidationError } from "./quiz.errors.js";
import {
  CreateQuizBodySchema,
  PatchQuizBodySchema,
  AddQuestionsBodySchema,
  PatchQuestionBodySchema,
  ReorderQuestionsBodySchema,
  QuizListQuerySchema,
  RevisionBodySchema,
} from "./quiz.schema.js";
import {
  AddCodingQuestionsBodySchema,
  PatchCodingQuestionBodySchema,
  ReorderCodingQuestionsBodySchema,
} from "../coding/coding.schema.js";
import { buildMeta } from "../../core/utils/pagination.js";
import { prisma } from "../../config/database.js";

/**
 * Validates create/patch quiz bodies and elevates `allowedEmailDomains` failures
 * to HTTP 422 `VALIDATION_ERROR` per BULK_IMPORT_SPEC §8.
 */
function validateQuizSettingsBody(schema: ZodType): RequestHandler {
  return (req, _res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const domainIssue = result.error.issues.find(
        (issue) => issue.path[0] === "allowedEmailDomains",
      );
      if (domainIssue) {
        const details = result.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        }));
        return next(new QuizValidationError(domainIssue.message, details));
      }
      return next(result.error);
    }
    req.body = result.data;
    next();
  };
}

export class QuizController {
  private service = new QuizService();

  createQuiz: RequestHandler = async (req, res) => {
    const userId = req.user!.id;
    const body = req.body;
    const { questions = [], codingQuestions = [], ...settings } = body;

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
      codingQuestions,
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

  getQuizQr: RequestHandler = async (req, res) => {
    const { png, filename, shareUrl } = await this.service.getQuizQr(
      req.params.id as string,
      req.user!.id,
    );
    const isDownload = req.query.download === "1" || req.query.download === "true";
    res.setHeader("Content-Type", "image/png");
    res.setHeader(
      "Content-Disposition",
      `${isDownload ? "attachment" : "inline"}; filename="${filename}"`,
    );
    res.setHeader("Cache-Control", "private, max-age=300");
    res.setHeader("X-Quiz-Share-Url", shareUrl);
    res.setHeader("Vary", "Origin");
    res.send(png);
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

  addCodingQuestions: RequestHandler = async (req, res) => {
    const quiz = await this.service.addCodingQuestions(
      req.params.id as string,
      req.user!.id,
      req.body,
    );
    res.status(201).json({ data: quiz });
  };

  updateCodingQuestion: RequestHandler = async (req, res) => {
    const quiz = await this.service.updateCodingQuestion(
      req.params.id as string,
      req.params.cqId as string,
      req.user!.id,
      req.body,
    );
    res.json({ data: quiz });
  };

  deleteCodingQuestion: RequestHandler = async (req, res) => {
    const quiz = await this.service.deleteCodingQuestion(
      req.params.id as string,
      req.params.cqId as string,
      req.user!.id,
      req.body.revision,
    );
    res.json({ data: quiz });
  };

  reorderCodingQuestions: RequestHandler = async (req, res) => {
    const quiz = await this.service.reorderCodingQuestions(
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
  validateQuizSettingsBody(CreateQuizBodySchema),
  quizController.createQuiz,
];

export const getQuizHandler = quizController.getQuiz;
export const getQuizQrHandler = quizController.getQuizQr;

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
  validateQuizSettingsBody(PatchQuizBodySchema),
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

export const addCodingQuestionsHandler = [
  validateBody(AddCodingQuestionsBodySchema),
  quizController.addCodingQuestions,
];

export const updateCodingQuestionHandler = [
  validateBody(PatchCodingQuestionBodySchema),
  quizController.updateCodingQuestion,
];

export const deleteCodingQuestionHandler = [
  validateBody(RevisionBodySchema),
  quizController.deleteCodingQuestion,
];

export const reorderCodingQuestionsHandler = [
  validateBody(ReorderCodingQuestionsBodySchema),
  quizController.reorderCodingQuestions,
];
