import type { RequestHandler } from "express";
import { env } from "../config/env.js";
import { UnauthorizedError } from "../core/errors/index.js";
import { constantTimeEqual } from "../core/utils/timingSafe.js";

export const secretAuth: RequestHandler = (req, _res, next) => {
  const provided = req.header("x-runner-secret");
  if (!provided || !constantTimeEqual(provided, env.RUNNER_SECRET)) {
    return next(new UnauthorizedError("Invalid or missing runner secret"));
  }
  next();
};
