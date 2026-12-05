import { AppError } from "../../core/errors/AppError.js";

export class IdempotencyKeyRequiredError extends AppError {
  constructor() {
    super("Idempotency-Key header is required", 400, "IDEMPOTENCY_KEY_REQUIRED");
  }
}

export class IdempotencyKeyReusedError extends AppError {
  constructor() {
    super("Idempotency-Key was already used with a different request body", 422, "IDEMPOTENCY_KEY_REUSED");
  }
}

export class NotEligibleError extends AppError {
  constructor() {
    super("You are not eligible to access this quiz", 403, "NOT_ELIGIBLE");
  }
}

export class RevisionConflictError extends AppError {
  constructor(currentRevision: number) {
    super("Quiz was modified by another request", 409, "REVISION_CONFLICT", { currentRevision });
  }
}

export class NothingToPublishError extends AppError {
  constructor() {
    super("No changes since last publish", 409, "NOTHING_TO_PUBLISH");
  }
}

export class QuizNotAvailableError extends AppError {
  constructor() {
    super("Quiz is not available for attempts", 409, "QUIZ_NOT_AVAILABLE");
  }
}

export class QuizNotOpenError extends AppError {
  constructor() {
    super("Quiz has not opened yet", 409, "QUIZ_NOT_OPEN");
  }
}

export class QuizClosedError extends AppError {
  constructor() {
    super("Quiz has closed", 409, "QUIZ_CLOSED");
  }
}

export class MaxAttemptsReachedError extends AppError {
  constructor() {
    super("You have used all allowed attempts", 409, "MAX_ATTEMPTS_REACHED");
  }
}

export class AttemptNotActiveError extends AppError {
  constructor(details?: { terminationReason?: string | null }) {
    super(
      "Attempt is not in progress",
      409,
      "ATTEMPT_NOT_ACTIVE",
      details && details.terminationReason !== undefined ? details : undefined,
    );
  }
}

export class AttemptOnAnotherDeviceError extends AppError {
  constructor(details: {
    attemptId: string;
    startedAt: string;
    expiresAt: string | null;
  }) {
    super(
      "You have an ongoing attempt on another device",
      409,
      "ATTEMPT_ON_ANOTHER_DEVICE",
      details,
    );
  }
}

export class TerminateNotApplicableError extends AppError {
  constructor() {
    super(
      "Terminate is only allowed from another login session",
      409,
      "TERMINATE_NOT_APPLICABLE",
    );
  }
}

export class ExamTabRequiredError extends AppError {
  constructor() {
    super("Open this exam from the quiz page", 409, "EXAM_TAB_REQUIRED");
  }
}

export class AttemptTabReplacedError extends AppError {
  constructor() {
    super("This exam was opened in another tab", 409, "ATTEMPT_TAB_REPLACED");
  }
}

export class ScreenCheckUnavailableError extends AppError {
  constructor() {
    super(
      "We couldn't verify your screens",
      409,
      "SCREEN_CHECK_UNAVAILABLE",
    );
  }
}

export class MultipleScreensError extends AppError {
  constructor() {
    super("More than one screen is connected", 409, "MULTIPLE_SCREENS");
  }
}

export class VirtualMachineDetectedError extends AppError {
  constructor() {
    super(
      "This quiz can't be taken in a virtual machine",
      409,
      "VIRTUAL_MACHINE_DETECTED",
    );
  }
}

export class AttemptExpiredError extends AppError {
  constructor() {
    super("Attempt has expired and was auto-submitted", 409, "ATTEMPT_EXPIRED");
  }
}

export class AttemptNotSubmittedError extends AppError {
  constructor() {
    super("Attempt has not been submitted yet", 409, "ATTEMPT_NOT_SUBMITTED");
  }
}

export class InvalidStatusTransitionError extends AppError {
  constructor(from: string, to: string) {
    super(`Cannot transition quiz from '${from}' to '${to}'`, 409, "INVALID_STATUS_TRANSITION");
  }
}

export class RateLimitedError extends AppError {
  public readonly retryAfter: number;
  constructor(retryAfterSeconds: number) {
    super("Too many requests", 429, "RATE_LIMITED", { retryAfterSeconds });
    this.retryAfter = retryAfterSeconds;
  }
}

export class QuizValidationError extends AppError {
  constructor(message: string, details?: unknown) {
    super(message, 422, "VALIDATION_ERROR", details);
  }
}

export class ProctorReviewNotApplicableError extends AppError {
  constructor() {
    super("Proctor review applies only to flagged attempts", 409, "PROCTOR_REVIEW_NOT_APPLICABLE");
  }
}

export class ProctorReviewAlreadyDoneError extends AppError {
  constructor() {
    super("Proctor flag has already been dismissed", 409, "PROCTOR_REVIEW_ALREADY_DONE");
  }
}

export class AttemptNotAutoSubmittedError extends AppError {
  constructor() {
    super(
      "Extra attempts can only be granted for auto-submitted attempts",
      409,
      "ATTEMPT_NOT_AUTO_SUBMITTED",
    );
  }
}
