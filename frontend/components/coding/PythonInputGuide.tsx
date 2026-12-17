"use client";

import { useState } from "react";

interface PythonInputPattern {
  title: string;
  exampleStdin: string;
  snippet: string;
}

const PYTHON_INPUT_PATTERNS: PythonInputPattern[] = [
  {
    title: "1 value at a time (like C++ cin / Java Scanner)",
    exampleStdin: "5 3 ↵ 45 90 ...",
    snippet: "n, k = next_int(), next_int()\nfor _ in range(n):\n    x = next_int()",
  },
  {
    title: "Loop integers on one line (no list)",
    exampleStdin: "45 90 70 90 60",
    snippet: "for x in map(int, input().split()):\n    # uses each x one by one",
  },
  {
    title: "1 integer on a line",
    exampleStdin: "5",
    snippet: "n = int(input())",
  },
  {
    title: "2 integers on one line",
    exampleStdin: "5 3",
    snippet: "a, b = map(int, input().split())",
  },
  {
    title: "List of integers on one line",
    exampleStdin: "45 90 70 90 60",
    snippet: "arr = list(map(int, input().split()))",
  },
  {
    title: "1 decimal number (float)",
    exampleStdin: "3.14",
    snippet: "x = float(input())",
  },
  {
    title: "List of decimal numbers (float)",
    exampleStdin: "3.14 2.5",
    snippet: "vals = list(map(float, input().split()))",
  },
  {
    title: "1 word (string without spaces)",
    exampleStdin: "proctora",
    snippet: "s = next_str()   # or input().strip()",
  },
  {
    title: "Full line string (with spaces)",
    exampleStdin: "hello world",
    snippet: "line = input()",
  },
  {
    title: "Multiple words on one line",
    exampleStdin: "apple banana",
    snippet: "words = input().split()",
  },
];

const PYTHON_GOTCHAS: Array<{ label: string; detail: string }> = [
  {
    label: "Use next_int() or input(), not both together",
    detail:
      "The starter template includes next_int() and next_str() for token-by-token input across spaces or lines. Do not mix them with input() in the same program.",
  },
  {
    label: "ValueError",
    detail:
      "Happens if you call int(input()) on multiple numbers like '5 3' or a blank line. Use next_int() or map(int, input().split()) instead.",
  },
  {
    label: "EOFError / StopIteration",
    detail:
      "Happens when reading more values than exist in stdin. Check your loop count (for _ in range(n)).",
  },
  {
    label: "No prompt inside input()",
    detail:
      "Never write input('Enter n: '). Prompt text is printed to stdout and causes Wrong Answer.",
  },
  {
    label: "Print only the answer",
    detail:
      "Use print(ans) directly without extra text like 'Output:' or debug prints.",
  },
  {
    label: "RecursionError / Time Limit (N ≤ 10^5)",
    detail:
      "Add sys.setrecursionlimit(200000) for deep recursion. next_int() uses sys.stdin.read() so large inputs stay fast.",
  },
];

export function getPythonStderrHint(stderr: string): string | null {
  if (/ValueError:\s*invalid literal for int\(\)/i.test(stderr)) {
    return "Tip: Multiple numbers on one line (like '5 3') cannot be read with int(input()). Use next_int() from the starter template or map(int, input().split()).";
  }
  if (/EOFError:\s*EOF when reading a line/i.test(stderr) || /StopIteration/i.test(stderr)) {
    return "Tip: Reached the end of stdin (make sure you aren't mixing next_int() with input() or reading past the last value).";
  }
  if (/RecursionError/i.test(stderr)) {
    return "Tip: Increase recursion depth with sys.setrecursionlimit(200000) or write an iterative loop.";
  }
  return null;
}

export default function PythonInputGuide({
  id = "python-input-guide",
  defaultExpanded = true,
}: {
  id?: string;
  defaultExpanded?: boolean;
}) {
  const [expanded, setExpanded] = useState(defaultExpanded);

  return (
    <div
      id={id}
      className="rounded border-2 border-on-surface bg-surface-container-lowest overflow-hidden"
    >
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="w-full px-3 py-2 bg-primary-container/60 border-b-2 border-on-surface flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-primary-container/80 transition-colors"
      >
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-on-surface">
            Python Input &amp; Exceptions Guide
          </span>
          <span className="px-2 py-0.5 rounded bg-surface-container-lowest border border-on-surface text-[10px] font-mono font-semibold text-secondary">
            stdin / next_int()
          </span>
        </div>
        <span className="text-xs font-semibold text-on-surface shrink-0">
          {expanded ? "Hide" : "Show"}
        </span>
      </button>

      {expanded && (
        <div className="p-3 space-y-3 text-xs text-on-surface">
          <p className="text-on-surface-variant leading-relaxed">
            Use <code className="font-mono bg-surface-container px-1 rounded">next_int()</code> /{" "}
            <code className="font-mono bg-surface-container px-1 rounded">next_str()</code> from the
            starter template to read one value at a time (even across spaces), or use standard{" "}
            <code className="font-mono bg-surface-container px-1 rounded">input()</code> (which
            always reads one full line):
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {PYTHON_INPUT_PATTERNS.map((item) => (
              <div
                key={item.title}
                className="rounded border border-on-surface/25 bg-surface p-2 space-y-1.5 flex flex-col justify-between"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="font-semibold text-[11px] text-on-surface">{item.title}</span>
                  <span className="font-mono text-[10px] text-on-surface-variant bg-surface-container px-1.5 py-0.5 rounded shrink-0">
                    {item.exampleStdin}
                  </span>
                </div>
                <pre className="font-mono text-[11px] bg-surface-container-lowest border border-on-surface/20 rounded p-1.5 whitespace-pre-wrap break-words text-[#5003C0]">
                  {item.snippet}
                </pre>
              </div>
            ))}
          </div>

          <div className="rounded border border-on-surface/25 bg-surface-container/60 p-2.5 space-y-1.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-secondary">
              Common Python Exceptions &amp; Rules
            </div>
            <ul className="space-y-1">
              {PYTHON_GOTCHAS.map((item) => (
                <li key={item.label} className="text-[11px] leading-snug">
                  <strong className="text-on-surface">{item.label}:</strong>{" "}
                  <span className="text-on-surface-variant">{item.detail}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
