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
        {/*  ============================================================  */}
        {/*  HERO SECTION: Vibrant Mailchimp Yellow with Overlapping Doodle  */}
        {/*  ============================================================  */}
        <section className="relative w-full bg-primary-container text-on-surface overflow-hidden pt-12 pb-24 md:pt-16 md:pb-32">
          {/*  Ambient subtle editorial texture / geometric ink accents  */}
          <div className="absolute inset-0 pointer-events-none opacity-20">
            <div className="absolute top-12 left-8 w-24 h-24 rounded-full border-4 border-on-surface"></div>
            <div className="absolute top-1/3 right-12 w-16 h-16 rotate-12 border-4 border-on-surface"></div>
            <div className="absolute bottom-6 left-1/4 w-32 h-6 bg-on-surface -rotate-3"></div>
          </div>
          <div className="max-w-[1280px] mx-auto px-6 lg:px-12 relative z-10 flex flex-col items-center text-center">
             {/* Eyebrow Pill*/}
            {/* <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-surface text-secondary font-label-md text-label-md mb-8 shadow-md">
              <span className="inline-block w-2.5 h-2.5 rounded-full bg-tertiary animate-pulse"></span>
              <span>The New Standard in Academic AI &amp; Proctoring</span>
            </div> */}
            {/*  High-impact Serif Headline (Editorial broadside scale)  */}
            <h1 className="font-headline-2xl text-headline-2xl max-w-4xl tracking-tight text-on-surface mb-6">
              Crafting fair exams with{" "}
              <span className="underline decoration-secondary decoration-4 underline-offset-4">
                AI superpower.
              </span>
            </h1>
            {/*  Subhead  */}
            <p className="font-body-xl text-body-xl text-on-surface-variant max-w-2xl mb-10">
              Empower teachers to generate rich, curriculum-aligned quizzes in
              10 seconds flat, while giving students a tamper-proof, dignified
              testing ground.
            </p>
            {/*  Action Cluster  */}
            <div className="flex flex-col sm:flex-row items-center gap-4 mb-16">
              <Link
                className="px-8 py-4 rounded-full bg-secondary text-on-secondary font-label-lg text-label-lg shadow-xl hover:opacity-95 transition-all flex items-center gap-2 group"
                href={isLoggedIn ? "/dashboard" : "/auth"}
              >
                <span>{isLoggedIn ? "Go to Dashboard" : "Create a Quiz with AI"}</span>
                <span className="material-symbols-outlined transition-transform group-hover:translate-x-1">
                  bolt
                </span>
              </Link>
              <Link
                className="px-8 py-4 rounded-full bg-surface text-on-surface font-label-lg text-label-lg shadow-md hover:bg-surface-container-lowest transition-all flex items-center gap-2"
                href="#proctoring-shield"
              >
                <span>See How Proctoring Works</span>
                <span className="material-symbols-outlined">
                  format_image_left
                </span>
              </Link>
            </div>
            {/*  Trust Bar  */}
          </div>
          {/*  Mailchimp-style Doodle Overlap anchoring into next section  */}
          <div className="relative max-w-4xl mx-auto mt-10 -mb-28 px-4 z-20 flex justify-center">
            <div className="relative bg-surface rounded-2xl p-4 shadow-xl max-w-2xl w-full">
              <Image
                alt="Whimsical ink illustration of an exam scholar doodle"
                className="w-full h-auto object-contain rounded-xl"
                width={800}
                height={500}
                src="https://lh3.googleusercontent.com/aida-public/AB6AXuCOWxvkBHetNbT5Snm3CtbcUtYspipzIPnDOQHeb8ginALJ2vN9dlxhG1XnLhAAQhBJw6eZbQryjE_ygew_GcBQy2yiVQlGu5u-EugxMTZDfDATsbWhoEUlglaiFCMpjNjIPQXwNblEV06CDI50WKLxbUGusGbHX0sYVprohrqX1KaeVmmh91H67x3ngSmGic3qx9vFUlJBzIDslYF82c_BTxFLkId-uwsz37JGOM3Awg2zas_F8UF4bw"
              />
              <div className="absolute -bottom-4 right-8 bg-tertiary text-on-tertiary px-4 py-1.5 rounded-full font-label-sm text-label-sm shadow-md rotate-2">
                AI Proctor Active • Friendly • Vigilant
              </div>
            </div>
          </div>
        </section>
        {/*  ============================================================  */}
        {/*  FEATURE 1: AI Quiz Creator - "From Prompt to Quiz in 10s"    */}
        {/*  ============================================================  */}
        <section
          className="w-full bg-surface pt-36 pb-24 border-b border-surface-container-high"
          id="generate-quiz"
        >
          <div className="max-w-[1280px] mx-auto px-6 lg:px-12">
            <div className="flex flex-col lg:flex-row items-center justify-between gap-16">
              {/*  Left: Editorial Storytelling  */}
              <div className="lg:w-1/2 space-y-6">
                <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-secondary-fixed text-on-secondary-fixed font-label-sm text-label-sm">
                  <span className="material-symbols-outlined text-sm">
                    auto_awesome
                  </span>
                  <span>Feature 01 • Instant Quiz Generation</span>
                </div>
                <h2 className="font-headline-xl text-headline-xl text-on-surface tracking-tight">
                  From raw prompt to multi-format quiz in 10 seconds flat.
                </h2>
                <p className="font-body-lg text-body-lg text-on-surface-variant">
                  Say goodbye to late-night question writing. Simply state your
                  subject, grade level, and learning goals. Proctora&apos;s
                  pedagogical AI crafts balanced, bias-tested questions with
                  automated rubric criteria, distractors, and answer keys.
                </p>
                <div className="grid grid-cols-2 gap-4 pt-2">
                  <div className="p-4 rounded-xl bg-surface-container-low shadow-sm">
                    <span className="material-symbols-outlined text-secondary mb-2">
                      instant_mix
                    </span>
                    <h4 className="font-headline-sm text-headline-sm text-on-surface text-lg mb-1">
                      Blooms Taxonomy
                    </h4>
                    <p className="font-body-sm text-body-sm text-on-surface-variant">
                      Target recall, analytical thinking, or applied case
                      studies.
                    </p>
                  </div>
                  <div className="p-4 rounded-xl bg-surface-container-low shadow-sm">
                    <span className="material-symbols-outlined text-secondary mb-2">
                      upload_file
                    </span>
                    <h4 className="font-headline-sm text-headline-sm text-on-surface text-lg mb-1">
                      Syllabus Ingest
                    </h4>
                    <p className="font-body-sm text-body-sm text-on-surface-variant">
                      Drop lecture slides, PDFs, or textbook notes to anchor
                      questions.
                    </p>
                  </div>
                </div>
              </div>
              {/*  Right: Interactive-feel Mock Prompt Engine  */}
              <div className="lg:w-1/2 w-full">
                <div className="bg-surface-container rounded-2xl p-6 sm:p-8 shadow-xl relative overflow-hidden">
                  {/*  Terminal Header  */}
                  <div className="flex items-center justify-between pb-4 mb-4 border-b border-surface-container-highest">
                    <div className="flex items-center gap-2">
                      <span className="w-3.5 h-3.5 rounded-full bg-error inline-block"></span>
                      <span className="w-3.5 h-3.5 rounded-full bg-primary-container inline-block"></span>
                      <span className="w-3.5 h-3.5 rounded-full bg-secondary inline-block"></span>
                      <span className="ml-2 font-label-sm text-label-sm text-on-surface-variant font-mono">
                        proctora-ai // quiz-forge-v3
                      </span>
                    </div>
                    <span className="px-2.5 py-0.5 rounded bg-primary-container text-on-background font-label-sm text-label-sm font-bold">
                      1-Click Magic
                    </span>
                  </div>
                  {/*  Prompt Box Input Mock  */}
                  <div className="bg-surface p-4 rounded-xl shadow-inner mb-6 space-y-3">
                    <div className="text-xs font-label-sm uppercase tracking-wider text-on-surface-variant font-bold">
                      Educator Prompt Input
                    </div>
                    <div className="font-body-md text-body-md text-on-surface font-mono bg-surface-container-lowest p-3 rounded-lg">
                      “Create 10 rigorous high-school Biology questions on
                      Photosynthesis &amp; Cellular Respiration. Include diagram
                      prompts and critical-thinking distractors.”
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="flex gap-2">
                        <span className="px-2.5 py-1 rounded-full bg-surface-container text-xs font-label-sm">
                          High School (Grade 11)
                        </span>
                        <span className="px-2.5 py-1 rounded-full bg-surface-container text-xs font-label-sm">
                          10 Questions
                        </span>
                      </div>
                      <button
                        className="px-4 py-1.5 bg-secondary text-on-secondary rounded-full font-label-sm text-label-sm flex items-center gap-1 shadow-sm"
                        type="button"
                      >
                        <span className="material-symbols-outlined text-sm">
                          spark
                        </span>
                        <span>Regenerate</span>
                      </button>
                    </div>
                  </div>
                  {/*  Live Generated Question Cards Stack  */}
                  <div className="space-y-3">
                    <div className="p-4 rounded-xl bg-surface shadow-md">
                      <div className="flex items-center justify-between mb-2">
                        <span className="font-label-sm text-label-sm bg-primary-container text-on-background px-2 py-0.5 rounded font-bold">
                          Question 01 • Multiple Choice
                        </span>
                        <span className="text-xs text-on-surface-variant font-mono">
                          Points: 2.0
                        </span>
                      </div>
                      <p className="font-body-md text-body-md font-semibold text-on-surface mb-3">
                        During the light-dependent reactions, what is the
                        immediate electron donor that replenishes chlorophyll a
                        in Photosystem II?
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-label-sm">
                        <div className="p-2.5 rounded-lg bg-surface-container text-on-surface">
                          A) Carbon Dioxide (CO₂)
                        </div>
                        <div className="p-2.5 rounded-lg bg-secondary text-on-secondary font-bold flex items-center justify-between">
                          <span>B) Water (H₂O) Photolysis</span>
                          <span className="material-symbols-outlined text-sm">
                            check_circle
                          </span>
                        </div>
                        <div className="p-2.5 rounded-lg bg-surface-container text-on-surface">
                          C) NADPH reductase
                        </div>
                        <div className="p-2.5 rounded-lg bg-surface-container text-on-surface">
                          D) ATP synthase rotor
                        </div>
                      </div>
                    </div>
                    {/*  Question 02 Collapsed preview  */}
                    <div className="p-3 rounded-xl bg-surface-container-high/60 flex items-center justify-between opacity-80 text-sm">
                      <div className="flex items-center gap-2">
                        <span className="material-symbols-outlined text-secondary text-base">
                          quiz
                        </span>
                        <span className="font-medium text-on-surface">
                          Question 02: Calvin Cycle Energy Consumption
                        </span>
                      </div>
                      <span className="font-label-sm text-xs bg-surface px-2 py-1 rounded">
                        Draft Ready
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/*  ============================================================  */}
        {/*  FEATURE 3: NO COPY-PASTE LOCKDOWN + DYNAMIC PACING (Split)    */}
        {/*  ============================================================  */}
        <section className="w-full bg-surface py-24">
          <div className="max-w-[1280px] mx-auto px-6 lg:px-12 space-y-24">
            {/*  Sub-block A: Copy-Paste Lockdown  */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
              {/*  Visual Lock Display  */}
              <div className="lg:col-span-6 order-2 lg:order-1">
                <div className="bg-surface-container-highest rounded-2xl p-6 sm:p-8 shadow-xl relative">
                  <div className="bg-surface rounded-xl p-6 shadow-md relative overflow-hidden">
                    <div className="flex items-center justify-between pb-3 mb-4 border-b border-surface-container">
                      <span className="font-label-sm text-label-sm font-semibold text-on-surface">
                        Live Exam Terminal #8841
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-tertiary text-on-tertiary font-label-sm text-xs">
                        Security Protocol 4.2
                      </span>
                    </div>
                    {/*  Question Text with attempted selection blur  */}
                    <p className="font-body-md text-body-md text-on-surface select-none mb-6">
                      Calculate the net molar enthalpy change of combustion when
                      4.5g of standard sucrose undergoes complete decomposition
                      in oxygen.
                    </p>
                    {/*  Attempted Action Notification Callout  */}
                    <div className="bg-error-container text-on-error-container p-4 rounded-xl shadow-md space-y-2">
                      <div className="flex items-center gap-2 font-label-md text-label-md text-error">
                        <span className="material-symbols-outlined">
                          content_paste_off
                        </span>
                        <span>Clipboard Action Intercepted</span>
                      </div>
                      <p className="font-body-sm text-body-sm text-on-surface-variant">
                        Key chord{" "}
                        <code className="bg-surface px-1.5 py-0.5 rounded font-mono text-xs">
                          Cmd + C / Ctrl + V
                        </code>{" "}
                        is locked by Proctora Shield. Text selection and
                        right-click inspectors are disabled for this session.
                      </p>
                    </div>
                    {/*  Extra badges  */}
                    <div className="flex flex-wrap gap-2 mt-4 pt-3 border-t border-surface-container-low text-xs">
                      <span className="bg-surface-container px-2.5 py-1 rounded-full text-on-surface-variant">
                        Right-Click Disabled
                      </span>
                      <span className="bg-surface-container px-2.5 py-1 rounded-full text-on-surface-variant">
                        Split Screen Restricted
                      </span>
                      <span className="bg-surface-container px-2.5 py-1 rounded-full text-on-surface-variant">
                        Print-Screen Blocked
                      </span>
                    </div>
                  </div>
                </div>
              </div>
              {/*  Copy Explanation  */}
              <div className="lg:col-span-6 order-1 lg:order-2 space-y-6">
                <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-primary-container text-on-background font-label-sm text-label-sm font-bold">
                  <span className="material-symbols-outlined text-sm">
                    shield
                  </span>
                  <span>Feature 02 • Total Lockdown</span>
                </div>
                <h2 className="font-headline-xl text-headline-xl text-on-surface tracking-tight">
                  Ironclad Zero-Copy, Zero-Leak Protection.
                </h2>
                <p className="font-body-lg text-body-lg text-on-surface-variant">
                  Prevent exam questions from leaking to forum sites or discord
                  bots. Students cannot highlight text, execute shortcut copies,
                  trigger screenshot hotkeys, or drag snippets into external LLM
                  prompts.
                </p>
                <ul className="space-y-3 pt-2">
                  <li className="flex items-center gap-3 font-body-md text-body-md text-on-surface">
                    <span className="material-symbols-outlined text-secondary">
                      check_circle
                    </span>
                    <span>
                      Watermarked hidden rendering blocks OCR screen grabbers.
                    </span>
                  </li>
                  <li className="flex items-center gap-3 font-body-md text-body-md text-on-surface">
                    <span className="material-symbols-outlined text-secondary">
                      check_circle
                    </span>
                    <span>
                      Browser devtools and extensions are locked at runtime.
                    </span>
                  </li>
                  <li className="flex items-center gap-3 font-body-md text-body-md text-on-surface">
                    <span className="material-symbols-outlined text-secondary">
                      check_circle
                    </span>
                    <span>
                      No custom operating system or invasive kernel drivers
                      needed.
                    </span>
                  </li>
                </ul>
              </div>
            </div>
            {/*  Sub-block B: Timed Questions & Dynamic Pacing  */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
              {/*  Text details  */}
              <div className="lg:col-span-6 space-y-6">
                <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-secondary-fixed text-on-secondary-fixed font-label-sm text-label-sm">
                  <span className="material-symbols-outlined text-sm">
                    timer
                  </span>
                  <span>Feature 03 • Dynamic Time Controls</span>
                </div>
                <h2 className="font-headline-xl text-headline-xl text-on-surface tracking-tight">
                  Per-question countdowns beat search-engine latency.
                </h2>
                <p className="font-body-lg text-body-lg text-on-surface-variant">
                  Even with another phone in hand, students cannot quickly
                  google answers when questions are strictly paced with bespoke
                  micro-timers. Randomized question orders ensure no two
                  adjacent desks share identical rhythms.
                </p>
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-sm font-label-md">
                    <span className="text-on-surface">Section Pace Budget</span>
                    <span className="text-secondary font-mono">
                      18 / 20 Completed
                    </span>
                  </div>
                  <div className="w-full h-3 bg-surface-container rounded-full overflow-hidden">
                    <div
                      className="h-full bg-secondary rounded-full"
                      style={{ width: "82%" }}
                    ></div>
                  </div>
                </div>
              </div>
              {/*  Visual Timer Card  */}
              <div className="lg:col-span-6">
                <div className="bg-surface-container rounded-2xl p-8 shadow-xl flex flex-col items-center text-center">
                  {/*  Circular Countdown SVG  */}
                  <div className="relative w-48 h-48 mb-6 flex items-center justify-center">
                    <svg
                      className="w-full h-full transform -rotate-90"
                      viewBox="0 0 100 100"
                    >
                      <circle
                        className="text-surface-container-high"
                        cx="50"
                        cy="50"
                        fill="none"
                        r="42"
                        stroke="currentColor"
                        strokeWidth="8"
                      ></circle>
                      <circle
                        className="text-tertiary"
                        cx="50"
                        cy="50"
                        fill="none"
                        r="42"
                        stroke="currentColor"
                        strokeDasharray="264"
                        strokeDashoffset="65"
                        strokeLinecap="round"
                        strokeWidth="8"
                      ></circle>
                    </svg>
                    <div className="absolute flex flex-col items-center">
                      <span className="font-headline-lg text-headline-lg font-bold text-on-surface tracking-tighter">
                        00:42
                      </span>
                      <span className="font-label-sm text-label-sm uppercase text-tertiary font-bold">
                        Remaining
                      </span>
                    </div>
                  </div>
                  <h4 className="font-headline-sm text-headline-sm text-on-surface mb-2">
                    Question 04 of 15
                  </h4>
                  <p className="font-body-sm text-body-sm text-on-surface-variant max-w-sm mb-6">
                    When the clock strikes zero, answers are automatically
                    locked and recorded to prevent retro-editing.
                  </p>
                  <div className="flex items-center gap-3">
                    <span className="px-3 py-1 bg-surface rounded-full text-xs font-label-sm text-on-surface shadow-sm">
                      Randomized Order: Enabled
                    </span>
                    <span className="px-3 py-1 bg-surface rounded-full text-xs font-label-sm text-on-surface shadow-sm">
                      Auto-Submit: Strict
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
        {/*  ============================================================  */}
        {/*  3-STEP FLOW: "How Simple It Is"                               */}
        {/*  ============================================================  */}
        <section className="w-full bg-surface-container-high py-24">
          <div className="max-w-[1280px] mx-auto px-6 lg:px-12">
            <div className="text-center max-w-2xl mx-auto mb-16">
              <h2 className="font-headline-xl text-headline-xl text-on-surface tracking-tight mb-4">
                How simple it is to get started.
              </h2>
              <p className="font-body-lg text-body-lg text-on-surface-variant">
                Designed for busy educators. Build, protect, and publish
                high-stakes or daily knowledge checks in three straightforward
                steps.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              {/*  Step 1  */}
              <div className="bg-surface rounded-2xl p-8 shadow-md relative flex flex-col justify-between">
                <div className="space-y-4">
                  <div className="w-12 h-12 rounded-full bg-primary-container text-on-background font-headline-md text-headline-md flex items-center justify-center font-bold">
                    1
                  </div>
                  <h3 className="font-headline-sm text-headline-sm text-on-surface">
                    Type Topic or Upload Syllabus
                  </h3>
                  <p className="font-body-md text-body-md text-on-surface-variant">
                    Let the AI read your lecture notes or paste a simple
                    1-sentence prompt. In seconds, a verified assessment with
                    grading rubrics appears.
                  </p>
                </div>
                <div className="mt-8 pt-4 border-t border-surface-container-low flex items-center gap-2 text-xs font-label-sm text-secondary">
                  <span className="material-symbols-outlined text-sm">
                    edit_note
                  </span>
                  <span>Full human editing &amp; customization</span>
                </div>
              </div>
              {/*  Step 2  */}
              <div className="bg-surface rounded-2xl p-8 shadow-md relative flex flex-col justify-between">
                <div className="space-y-4">
                  <div className="w-12 h-12 rounded-full bg-secondary text-on-secondary font-headline-md text-headline-md flex items-center justify-center font-bold">
                    2
                  </div>
                  <h3 className="font-headline-sm text-headline-sm text-on-surface">
                    Toggle Shields &amp; Timers
                  </h3>
                  <p className="font-body-md text-body-md text-on-surface-variant">
                    Turn on copy-paste lockdown, choose strict per-question
                    countdowns, and set webcam proctoring intensity with simple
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
              {/*  Step 3  */}
              <div className="bg-surface rounded-2xl p-8 shadow-md relative flex flex-col justify-between">
                <div className="space-y-4">
                  <div className="w-12 h-12 rounded-full bg-tertiary text-on-tertiary font-headline-md text-headline-md flex items-center justify-center font-bold">
                    3
                  </div>
                  <h3 className="font-headline-sm text-headline-sm text-on-surface">
                    Let AI Create Your Exam
                  </h3>
                  <p className="font-body-md text-body-md text-on-surface-variant">
                    Simply provide your questions and correct options, and our
                    AI will instantly generate the complete exam for you. The
                    assistant will even configure advanced settings like
                    copy-paste prevention and timed questions.
                  </p>
                </div>
                <div className="mt-8 pt-4 border-t border-surface-container-low flex items-center gap-2 text-xs font-label-sm text-tertiary">
                  <span className="material-symbols-outlined text-sm">
                    auto_awesome
                  </span>
                  <span>Automated AI exam builder</span>
                </div>
              </div>
            </div>
          </div>
        </section>
        {/*  ============================================================  */}
        {/*  FINAL CTA: Big, Warm, Mailchimp-Spirited Yellow Callout       */}
        {/*  ============================================================  */}
        <section className="w-full bg-primary-container text-on-surface py-20 lg:py-28 relative overflow-hidden">
          <div className="max-w-[1280px] mx-auto px-6 lg:px-12 text-center relative z-10 flex flex-col items-center">
            <div className="inline-block px-4 py-1 rounded-full bg-surface text-secondary font-label-sm text-label-sm mb-6 shadow-sm">
              Free For Up To 100 Student Submissions Monthly
            </div>
            <h2 className="font-headline-2xl text-headline-2xl tracking-tight max-w-3xl mb-6">
              Ready to make exams smart, fair, and fun again?
            </h2>
            <p className="font-body-xl text-body-xl text-on-surface-variant max-w-xl mb-10">
              Join over 12,000 educators building cheat-proof* quizzes with
              Proctora today.
            </p>
            <div className="flex flex-col sm:flex-row items-center gap-4 mb-8">
              <Link
                className="px-10 py-4 rounded-full bg-secondary text-on-secondary font-label-lg text-label-lg shadow-xl hover:opacity-95 transition-all"
                href={isLoggedIn ? "/dashboard" : "/auth"}
              >
                {isLoggedIn ? "Go to Dashboard" : "Launch Your First Quiz Now — Free"}
              </Link>
              <Link
                className="px-8 py-4 rounded-full bg-surface text-on-surface font-label-lg text-label-lg shadow-md hover:bg-surface-container-lowest transition-all"
                href="/"
              >
                Book an Institutional Demo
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
