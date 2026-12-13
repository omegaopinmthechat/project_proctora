import type { RequestHandler } from "express";
import { NotFoundError } from "../core/errors/index.js";

export const notFoundHandler: RequestHandler = (req, _res, next) => {
  next(new NotFoundError(`Route not found: ${req.method} ${req.originalUrl}`));
};
