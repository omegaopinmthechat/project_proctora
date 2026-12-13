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

export interface CodingScoreResult {
  score: number;
  maxScore: number;
  bestByQuestion: Record<string, number>;
}

/**
 * Best-of coding question scoring per §5.3.
 * Only completed submit jobs count; unsubmitted questions earn 0.
 */
export function computeCodingScore(
  codingQuestions: Array<{ id: string; tests: Array<{ weight: number }> }>,
  completedSubmitJobs: Array<{ codingQuestionId: string; earnedWeight: number | null }>,
): CodingScoreResult {
  const bestMap = new Map<string, number>();
  for (const job of completedSubmitJobs) {
    if (typeof job.earnedWeight !== "number") continue;
    const prev = bestMap.get(job.codingQuestionId) ?? 0;
    if (job.earnedWeight > prev) {
      bestMap.set(job.codingQuestionId, job.earnedWeight);
    }
  }

  let score = 0;
  let maxScore = 0;
  const bestByQuestion: Record<string, number> = {};

  for (const cq of codingQuestions) {
    const qMax = cq.tests.reduce((acc, t) => acc + t.weight, 0);
    const earned = Math.min(qMax, Math.max(0, bestMap.get(cq.id) ?? 0));
    score += earned;
    maxScore += qMax;
    bestByQuestion[cq.id] = earned;
  }

  return { score, maxScore, bestByQuestion };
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
