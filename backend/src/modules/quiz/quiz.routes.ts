import { Router, type RequestParamHandler } from "express";
import { z } from "zod";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { idempotencyMiddleware } from "../../middleware/idempotency.js";
import { rateLimit } from "../../middleware/rateLimit.js";
import {
  RATE_LIMIT_QUIZ_WRITES,
  RATE_LIMIT_START_ATTEMPT,
} from "./quiz.constants.js";
import { QuizValidationError } from "./quiz.errors.js";
import {
  createQuizHandler,
  getQuizHandler,
  getQuizQrHandler,
  listQuizzesHandler,
  updateQuizHandler,
  deleteQuizHandler,
  addQuestionsHandler,
  updateQuestionHandler,
  deleteQuestionHandler,
  reorderQuestionsHandler,
  addCodingQuestionsHandler,
  updateCodingQuestionHandler,
  deleteCodingQuestionHandler,
  reorderCodingQuestionsHandler,
} from "./quiz.controller.js";
import {
  publishQuizHandler,
  unpublishQuizHandler,
  archiveQuizHandler,
  unarchiveQuizHandler,
} from "./quiz.lifecycle.controller.js";
import {
  getQuizBySlugHandler,
  listPublicQuizzesHandler,
} from "./quiz.discovery.controller.js";
import {
  listQuizAttemptsHandler,
  getQuizAttemptDetailHandler,
  getQuizStatsHandler,
  reviewProctorAttemptHandler,
  grantFreshAttemptHandler,
} from "./quiz.analytics.controller.js";
import { startAttemptHandler } from "../attempts/attempt.controller.js";
import { RATE_LIMIT_CODING_REFERENCE_RUN } from "../coding/coding.constants.js";
import { referenceRunHandler } from "../coding/coding.controller.js";

export const quizRouter = Router();

const uuidSchema = z.string().uuid();
const validateUuidParam: RequestParamHandler = (_req, _res, next, val) => {
  if (!uuidSchema.safeParse(val).success) {
    return next(new QuizValidationError("Invalid UUID parameter"));
  }
  next();
};

quizRouter.param("id", validateUuidParam);
quizRouter.param("questionId", validateUuidParam);
quizRouter.param("cqId", validateUuidParam);
quizRouter.param("attemptId", validateUuidParam);

// All quiz routes require authentication
quizRouter.use(requireAuth);

// Apply general quiz rate limiting
const quizWriteLimit = rateLimit("quiz_write", RATE_LIMIT_QUIZ_WRITES);

// Discovery routes (must come before /:id routes)
// GET /api/quizzes/public — public listing (eligible quizzes only)
quizRouter.get("/public", listPublicQuizzesHandler);

// GET /api/quizzes/s/:slug — get quiz by slug for takers
quizRouter.get("/s/:slug", getQuizBySlugHandler);

// POST /api/quizzes — create quiz with optional questions
quizRouter.post("/", quizWriteLimit, idempotencyMiddleware, ...createQuizHandler);

// GET /api/quizzes — list quizzes for owner
quizRouter.get("/", ...listQuizzesHandler);

// GET /api/quizzes/:id — get quiz with questions (owner only)
quizRouter.get("/:id", getQuizHandler);

// GET /api/quizzes/:id/qr — generate branded Proctora QR code PNG for quiz share URL (owner only)
quizRouter.get("/:id/qr", getQuizQrHandler);

// PATCH /api/quizzes/:id — update quiz settings
quizRouter.patch("/:id", quizWriteLimit, ...updateQuizHandler);

// DELETE /api/quizzes/:id — soft delete
quizRouter.delete("/:id", quizWriteLimit, ...deleteQuizHandler);

// POST /api/quizzes/:id/questions — batch add questions
quizRouter.post("/:id/questions", quizWriteLimit, ...addQuestionsHandler);

// PATCH /api/quizzes/:id/questions/:questionId — update single question
quizRouter.patch("/:id/questions/:questionId", quizWriteLimit, ...updateQuestionHandler);

// DELETE /api/quizzes/:id/questions/:questionId — delete question
quizRouter.delete("/:id/questions/:questionId", quizWriteLimit, ...deleteQuestionHandler);

// PUT /api/quizzes/:id/questions/order — reorder questions
quizRouter.put("/:id/questions/order", quizWriteLimit, ...reorderQuestionsHandler);

// POST /api/quizzes/:id/coding-questions — batch add coding questions
quizRouter.post("/:id/coding-questions", quizWriteLimit, ...addCodingQuestionsHandler);

// PUT /api/quizzes/:id/coding-questions/order — reorder coding questions (before :cqId)
quizRouter.put("/:id/coding-questions/order", quizWriteLimit, ...reorderCodingQuestionsHandler);

// PATCH /api/quizzes/:id/coding-questions/:cqId — update coding question & tests
quizRouter.patch("/:id/coding-questions/:cqId", quizWriteLimit, ...updateCodingQuestionHandler);

// DELETE /api/quizzes/:id/coding-questions/:cqId — delete coding question
quizRouter.delete("/:id/coding-questions/:cqId", quizWriteLimit, ...deleteCodingQuestionHandler);

// POST /api/quizzes/:id/coding-questions/:cqId/reference-run — run creator reference solution (6/min/user)
quizRouter.post(
  "/:id/coding-questions/:cqId/reference-run",
  rateLimit("reference_run", RATE_LIMIT_CODING_REFERENCE_RUN),
  referenceRunHandler,
);

// POST /api/quizzes/:id/publish — publish quiz
quizRouter.post("/:id/publish", quizWriteLimit, idempotencyMiddleware, ...publishQuizHandler);

// POST /api/quizzes/:id/unpublish — unpublish quiz
quizRouter.post("/:id/unpublish", quizWriteLimit, ...unpublishQuizHandler);

// POST /api/quizzes/:id/archive — archive quiz
quizRouter.post("/:id/archive", quizWriteLimit, ...archiveQuizHandler);

// POST /api/quizzes/:id/unarchive — unarchive quiz
quizRouter.post("/:id/unarchive", quizWriteLimit, ...unarchiveQuizHandler);

// POST /api/quizzes/:id/attempts — start or resume an attempt (10/min)
quizRouter.post(
  "/:id/attempts",
  rateLimit("start_attempt", RATE_LIMIT_START_ATTEMPT),
  startAttemptHandler,
);

// GET /api/quizzes/:id/attempts — creator attempt list (owner only)
quizRouter.get("/:id/attempts", listQuizAttemptsHandler);

// GET /api/quizzes/:id/attempts/:attemptId — creator attempt detail + proctor events (owner only)
quizRouter.get("/:id/attempts/:attemptId", getQuizAttemptDetailHandler);

// POST /api/quizzes/:id/attempts/:attemptId/proctor-review — dismiss flag & grant extra attempt (owner only)
quizRouter.post(
  "/:id/attempts/:attemptId/proctor-review",
  quizWriteLimit,
  reviewProctorAttemptHandler,
);

// POST /api/quizzes/:id/attempts/:attemptId/grant-attempt — grant 1 extra attempt for any auto-submitted attempt (owner only)
quizRouter.post(
  "/:id/attempts/:attemptId/grant-attempt",
  quizWriteLimit,
  grantFreshAttemptHandler,
);

// GET /api/quizzes/:id/stats — creator per-version quiz stats (owner only)
quizRouter.get("/:id/stats", getQuizStatsHandler);
