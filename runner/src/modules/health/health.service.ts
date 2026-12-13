import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { env } from "../../config/env.js";
import { NotReadyError } from "../../core/errors/index.js";
import { resolvePythonBin } from "../../core/utils/pythonBin.js";

const execFileAsync = promisify(execFile);

export interface ToolchainVersions {
  python: string;
  java: string;
  cpp: string;
}

let cachedToolchains: ToolchainVersions | null = null;
let inFlightProbe: Promise<ToolchainVersions> | null = null;

async function execProbe(
  cmd: string,
  args: string[],
  cwd: string,
): Promise<{ stdout: string; stderr: string }> {
  return execFileAsync(cmd, args, {
    cwd,
    timeout: env.COMPILE_TIMEOUT_MS,
    maxBuffer: 256 * 1024,
  });
}

async function probePython(workDir: string): Promise<string> {
  const pythonBin = await resolvePythonBin();
  const { stdout: verOut, stderr: verErr } = await execProbe(pythonBin, ["--version"], workDir);
  const pyFile = path.join(workDir, "main.py");
  await writeFile(pyFile, 'print("ok")\n', "utf8");
  await execProbe(pythonBin, ["-m", "py_compile", pyFile], workDir);
  const { stdout } = await execProbe(pythonBin, [pyFile], workDir);
  if (stdout.trim() !== "ok") {
    throw new Error("Python probe output mismatch");
  }
  return (verOut || verErr).trim().split(/\r?\n/)[0] ?? "python3";
}

async function probeJava(workDir: string): Promise<string> {
  const { stdout: verOut, stderr: verErr } = await execProbe("javac", ["-version"], workDir);
  const javaFile = path.join(workDir, "Main.java");
  await writeFile(
    javaFile,
    'public class Main { public static void main(String[] args) { System.out.println("ok"); } }\n',
    "utf8",
  );
  await execProbe("javac", [javaFile], workDir);
  const { stdout } = await execProbe("java", ["-cp", workDir, "Main"], workDir);
  if (stdout.trim() !== "ok") {
    throw new Error("Java probe output mismatch");
  }
  return (verOut || verErr).trim().split(/\r?\n/)[0] ?? "javac";
}

async function probeCpp(workDir: string): Promise<string> {
  const { stdout: verOut, stderr: verErr } = await execProbe("g++", ["--version"], workDir);
  const cppFile = path.join(workDir, "main.cpp");
  const outBin = path.join(workDir, process.platform === "win32" ? "main.exe" : "main");
  await writeFile(
    cppFile,
    '#include <iostream>\nint main() { std::cout << "ok\\n"; return 0; }\n',
    "utf8",
  );
  await execProbe("g++", ["-O2", "-std=c++17", cppFile, "-o", outBin], workDir);
  const { stdout } = await execProbe(outBin, [], workDir);
  if (stdout.trim() !== "ok") {
    throw new Error("C++ probe output mismatch");
  }
  return (verOut || verErr).trim().split(/\r?\n/)[0] ?? "g++";
}

async function runAllProbes(): Promise<ToolchainVersions> {
  const workDir = await mkdtemp(path.join(os.tmpdir(), "proctora-ready-"));
  try {
    const missing: string[] = [];
    let python = "";
    let java = "";
    let cpp = "";

    const [pyRes, javaRes, cppRes] = await Promise.allSettled([
      probePython(workDir),
      probeJava(workDir),
      probeCpp(workDir),
    ]);

    if (pyRes.status === "fulfilled") python = pyRes.value;
    else missing.push("python");

    if (javaRes.status === "fulfilled") java = javaRes.value;
    else missing.push("java");

    if (cppRes.status === "fulfilled") cpp = cppRes.value;
    else missing.push("cpp");

    if (missing.length > 0) {
      throw new NotReadyError("Runner toolchains are not ready", { missing });
    }

    const versions: ToolchainVersions = Object.freeze({ python, java, cpp });
    cachedToolchains = versions;
    return versions;
  } finally {
    await rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}

export class HealthService {
  getHealth() {
    return {
      status: "ok" as const,
      uptimeSeconds: Math.floor(process.uptime()),
      serverTime: new Date().toISOString(),
    };
  }

  async getReady(): Promise<{ ready: true; toolchains: ToolchainVersions }> {
    if (cachedToolchains) {
      return { ready: true, toolchains: cachedToolchains };
    }
    if (!inFlightProbe) {
      inFlightProbe = runAllProbes().finally(() => {
        inFlightProbe = null;
      });
    }
    const toolchains = await inFlightProbe;
    return { ready: true, toolchains };
  }
}
