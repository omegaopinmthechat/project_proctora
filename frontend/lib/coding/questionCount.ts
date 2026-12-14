export interface QuestionCountSummary {
  total: number;
  mcqCount: number;
  codingCount: number;
  breakdown: string | null;
}

export function summarizeQuestionCounts(
  mcqCount: number,
  codingCount = 0,
): QuestionCountSummary {
  const safeMcq = Math.max(0, mcqCount);
  const safeCoding = Math.max(0, codingCount);
  const total = safeMcq + safeCoding;

  let breakdown: string | null = null;
  if (safeMcq > 0 && safeCoding > 0) {
    breakdown = `${safeMcq} MCQ · ${safeCoding} Coding`;
  } else if (safeCoding > 0) {
    breakdown = "Coding";
  }

  return {
    total,
    mcqCount: safeMcq,
    codingCount: safeCoding,
    breakdown,
  };
}

