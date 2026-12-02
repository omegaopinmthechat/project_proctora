import type { RequestHandler } from "express";
import { QuizLifecycleService } from "./quiz.lifecycle.service.js";
import { validateBody } from "../../middleware/validate.js";
import { RevisionBodySchema } from "./quiz.schema.js";

export class QuizLifecycleController {
  private service = new QuizLifecycleService();

  publishQuiz: RequestHandler = async (req, res) => {
    const userId = req.user!.id;
    const quiz = await this.service.publishQuiz(
      req.params.id as string,
      userId,
      req.body.revision,
      res.locals.idempotencyKey
        ? {
            userId,
            key: res.locals.idempotencyKey as string,
            route: res.locals.idempotencyRoute as string,
            requestHash: res.locals.idempotencyBodyHash as string,
          }
        : undefined,
    );
    res.json({ data: quiz });
  };

  unpublishQuiz: RequestHandler = async (req, res) => {
    const quiz = await this.service.unpublishQuiz(
      req.params.id as string,
      req.user!.id,
      req.body.revision,
    );
    res.json({ data: quiz });
  };

  archiveQuiz: RequestHandler = async (req, res) => {
    const quiz = await this.service.archiveQuiz(
      req.params.id as string,
      req.user!.id,
      req.body.revision,
    );
    res.json({ data: quiz });
  };

  unarchiveQuiz: RequestHandler = async (req, res) => {
    const quiz = await this.service.unarchiveQuiz(
      req.params.id as string,
      req.user!.id,
      req.body.revision,
    );
    res.json({ data: quiz });
  };
}

export const quizLifecycleController = new QuizLifecycleController();

export const publishQuizHandler = [
  validateBody(RevisionBodySchema),
  quizLifecycleController.publishQuiz,
];

export const unpublishQuizHandler = [
  validateBody(RevisionBodySchema),
  quizLifecycleController.unpublishQuiz,
];

export const archiveQuizHandler = [
  validateBody(RevisionBodySchema),
  quizLifecycleController.archiveQuiz,
];

export const unarchiveQuizHandler = [
  validateBody(RevisionBodySchema),
  quizLifecycleController.unarchiveQuiz,
];
