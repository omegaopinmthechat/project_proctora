import { chown, writeFile } from "node:fs/promises";
import path from "node:path";
import { resolvePythonBin } from "../../../core/utils/pythonBin.js";
import { COMPILE_OUTPUT_MAX_BYTES } from "../constants.js";
import { runSandboxedProcess } from "../sandbox.js";
import type { LanguageExecutor } from "./types.js";

export const pythonExecutor: LanguageExecutor = {
  language: "python",

  async prepareAndCompile({ jobDir, code, uidGid, timeoutMs }) {
    const pythonBin = await resolvePythonBin();
    const filePath = path.join(jobDir, "main.py");
    await writeFile(filePath, code, "utf8");
    if (uidGid) {
      await chown(filePath, uidGid.uid, uidGid.gid).catch(() => {});
    }

    const res = await runSandboxedProcess({
      command: pythonBin,
      args: ["-m", "py_compile", filePath],
      cwd: jobDir,
      uid: uidGid?.uid,
      gid: uidGid?.gid,
      timeoutMs,
      maxOutputBytes: COMPILE_OUTPUT_MAX_BYTES,
    });

    if (res.timedOut) {
      return { ok: false, output: "Compilation timed out." };
    }
    if (res.exitCode !== 0) {
      return { ok: false, output: (res.stderr || res.stdout).slice(0, COMPILE_OUTPUT_MAX_BYTES) };
    }
    return { ok: true, output: "" };
  },

  async runSingle({ jobDir, stdin, uidGid, timeLimitMs, memoryLimitMb }) {
    const pythonBin = await resolvePythonBin();
    const filePath = path.join(jobDir, "main.py");
    return runSandboxedProcess({
      command: pythonBin,
      args: [filePath],
      cwd: jobDir,
      uid: uidGid?.uid,
      gid: uidGid?.gid,
      stdin,
      timeoutMs: timeLimitMs,
      memoryLimitMb,
      useAsLimit: true,
    });
  },
};
