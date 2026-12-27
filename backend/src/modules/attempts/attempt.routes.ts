import { Router, type RequestParamHandler } from "express";
import { z } from "zod";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { requireServiceUp } from "../services/services.middleware.js";
import { rateLimit } from "../../middleware/rateLimit.js";
import {
  RATE_LIMIT_AUTOSAVE,
  RATE_LIMIT_PROCTOR_EVENTS,
} from "../quiz/quiz.constants.js";
import {
  RATE_LIMIT_ACTIVE_EXAM,
  RATE_LIMIT_TERMINATE_ATTEMPT,
} from "./enforcement.constants.js";
import {
  RATE_LIMIT_CODING_DRAFTS,
  RATE_LIMIT_CODING_RUNS,
  RATE_LIMIT_CODING_SAMPLE_RUNS,
  RATE_LIMIT_CODING_SUBMISSIONS,
} from "../coding/coding.constants.js";
import {
  runCustomHandler,
  runSamplesHandler,
  submitCodeHandler,
} from "../coding/coding.controller.js";
import { QuizValidationError } from "../quiz/quiz.errors.js";
import {
  getAttemptHandler,
  getActiveExamAttemptHandler,
  terminateAttemptHandler,
  autosaveAnswerHandler,
  submitAttemptHandler,
  autoSubmitWithAnswersHandler,
  listUserAttemptsHandler,
  addProctorEventHandler,
  getResultHandler,
  finishSectionHandler,
  saveCodeDraftHandler,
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
attemptRouter.param("cqId", validateUuidParam);

// All attempt routes require authentication
attemptRouter.use(requireAuth);
attemptRouter.use(requireServiceUp("my_attempts"));

// GET /api/attempts — list user's attempts
attemptRouter.get("/", listUserAttemptsHandler);

// GET /api/attempts/active — current session's active requireNewTab attempt (MUST precede /:attemptId)
attemptRouter.get(
  "/active",
  rateLimit("active_exam", RATE_LIMIT_ACTIVE_EXAM),
  getActiveExamAttemptHandler,
);

// GET /api/attempts/:attemptId — get attempt (resumes if in_progress, else result)
attemptRouter.get("/:attemptId", getAttemptHandler);

// POST /api/attempts/:attemptId/terminate — terminate in-progress attempt from another login session (10/min/user)
attemptRouter.post(
  "/:attemptId/terminate",
  rateLimit("terminate_attempt", RATE_LIMIT_TERMINATE_ATTEMPT),
  terminateAttemptHandler,
);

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

// POST /api/attempts/:attemptId/sections/finish — finish first sequential section
attemptRouter.post("/:attemptId/sections/finish", finishSectionHandler);

// PUT /api/attempts/:attemptId/coding/:cqId/drafts/:language — save code draft (120/min/attempt)
attemptRouter.put(
  "/:attemptId/coding/:cqId/drafts/:language",
  rateLimit((req) => `coding_drafts:${req.params.attemptId}`, RATE_LIMIT_CODING_DRAFTS),
  saveCodeDraftHandler,
);

// POST /api/attempts/:attemptId/coding/:cqId/runs — run with custom stdin (10/min/user)
attemptRouter.post(
  "/:attemptId/coding/:cqId/runs",
  rateLimit("coding_runs", RATE_LIMIT_CODING_RUNS),
  runCustomHandler,
);

// POST /api/attempts/:attemptId/coding/:cqId/sample-runs — run sample tests (10/min/user)
attemptRouter.post(
  "/:attemptId/coding/:cqId/sample-runs",
  rateLimit("coding_sample_runs", RATE_LIMIT_CODING_SAMPLE_RUNS),
  runSamplesHandler,
);

// POST /api/attempts/:attemptId/coding/:cqId/submissions — submit against all tests (6/min/user)
attemptRouter.post(
  "/:attemptId/coding/:cqId/submissions",
  rateLimit("coding_submissions", RATE_LIMIT_CODING_SUBMISSIONS),
  submitCodeHandler,
);

// GET /api/attempts/:attemptId/result — get result (409 if still active)
attemptRouter.get("/:attemptId/result", getResultHandler);
