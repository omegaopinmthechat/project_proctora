export type QuizStatus = "draft" | "published" | "unpublished" | "archived";
export type QuestionType = "single_choice" | "multi_choice";
export type Difficulty = "easy" | "medium" | "hard";
export type ResultDisplay = "score_and_answers" | "score_only";
export type AttemptStatus = "in_progress" | "submitted" | "auto_submitted";
export type ProctorMode = "fullscreen" | "monitor_only";
export type SectionMode = "free" | "sequential";
export type SectionOrder = "mcq_first" | "coding_first";
export type TimingMode = "single" | "per_section";
export type CodeLanguage = "python" | "java" | "cpp";
export type CodeJobKind = "run_custom" | "run_samples" | "submit" | "reference_check";
export type CodeJobStatus = "queued" | "running" | "completed" | "failed";
export type Verdict =
  | "accepted"
  | "wrong_answer"
  | "time_limit_exceeded"
  | "memory_limit_exceeded"
  | "runtime_error"
  | "compile_error"
  | "output_limit_exceeded"
  | "internal_error";
export type TerminationReason =
  | "proctor_violation_limit"
  | "terminated_from_other_device";
export type DeviceClass = "desktop" | "mobile_tablet";
export type VmVerdict = "clear" | "weak" | "unknown";
export type ScreenPermission = "granted" | "denied" | "prompt" | "unsupported";
export type AttemptFlag =
  | "vm_suspected"
  | "multi_screen"
  | "devtools"
  | "terminated_other_device";
export type ProctorReviewAction = "dismiss_and_grant_attempt" | "mark_reviewed";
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
  | "key_blocked"
  | "multi_screen_detected"
  | "devtools_detected";

export interface ScreensReport {
  isExtended: boolean | null;
  screenCount: number | null;
  apiAvailable: boolean;
  permission: ScreenPermission;
}

export interface VmReport {
  webglVendor: string | null;
  webglRenderer: string | null;
  hardwareConcurrency: number | null;
  deviceMemory: number | null;
}

export interface DeviceReport {
  deviceClass: DeviceClass;
  maxTouchPoints: number;
  screens?: ScreensReport;
  vm?: VmReport;
}

export interface EnforcementChecks {
  multiScreen: boolean;
  virtualMachine: boolean;
  newTab: boolean;
  consoleLockdown: boolean;
}

export interface TakerEnforcement {
  deviceClass: DeviceClass;
  checkMultiScreen: boolean;
  checkVirtualMachine: boolean;
  requireNewTab: boolean;
  consoleLockdown: boolean;
}

export interface ActiveExam {
  attemptId: string;
  quizId: string;
  quizSlug: string;
  title: string;
  startedAt: string;
  expiresAt: string | null;
}

export interface ActiveExamResponse {
  active: ActiveExam | null;
  serverNow: string;
}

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

export interface CodingTestCase {
  id: string;
  codingQuestionId?: string;
  position: number;
  input: string;
  expectedOutput: string;
  isSample: boolean;
  weight: number;
}

