import { AppError } from "../../core/errors/index.js";

export class SectionLockedError extends AppError {
  constructor(message = "This section is locked and can no longer be modified") {
    super(message, 409, "SECTION_LOCKED");
  }
}

export class SectionNotAvailableError extends AppError {
  constructor(message = "Complete the first section before accessing this section") {
    super(message, 409, "SECTION_NOT_AVAILABLE");
  }
}

export class JobInProgressError extends AppError {
  constructor(message = "A submission is already in progress for this question") {
    super(message, 409, "JOB_IN_PROGRESS");
  }
}

export class InvalidSectionConfigError extends AppError {
  constructor(message = "Invalid section or timing configuration", details?: unknown) {
    super(message, 422, "INVALID_SECTION_CONFIG", details);
  }
}

export class NoCodingTestsError extends AppError {
  constructor(message = "Every coding question must have at least one test case", details?: unknown) {
    super(message, 422, "NO_CODING_TESTS", details);
  }
}

export class RunnerUnavailableError extends AppError {
  constructor(message = "The code runner is not responding") {
    super(message, 503, "RUNNER_UNAVAILABLE");
  }
}

export class RunnerBusyError extends AppError {
  public readonly retryAfterSeconds: number;

  constructor(retryAfterSeconds = 5, message = "Code runner queue is busy") {
    super(message, 503, "RUNNER_BUSY", { retryAfterSeconds });
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export class JobNotFoundError extends AppError {
  constructor(message = "Execution job not found") {
    super(message, 404, "JOB_NOT_FOUND");
  }
}
