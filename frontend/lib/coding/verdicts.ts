import type { Verdict } from "@/lib/types";

export const CODING_VERDICT_META: Record<Verdict, { label: string; className: string }> = {
  accepted: {
    label: "Accepted",
    className: "bg-emerald-100 text-emerald-950 border-emerald-700",
  },
  wrong_answer: {
    label: "Wrong Answer",
    className: "bg-red-100 text-red-950 border-red-700",
  },
  compile_error: {
    label: "Compile Error",
    className: "bg-amber-100 text-amber-950 border-amber-700",
  },
  runtime_error: {
    label: "Runtime Error",
    className: "bg-red-100 text-red-950 border-red-700",
  },
  time_limit_exceeded: {
    label: "Time Limit Exceeded",
    className: "bg-orange-100 text-orange-950 border-orange-700",
  },
  memory_limit_exceeded: {
    label: "Memory Limit Exceeded",
    className: "bg-orange-100 text-orange-950 border-orange-700",
  },
  output_limit_exceeded: {
    label: "Output Limit Exceeded",
    className: "bg-orange-100 text-orange-950 border-orange-700",
  },
  internal_error: {
    label: "Internal Error",
    className: "bg-red-100 text-red-950 border-red-700",
  },
};
