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
    this.name = new.target.name;
    this.statusCode = statusCode;
    this.code = code;
    this.isOperational = true;
    this.details = details;
    Error.captureStackTrace?.(this, new.target);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "Unauthorized", details?: unknown) {
    super(message, 401, "UNAUTHORIZED", details);
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Not found", details?: unknown) {
    super(message, 404, "NOT_FOUND", details);
  }
}

export class JobNotFoundError extends AppError {
  constructor(message = "Job not found", details?: unknown) {
    super(message, 404, "JOB_NOT_FOUND", details);
  }
}

export class ValidationError extends AppError {
  constructor(message = "Request validation failed", details?: unknown) {
    super(message, 422, "VALIDATION_ERROR", details);
  }
}

export class NotReadyError extends AppError {
  constructor(message = "Runner toolchains are not ready", details?: unknown) {
    super(message, 503, "NOT_READY", details);
  }
}

export class RunnerBusyError extends AppError {
  constructor(message = "Runner queue is full", details?: unknown) {
    super(message, 503, "RUNNER_BUSY", details);
  }
}
