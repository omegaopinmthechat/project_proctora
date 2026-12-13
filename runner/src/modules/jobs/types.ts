export type CodeLanguage = "python" | "java" | "cpp";

export type Verdict =
  | "accepted"
  | "wrong_answer"
  | "time_limit_exceeded"
  | "memory_limit_exceeded"
  | "runtime_error"
  | "compile_error"
  | "output_limit_exceeded"
  | "internal_error";

export interface RunnerTestCaseInput {
  id: string;
  input: string;
  expectedOutput: string;
}

export interface CreateRunnerJobRequest {
  language: CodeLanguage;
  code: string;
  kind: "custom" | "tests";
  stdin?: string;
  tests?: RunnerTestCaseInput[];
  returnOutput: boolean;
  timeLimitMs: number;
  memoryLimitMb: number;
}

export interface CompileResult {
  ok: boolean;
  output: string;
}

export interface CustomExecResult {
  verdict: Verdict;
  stdout: string;
  stderr: string;
  exitCode: number | null;
  timeMs: number;
}

export interface TestExecResult {
  id: string;
  verdict: Verdict;
  timeMs: number;
  stdout?: string;
  stderr?: string;
}

export interface RunnerJobResult {
  compile: CompileResult;
  custom?: CustomExecResult;
  tests?: TestExecResult[];
}

export interface RunnerJobStatusView {
  status: "queued" | "running" | "completed";
  queuePosition?: number;
  result?: RunnerJobResult;
}