export interface CodingQuestion {
  id: string;
  quizId: string;
  position: number;
  title: string;
  statement: string;
  inputFormat: string;
  outputFormat: string;
  constraints: string | null;
  timeLimitMs: number;
  memoryLimitMb: number;
  starterCode: Partial<Record<CodeLanguage, string>> | null;
  referenceSolution: { language: CodeLanguage; code: string } | null;
  tests: CodingTestCase[];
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
  checkMultiScreen?: boolean;
  checkVirtualMachine?: boolean;
  requireNewTab?: boolean;
  consoleLockdown?: boolean;
  sectionMode?: SectionMode;
  sectionOrder?: SectionOrder | null;
  timingMode?: TimingMode;
  mcqDurationSeconds?: number | null;
  codingDurationSeconds?: number | null;
  revision: number;
  publishedRevision: number | null;
  currentVersionNumber: number | null;
  hasUnpublishedChanges: boolean;
  createdAt: string;
  updatedAt: string;
  _count: {
    questions: number;
    codingQuestions?: number;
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
  codingQuestions?: CodingQuestion[];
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
  codingQuestionCount?: number;
  hasMcq?: boolean;
  hasCoding?: boolean;
  sectionMode?: SectionMode;
  sectionOrder?: SectionOrder | null;
  timingMode?: TimingMode;
  requiresRunner?: boolean;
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
  checks?: EnforcementChecks;
  questionCount: number;
  codingQuestionCount?: number;
  hasMcq: boolean;
  hasCoding: boolean;
  sectionMode: SectionMode;
  sectionOrder: SectionOrder | null;
  timingMode: TimingMode;
  requiresRunner: boolean;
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

export interface RunnerStatusResponse {
  state: "ready" | "starting";
  checkedAt: string;
  cached: boolean;
  serverNow: string;
}

export interface JobView {
  jobId: string;
  kind: CodeJobKind;
  status: CodeJobStatus;
  language?: CodeLanguage;
  queuePosition?: number;
  error?: "runner_restarted" | "runner_unavailable" | "timeout" | "runner_busy";
  earnedWeight?: number;
  totalWeight?: number;
  result?: {
    compile: { ok: boolean; output: string };
    custom?: {
      verdict: Verdict;
      stdout: string;
      stderr: string;
      exitCode: number | null;
      timeMs: number;
    };
    tests?: Array<{
      index: number;
      verdict: Verdict;
      timeMs: number;
      input?: string;
      expectedOutput?: string;
      stdout?: string;
      stderr?: string;
    }>;
  };
}

export interface TakerAttemptCodingQuestion {
  id: string;
  title: string;
  statement: string;
  inputFormat: string;
  outputFormat: string;
  constraints: string | null;
  timeLimitMs: number;
  memoryLimitMb: number;
  points: number;
  starterCode: Partial<Record<CodeLanguage, string>>;
  sampleTests: Array<{ input: string; expectedOutput: string }>;
}

export interface TakerAttemptSections {
  mode: SectionMode;
  order: SectionOrder | null;
  timingMode: TimingMode;
  hasMcq: boolean;
  hasCoding: boolean;
  firstSectionFinished: boolean;
  current: "mcq" | "coding" | "both";
  currentExpiresAt: string | null;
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
  enforcement: TakerEnforcement | null;
  sections?: TakerAttemptSections;
  questions: TakerAttemptQuestion[];
  answers: Record<string, string[]>;
  codingQuestions?: TakerAttemptCodingQuestion[];
  drafts?: Record<string, Partial<Record<CodeLanguage, string>>>;
  codingProgress?: Record<string, { bestEarned: number; total: number; submissions: number }>;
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

export interface SectionScoreSummary {
  mcq?: { score: number | null; max: number | null };
  coding?: { score: number | null; max: number | null };
}

export interface AttemptResultCodingQuestion {
  id: string;
  title: string;
  points: number;
  earned: number;
  bestSubmission?: {
    language: CodeLanguage;
    code: string;
    tests: Array<{ index: number; verdict: Verdict }>;
  };
}

export interface AttemptPersistenceAck {
  saved: boolean;
  verifiedInDb: boolean;
  attemptStatus: "submitted" | "auto_submitted";
  savedQuestionCount: number;
  answeredQuestionCount: number;
  totalMcqQuestions: number;
  savedAt: string;
  message: string;
}

export interface AttemptResult {
  attemptId: string;
  quizId: string;
  title: string;
  status: "submitted" | "auto_submitted";
  score: number;
  maxScore: number;
  sections?: SectionScoreSummary;
  submittedAt: string;
  resultDisplay: ResultDisplay;
  terminationReason: TerminationReason | null;
  persistence?: AttemptPersistenceAck;
  questions?: AttemptResultQuestion[];
  codingQuestions?: AttemptResultCodingQuestion[];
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
  sections?: SectionScoreSummary;
  startedAt: string;
  submittedAt: string | null;
  proctorMode: ProctorMode | null;
  violationCount: number;
  maxViolations: number | null;
  proctorFlagged: boolean;
  terminationReason: TerminationReason | null;
  flagDismissedAt: string | null;
  vmVerdict: VmVerdict | null;
  flagsReviewedAt: string | null;
  flags: AttemptFlag[];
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
  sections?: SectionScoreSummary;
  startedAt: string;
  expiresAt: string | null;
  submittedAt: string | null;
  proctorMode: ProctorMode | null;
  violationCount: number;
  maxViolations: number | null;
  proctorFlagged: boolean;
  terminationReason: TerminationReason | null;
  flagDismissedAt: string | null;
  vmVerdict: VmVerdict | null;
  flagsReviewedAt: string | null;
  flags: AttemptFlag[];
  deviceReport: DeviceReport | null;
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
  codingQuestions?: Array<{
    id: string;
    position: number;
    title: string;
    points: number;
    earned: number | null;
    submissions: Array<{
      jobId: string;
      status: CodeJobStatus;
      language: CodeLanguage;
      code: string;
      earnedWeight: number;
      totalWeight: number;
      timeMs: number;
      compile: { ok: boolean; output: string } | null;
      tests: Array<{ index: number; verdict: Verdict; timeMs: number }>;
      createdAt: string;
      completedAt: string | null;
    }>;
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
  codingPerQuestion?: Array<{
    codingQuestionId: string;
    title: string;
    attempted: number;
    averageEarned: number;
    total: number;
  }>;
}
