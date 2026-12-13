import { execFile } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

let cachedPythonBin: string | null = null;
let inFlightLookup: Promise<string> | null = null;

function isWindowsAppsStubDir(dir: string): boolean {
  return /[/\\]Microsoft[/\\]WindowsApps(?:$|[/\\])/i.test(dir);
}

function collectWindowsCandidates(): string[] {
  const seen = new Set<string>();
  const out: string[] = [];

  const pushIfNew = (candidate: string | undefined) => {
    if (!candidate) return;
    const trimmed = candidate.trim();
    if (!trimmed) return;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(trimmed);
  };

  pushIfNew(process.env.PYTHON_BIN);

  const pathEntries = (process.env.PATH ?? "").split(path.delimiter);
  for (const dir of pathEntries) {
    if (!dir || isWindowsAppsStubDir(dir)) continue;
    for (const exe of ["python3.exe", "python.exe"]) {
      const full = path.join(dir, exe);
      if (existsSync(full)) {
        pushIfNew(full);
      }
    }
  }

  const localAppData = process.env.LOCALAPPDATA;
  if (localAppData) {
    for (const exe of ["python3.exe", "python.exe"]) {
      const full = path.join(localAppData, "Python", "bin", exe);
      if (existsSync(full)) {
        pushIfNew(full);
      }
    }

    const programsPyDir = path.join(localAppData, "Programs", "Python");
    if (existsSync(programsPyDir)) {
      try {
        const subdirs = readdirSync(programsPyDir, { withFileTypes: true })
          .filter((d) => d.isDirectory())
          .map((d) => d.name)
          .sort()
          .reverse();
        for (const sub of subdirs) {
          for (const exe of ["python3.exe", "python.exe"]) {
            const full = path.join(programsPyDir, sub, exe);
            if (existsSync(full)) {
              pushIfNew(full);
            }
          }
        }
      } catch {
        // Ignore directory permission errors when probing optional Windows dirs.
      }
    }
  }

  return out;
}

async function detectWindowsPython(): Promise<string> {
  const candidates = collectWindowsCandidates();
  for (const candidate of candidates) {
    try {
      const { stdout, stderr } = await execFileAsync(candidate, ["--version"], {
        timeout: 5_000,
        maxBuffer: 64 * 1024,
      });
      const versionLine = (stdout || stderr).trim();
      if (/^Python\s+3\./i.test(versionLine)) {
        cachedPythonBin = candidate;
        return candidate;
      }
    } catch {
      // Try next candidate
    }
  }
  return "python3";
}

/**
 * Resolves the Python 3 binary cleanly across Linux containers and Windows hosts
 * (where `Microsoft\WindowsApps\python3.exe` intercepts `python3` on PATH).
 */
export async function resolvePythonBin(): Promise<string> {
  if (process.platform !== "win32") {
    return "python3";
  }
  if (cachedPythonBin) {
    return cachedPythonBin;
  }
  if (!inFlightLookup) {
    inFlightLookup = detectWindowsPython().finally(() => {
      inFlightLookup = null;
    });
  }
  return inFlightLookup;
}
