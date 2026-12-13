// Pure helper — no Express or Prisma imports.

export interface SnapshotOption {
  id: string;
  text: string;
  isCorrect: boolean;
}

export interface SnapshotQuestion {
  id: string;
  position: number;
  type: "single_choice" | "multi_choice";
  prompt: string;
  points: number;
  options: SnapshotOption[];
}

export interface SnapshotCodingTest {
  id: string;
  position: number;
  input: string;
  expectedOutput: string;
  isSample: boolean;
  weight: number;
}

export interface SnapshotCodingQuestion {
  id: string;
  position: number;
  title: string;
  statement: string;
  inputFormat: string;
  outputFormat: string;
  constraints: string | null;
  timeLimitMs: number;
  memoryLimitMb: number;
  starterCode: { python?: string; java?: string; cpp?: string } | null;
  tests: SnapshotCodingTest[];
}

export interface Snapshot {
  settings: {
    title: string;
    description: string | null;
    topic: string | null;
    subtopics: string[];
    difficulty: "easy" | "medium" | "hard" | null;
    durationSeconds: number | null;
    opensAt: string | null;
    closesAt: string | null;
    maxAttempts: number | null;
    shuffleQuestions: boolean;
    shuffleOptions: boolean;
    resultDisplay: "score_and_answers" | "score_only";
    sectionMode: "free" | "sequential";
    sectionOrder: "mcq_first" | "coding_first" | null;
    timingMode: "single" | "per_section";
    mcqDurationSeconds: number | null;
    codingDurationSeconds: number | null;
  };
  questions: SnapshotQuestion[];
  codingQuestions: SnapshotCodingQuestion[];
}

export function buildSnapshot(
  quiz: {
    title: string;
    description: string | null;
    topic: string | null;
    subtopics: string[];
    difficulty: string | null;
    durationSeconds: number | null;
    opensAt: Date | null;
    closesAt: Date | null;
    maxAttempts: number | null;
    shuffleQuestions: boolean;
    shuffleOptions: boolean;
    resultDisplay: string;
    sectionMode?: string;
    sectionOrder?: string | null;
    timingMode?: string;
    mcqDurationSeconds?: number | null;
    codingDurationSeconds?: number | null;
  },
  questions: Array<{
    id: string;
    position: number;
    type: string;
    prompt: string;
    points: number;
    options: unknown; // stored as Json in Prisma
  }>,
  codingQuestions: Array<{
    id: string;
    position: number;
    title: string;
    statement: string;
    inputFormat: string;
    outputFormat: string;
    constraints: string | null;
    timeLimitMs: number;
    memoryLimitMb: number;
    starterCode: unknown;
    tests: Array<{
      id: string;
      position: number;
      input: string;
      expectedOutput: string;
      isSample: boolean;
      weight: number;
    }>;
  }> = [],
): Snapshot {
  return {
    settings: {
      title: quiz.title,
      description: quiz.description,
      topic: quiz.topic,
      subtopics: quiz.subtopics,
      difficulty: quiz.difficulty as Snapshot["settings"]["difficulty"],
      durationSeconds: quiz.durationSeconds,
      opensAt: quiz.opensAt?.toISOString() ?? null,
      closesAt: quiz.closesAt?.toISOString() ?? null,
      maxAttempts: quiz.maxAttempts,
      shuffleQuestions: quiz.shuffleQuestions,
      shuffleOptions: quiz.shuffleOptions,
      resultDisplay: quiz.resultDisplay as Snapshot["settings"]["resultDisplay"],
      sectionMode: (quiz.sectionMode as "free" | "sequential" | undefined) ?? "free",
      sectionOrder: (quiz.sectionOrder as "mcq_first" | "coding_first" | null | undefined) ?? null,
      timingMode: (quiz.timingMode as "single" | "per_section" | undefined) ?? "single",
      mcqDurationSeconds: quiz.mcqDurationSeconds ?? null,
      codingDurationSeconds: quiz.codingDurationSeconds ?? null,
    },
    questions: questions.map((q) => ({
      id: q.id,
      position: q.position,
      type: q.type as SnapshotQuestion["type"],
      prompt: q.prompt,
      points: q.points,
      options: q.options as SnapshotOption[],
    })),
    // referenceSolution is deliberately excluded from published snapshots (§4.2)
    codingQuestions: codingQuestions.map((cq) => ({
      id: cq.id,
      position: cq.position,
      title: cq.title,
      statement: cq.statement,
      inputFormat: cq.inputFormat,
      outputFormat: cq.outputFormat,
      constraints: cq.constraints,
      timeLimitMs: cq.timeLimitMs,
      memoryLimitMb: cq.memoryLimitMb,
      starterCode: (cq.starterCode as SnapshotCodingQuestion["starterCode"]) ?? null,
      tests: [...cq.tests]
        .sort((a, b) => a.position - b.position)
        .map((t) => ({
          id: t.id,
          position: t.position,
          input: t.input,
          expectedOutput: t.expectedOutput,
          isSample: t.isSample,
          weight: t.weight,
        })),
    })),
  };
}
