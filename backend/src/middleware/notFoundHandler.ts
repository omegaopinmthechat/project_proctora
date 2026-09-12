import type { RequestHandler } from "express";
import { NotFoundError } from "../core/errors/index.js";

/** Convert any unmatched route into a 404 handled by the central error handler. */
export const notFoundHandler: RequestHandler = (req, _res, next) => {
    next(new NotFoundError(`Route not found: ${req.method} ${req.originalUrl}`));
};
