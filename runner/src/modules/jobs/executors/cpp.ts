import { chown, writeFile } from "node:fs/promises";
import path from "node:path";
import { COMPILE_OUTPUT_MAX_BYTES } from "../constants.js";
import { runSandboxedProcess } from "../sandbox.js";
import type { LanguageExecutor } from "./types.js";

export const cppExecutor: LanguageExecutor = {
  language: "cpp",

  async prepareAndCompile({ jobDir, code, uidGid, timeoutMs }) {
    const filePath = path.join(jobDir, "main.cpp");
    const binPath = path.join(jobDir, process.platform === "win32" ? "main.exe" : "main");
    await writeFile(filePath, code, "utf8");
    if (uidGid) {
      await chown(filePath, uidGid.uid, uidGid.gid).catch(() => {});
    }

    const res = await runSandboxedProcess({
      command: "g++",
      args: ["-O2", "-std=c++17", filePath, "-o", binPath],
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
    const binPath = path.join(jobDir, process.platform === "win32" ? "main.exe" : "main");
    return runSandboxedProcess({
      command: binPath,
      args: [],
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
