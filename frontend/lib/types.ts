export type QuizStatus = "draft" | "published" | "unpublished" | "archived";
export type QuestionType = "single_choice" | "multi_choice";
export type Difficulty = "easy" | "medium" | "hard";
export type ResultDisplay = "score_and_answers" | "score_only";
export type AttemptStatus = "in_progress" | "submitted" | "auto_submitted";
export type ProctorMode = "fullscreen" | "monitor_only";
export type TerminationReason = "proctor_violation_limit";
export type ProctorEventType =
  | "fullscreen_enter"
  | "fullscreen_exit"
  | "fullscreen_failed"
  | "fullscreen_unsupported"
  | "attempt_resumed"
  | "tab_hidden"
  | "tab_visible"
  | "window_blur"
  | "window_focus"
  | "paste"
  | "copy"
  | "key_blocked";

export interface AuthUser {
  id: string;
  username: string;
  email: string;
  pictureUrl: string | null;
  occupation: string | null;
  oauthProvider: string;
  createdAt: string;
  lastLoggedInAt: string | null;
}

export interface PageMeta {
  page: number;
  pageSize: number;
  total: number;
}

export interface QuizOption {
  id: string;
  text: string;
  isCorrect: boolean;
}

export interface QuizQuestion {
  id: string;
  quizId: string;
  position: number;
  type: QuestionType;
  prompt: string;
  options: QuizOption[];
  points: number;
  createdAt: string;
  updatedAt: string;
}

export interface QuizSummary {
  id: string;
  title: string;
  description: string | null;
  topic: string | null;
  difficulty: Difficulty | null;
  status: QuizStatus;
  durationSeconds: number | null;
  opensAt: string | null;
  closesAt: string | null;
  maxAttempts: number | null;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  resultDisplay: ResultDisplay;
  shareSlug: string;
  listedPublicly: boolean;
  proctoringEnabled: boolean;
  maxViolations: number | null;
  revision: number;
  publishedRevision: number | null;
  currentVersionNumber: number | null;
  hasUnpublishedChanges: boolean;
  createdAt: string;
  updatedAt: string;
  _count: {
    questions: number;
    attempts: number;
  };
}

export interface QuizDetail extends Omit<QuizSummary, "_count"> {
  ownerId: string;
  subtopics: string[];
  allowedEmailDomains: string[];
  allowedEmails: string[];
  deleted: boolean;
  questions: QuizQuestion[];
}

export interface TakerQuizSummary {
  id: string;
  title: string;
  description: string | null;
  topic: string | null;
  subtopics: string[];
  difficulty: Difficulty | null;
  timed: boolean;
  durationSeconds: number | null;
  opensAt: string | null;
  closesAt: string | null;
  maxAttempts: number | null;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  resultDisplay: ResultDisplay;
  shareSlug: string;
  questionCount: number;
  createdAt: string;
}

export interface TakerQuizInfo {
  id: string;
  title: string;
  description: string | null;
  topic: string | null;
  subtopics: string[];
  difficulty: Difficulty | null;
  timed: boolean;
  durationSeconds: number | null;
  opensAt: string | null;
  closesAt: string | null;
  maxAttempts: number | null;
  proctored: boolean;
  maxViolations: number | null;
  questionCount: number;
  attemptsUsed: number;
  hasActiveAttempt: boolean;
  canStart: boolean;
  blockedReason?: string;
}

export interface TakerAttemptQuestion {
  id: string;
  type: QuestionType;
  prompt: string;
  points: number;
  options: Array<{ id: string; text: string }>;
}

export interface TakerProctorState {
  mode: ProctorMode;
  violationCount: number;
  maxViolations: number;
}

export interface ProctorEventResponseProctor {
  mode: ProctorMode;
  violationCount: number;
  maxViolations: number;
  warningsRemaining: number;
  terminated: boolean;
  terminationReason: TerminationReason | null;
}

export interface ProctorEventResponse {
  recorded: true;
  duplicate: boolean;
  counted: boolean;
  serverNow: string;
  proctor: ProctorEventResponseProctor | null;
}

export interface TakerAttempt {
  attemptId: string;
  quizId: string;
  title: string;
  status: "in_progress";
  startedAt: string;
  expiresAt: string | null;
  serverNow: string;
  resumed?: boolean;
  proctor: TakerProctorState | null;
  questions: TakerAttemptQuestion[];
  answers: Record<string, string[]>;
}

export interface AttemptResultQuestion {
  id: string;
  prompt: string;
  points: number;
  pointsAwarded: number;
  isCorrect: boolean;
  selectedOptionIds: string[];
  correctOptionIds: string[];
  options: Array<{ id: string; text: string }>;
}

export interface AttemptResult {
  attemptId: string;
  quizId: string;
  title: string;
  status: "submitted" | "auto_submitted";
  score: number;
  maxScore: number;
  submittedAt: string;
  resultDisplay: ResultDisplay;
  terminationReason: TerminationReason | null;
  questions?: AttemptResultQuestion[];
}

export interface AttemptHistoryItem {
  attemptId: string;
  quizId: string;
  quizTitle: string;
  attemptNumber: number;
  status: AttemptStatus;
  terminationReason: TerminationReason | null;
  score?: number | null;
  maxScore?: number | null;
  startedAt: string;
  submittedAt?: string;
}

export interface CreatorAttemptSummary {
  attemptId: string;
  user: {
    id: string;
    username: string;
    email: string;
  };
  attemptNumber: number;
  status: AttemptStatus;
  score: number | null;
  maxScore: number | null;
  startedAt: string;
  submittedAt: string | null;
  proctorMode: ProctorMode | null;
  violationCount: number;
  maxViolations: number | null;
  proctorFlagged: boolean;
  terminationReason: TerminationReason | null;
  flagDismissedAt: string | null;
}

export interface GrantAttemptResult {
  attemptId: string;
  userId: string;
  status: AttemptStatus;
  maxAttempts: number | null;
  extraAttempts: number;
  attemptsUsed: number;
  remainingAttempts: number | null;
}

export interface ProctorEventItem {
  id: string;
  type: ProctorEventType;
  detail: string | null;
  counted: boolean;
  clientOccurredAt: string | null;
  createdAt: string;
}

export interface CreatorAttemptDetail {
  attemptId: string;
  quizId: string;
  quizTitle: string;
  quizVersionId: string;
  versionNumber: number;
  user: {
    id: string;
    username: string;
    email: string;
  };
  attemptNumber: number;
  status: AttemptStatus;
  score: number | null;
  maxScore: number | null;
  startedAt: string;
  expiresAt: string | null;
  submittedAt: string | null;
  proctorMode: ProctorMode | null;
  violationCount: number;
  maxViolations: number | null;
  proctorFlagged: boolean;
  terminationReason: TerminationReason | null;
  flagDismissedAt: string | null;
  resultDisplay: ResultDisplay;
  questions: Array<{
    id: string;
    position: number;
    type: QuestionType;
    prompt: string;
    points: number;
    pointsAwarded: number | null;
    isCorrect: boolean | null;
    selectedOptionIds: string[];
    correctOptionIds: string[];
    options: Array<{ id: string; text: string; isCorrect: boolean }>;
  }>;
  events?: ProctorEventItem[];
  proctorEvents: ProctorEventItem[];
}

export interface QuizStats {
  versionNumber: number | null;
  attemptCount: number;
  submittedCount: number;
  averageScore: number | null;
  perQuestion: Array<{
    questionId: string;
    position: number;
    prompt: string;
    answeredCount: number;
    correctCount: number;
    correctRate: number;
    optionCounts: Record<string, number>;
  }>;
}
