import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import { isProduction } from "../config/env.js";
import { AppError } from "../core/errors/index.js";
import { logger } from "../core/logger/logger.js";

export const errorHandler: ErrorRequestHandler = (err, req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }

  let statusCode = 500;
  let code = "INTERNAL_ERROR";
  let message = "Internal server error";
  let details: unknown;

  if (err instanceof AppError) {
    statusCode = err.statusCode;
    code = err.code;
    message = err.message;
    details = err.details;
  } else if (err instanceof ZodError) {
    statusCode = 422;
    code = "VALIDATION_ERROR";
    message = "Request validation failed";
    details = err.issues.map((issue) => ({
      path: issue.path.join("."),
      message: issue.message,
    }));
  }

  if (statusCode >= 500) {
    logger.error({ code, statusCode, method: req.method, path: req.path }, message);
  } else {
    logger.warn({ code, statusCode, method: req.method, path: req.path }, message);
  }

  const body: {
    error: { code: string; message: string; details?: unknown };
  } = {
    error: { code, message },
  };

  if (details !== undefined && (statusCode < 500 || statusCode === 503 || !isProduction)) {
    body.error.details = details;
  }

  res.status(statusCode).json(body);
};
