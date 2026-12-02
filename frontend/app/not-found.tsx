"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

export default function NotFoundPage() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState("");
  const [feedback, setFeedback] = useState("");

  const handleSearch = () => {
    const trimmed = query.trim();
    if (!trimmed) {
      inputRef.current?.focus();
      return;
    }
    setFeedback(`Looking for "${trimmed}" in active quiz listings...`);
    router.push(`/quizzes?q=${encodeURIComponent(trimmed)}`);
  };

  return (
    <main className="w-full pt-20 bg-surface min-h-[calc(100vh-20rem)] relative overflow-hidden">
      {/* Subtle Editorial Doodles Pattern Backdrop */}
      <div className="absolute inset-0 pointer-events-none opacity-[0.06] select-none text-secondary">
        <svg className="w-full h-full" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <pattern
              height="140"
              id="proctora-doodles-404"
              patternUnits="userSpaceOnUse"
              width="140"
            >
              <path
                d="M20 35 L45 22 L70 35 L45 46 Z M45 46 V58 C45 61 35 63 30 63 C25 63 20 61 20 58 V46 M65 37 V58"
                fill="none"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2.5"
              />
              <path
                d="M100 20 L120 40 M95 25 L115 45 L105 55 L85 35 Z M85 35 L80 43 L88 40"
                fill="none"
                stroke="currentColor"
                strokeLinecap="round"
                strokeWidth="2.5"
              />
              <circle cx="35" cy="105" fill="none" r="16" stroke="currentColor" strokeWidth="2.5" />
              <path
                d="M35 95 V105 H42"
                fill="none"
                stroke="currentColor"
                strokeLinecap="round"
                strokeWidth="2.5"
              />
              <circle cx="105" cy="100" fill="none" r="14" stroke="currentColor" strokeWidth="2.5" />
              <path
                d="M115 110 L128 123"
                fill="none"
                stroke="currentColor"
                strokeLinecap="round"
                strokeWidth="3"
              />
              <path
                d="M70 85 Q70 95 80 95 Q70 95 70 105 Q70 95 60 95 Q70 95 70 85 Z"
                fill="currentColor"
              />
              <rect
                fill="none"
                height="22"
                rx="2"
                stroke="currentColor"
                strokeWidth="2"
                width="16"
                x="75"
                y="15"
              />
              <line
                stroke="currentColor"
                strokeLinecap="round"
                strokeWidth="2"
                x1="79"
                x2="87"
                y1="21"
                y2="21"
              />
              <line
                stroke="currentColor"
                strokeLinecap="round"
                strokeWidth="2"
                x1="79"
                x2="85"
                y1="26"
                y2="26"
              />
            </pattern>
          </defs>
          <rect fill="url(#proctora-doodles-404)" height="100%" width="100%" />
        </svg>
      </div>

      {/* Warm Atmospheric Light Orbs */}
      <div className="absolute -top-32 left-1/2 -translate-x-1/2 w-[720px] h-[720px] bg-primary-container/20 rounded-full blur-3xl pointer-events-none -z-10" />
      <div className="absolute top-1/3 -right-40 w-[480px] h-[480px] bg-secondary-fixed/40 rounded-full blur-3xl pointer-events-none -z-10" />

      {/* Main Hero Editorial Section */}
      <section className="relative z-10 max-w-[1280px] mx-auto px-6 lg:px-12 py-12 md:py-20 flex flex-col items-center text-center pb-12">
        {/* Centerpiece Mascot Illustration Card */}
        <div className="relative w-full max-w-[340px] md:max-w-[400px] mb-8 group">
          <div className="absolute inset-0 bg-primary-container/30 rounded-full filter blur-2xl transform scale-90 group-hover:scale-105 transition-transform duration-500" />
          <div className="relative rounded-3xl bg-surface-container-lowest border-2 border-on-surface p-5 shadow-[5px_5px_0px_#1c1a24] transition-transform duration-300 group-hover:-translate-y-1">
            <Image
              alt="Proctora Mascot Perplexed with Magnifying Glass"
              className="w-full h-auto object-contain mx-auto drop-shadow-sm select-none rounded-2xl"
              width={400}
              height={400}
              src="/notfoundPage/stitch_proctored_quiz_platform_landing_page/a_whimsical_hand_drawn_ink_and_watercolor_style_editorial_illustration_in_the/screen.png"
            />
            <div className="absolute -bottom-3 -right-3 rotate-3 bg-tertiary text-on-tertiary px-3.5 py-1.5 rounded-full border-2 border-on-surface shadow-[2px_2px_0px_#1c1a24] flex items-center gap-1.5 font-label-sm text-label-sm uppercase tracking-wide">
              <span className="material-symbols-outlined text-[16px]">search_off</span>
              <span>Missing Question #404</span>
            </div>
          </div>
        </div>

        {/* Editorial Typography Title */}
        <div className="max-w-2xl mx-auto space-y-4">
          <span className="font-label-lg text-label-lg uppercase tracking-wider text-secondary font-bold block">
            404 — Disqualified URL Detected
          </span>
          <h1 className="font-headline-2xl text-headline-2xl text-on-surface tracking-tight leading-tight">
            Looks like this question got lost in proctoring.
          </h1>
          <p className="font-body-lg text-body-lg text-on-surface-variant max-w-xl mx-auto pt-2">
            The assessment prompt or exam hall you are seeking was relocated, concluded its timer,
            or simply vanished into the academic ether. Rest assured:{" "}
            <span className="text-on-surface font-semibold underline decoration-primary-container decoration-4 underline-offset-2">
              your candidate integrity record stands at a pristine 100%
            </span>
            .
          </p>
        </div>

        {/* Primary Action Center Button */}
        <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-2 bg-primary-container text-on-background px-7 py-3.5 rounded-full border-2 border-on-surface font-label-lg text-label-lg shadow-[4px_4px_0px_#1c1a24] hover:shadow-[1px_1px_0px_#1c1a24] hover:translate-x-[3px] hover:translate-y-[3px] transition-all"
          >
            <span className="material-symbols-outlined text-[20px]">roofing</span>
            <span>Return to Safe Exam Dashboard</span>
          </Link>
        </div>

        {/* Quick Search Card */}
        <div className="w-full max-w-lg mt-12">
          <div className="bg-surface-container-lowest border-2 border-on-surface p-2.5 rounded-2xl shadow-[4px_4px_0px_#1c1a24] flex items-center gap-2">
            <span className="material-symbols-outlined text-outline ml-3">search</span>
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleSearch();
              }}
              placeholder="Search syllabus, question banks, or assessment IDs..."
              type="text"
              className="w-full bg-transparent text-on-surface placeholder:text-outline-variant font-body-md text-body-md focus:outline-none px-2"
            />
            <button
              type="button"
              onClick={handleSearch}
              className="bg-secondary text-on-secondary px-5 py-2.5 rounded-xl border-2 border-on-surface font-label-md text-label-md flex items-center gap-1.5 shadow-[2px_2px_0px_#1c1a24] hover:bg-secondary-container transition-colors shrink-0 cursor-pointer"
            >
              <span>Find Quiz</span>
              <span className="material-symbols-outlined text-[16px]">arrow_forward</span>
            </button>
          </div>
          {(feedback || query.trim().length > 0) && (
            <div className="mt-2 text-left px-3 py-1.5 rounded-lg bg-surface-container text-on-surface-variant font-body-sm text-body-sm">
              {feedback || (
                <>
                  Scanning Proctora registry... Press{" "}
                  <kbd className="px-1.5 py-0.5 rounded bg-surface font-semibold text-secondary">
                    Enter
                  </kbd>{" "}
                  to explore archives.
                </>
              )}
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
