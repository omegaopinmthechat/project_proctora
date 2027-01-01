import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import { AppError } from "../core/errors/index.js";
import { RateLimitedError } from "../modules/quiz/quiz.errors.js";
import { Prisma } from "../generated/prisma/client.js";
import { logger } from "../core/logger/logger.js";
import { isProduction } from "../config/env.js";

interface ErrorResponseBody {
    error: {
        code: string;
        message: string;
        details?: unknown;
    };
}

/**
 * Centralized error handler (must be registered LAST). Express 5 automatically
 * forwards rejected promises from async handlers/middleware here, so no asyncHandler
 * wrapper is needed. It maps known error types to safe HTTP responses and never
 * leaks stack traces, database internals, or secrets in production.
 */
export const errorHandler: ErrorRequestHandler = (err, req, res, next) => {
    // If the response already started streaming, defer to Express' default handler.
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
        if (err instanceof RateLimitedError) {
            res.setHeader("Retry-After", String(err.retryAfter));
        }
    } else if (err instanceof ZodError) {
        statusCode = 400;
        code = "VALIDATION_ERROR";
        message = "Request validation failed";
        details = err.issues.map((issue) => ({
            path: issue.path.join("."),
            message: issue.message,
        }));
    } else if (err instanceof Prisma.PrismaClientKnownRequestError) {
        // Map the most common Prisma errors; hide the rest behind generic messages.
        if (err.code === "P2002") {
            statusCode = 409;
            code = "CONFLICT";
            message = "Resource already exists";
        } else if (err.code === "P2025") {
            statusCode = 404;
            code = "NOT_FOUND";
            message = "Resource not found";
        } else if (err.code === "P2024" || err.code === "P2028") {
            statusCode = 503;
            code = "DATABASE_TIMEOUT";
            message = "Database request timed out; please retry";
        } else {
            statusCode = 400;
            code = "DATABASE_REQUEST_ERROR";
            message = "The database rejected the request";
        }
    } else if (err instanceof Prisma.PrismaClientValidationError) {
        statusCode = 400;
        code = "DATABASE_VALIDATION_ERROR";
        message = "Invalid database request";
    }

    // Log server-side only. Never include cookies, request bodies, secrets, or PII.
    const logContext: Record<string, unknown> = {
        code,
        statusCode,
        method: req.method,
        path: req.path,
    };
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
        logContext.prismaCode = err.code;
        logContext.prismaMeta = err.meta;
    }
    if (statusCode >= 500) {
        logger.error({ ...logContext, err }, "Unhandled error");
    } else {
        logger.warn(logContext, message);
    }

    const body: ErrorResponseBody = { error: { code, message } };

    // Expose structured details for client errors (e.g. validation), and full stack
    // only outside production for debugging.
    if (details !== undefined && (statusCode < 500 || !isProduction)) {
        body.error.details = details;
    }
    if (!isProduction && statusCode >= 500 && err instanceof Error) {
        body.error.details = { stack: err.stack };
    }

    res.status(statusCode).json(body);
};
