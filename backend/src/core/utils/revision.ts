import { RevisionConflictError } from "../../modules/quiz/quiz.errors.js";

export function assertRevision(current: number, supplied: number): void {
  if (current !== supplied) {
    throw new RevisionConflictError(current);
  }
}
