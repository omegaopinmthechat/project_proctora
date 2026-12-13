import { Router, type RequestParamHandler } from "express";
import { z } from "zod";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { rateLimit } from "../../middleware/rateLimit.js";
import { QuizValidationError } from "../quiz/quiz.errors.js";
import {
  RATE_LIMIT_CODING_JOB_POLL,
  RATE_LIMIT_RUNNER_STATUS,
} from "./coding.constants.js";
import {
  getJobStatusHandler,
  getRunnerStatusHandler,
} from "./coding.controller.js";

export const codingRouter = Router();

const uuidSchema = z.string().uuid();
const validateUuidParam: RequestParamHandler = (_req, _res, next, val) => {
  if (!uuidSchema.safeParse(val).success) {
    return next(new QuizValidationError("Invalid UUID parameter"));
  }
  next();
};

codingRouter.param("jobId", validateUuidParam);

codingRouter.use(requireAuth);

codingRouter.get(
  "/runner-status",
  rateLimit("runner_status", RATE_LIMIT_RUNNER_STATUS),
  getRunnerStatusHandler,
);

codingRouter.get(
  "/jobs/:jobId",
  rateLimit("coding_job_poll", RATE_LIMIT_CODING_JOB_POLL),
  getJobStatusHandler,
);
