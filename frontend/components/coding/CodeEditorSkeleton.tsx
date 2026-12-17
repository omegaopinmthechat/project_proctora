"use client";

import type { EditorThemeMode } from "@/lib/coding/constants";
import { MONOKAI_DARK_PALETTE, MONOKAI_LIGHT_PALETTE } from "@/lib/coding/themes";

interface CodeEditorSkeletonProps {
  theme?: EditorThemeMode;
  height?: string | number;
  className?: string;
}

const SKELETON_LINE_WIDTHS = [
  "w-28",
  "w-16",
  "w-48",
  "w-64",
  "w-40",
  "w-56",
  "w-32",
  "w-60",
  "w-44",
  "w-52",
  "w-36",
  "w-24",
];

const SKELETON_INDENTS = [0, 0, 1, 2, 2, 1, 2, 3, 2, 3, 2, 1];

export default function CodeEditorSkeleton({
  theme = "dark",
  height = "100%",
  className = "",
}: CodeEditorSkeletonProps) {
  const palette = theme === "light" ? MONOKAI_LIGHT_PALETTE : MONOKAI_DARK_PALETTE;
  const barClass = theme === "light" ? "skeleton-shimmer-alt" : "skeleton-shimmer-dark";
  const borderCol = theme === "light" ? "border-[#D4CFC0]" : "border-[#49483E]";

  return (
    <div
      role="status"
      aria-label="Loading code editor"
      style={{ height, backgroundColor: palette.background, color: palette.lineNumbers }}
      className={`relative w-full h-full overflow-hidden flex flex-col font-mono text-[13px] select-none ${className}`}
    >
      <div className="flex-1 overflow-hidden py-3 flex">
        <div className="w-12 shrink-0 text-right pr-4 space-y-1.5 opacity-60">
          {SKELETON_LINE_WIDTHS.map((_, i) => (
            <div key={i} className="leading-[20px]">
              {i + 1}
            </div>
          ))}
        </div>

        <div className="flex-1 pr-4 space-y-1.5 pt-0.5">
          {SKELETON_LINE_WIDTHS.map((widthClass, i) => (
            <div
              key={i}
              className="h-[20px] flex items-center"
              style={{ paddingLeft: `${(SKELETON_INDENTS[i] ?? 0) * 18}px` }}
            >
              <div className={`h-3.5 rounded-full ${widthClass} ${barClass}`} />
            </div>
          ))}
        </div>
      </div>

      <div
        className={`absolute top-2.5 right-4 z-10 inline-flex items-center gap-2 px-2.5 py-1 rounded border text-[11px] font-mono ${borderCol}`}
        style={{ backgroundColor: palette.background, color: palette.foreground }}
      >
        <span
          className="h-2.5 w-2.5 animate-spin rounded-full border-2 border-current border-t-transparent"
          aria-hidden="true"
        />
        <span>Initializing code editor…</span>
      </div>
    </div>
  );
}
