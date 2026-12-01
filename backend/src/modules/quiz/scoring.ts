// Pure helper — no Express or Prisma imports.

export interface SnapshotQuestion {
  id: string;
  points: number;
  options: Array<{ id: string; isCorrect: boolean }>;
}

export interface ScoredAnswer {
  questionId: string;
  selectedOptionIds: string[];
  isCorrect: boolean;
  pointsAwarded: number;
}

export interface ScoreResult {
  score: number;
  maxScore: number;
  answers: ScoredAnswer[];
}

/**
 * All-or-nothing scoring per §4.10.
 * Correct iff selected set === correct set (order-independent).
 */
export function scoreAttempt(
  questions: SnapshotQuestion[],
  savedAnswers: Record<string, string[]>, // questionId → selectedOptionIds
): ScoreResult {
  let score = 0;
  let maxScore = 0;
  const answers: ScoredAnswer[] = [];

  for (const q of questions) {
    const correctIds = new Set(q.options.filter((o) => o.isCorrect).map((o) => o.id));
    const selected = savedAnswers[q.id] ?? [];
    const selectedSet = new Set(selected);

    const isCorrect =
      selectedSet.size === correctIds.size &&
      [...selectedSet].every((id) => correctIds.has(id));

    const pointsAwarded = isCorrect ? q.points : 0;
    score += pointsAwarded;
    maxScore += q.points;

    answers.push({ questionId: q.id, selectedOptionIds: selected, isCorrect, pointsAwarded });
  }

  return { score, maxScore, answers };
}
