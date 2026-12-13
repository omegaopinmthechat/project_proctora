import type { CodeLanguage, CompileResult } from "../types.js";
import type { SandboxProcessResult } from "../sandbox.js";

export interface LanguageExecutor {
  language: CodeLanguage;
  prepareAndCompile(params: {
    jobDir: string;
    code: string;
    uidGid: { uid: number; gid: number } | null;
    timeoutMs: number;
  }): Promise<CompileResult>;
  runSingle(params: {
    jobDir: string;
    stdin: string;
    uidGid: { uid: number; gid: number } | null;
    timeLimitMs: number;
    memoryLimitMb: number;
  }): Promise<SandboxProcessResult>;
}
