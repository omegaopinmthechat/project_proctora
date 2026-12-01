// Pure helper — no Express or Prisma imports.
import { randomBytes } from "crypto";

/**
 * Fisher-Yates shuffle using crypto.randomBytes for unbiased randomness.
 * Returns a new array; does not mutate the input.
 */
export function shuffle<T>(arr: T[]): T[] {
  const result = [...arr];
  for (let i = result.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/** Cryptographically uniform random integer in [0, max). */
function randomInt(max: number): number {
  const bytes = randomBytes(4);
  return bytes.readUInt32BE(0) % max;
}

/**
 * Build questionOrder and optionOrders for a new attempt.
 * Shuffles iff the version's shuffle flags are set.
 */
export function buildOrders(
  questions: Array<{ id: string; options: Array<{ id: string }> }>,
  shuffleQuestions: boolean,
  shuffleOptions: boolean,
): { questionOrder: string[]; optionOrders: Record<string, string[]> } {
  const orderedQuestions = shuffleQuestions ? shuffle(questions) : questions;
  const questionOrder = orderedQuestions.map((q) => q.id);

  const optionOrders: Record<string, string[]> = {};
  for (const q of questions) {
    const optionIds = q.options.map((o) => o.id);
    optionOrders[q.id] = shuffleOptions ? shuffle(optionIds) : optionIds;
  }

  return { questionOrder, optionOrders };
}
