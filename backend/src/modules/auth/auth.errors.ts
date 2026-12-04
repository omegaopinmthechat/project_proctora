import { AppError } from "../../core/errors/AppError.js";

export class TooManyAttemptsError extends AppError {
  constructor(message = "Too many incorrect attempts. Request a new code.") {
    super(message, 429, "TOO_MANY_ATTEMPTS");
  }
}

export class EmailNotVerifiedError extends AppError {
  constructor(details: {
    email: string;
    codeSent: boolean;
    retryAfterSeconds: number;
  }) {
    super(
      "Please verify your email address before signing in.",
      403,
      "EMAIL_NOT_VERIFIED",
      details,
    );
  }
}

export class GoogleEmailUnverifiedError extends AppError {
  constructor() {
    super(
      "Your Google email isn't verified.",
      403,
      "GOOGLE_EMAIL_UNVERIFIED",
    );
  }
}

export class GoogleAccountDeletedError extends AppError {
  constructor() {
    super("This account has been deleted.", 401, "GOOGLE_ACCOUNT_DELETED");
  }
}
