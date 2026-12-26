import { AppError } from "../../core/errors/AppError.js";

export class AiQuotaExceededError extends AppError {
  constructor(resetsAt: string) {
    super("Daily AI usage quota reached", 429, "AI_QUOTA_EXCEEDED", { resetsAt });
  }
}

export class AiRateLimitedError extends AppError {
  constructor(retryAfterSeconds: number) {
    super("Too many AI messages sent recently. Please wait before trying again.", 429, "RATE_LIMITED", {
      retryAfterSeconds,
    });
  }
}

export class AiTurnInProgressError extends AppError {
  constructor() {
    super("Another turn is already running for this conversation", 409, "TURN_IN_PROGRESS");
  }
}

export class AiBusyError extends AppError {
  constructor(message = "AI service is currently busy. Please try again shortly.") {
    super(message, 503, "AI_BUSY");
  }
}

export class AiUnavailableError extends AppError {
  constructor(message = "AI service is temporarily unavailable.") {
    super(message, 503, "AI_UNAVAILABLE");
  }
}

export class AiMessageTooLongError extends AppError {
  constructor(maxChars: number) {
    super(`Message exceeds the maximum length of ${maxChars} characters`, 400, "MESSAGE_TOO_LONG", {
      maxChars,
    });
  }
}
