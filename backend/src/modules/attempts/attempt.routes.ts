import { Router, type RequestParamHandler } from "express";
import { z } from "zod";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { rateLimit } from "../../middleware/rateLimit.js";
import {
  RATE_LIMIT_AUTOSAVE,
  RATE_LIMIT_PROCTOR_EVENTS,
} from "../quiz/quiz.constants.js";
import { QuizValidationError } from "../quiz/quiz.errors.js";
import {
  getAttemptHandler,
  autosaveAnswerHandler,
  submitAttemptHandler,
  autoSubmitWithAnswersHandler,
  listUserAttemptsHandler,
  addProctorEventHandler,
  getResultHandler,
} from "./attempt.controller.js";

export const attemptRouter = Router();

const uuidSchema = z.string().uuid();
const validateUuidParam: RequestParamHandler = (_req, _res, next, val) => {
  if (!uuidSchema.safeParse(val).success) {
    return next(new QuizValidationError("Invalid UUID parameter"));
  }
  next();
};

attemptRouter.param("attemptId", validateUuidParam);
attemptRouter.param("questionId", validateUuidParam);

// All attempt routes require authentication
attemptRouter.use(requireAuth);

// GET /api/attempts — list user's attempts
attemptRouter.get("/", listUserAttemptsHandler);

// GET /api/attempts/:attemptId — get attempt (resumes if in_progress, else result)
attemptRouter.get("/:attemptId", getAttemptHandler);

// PUT /api/attempts/:attemptId/answers/:questionId — autosave answer (120/min per attempt)
attemptRouter.put(
  "/:attemptId/answers/:questionId",
  rateLimit((req) => `autosave:${req.params.attemptId}`, RATE_LIMIT_AUTOSAVE),
  ...autosaveAnswerHandler,
);

// POST /api/attempts/:attemptId/submit — submit attempt
attemptRouter.post("/:attemptId/submit", submitAttemptHandler);

// POST /api/attempts/:attemptId/auto-submit — atomically save final answers and auto-submit
attemptRouter.post("/:attemptId/auto-submit", autoSubmitWithAnswersHandler);

// POST /api/attempts/:attemptId/events — record proctor event (120/min per attempt)
attemptRouter.post(
  "/:attemptId/events",
  rateLimit((req) => `proctor_events:${req.params.attemptId}`, RATE_LIMIT_PROCTOR_EVENTS),
  ...addProctorEventHandler,
);

// GET /api/attempts/:attemptId/result — get result (409 if still active)
attemptRouter.get("/:attemptId/result", getResultHandler);
