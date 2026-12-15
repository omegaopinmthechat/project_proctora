"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { getValidToken } from "../lib/api";
import { SessionSkeleton } from "../components/ui/StateViews";

export default function Home() {
  const [checkingSession, setCheckingSession] = useState(true);
  const [isLoggedIn, setIsLoggedIn] = useState(false);

  useEffect(() => {
    let active = true;
    getValidToken()
      .then((token) => {
        if (active) setIsLoggedIn(!!token);
      })
      .catch(() => {
        // Ignore transient session-check failure on public landing page
      })
      .finally(() => {
        if (active) setCheckingSession(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (checkingSession) {
    return <SessionSkeleton label="Checking session…" variant="landing" />;
  }

  return (
    <main className="w-full pt-20 bg-surface min-h-[calc(100vh-20rem)]">
      <div className="flex flex-col w-full font-body-md text-on-surface">
        {/* ============================================================ */}
        {/* HERO SECTION: Vibrant Mailchimp Yellow with Overlapping Doodle */}
        {/* ============================================================ */}
        <section className="relative w-full bg-primary-container text-on-surface overflow-hidden pt-12 pb-24 md:pt-16 md:pb-32">
          {/* Ambient subtle editorial texture / geometric ink accents */}
          <div className="absolute inset-0 pointer-events-none opacity-20">
            <div className="absolute top-12 left-8 w-24 h-24 rounded-full border-4 border-on-surface"></div>
            <div className="absolute top-1/3 right-12 w-16 h-16 rotate-12 border-4 border-on-surface"></div>
            <div className="absolute bottom-6 left-1/4 w-32 h-6 bg-on-surface -rotate-3"></div>
          </div>

          <div className="max-w-[1280px] mx-auto px-6 lg:px-12 relative z-10 flex flex-col items-center text-center">
            {/* Eyebrow Pill */}
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-surface text-secondary font-label-md text-label-md mb-8 shadow-md">
              <span>Fair, Proctored Online Exams — MCQ &amp; Coding</span>
            </div>

            {/* High-impact Serif Headline (Editorial broadside scale) */}
            <h1 className="font-headline-2xl text-headline-2xl-mobile md:text-headline-2xl max-w-4xl tracking-tight text-on-surface mb-6">
              Crafting fair exams with{" "}
              <span className="underline decoration-secondary decoration-4 underline-offset-4">
                academic integrity.
              </span>
            </h1>

            {/* Subhead */}
            <p className="font-body-xl text-body-lg md:text-body-xl text-on-surface-variant max-w-2xl mb-10">
              Empower educators to run timed MCQ and coding assessments with
              transparent proctoring rules, giving students a focused, dignified
              testing ground.
            </p>

            {/* Action Cluster */}
            <div className="flex flex-col sm:flex-row items-center gap-4 mb-16">
              <Link
                className="px-8 py-4 rounded-full bg-secondary text-on-secondary font-label-lg text-label-lg shadow-xl hover:opacity-95 transition-all flex items-center gap-2 group"
                href={isLoggedIn ? "/dashboard/quizzes" : "/auth"}
              >
                <span>{isLoggedIn ? "Go to My Quizzes" : "Create an Exam"}</span>
                <span className="material-symbols-outlined transition-transform group-hover:translate-x-1">
                  arrow_forward
                </span>
              </Link>
              <Link
                className="px-8 py-4 rounded-full bg-surface text-on-surface font-label-lg text-label-lg shadow-md hover:bg-surface-container-lowest transition-all flex items-center gap-2"
                href="#proctoring-shield"
              >
                <span>See How Proctoring Works</span>
                <span className="material-symbols-outlined">verified_user</span>
              </Link>
            </div>

            {/* Trust Bar */}
            <div className="inline-flex items-center gap-3 px-5 py-2.5 rounded-full bg-surface/80 backdrop-blur-sm text-on-surface-variant font-label-sm text-label-sm shadow-sm">
              <span
                className="material-symbols-outlined text-secondary"
                style={{ fontVariationSettings: "'FILL' 1" }}
              >
                verified
              </span>
              <span>
                Over 500,000+ honest quizzes conducted across leading schools
                and universities
              </span>
            </div>
          </div>

          {/* Mailchimp-style Doodle Overlap anchoring into next section */}
          <div className="relative max-w-4xl mx-auto mt-10 -mb-28 px-4 z-20 flex justify-center">
            <div className="relative bg-surface rounded-2xl p-4 shadow-xl max-w-2xl w-full">
              <Image
                alt="Whimsical ink illustration of an exam scholar doodle"
                className="w-full h-auto object-contain rounded-xl"
                width={800}
                height={500}
                priority
                src="https://lh3.googleusercontent.com/aida-public/AB6AXuCOWxvkBHetNbT5Snm3CtbcUtYspipzIPnDOQHeb8ginALJ2vN9dlxhG1XnLhAAQhBJw6eZbQryjE_ygew_GcBQy2yiVQlGu5u-EugxMTZDfDATsbWhoEUlglaiFCMpjNjIPQXwNblEV06CDI50WKLxbUGusGbHX0sYVprohrqX1KaeVmmh91H67x3ngSmGic3qx9vFUlJBzIDslYF82c_BTxFLkId-uwsz37JGOM3Awg2zas_F8UF4bw"
              />
            </div>
          </div>
        </section>

        {/* ============================================================ */}
        {/* FEATURE 1: Live Timed MCQ Exams                              */}
        {/* ============================================================ */}
        <section
          className="w-full bg-surface pt-36 pb-24 border-b border-surface-container-high"
          id="live-mcq"
        >
          <div className="max-w-[1280px] mx-auto px-6 lg:px-12">
            <div className="flex flex-col lg:flex-row items-center justify-between gap-12 lg:gap-16">
              {/* Left: Editorial Storytelling */}
              <div className="lg:w-5/12 space-y-6">
                <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-secondary-fixed text-on-secondary-fixed font-label-sm text-label-sm">
                  <span className="material-symbols-outlined text-sm">quiz</span>
                  <span>Feature 01 • Live Timed MCQ Exams</span>
                </div>
                <h2 className="font-headline-xl text-headline-xl-mobile md:text-headline-xl text-on-surface tracking-tight">
                  Distraction-free timed MCQ exams built for focus.
                </h2>
                <p className="font-body-lg text-body-lg text-on-surface-variant">
                  Give students a clean, structured testing interface with a
                  live Question Palette, clear status legends (Attempted, Marked
                  for Review, Visited, Not Visited), and both per-question and
                  overall exam timers.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                  <div className="p-4 rounded-xl bg-surface-container-low shadow-sm">
                    <span className="material-symbols-outlined text-secondary mb-2">
                      grid_view
                    </span>
                    <h4 className="font-headline-sm text-headline-sm text-on-surface text-lg mb-1">
                      Question Palette
                    </h4>
                    <p className="font-body-sm text-body-sm text-on-surface-variant">
                      Track answered, flagged, visited, and remaining questions
                      at a glance.
                    </p>
                  </div>
                  <div className="p-4 rounded-xl bg-surface-container-low shadow-sm">
                    <span className="material-symbols-outlined text-secondary mb-2">
                      timer
                    </span>
                    <h4 className="font-headline-sm text-headline-sm text-on-surface text-lg mb-1">
                      Dual-Timer Precision
                    </h4>
                    <p className="font-body-sm text-body-sm text-on-surface-variant">
                      Monitor time spent on the current question alongside total
                      remaining exam time.
                    </p>
                  </div>
                </div>
              </div>

              {/* Right: Live Timed MCQ Exam Screenshot */}
              <div className="lg:w-7/12 w-full">
                <div className="bg-surface-container rounded-2xl p-3 sm:p-4 shadow-xl border border-outline-variant/40">
                  <div className="flex items-center gap-2 pb-3 px-2">
                    <span className="w-3 h-3 rounded-full bg-error/80 inline-block"></span>
                    <span className="w-3 h-3 rounded-full bg-primary-container inline-block"></span>
                    <span className="w-3 h-3 rounded-full bg-secondary/80 inline-block"></span>
                    <span className="ml-2 font-label-sm text-xs text-on-surface-variant font-mono">
                      proctora.app // live-mcq-exam
                    </span>
                  </div>
                  <Image
                    alt="Proctora live timed MCQ exam interface showing question palette, timers, and answer options"
                    className="w-full h-auto rounded-xl border border-outline-variant/30 shadow-sm"
                    width={1440}
                    height={900}
                    unoptimized
                    src="/prototypes/stitch_proctored_quiz_platform_landing_page/image.png_1/screen.png"
                  />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ============================================================ */}
        {/* FEATURE 2: Proctored Integrity Architecture                  */}
        {/* ============================================================ */}
        <section
          className="w-full bg-surface-container-low py-24"
          id="proctoring-shield"
        >
          <div className="max-w-[1280px] mx-auto px-6 lg:px-12">
            {/* Headline Group with playful highlight badge */}
            <div className="text-center max-w-3xl mx-auto mb-16">
              <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-tertiary-container text-on-tertiary-container font-label-sm text-label-sm mb-4">
                <span className="material-symbols-outlined text-sm">
                  lock_person
                </span>
                <span>Proctora Integrity Architecture</span>
              </div>
              <h2 className="font-headline-xl text-headline-xl-mobile md:text-headline-xl text-on-surface tracking-tight mb-4">
                Cheating-Proof
                <span className="text-tertiary text-4xl">*</span> Exams That
                Respect Student Dignity
              </h2>
              <p className="font-body-lg text-body-lg text-on-surface-variant">
                Ditch creepy surveillance. Our browser-based proctoring monitors
                genuine focus, detects tab switches, and ensures equity without
                invasive keystroke spyware.
              </p>
            </div>

            {/* Feature Grid: Detection Suite */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-12">
              {/* Tile 1: Fullscreen Lock */}
              <div className="bg-surface rounded-2xl p-6 shadow-md hover:shadow-xl transition-shadow flex flex-col justify-between">
                <div>
                  <div className="w-12 h-12 rounded-xl bg-secondary text-on-secondary flex items-center justify-center mb-4">
                    <span className="material-symbols-outlined text-2xl">
                      fullscreen
                    </span>
                  </div>
                  <h3 className="font-headline-sm text-headline-sm text-on-surface mb-2">
                    Fullscreen Lock
                  </h3>
                  <p className="font-body-sm text-body-sm text-on-surface-variant">
                    Requires fullscreen mode before the exam begins and flags
                    any attempt to exit during the session.
                  </p>
                </div>
                <div className="mt-6 pt-4 border-t border-surface-container text-xs font-label-sm text-secondary font-semibold">
                  Enforced at exam entry
                </div>
              </div>

              {/* Tile 2: Tab & Window Monitor */}
              <div className="bg-surface rounded-2xl p-6 shadow-md hover:shadow-xl transition-shadow flex flex-col justify-between">
                <div>
                  <div className="w-12 h-12 rounded-xl bg-tertiary text-on-tertiary flex items-center justify-center mb-4">
                    <span className="material-symbols-outlined text-2xl">
                      tab_unselected
                    </span>
                  </div>
                  <h3 className="font-headline-sm text-headline-sm text-on-surface mb-2">
                    Tab-Focus Tracker
                  </h3>
                  <p className="font-body-sm text-body-sm text-on-surface-variant">
                    Logs any window-blur, app switching, or browser tab
                    deflection while hiding question options until focus
                    returns.
                  </p>
                </div>
                <div className="mt-6 pt-4 border-t border-surface-container text-xs font-label-sm text-tertiary font-semibold">
                  3-warning strike limit
                </div>
              </div>

              {/* Tile 3: Shortcut & Clipboard Block */}
              <div className="bg-surface rounded-2xl p-6 shadow-md hover:shadow-xl transition-shadow flex flex-col justify-between">
                <div>
                  <div className="w-12 h-12 rounded-xl bg-primary-container text-on-background flex items-center justify-center mb-4">
                    <span className="material-symbols-outlined text-2xl">
                      content_paste_off
                    </span>
                  </div>
                  <h3 className="font-headline-sm text-headline-sm text-on-surface mb-2">
                    Shortcut &amp; Copy Lock
                  </h3>
                  <p className="font-body-sm text-body-sm text-on-surface-variant">
                    Blocks Ctrl/Cmd shortcuts, function keys (F1–F12), and
                    unauthorized clipboard actions during active assessments.
                  </p>
                </div>
                <div className="mt-6 pt-4 border-t border-surface-container text-xs font-label-sm text-on-surface-variant font-semibold">
                  Browser-native protection
                </div>
              </div>

              {/* Tile 4: Single-Device Session */}
              <div className="bg-surface rounded-2xl p-6 shadow-md hover:shadow-xl transition-shadow flex flex-col justify-between">
                <div>
                  <div className="w-12 h-12 rounded-xl bg-surface-container-highest text-on-surface flex items-center justify-center mb-4">
                    <span className="material-symbols-outlined text-2xl">
                      devices
                    </span>
                  </div>
                  <h3 className="font-headline-sm text-headline-sm text-on-surface mb-2">
                    Single-Device Lock
                  </h3>
                  <p className="font-body-sm text-body-sm text-on-surface-variant">
                    An attempt can only continue on the exact device where it
                    started, preventing mid-exam session handoffs.
                  </p>
                </div>
                <div className="mt-6 pt-4 border-t border-surface-container text-xs font-label-sm text-on-surface font-semibold">
                  Zero app installation required
                </div>
              </div>
            </div>

            {/* The Famous Asterisk Callout Banner */}
            <div className="bg-surface-container-highest/60 rounded-2xl p-6 sm:p-8 shadow-sm flex flex-col md:flex-row items-start md:items-center gap-6">
              <div className="w-14 h-14 rounded-full bg-tertiary text-on-tertiary flex items-center justify-center shrink-0">
                <span className="font-headline-lg text-headline-lg font-bold">
                  *
                </span>
              </div>
              <div className="space-y-1">
                <h4 className="font-label-lg text-label-lg text-on-surface">
                  The Honest Asterisk Pledge
                </h4>
                <p className="font-body-md text-body-md text-on-surface-variant">
                  *Because while human ingenuity is boundless, our multi-layered
                  browser telemetry and transparent strike system make
                  unauthorized assistance practically impossible. We design for
                  equity, transparency, and trust—not traps.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* ============================================================ */}
        {/* FEATURE 3 & 4: Coding Assessments + Pre-Exam Integrity Gate  */}
        {/* ============================================================ */}
        <section className="w-full bg-surface py-24">
          <div className="max-w-[1280px] mx-auto px-6 lg:px-12 space-y-24">
            {/* Sub-block A: Proctored Coding Assessments */}
            <div
              className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center"
              id="coding-assessments"
            >
              {/* Coding Exam Screenshot */}
              <div className="lg:col-span-7 order-2 lg:order-1">
                <div className="bg-surface-container rounded-2xl p-3 sm:p-4 shadow-xl border border-outline-variant/40">
                  <div className="flex items-center gap-2 pb-3 px-2">
                    <span className="w-3 h-3 rounded-full bg-error/80 inline-block"></span>
                    <span className="w-3 h-3 rounded-full bg-primary-container inline-block"></span>
                    <span className="w-3 h-3 rounded-full bg-secondary/80 inline-block"></span>
                    <span className="ml-2 font-label-sm text-xs text-on-surface-variant font-mono">
                      proctora.app // coding-assessment
                    </span>
                  </div>
                  <Image
                    alt="Proctora coding exam interface with problem statement, Java code editor, custom stdin, and sample test runner"
                    className="w-full h-auto rounded-xl border border-outline-variant/30 shadow-sm"
                    width={1440}
                    height={900}
                    unoptimized
                    src="/prototypes/stitch_proctored_quiz_platform_landing_page/image.png_6/screen.png"
                  />
                </div>
              </div>

              {/* Copy Explanation */}
              <div className="lg:col-span-5 order-1 lg:order-2 space-y-6">
                <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-primary-container text-on-background font-label-sm text-label-sm font-bold">
                  <span className="material-symbols-outlined text-sm">code</span>
                  <span>Feature 02 • Proctored Coding Assessments</span>
                </div>
                <h2 className="font-headline-xl text-headline-xl-mobile md:text-headline-xl text-on-surface tracking-tight">
                  Multi-language coding exams with instant sample runs.
                </h2>
                <p className="font-body-lg text-body-lg text-on-surface-variant">
                  Run real-world programming assessments in Java, Python, and
                  C++ right in the browser. Students get a dedicated problem
                  statement, custom stdin testing, sample case verification, and
                  instant submission judging.
                </p>
                <ul className="space-y-3 pt-2">
                  <li className="flex items-center gap-3 font-body-md text-body-md text-on-surface">
                    <span className="material-symbols-outlined text-secondary">
                      check_circle
                    </span>
                    <span>
                      Multi-language runner supporting Java, Python, and C++.
                    </span>
                  </li>
                  <li className="flex items-center gap-3 font-body-md text-body-md text-on-surface">
                    <span className="material-symbols-outlined text-secondary">
                      check_circle
                    </span>
                    <span>
                      Custom stdin input, sample test runs, and dark/bright
                      editor themes.
                    </span>
                  </li>
                  <li className="flex items-center gap-3 font-body-md text-body-md text-on-surface">
                    <span className="material-symbols-outlined text-secondary">
                      check_circle
                    </span>
                    <span>
                      Integrated question palette with per-problem point
                      tracking.
                    </span>
                  </li>
                </ul>
              </div>
            </div>

            {/* Sub-block B: Pre-Exam Integrity Gate & Rules */}
            <div
              className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center"
              id="integrity-gate"
            >
              {/* Text details */}
              <div className="lg:col-span-5 space-y-6">
                <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-secondary-fixed text-on-secondary-fixed font-label-sm text-label-sm">
                  <span className="material-symbols-outlined text-sm">gavel</span>
                  <span>Feature 03 • Pre-Exam Integrity Gate</span>
                </div>
                <h2 className="font-headline-xl text-headline-xl-mobile md:text-headline-xl text-on-surface tracking-tight">
                  Transparent proctoring rules before the clock starts.
                </h2>
                <p className="font-body-lg text-body-lg text-on-surface-variant">
                  No hidden traps. Before entering an exam, students review the
                  exact 3-warning strike limit, monitored actions (fullscreen
                  exit, tab switching, restricted shortcuts), and confirm their
                  fullscreen acknowledgment.
                </p>
                <div className="space-y-3 pt-2">
                  <div className="flex items-center gap-3 font-body-md text-body-md text-on-surface">
                    <span className="material-symbols-outlined text-tertiary">
                      warning
                    </span>
                    <span>
                      Clear 3-warning strike limit with automatic submission on
                      violation 4.
                    </span>
                  </div>
                  <div className="flex items-center gap-3 font-body-md text-body-md text-on-surface">
                    <span className="material-symbols-outlined text-secondary">
                      fullscreen
                    </span>
                    <span>
                      Explicit fullscreen mode acknowledgment required to begin.
                    </span>
                  </div>
                </div>
              </div>

              {/* Pre-Exam Rules & Acknowledgment Screenshots */}
              <div className="lg:col-span-7 space-y-4">
                <div className="bg-surface-container rounded-2xl p-3 sm:p-4 shadow-xl border border-outline-variant/40">
                  <Image
                    alt="Proctora pre-exam integrity protocol showing 3-warning strike limit and monitored actions"
                    className="w-full h-auto rounded-xl border border-outline-variant/30 shadow-sm"
                    width={1440}
                    height={840}
                    unoptimized
                    src="/prototypes/stitch_proctored_quiz_platform_landing_page/image.png_3/screen.png"
                  />
                </div>
                <div className="bg-surface-container rounded-2xl p-3 sm:p-4 shadow-xl border border-outline-variant/40">
                  <Image
                    alt="Proctora acknowledgment required gate with fullscreen mode confirmation"
                    className="w-full h-auto rounded-xl border border-outline-variant/30 shadow-sm"
                    width={1440}
                    height={680}
                    unoptimized
                    src="/prototypes/stitch_proctored_quiz_platform_landing_page/image.png_2/screen.png"
                  />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ============================================================ */}
        {/* 3-STEP FLOW: "How Simple It Is"                              */}
        {/* ============================================================ */}
        <section className="w-full bg-surface-container-high py-24">
          <div className="max-w-[1280px] mx-auto px-6 lg:px-12">
            <div className="text-center max-w-2xl mx-auto mb-16">
              <h2 className="font-headline-xl text-headline-xl-mobile md:text-headline-xl text-on-surface tracking-tight mb-4">
                How simple it is to get started.
              </h2>
              <p className="font-body-lg text-body-lg text-on-surface-variant">
                Designed for busy educators. Build, protect, and publish
                high-stakes or daily knowledge checks in three straightforward
                steps.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              {/* Step 1 */}
              <div className="bg-surface rounded-2xl p-8 shadow-md relative flex flex-col justify-between">
                <div className="space-y-4">
                  <div className="w-12 h-12 rounded-full bg-primary-container text-on-background font-headline-md text-headline-md flex items-center justify-center font-bold">
                    1
                  </div>
                  <h3 className="font-headline-sm text-headline-sm text-on-surface">
                    Build Your MCQ or Coding Exam
                  </h3>
                  <p className="font-body-md text-body-md text-on-surface-variant">
                    Add multiple-choice questions or multi-language coding
                    problems with custom test cases, sample inputs, and point
                    values.
                  </p>
                </div>
                <div className="mt-8 pt-4 border-t border-surface-container-low flex items-center gap-2 text-xs font-label-sm text-secondary">
                  <span className="material-symbols-outlined text-sm">
                    edit_note
                  </span>
                  <span>Full educator control &amp; customization</span>
                </div>
              </div>

              {/* Step 2 */}
              <div className="bg-surface rounded-2xl p-8 shadow-md relative flex flex-col justify-between">
                <div className="space-y-4">
                  <div className="w-12 h-12 rounded-full bg-secondary text-on-secondary font-headline-md text-headline-md flex items-center justify-center font-bold">
                    2
                  </div>
                  <h3 className="font-headline-sm text-headline-sm text-on-surface">
                    Configure Rules &amp; Timers
                  </h3>
                  <p className="font-body-md text-body-md text-on-surface-variant">
                    Set overall and per-question timers, enable fullscreen lock,
                    and define your 3-warning strike policy with simple
                    switches.
                  </p>
                </div>
                <div className="mt-8 pt-4 border-t border-surface-container-low flex items-center gap-2 text-xs font-label-sm text-secondary">
                  <span className="material-symbols-outlined text-sm">
                    toggle_on
                  </span>
                  <span>Zero software install for students</span>
                </div>
              </div>

              {/* Step 3 */}
              <div className="bg-surface rounded-2xl p-8 shadow-md relative flex flex-col justify-between">
                <div className="space-y-4">
                  <div className="w-12 h-12 rounded-full bg-tertiary text-on-tertiary font-headline-md text-headline-md flex items-center justify-center font-bold">
                    3
                  </div>
                  <h3 className="font-headline-sm text-headline-sm text-on-surface">
                    Share Link &amp; Monitor Live
                  </h3>
                  <p className="font-body-md text-body-md text-on-surface-variant">
                    Distribute one classroom link. Observe student progress in
                    real-time, review integrity logs, and export grades
                    instantly.
                  </p>
                </div>
                <div className="mt-8 pt-4 border-t border-surface-container-low flex items-center gap-2 text-xs font-label-sm text-tertiary">
                  <span className="material-symbols-outlined text-sm">
                    analytics
                  </span>
                  <span>Comprehensive integrity report card</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ============================================================ */}
        {/* FINAL CTA: Big, Warm, Mailchimp-Spirited Yellow Callout      */}
        {/* ============================================================ */}
        <section className="w-full bg-primary-container text-on-surface py-20 lg:py-28 relative overflow-hidden">
          <div className="max-w-[1280px] mx-auto px-6 lg:px-12 text-center relative z-10 flex flex-col items-center">
            <div className="inline-block px-4 py-1 rounded-full bg-surface text-secondary font-label-sm text-label-sm mb-6 shadow-sm">
              Free For Up To 100 Student Submissions Monthly
            </div>
            <h2 className="font-headline-2xl text-headline-2xl-mobile md:text-headline-2xl tracking-tight max-w-3xl mb-6">
              Ready to make exams smart, fair, and fun again?
            </h2>
            <p className="font-body-xl text-body-lg md:text-body-xl text-on-surface-variant max-w-xl mb-10">
              Join educators running fair, proctored MCQ and coding exams with
              Proctora today.
            </p>
            <div className="flex flex-col sm:flex-row items-center gap-4 mb-8">
              <Link
                className="px-10 py-4 rounded-full bg-secondary text-on-secondary font-label-lg text-label-lg shadow-xl hover:opacity-95 transition-all"
                href={isLoggedIn ? "/dashboard" : "/auth"}
              >
                {isLoggedIn
                  ? "Go to Dashboard"
                  : "Launch Your First Exam Now — Free"}
              </Link>
              <Link
                className="px-8 py-4 rounded-full bg-surface text-on-surface font-label-lg text-label-lg shadow-md hover:bg-surface-container-lowest transition-all"
                href={isLoggedIn ? "/quizzes" : "/auth?tab=signup"}
              >
                {isLoggedIn ? "Browse Public Quizzes" : "Book an Institutional Demo"}
              </Link>
            </div>
            <p className="font-body-sm text-body-sm text-on-surface-variant italic">
              *No credit card required. Works directly in Chrome, Safari, and
              Edge.
            </p>
          </div>
        </section>
      </div>
    </main>
  );
}
