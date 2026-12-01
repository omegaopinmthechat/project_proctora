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
  };
  questions: SnapshotQuestion[];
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
  },
  questions: Array<{
    id: string;
    position: number;
    type: string;
    prompt: string;
    points: number;
    options: unknown; // stored as Json in Prisma
  }>,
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
    },
    questions: questions.map((q) => ({
      id: q.id,
      position: q.position,
      type: q.type as SnapshotQuestion["type"],
      prompt: q.prompt,
      points: q.points,
      options: q.options as SnapshotOption[],
    })),
  };
}
