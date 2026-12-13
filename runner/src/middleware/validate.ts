import type { RequestHandler } from "express";
import type { ZodType } from "zod";
import { ValidationError } from "../core/errors/index.js";

export function validateBody(schema: ZodType): RequestHandler {
  return (req, _res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      return next(
        new ValidationError(
          "Request validation failed",
          result.error.issues.map((issue) => ({
            path: issue.path.join("."),
            message: issue.message,
          })),
        ),
      );
    }
    req.body = result.data;
    next();
  };
}
