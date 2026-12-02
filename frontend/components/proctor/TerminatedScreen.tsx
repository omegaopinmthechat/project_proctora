"use client";

import Link from "next/link";
import DoodleBackground from "../ui/DoodleBackground";

interface TerminatedScreenProps {
  attemptId: string;
  maxViolations: number;
}

export default function TerminatedScreen({
  attemptId,
  maxViolations,
}: TerminatedScreenProps) {
  return (
    <DoodleBackground className="min-h-[100dvh] pt-12 pb-16 px-4 sm:px-6 overscroll-none">
      <div className="max-w-xl mx-auto bg-surface-container-lowest border-2 border-on-surface rounded-2xl shadow-[6px_6px_0px_#1c1a24] p-6 sm:p-8 space-y-5 relative overflow-hidden">
        <div className="absolute top-0 left-0 right-0 h-3 bg-tertiary" />

        <div className="w-14 h-14 rounded-full bg-tertiary-container text-on-tertiary-container border-2 border-on-surface flex items-center justify-center shadow-[2px_2px_0px_#1c1a24]">
          <span className="material-symbols-outlined text-3xl">gavel</span>
        </div>

        <div className="space-y-2">
          <span className="inline-block px-3 py-1 rounded-full bg-tertiary text-on-tertiary font-label-sm uppercase tracking-wider font-bold">
            Attempt Submitted Automatically
          </span>
          <h1 className="font-headline-lg text-headline-lg text-on-surface">
            Proctoring Limit Exceeded
          </h1>
          <p className="font-body-md text-on-surface-variant leading-relaxed">
            Your quiz was submitted automatically because you exceeded the allowed number
            of warnings ({maxViolations}).
          </p>
        </div>

        <div className="pt-2">
          <Link
            href={`/attempts/${attemptId}/result`}
            className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 py-3 rounded-full bg-primary-container text-on-primary-fixed border-2 border-on-surface shadow-[3px_3px_0px_#1c1a24] font-label-lg font-bold touch-manipulation"
          >
            <span>View result</span>
            <span className="material-symbols-outlined text-xl">arrow_forward</span>
          </Link>
        </div>
      </div>
    </DoodleBackground>
  );
}
