/**
 * Output comparison per CODING_QUESTIONS_SPEC.md D12 & §7.3:
 * 1. Normalise CRLF -> LF
 * 2. Trim trailing horizontal whitespace on every line
 * 3. Drop trailing blank lines
 * 4. Exact comparison of the normalised strings
 */
export function normalizeOutput(raw: string): string {
  const lines = raw
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, ""));

  while (lines.length > 0 && lines[lines.length - 1] === "") {
    lines.pop();
  }

  return lines.join("\n");
}

export function outputsMatch(actual: string, expected: string): boolean {
  return normalizeOutput(actual) === normalizeOutput(expected);
}
