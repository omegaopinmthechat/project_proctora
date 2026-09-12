/**
 * Base class for all expected ("operational") application errors — the kind we
 * deliberately throw to signal a specific HTTP outcome. The central errorHandler
 * recognizes these and turns them into a safe JSON response with the right status
 * code. Anything that is NOT an AppError is treated as an unexpected failure and
 * reported as a generic 500 (with internals hidden in production).
 */
export class AppError extends Error {
    public readonly statusCode: number;
    public readonly code: string;
    public readonly isOperational: boolean;
    public readonly details?: unknown;

    constructor(
        message: string,
        statusCode = 500,
        code = "INTERNAL_ERROR",
        details?: unknown,
    ) {
        super(message);
        // Set prototype/name to the concrete subclass so `instanceof` and logs work.
        this.name = new.target.name;
        this.statusCode = statusCode;
        this.code = code;
        this.isOperational = true;
        this.details = details;
        Error.captureStackTrace?.(this, new.target);
    }
}

/** 400 — malformed or invalid client input. */
export class BadRequestError extends AppError {
    constructor(message = "Bad request", details?: unknown) {
        super(message, 400, "BAD_REQUEST", details);
    }
}

/** 401 — no valid authenticated identity. */
export class UnauthorizedError extends AppError {
    constructor(message = "Unauthorized", details?: unknown) {
        super(message, 401, "UNAUTHORIZED", details);
    }
}

/** 403 — authenticated but not allowed to perform this action. */
export class ForbiddenError extends AppError {
    constructor(message = "Forbidden", details?: unknown) {
        super(message, 403, "FORBIDDEN", details);
    }
}

/** 404 — the requested resource does not exist. */
export class NotFoundError extends AppError {
    constructor(message = "Not found", details?: unknown) {
        super(message, 404, "NOT_FOUND", details);
    }
}

/** 409 — the request conflicts with the current state (e.g. already associated). */
export class ConflictError extends AppError {
    constructor(message = "Conflict", details?: unknown) {
        super(message, 409, "CONFLICT", details);
    }
}

/** 501 — a seam that has not been wired yet (e.g. authentication). */
export class NotImplementedError extends AppError {
    constructor(message = "Not implemented", details?: unknown) {
        super(message, 501, "NOT_IMPLEMENTED", details);
    }
}
