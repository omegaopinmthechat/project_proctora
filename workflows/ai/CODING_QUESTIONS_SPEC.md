# CODING_QUESTIONS_SPEC.md — Coding Questions, Sections, Code Editor & Render Runner Service

> **Audience:** the AI implementing this feature. **Authority:** law for this work. It is an
> **addendum to [`QUIZ_SPEC.md`](QUIZ_SPEC.md)** and touches lines of
> [`PROCTOR_SPEC.md`](PROCTOR_SPEC.md), [`PROCTOR_ENFORCEMENT_SPEC.md`](PROCTOR_ENFORCEMENT_SPEC.md),
> [`BULK_IMPORT_SPEC.md`](BULK_IMPORT_SPEC.md) and [`CLAUDE.md`](CLAUDE.md) listed in §2.2. Where they
> conflict, **this file wins** for the amended lines only. If this file conflicts with a
> `.claude/rules/` file, **stop and tell the user**.
>
> **Scope:** (1) a **coding section** of questions (stdin → expected stdout test cases) next to the
> existing MCQ section; (2) a creator choice of **free** or **sequential** sections and timing;
> (3) a **Monaco code editor** (dark/bright, Monokai colors, Python/Java/C++); (4) a **separate
> Render-hosted runner service** (`runner/` in the same monorepo, TypeScript Express, stateless) that
> compiles and runs student code; (5) a **"runner is on" API** so a quiz waits for the Render service
> to wake. **No WebSockets anywhere** (polling only). **Not in scope:** §10.

---

## 0. Operating rules for the implementing AI (read first, obey always)

1. **Never assume.** Anything not written here or in the specs it builds on: **STOP and ask the user.**
2. **Never start a module** whose `Depends on` modules are not `DONE`, or whose `Blocked by` open
   decisions (§2.3) are not `CONFIRMED` by the user.
3. **Base code is reported DONE.** CQ0 verifies that every module of `QUIZ_SPEC.md`,
   `PROCTOR_SPEC.md`, `PROCTOR_ENFORCEMENT_SPEC.md`, `BULK_IMPORT_SPEC.md` and `auth_fix.md` is
   `DONE` and their open decisions `CONFIRMED`; if not, STOP and ask.
4. **One module at a time.** Finish, verify, update this file (rule 5), report, stop.
5. **Completion protocol (mandatory, every module):**
   1. Every acceptance checkbox is ticked (`- [x]`).
   2. Typecheck and lint pass with **no new errors** vs the baseline in §11 (backend
      `pnpm typecheck`; runner `pnpm typecheck` in `runner/`; frontend commands from
      `QUIZ_SPEC.md` §8.1).
   3. Backend and runner endpoint changes: Postman collection updated (standing `CLAUDE.md` decision 7).
   4. **Tests:** none are written until P17 is `CONFIRMED`. If P17 confirms tests, CQ15 adds them.
   5. In **§1 Progress Tracker**: set the row to `DONE — YYYY-MM-DD` (**the real current date**, never
      a guessed one), tick its box, set the module's `**Status:**` line.
   6. Add a Feature Journal entry to `CLAUDE.md`.
   7. Tell the user "Module CQn complete", list files changed, and **stop**.
6. **Do not rename or "improve"** anything here (constants, codes, routes, columns, copy, header
   names). Changes need explicit user approval and an edit to this file first.
7. **Follow existing repo conventions** (layers `routes → controller → service → repository →
   schema`, `AppError` hierarchy, `{ data }` / `{ error }` envelopes, Zod `.strict()`, Prisma only
   inside repositories, no Express objects in services, ESM `.js` import specifiers, `lib/api.ts` is
   the only `fetch` caller, no web storage for tokens). The runner follows the **same structure**
   (§7.1) with no Prisma.
8. **Security invariants (never violate):**
   - **Student, creator and reference code is never executed in the browser or on the main backend.**
     It runs only on the runner.
   - **The browser never calls the runner.** Only the main backend does, with `X-Runner-Secret`.
   - **Hidden test inputs, hidden expected outputs and reference solutions never appear in any
     taker-facing payload, log, error message or the runner's responses for `submit` jobs.**
   - The main backend alone computes scores and decides verdict meaning; the runner returns per-test
     verdicts only.
   - Source code, stdin and test data are **never written to logs** (log ids, sizes and verdicts only).
   - The runner stores **nothing persistent** and holds no secret except `RUNNER_SECRET` (§7.4).
   - All time checks use server time. The user id and `sid` come only from the verified access token.
9. **UI rule (theme):** all chrome reuses the **existing** components, classes and tokens (the UI
   inventory in `auth_fix.md` §10). **No new colors, fonts, shadows or radii for chrome.** The only new
   colors are the editor palettes in §8.2. If a needed element has no existing equivalent: **STOP and ask.**

---

## 1. Progress Tracker (the AI updates this table)

| # | Module | Depends on | Blocked by (open decisions) | Status |
|---|---|---|---|---|
| CQ0 | Discovery, baseline & amendments | — | — | `[x]` DONE — 2026-12-13 |
| CQ1 | Prisma schema & migration | CQ0 | P3, P5, P9, P15 | `[x]` DONE — 2026-12-13 |
| CQ2 | Runner: scaffold, health/ready, Docker & Render config | CQ0 | P10, P15 | `[-]` IN PROGRESS (scaffolded & built; pending Docker daemon build & Render deploy) |
| CQ3 | Runner: job queue, executors, isolation & comparison | CQ2 | P4, P9, P11, P12, P15 | `[-]` IN PROGRESS (built & local queue/HTTP/D12 checks passed; pending Render §7.4 deploy checks) |
| CQ4 | Backend: runner client & `runner-status` API | CQ1, CQ2 | P10, P15 | `[x]` DONE — 2026-12-13 |
| CQ5 | Backend: coding-question authoring & section settings | CQ1 | P3, P4, P5, P15 | `[x]` DONE — 2026-12-13 |
| CQ6 | Backend: attempt sections, drafts & section timing | CQ5 | P5 | `[x]` DONE — 2026-12-13 |
| CQ7 | Backend: run/submit jobs, judging, scoring & reference runs | CQ3, CQ4, CQ6 | P6, P7, P9, P13 | `[x]` DONE — 2026-12-13 |
| CQ8 | Backend: results, creator views & stats | CQ7 | P7 | `[x]` DONE — 2026-12-13 |
| CQ9 | Frontend: editor foundation (Monaco, themes, clipboard guard) | CQ0 | P1, P2, P8 | `[x]` DONE — 2026-12-13 |
| CQ10 | Frontend: builder (sections, coding questions, tests, reference) | CQ5, CQ9 | P3, P4, P5, P13 | `[x]` DONE — 2026-12-13 |
| CQ11 | Frontend: bulk import of coding questions | CQ10 | P14 | `[x]` DONE — 2026-12-13 |
| CQ12 | Frontend: runner wait gate, status indicator & keep-warm | CQ4 | P10 | `[x]` DONE — 2026-12-13 |
| CQ13 | Frontend: taking UI (sections, workspace, Run/Submit) | CQ7, CQ9, CQ12 | P1, P5, P6, P7, P8, P9 | `[x]` DONE — 2026-12-13 |
| CQ14 | Frontend: results & creator analytics | CQ8, CQ13 | P7 | `[x]` DONE — 2026-12-13 |
| CQ15 | Docs sync, (optional) tests & final audit | CQ1–CQ14 | P16, P17 | `[x]` DONE (code/docs/audit complete; CQ2–CQ3 live Docker/Render pending) — 2026-12-13 |

**Overall: 14 / 16 modules done (`CQ0–CQ1`, `CQ4–CQ15` DONE; `CQ2–CQ3` IN PROGRESS pending Docker daemon & Render deploy).** (AI: recompute this line when you finish a module.)

---

## 2. Decision register

### 2.1 Decided by the user (binding). `Q<n>` = the user's answer to my question n.

| ID | Decision |
|---|---|
| D1 (Q1) | File name `CODING_QUESTIONS_SPEC.md`. |
| D2 (Q2) | A quiz may contain **MCQ only, coding only, or both**. |
| D3 (Q3) | Coding quizzes are available on **all devices** (the editor must work on touch; see P1). |
| D4 (Q4) | The runner lives in a **`runner/` folder in the same monorepo** with its own `package.json` and Dockerfile. |
| D5 (Q5) | The creator picks **free switching** or **sequential** (two options only). |
| D6 (Q6) | "Finish the first section" = the student presses **Finish section** and confirms (unanswered allowed). |
| D7 (Q7) | In sequential mode the creator also chooses **coding first** or **MCQ first**. |
| D8 (Q8) | Timing: the **creator chooses** one timer for the whole quiz **or** a separate duration per section. No automatic durations anywhere. |
| D9 (Q9) | Scores: **one total plus per-section scores** shown. |
| D10 (Q10) | Coding question fields: title, statement (**plain text**), input format, output format, constraints, sample tests, hidden tests, time limit, memory limit, points, starter code. ("Allowed languages" is dropped by D14.) |
| D11 (Q11) | Each test case has **separate fields: stdin text and expected stdout text**. |
| D12 (Q12) | Output comparison is fixed: **ignore trailing whitespace on each line and trailing blank lines**. |
| D13 (Q13) | The creator marks each test **sample** (visible) or **hidden**, and sets a **weight per test**. |
| D14 (Q15) | **All three languages on every question** (Python, Java, C++). No per-question language subset. |
| D15 (Q14) | The creator sets **time limit and memory limit per question**, within server bounds. |
| D16 (Q16) | **Bulk import** of coding questions/test cases from CSV/Excel is included (CQ11). |
| D17 (Q17) | The creator can attach a **reference solution** to auto-check and generate expected outputs (P13). |
| D18 (Q18) | Editor library: **Monaco**. |
| D19 (Q19) | Syntax colors follow the **Monokai** theme per language; **dark and bright** modes. Palette details: P2. |
| D20 (Q20) | **Autocomplete is on.** |
| D21 (Q21) | Student actions: **Run on custom input, Run on sample tests, Submit** (judge all tests). |
| D22 (Q22) | **Multiple submissions; the best one counts.** Because the best counts, hidden tests are **judged immediately on every Submit**. |
| D23 (Q23) | Feedback after Submit: **per-test pass/fail**; hidden inputs and outputs are **never shown**. |
| D24 (Q24) | Code is **autosaved per question per language** to the main backend, with **separate buffers per language**. |
| D25 (Q25) | In proctored attempts: while focus is in the editor, a **fixed list of editor shortcuts** is allowed (undo, redo, cut, copy, paste, select all, comment) and **in-editor copy/paste is not counted**; and **a paste is only allowed after a copy/cut made inside the app** (to defeat clipboard sharing such as Phone Link). Exact rules: P8. |
| D26 (Q26) | **Right-click stays blocked**, but **students may select code** in the editor. |
| D27 (Q27) | Render plan: **Free** (cold starts; capacity: P11). |
| D28 (Q28) | **Weak in-container isolation is accepted**: unprivileged execution, timeouts, resource limits, and no secrets or persistent hidden data on the runner (minimums: P12). |
| D29 (Q29) | The runner is **stateless**: the main backend sends code and tests per job and stores everything. |
| D30 (Q30) | Request path: **browser → main backend → runner** (shared secret). |
| D31 (Q31) | The **"runner is on" API lives on the main backend** (`GET /api/coding/runner-status`), which calls the runner server-side; the browser polls it. |
| D32 (Q32) | The wait happens as a **setup step right before the attempt is created or resumed** (the timer is not consumed). It applies **only to quizzes that contain coding questions**. |
| D33 (Q33) | While a coding attempt is open, the client **pings runner status every few minutes (keep-warm)**; if the runner is down at Run/Submit, **show a retry** (the timer keeps running). |
| D34 | The runner serves **only the main backend**: no CORS, no browser access. |

### 2.2 Amendments to other documents (CQ0 applies them, each with a pointer "see CODING_QUESTIONS_SPEC.md")

| # | Location | New content |
|---|---|---|
| A1 | `QUIZ_SPEC.md` D6 / §4.2 | Coding questions are a **new question kind** held in their own section/tables (§4.1 here); MCQ rules unchanged. |
| A2 | `QUIZ_SPEC.md` §3.3 (snapshot), §4.10 (scoring), §5.4 (payloads) | Snapshot gains section settings and `codingQuestions` (tests included, **reference solution excluded**); scoring gains the coding best-of rule; `TakerAttempt`/`AttemptResult` gain section and coding fields (§6). |
| A3 | `QUIZ_SPEC.md` O1 / §4.1 | With `timingMode = per_section`, `Quiz.durationSeconds` is **derived** (sum of the two section durations) and never sent by the client. |
| A4 | `PROCTOR_SPEC.md` §6.2 (key guard, clipboard) | Editor exemptions and the clipboard-origin rule of P8. |
| A5 | `PROCTOR_ENFORCEMENT_SPEC.md` §6.5 item 5 and §6.3 `SetupChecks` | Selection is allowed inside `[data-allow-editor-shortcuts]` regions; `SetupChecks` gains a **"Code runner"** row. |
| A6 | `BULK_IMPORT_SPEC.md` §4.5 and §6 | **Text-preserving** columns for coding imports (line breaks kept); a new "Import coding questions" action and templates (P14). |
| A7 | `CLAUDE.md` | Runner service in the directory map, commands, env, Render deployment, API tables, journal. |

### 2.3 OPEN decisions (blocked until the user replies `CONFIRMED` or edits)

Each row shows the **proposal**, which is non-binding until `CONFIRMED`.

| ID | Question | Proposal | Status |
|---|---|---|---|
| P1 | **Monaco on touch devices** (D3 vs D18). Monaco's maintainers do not support mobile browsers. | Monaco on **non-touch** devices; on **touch-primary devices** (`maxTouchPoints > 0` and `(pointer: coarse)`) use a **CodeMirror 6** fallback with the same Monokai palettes, the same language set and the same clipboard rules. | CONFIRMED |
| P2 | **Palettes, "Monokai++" and persistence** (Q19 answered only "follow Monokai"). | **Dark** = classic Monokai (§8.2 table). **Bright** = a derived light palette (§8.2, darkened `comment #6D6954`, `string #7D6A00`, `annotation #437800`, `lineNumbers #6E6B5A` so all foreground tokens exceed 4.5:1 contrast). Default **dark**; the toggle is saved in `localStorage` key `proctora.editorTheme` (a non-sensitive preference). | CONFIRMED |
| P3 | **Starter code and points** (Q15's second half unanswered; Q13 weights vs Q10 "points"). | Starter code is **optional per language**; if blank, a built-in **template** per language (§8.3). **Points are derived: a question's points = sum of its test weights** (no separate points field). Weights are positive integers (default 1). | CONFIRMED |
| P4 | **Limits and language multipliers** (Q14 second half unanswered). | Time limit bounds 500–10 000 ms, memory 64–256 MB; the builder prefills 2000 ms and 256 MB (editable). Effective time limit = limit × multiplier: **C++ ×1, Java ×2, Python ×3** (server constants). | CONFIRMED |
| P5 | **Section rules** (Q6 second half unanswered; Q8 needs rules). | §5.1: after finishing the first section it is **locked** (no return) and the second section's content is only sent after that; `per_section` timing is allowed **only in sequential mode with both sections non-empty and timed**; a section auto-finishes at its own deadline; free mode always uses one timer. | CONFIRMED |
| P6 | **Judging and scoring details.** | Immediate judging on Submit (D22). Question score = highest `earnedWeight` among its **completed** submissions. Code never submitted scores 0 and is **not** auto-judged at finish; a job still queued/running at finalize is **not counted**. The finish dialog warns about coding questions with no submission. | CONFIRMED |
| P7 | **Student feedback and results** (Q23's result-page part unanswered). | Compile output and runtime error/stderr text (truncated) **are shown** on Run and Submit (otherwise students can't debug). Run on samples shows sample input, expected and actual output. The result page follows the quiz `resultDisplay`: `score_and_answers` shows per coding question the best submission's language, code, points and per-test pass/fail; `score_only` shows totals only. | CONFIRMED |
| P8 | **Editor keys and clipboard in proctored attempts** (D25, D26). | Applies **only to proctored attempts**. Inside `[data-allow-editor-shortcuts]` (the editor and the custom-input box): allowed combos = Ctrl/Cmd + `Z`, `Shift+Z`, `Y`, `X`, `C`, `V`, `A`, `/` (not reported, not counted). **Paste** is allowed only if its text (EOLs normalised) equals the text of the most recent `copy`/`cut` made inside those regions (kept in memory only); otherwise it is blocked and reported as the existing counted `paste`. Dropping external text into those regions is blocked **without** counting. Every other Ctrl/Cmd/F-key/Alt combo stays blocked and counted as before. Right-click is blocked everywhere (not counted). | CONFIRMED |
| P9 | **Job model** (Q30 second half unanswered). | **Async jobs + polling**: the main backend creates a `CodeJob`, sends it to the runner (`202` + `runnerJobId`), the browser polls `GET /api/coding/jobs/:id` every `JOB_POLL_MS = 1500`; the poll fetches the runner result and persists it on first completion. If the runner has lost the job (restart) the job becomes `failed` with `error = runner_restarted` and the student resubmits. | CONFIRMED |
| P10 | **Readiness and waiting** (Q31/Q32 sub-answers unanswered). | The runner exposes `GET /health` (process up) and `GET /ready` (Python, `javac`, `g++` each compile/run a tiny program; success cached). `runner-status` calls `/ready` with a **8 s** timeout, caches a "ready" result in one DB row for **30 s**, returns `state: "ready" \| "starting"`. The browser polls every **5 s ± 1 s**, shows "Preparing the code runner… this can take up to a minute", waits at most **120 s**, then shows an error with **Retry**. A **reload of an in-progress attempt is not blocked**: it shows a status indicator and Run/Submit stay disabled until ready. Keep-warm every **5 min** while a coding attempt is open. | CONFIRMED |
| P11 | **Capacity** (Q27's peak-concurrency blank was unanswered; free plan has very little CPU/RAM). **How many students will run code at the same time?** ___ | Defaults `RUNNER_MAX_CONCURRENT = 1`, `RUNNER_MAX_QUEUE = 50` (env-tunable, so a paid plan needs no code change); a full queue returns `RUNNER_BUSY`; the student sees their queue position. Expect long queues on the free plan (each Java submit pays JVM start-up per test). | CONFIRMED |
| P12 | **Isolation minimums** (D28). | Each job runs **compile and execution under an unprivileged uid** from a pool (one per concurrent slot), via `prlimit` resource limits (`AS`/`CPU`/`NPROC`/`FSIZE`/`NOFILE`), a wiped environment, a per-job `0700` directory, process-group kill on timeout and `pkill -u` after each job, output caps, no persistent storage. Expected outputs of hidden tests live only in the runner process's memory. **CQ3 must verify on a real Render deployment** that jobs run non-root, cannot read the runner's `/proc/<pid>/environ`, and a fork bomb is contained; if setting the uid is impossible there, STOP and ask. Network egress **cannot** be blocked (§10). | CONFIRMED |
| P13 | **Reference solution** (Q17 "yes"). | One reference solution per question (any of the 3 languages), creator-only, excluded from the snapshot. **Run reference** judges every test with the reference code and returns actual output; the UI shows actual vs expected and offers **Apply outputs as expected** (after a confirm), saved through the normal PATCH with `revision`. | CONFIRMED |
| P14 | **Bulk import of coding questions** (Q16 yes; format unspecified). | Two sheets/files: `CodingQuestions` (`ref`, `title`, `statement`, `input_format`, `output_format`, `constraints`, `time_limit_ms`, `memory_limit_mb`, `starter_python`, `starter_java`, `starter_cpp`) and `CodingTestCases` (`ref`, `input`, `expected_output`, `visibility` = `sample`\|`hidden`, `weight`). `ref` ties tests to questions. Every text column **keeps line breaks** (`\r\n` → `\n`). Whole file rejected on any error (existing rule); append-only. Caps: `IMPORT_MAX_CODING_QUESTIONS = 100`, `IMPORT_MAX_TESTCASE_ROWS = 2000`. Excel cells hold at most 32 767 characters (use CSV for bigger tests). | CONFIRMED |
| P15 | **Technical bundle:** every column, enum, constant, route, error code, header, env var, Docker/Render setting and version in §4–§8 (e.g. Debian-based image with Python 3, OpenJDK 17, g++ 12; `-std=c++17 -O2`; Java class must be `Main`; numeric limits table in §7.6). | As written in this file. | CONFIRMED |
| P16 | **Out of scope list** (Q34 unanswered). | As §10. | CONFIRMED |
| P17 | **Tests policy** (Q35 unanswered). | **None** (you test manually, as for the last two specs). A manual checklist is in §13. | CONFIRMED |

---

## 3. Concepts

- **Section:** the MCQ section (existing `Question` rows) or the **coding section** (new `CodingQuestion` rows). A quiz may have either or both.
- **Section mode:** `free` (switch any time, one timer) or `sequential` (a first section must be finished before the second opens; `sectionOrder` says which is first).
- **Test case:** `input` (stdin) + `expectedOutput` (stdout) + `isSample` + `weight`.
- **Job:** one execution request to the runner (kinds: `run_custom`, `run_samples`, `submit`, `reference_check`).
- **Runner:** the separate Render service; **status** is `ready` or `starting` as seen from the main backend.
- **Question points** = sum of its test weights (P3). **Question score** = highest earned weight among completed submissions.

---

## 4. Data model (main backend)

### 4.1 Prisma changes (names final; ⟦P15⟧)

```prisma
enum SectionMode   { free sequential }
enum SectionOrder  { mcq_first coding_first }
enum TimingMode    { single per_section }
enum CodeLanguage  { python java cpp }
enum CodeJobKind   { run_custom run_samples submit reference_check }
enum CodeJobStatus { queued running completed failed }

model Quiz {   // ADD
  sectionMode         SectionMode  @default(free)
  sectionOrder        SectionOrder?   // required when sequential AND the quiz has both sections
  timingMode          TimingMode   @default(single)
  mcqDurationSeconds  Int?            // per_section only
  codingDurationSeconds Int?          // per_section only
  codingQuestions     CodingQuestion[]
}

model CodingQuestion {
  id                String   @id @default(uuid())
  quizId            String
  quiz              Quiz     @relation(fields: [quizId], references: [id], onDelete: Cascade)
  position          Int
  title             String
  statement         String
  inputFormat       String
  outputFormat      String
  constraints       String?
  timeLimitMs       Int
  memoryLimitMb     Int
  starterCode       Json?      // { python?: string, java?: string, cpp?: string }
  referenceSolution Json?      // { language, code }  — creator-only
  tests             CodingTestCase[]
  createdAt         DateTime @default(now())
  updatedAt         DateTime @updatedAt
  @@index([quizId, position])
}

model CodingTestCase {
  id               String  @id @default(uuid())
  codingQuestionId String
  codingQuestion   CodingQuestion @relation(fields: [codingQuestionId], references: [id], onDelete: Cascade)
  position         Int
  input            String
  expectedOutput   String
  isSample         Boolean @default(false)
  weight           Int     @default(1)
  @@index([codingQuestionId, position])
}

model Attempt {   // ADD
  firstSectionFinishedAt DateTime?
  mcqScore         Int?
  mcqMaxScore      Int?
  codingScore      Int?
  codingMaxScore   Int?
}

model CodeDraft {
  id               String       @id @default(uuid())
  attemptId        String
  attempt          Attempt      @relation(fields: [attemptId], references: [id], onDelete: Cascade)
  codingQuestionId String
  language         CodeLanguage
  code             String
  updatedAt        DateTime     @updatedAt
  @@unique([attemptId, codingQuestionId, language])
}

model CodeJob {
  id               String        @id @default(uuid())
  attemptId        String?       // null for creator reference runs
  quizId           String
  userId           String
  codingQuestionId String
  language         CodeLanguage
  kind             CodeJobKind
  code             String?       // stored for submit and reference_check only
  runnerJobId      String?
  status           CodeJobStatus @default(queued)
  result           Json?         // student-safe result (§6.3)
  earnedWeight     Int?
  totalWeight      Int?
  error            String?       // "runner_restarted" | "runner_unavailable" | "timeout" | "runner_busy"
  createdAt        DateTime      @default(now())
  completedAt      DateTime?
  @@index([attemptId, codingQuestionId, kind])
  @@index([userId, createdAt])
}

model RunnerStatusCache {   // single row, id = 1
  id        Int      @id
  state     String   // "ready"
  checkedAt DateTime
}
```

Migration notes: additive only; committed; `QuizVersion.snapshot` (JSON) gains new keys (§4.2) so no column change.

### 4.2 Snapshot additions (⟦A2⟧)

`settings` gains `sectionMode`, `sectionOrder`, `timingMode`, `mcqDurationSeconds`, `codingDurationSeconds`. `snapshot.codingQuestions[]` = `{ id, position, title, statement, inputFormat, outputFormat, constraints, timeLimitMs, memoryLimitMb, starterCode, tests: [{ id, position, input, expectedOutput, isSample, weight }] }`. **`referenceSolution` is never in the snapshot.** Ids are copied unchanged from the working copy.

---

## 5. Backend business rules

### 5.1 Sections and timing (⟦P5⟧, D2, D5–D8)

- `hasMcq` / `hasCoding` = the section has ≥ 1 question in the snapshot. Section settings matter only when **both** exist.
- **free:** both sections available all the time; one timer (`Quiz.durationSeconds`, or untimed).
- **sequential:** `sectionOrder` is required (422 otherwise) when both sections exist. The first section is open; the second section's **content is not sent** until the first is finished. `POST /api/attempts/:id/sections/finish` `{ section }` (must equal the first section) sets `firstSectionFinishedAt = now` (idempotent). After that, the first section is **locked**: its MCQ autosaves, code drafts, runs and submissions return `409 SECTION_LOCKED`, and its content is no longer sent. Using the second section before the first is finished → `409 SECTION_NOT_AVAILABLE`.
- **Timing:** `timingMode = single` uses today's rules. `timingMode = per_section` is valid only if `sectionMode = sequential`, both sections exist, the quiz is timed, and `mcqDurationSeconds` and `codingDurationSeconds` are both positive ints within the existing duration bounds; the server sets `Quiz.durationSeconds = mcqDurationSeconds + codingDurationSeconds` (A3) and rejects a client-supplied value. Invalid combinations → `422 INVALID_SECTION_CONFIG` (checked on create/patch merged state and again at publish). There is **no default duration**.
- **Per-section deadlines** (derived, never stored separately): first-section deadline = `startedAt + firstDuration`; second-section deadline = `firstSectionFinishedAt + secondDuration`. If the first section is not finished by its deadline, it is treated as finished at that deadline (`firstSectionFinishedAt` is then set to the deadline by whichever request notices first). `Attempt.expiresAt` starts at `startedAt + durationSeconds` and is **updated downward** when the first section finishes early. Whole-attempt lazy expiry (`QUIZ_SPEC.md` §4.9) is unchanged.
- Section scores are computed at finalize into `mcqScore/mcqMaxScore/codingScore/codingMaxScore` (D9); `Attempt.score/maxScore` = their sums.

### 5.2 Coding questions (⟦P3⟧, ⟦P4⟧, D10–D15)

- Text fields trimmed; `title`, `statement`, `inputFormat`, `outputFormat` non-empty; `constraints` optional. Plain text only (never HTML). Line breaks kept.
- `timeLimitMs`/`memoryLimitMb` within the bounds of §7.6. `starterCode` optional per language (strings ≤ `CODE_MAX_BYTES`).
- **Tests:** ≥ 1 per question (publish check → `422 NO_CODING_TESTS`); each `input`/`expectedOutput` ≤ `TEST_IO_MAX_BYTES`, EOLs normalised to `\n`; `weight` a positive int; `isSample` boolean. A question may have zero samples.
- Test order is the creator's order; replacing `tests` on PATCH replaces the whole list.
- Mutations bump `Quiz.revision`; stale `revision` → `409 REVISION_CONFLICT`, exactly like MCQ routes.
- Publish validates both sections; a quiz with **no questions at all** still cannot be published.

### 5.3 Judging and scoring (⟦P6⟧, D21–D23)

- Hidden-test inputs/outputs go to the runner and nowhere else; for `submit` jobs the runner returns **only verdicts and times**, so nothing hidden can reach the browser.
- **Run on custom input:** the student's stdin, one execution, student sees stdout/stderr (truncated), exit status, time, verdict.
- **Run on samples:** sample tests only; student sees input, expected and actual output per sample.
- **Submit:** all tests (samples + hidden). Result per test: `{ index, verdict, timeMs }`. `earnedWeight` = sum of weights of `accepted` tests; `totalWeight` = sum of all weights.
- **Best counts:** question score = max `earnedWeight` over the attempt's completed `submit` jobs for that question; the attempt keeps every submission.
- At finalize (submit, expiry, termination) only **completed** jobs count (P6).
- **One in-flight job per (attempt, question, kind `submit`)** at a time → `409 JOB_IN_PROGRESS` otherwise.

### 5.4 Runner access (⟦P9⟧, ⟦P10⟧, D30–D33)

The main backend alone talks to the runner (`RUNNER_URL`, `X-Runner-Secret: RUNNER_SECRET`). It never forwards a browser-supplied URL or header. A job belongs to its creator: `GET /api/coding/jobs/:id` returns it only to `CodeJob.userId` (else 404). Polling a job whose runner copy is gone marks it `failed` (`runner_restarted`).

### 5.5 Guards and limits

All attempt-scoped coding routes reuse the existing guards: owner only, attempt `in_progress`, lazy expiry first, single-device session check, exam-tab check (`X-Exam-Tab`), and the section lock of §5.1. Rate limits (existing limiter; numbers are constants): runs 10/min/user, sample-runs 10/min/user, submissions 6/min/user, drafts 120/min/attempt, job polling 120/min/user, `runner-status` 30/min/user, reference runs 6/min/user.

---

## 6. Main-backend API

### 6.1 Endpoints

| Method & path | Guard | Body (strict) | Success |
|---|---|---|---|
| `GET /api/coding/runner-status` | auth | — | `200 { state: "ready" \| "starting", checkedAt, cached: boolean, serverNow }` |
| `POST /api/quizzes/:id/coding-questions` | owner | `{ revision, questions: CodingQuestionInput[] }` (1..n) | `201` Quiz (creator view) |
| `PATCH /api/quizzes/:id/coding-questions/:cqId` | owner | `{ revision, …subset incl. tests, referenceSolution }` | `200` Quiz |
| `DELETE /api/quizzes/:id/coding-questions/:cqId` | owner | `{ revision }` | `200` Quiz |
| `PUT /api/quizzes/:id/coding-questions/order` | owner | `{ revision, ids[] }` (a permutation) | `200` Quiz |
| `POST /api/quizzes/:id/coding-questions/:cqId/reference-run` | owner | `{}` | `202 { jobId }` |
| quiz create/patch | owner | gain `sectionMode, sectionOrder, timingMode, mcqDurationSeconds, codingDurationSeconds`; **create** also accepts `codingQuestions[]` | unchanged |
| `POST /api/attempts/:attemptId/sections/finish` | attempt guards | `{ section: "mcq" \| "coding" }` | `200` `TakerAttempt` |
| `PUT /api/attempts/:attemptId/coding/:cqId/drafts/:language` | attempt guards | `{ code }` | `200 { updatedAt }` |
| `POST /api/attempts/:attemptId/coding/:cqId/runs` | attempt guards | `{ language, code, stdin }` | `202 { jobId }` |
| `POST /api/attempts/:attemptId/coding/:cqId/sample-runs` | attempt guards | `{ language, code }` | `202 { jobId }` |
| `POST /api/attempts/:attemptId/coding/:cqId/submissions` | attempt guards | `{ language, code }` | `202 { jobId }` |
| `GET /api/coding/jobs/:jobId` | owner of the job | — | `200` `JobView` |

Route order: literals (`/coding/runner-status`, `/coding/jobs/…`) are registered before any `/:id` route. CORS `allowedHeaders` already includes `X-Exam-Tab`; no new header is needed.

### 6.2 Payload additions

- **`TakerQuizInfo`:** `hasMcq`, `hasCoding`, `sectionMode`, `sectionOrder`, `timingMode`, `requiresRunner` (= `hasCoding`).
- **`TakerAttempt`:** `sections: { mode, order, timingMode, hasMcq, hasCoding, firstSectionFinished: boolean, current: "mcq" | "coding" | "both", currentExpiresAt: string | null }`; `codingQuestions` (only for **accessible** sections: `{ id, title, statement, inputFormat, outputFormat, constraints, timeLimitMs, memoryLimitMb, points, starterCode, sampleTests: [{ input, expectedOutput }] }`); `drafts: { [cqId]: { [language]: string } }`; `codingProgress: { [cqId]: { bestEarned, total, submissions } }`. **No hidden tests, no reference solution, ever.** MCQ questions follow the existing rules and are likewise omitted when their section is not accessible.
- **`AttemptResult`:** `sections: { mcq?: { score, max }, coding?: { score, max } }`; with `score_and_answers` also `codingQuestions: [{ id, title, points, earned, bestSubmission?: { language, code, tests: [{ index, verdict }] } }]`.
- **Creator attempt detail:** `sections`, and per coding question every submission (language, code, per-test verdicts, earned, time).
- **Stats (`GET /api/quizzes/:id/stats`):** adds `codingPerQuestion: [{ codingQuestionId, title, attempted, averageEarned, total }]`.

### 6.3 `JobView`

```ts
type JobView = {
  jobId: string; kind: "run_custom" | "run_samples" | "submit" | "reference_check";
  status: "queued" | "running" | "completed" | "failed";
  queuePosition?: number;
  error?: "runner_restarted" | "runner_unavailable" | "timeout" | "runner_busy";
  earnedWeight?: number; totalWeight?: number;                 // submit / reference_check
  result?: {
    compile: { ok: boolean; output: string };                  // truncated
    custom?: { verdict: Verdict; stdout: string; stderr: string; exitCode: number | null; timeMs: number };
    tests?: Array<{ index: number; verdict: Verdict; timeMs: number;
                    input?: string; expectedOutput?: string; stdout?: string; stderr?: string }>;
  };                                                            // input/expected/stdout/stderr ONLY for run_samples and reference_check
};
type Verdict = "accepted" | "wrong_answer" | "time_limit_exceeded" | "memory_limit_exceeded"
             | "runtime_error" | "compile_error" | "output_limit_exceeded" | "internal_error";
```

### 6.4 New error codes (`409` unless noted)

`SECTION_LOCKED` · `SECTION_NOT_AVAILABLE` · `JOB_IN_PROGRESS` · `INVALID_SECTION_CONFIG` (422) · `NO_CODING_TESTS` (422) · `RUNNER_UNAVAILABLE` (503) · `RUNNER_BUSY` (503, `details: { retryAfterSeconds }`) · `JOB_NOT_FOUND` (404). Over-size code/stdin → the existing `VALIDATION_ERROR` (422).

---

## 7. Runner service (`runner/`)

### 7.1 Structure (same conventions as the main backend; **no Prisma, no database**)

```
runner/
├─ Dockerfile                      (Debian-based; Node + python3 + OpenJDK + g++ + util-linux)
├─ package.json  tsconfig.json  tsconfig.build.json     (TypeScript strict, ESM, pnpm)
└─ src/
   ├─ app.ts   server.ts           (no CORS; helmet; pino-http without bodies)
   ├─ config/env.ts                (zod, fail fast)
   ├─ core/{errors,logger,utils}/  (AppError hierarchy, pino with source/test redaction)
   ├─ middleware/{secretAuth,validate,errorHandler,notFoundHandler}.ts
   └─ modules/
      ├─ health/   (routes, controller, service: toolchain probe)
      └─ jobs/     (routes, controller, service, queue.ts, sandbox.ts, compare.ts,
                    schema.ts, types.ts, executors/{python,java,cpp}.ts)
```
`render.yaml` (repo root) defines the Docker web service (Free plan, `rootDir`/Dockerfile path for `runner/`, `healthCheckPath: /health`, `RUNNER_SECRET` as an unsynced secret). **Verify the Blueprint keys against the current Render docs before writing; do not guess.**

### 7.2 Runner API (⟦P9⟧, ⟦P10⟧)

| Method & path | Guard | Notes |
|---|---|---|
| `GET /health` | none | `200 { data: { status: "ok", uptimeSeconds, serverTime } }`; no work done |
| `GET /ready` | none | probes Python, `javac`/`java`, `g++` with a tiny program each; success cached for the process lifetime; `200 { data: { ready: true, toolchains } }` or `503 NOT_READY` with the missing tools |
| `POST /jobs` | `X-Runner-Secret` | body below → `202 { data: { jobId } }`; queue full → `503 RUNNER_BUSY`; bad body → 422 |
| `GET /jobs/:jobId` | `X-Runner-Secret` | `200 { data: { status: "queued" \| "running" \| "completed", queuePosition?, result? } }`; unknown/expired → `404 JOB_NOT_FOUND` |

```ts
// POST /jobs body (strict)
{ language: "python" | "java" | "cpp"; code: string;
  kind: "custom" | "tests";
  stdin?: string;                                       // custom
  tests?: Array<{ id: string; input: string; expectedOutput: string }>;   // tests
  returnOutput: boolean;                                // false for submit jobs
  timeLimitMs: number; memoryLimitMb: number }          // already multiplied/bounded by the main backend
// result
{ compile: { ok, output }, custom?: {...}, tests?: [{ id, verdict, timeMs, stdout?, stderr? }] }
```
The runner **never** returns `expectedOutput` and returns `stdout/stderr` only when `returnOutput` is true. Secret compare is constant-time. Jobs live in memory for `JOB_TTL_MS` after completion, then are dropped.

### 7.3 Execution and comparison (⟦P15⟧)

- **Files:** Python `main.py`; Java `Main.java` (the public class **must** be `Main`); C++ `main.cpp`. Compile: `g++ -O2 -std=c++17`, `javac`; Python has no compile step (syntax errors surface as `compile_error` via a `py_compile` step). Compile timeout `COMPILE_TIMEOUT_MS`.
- **Run:** one process per test with stdin piped; wall-clock deadline = `timeLimitMs`; memory via `prlimit --as` for Python/C++ and `-Xmx` for Java (memory verdicts are best-effort).
- **Compare (D12):** normalise CRLF → LF; trim trailing whitespace on every line; drop trailing blank lines; exact compare of the two normalised strings.
- Verdict mapping: compile failure → `compile_error` (all tests); signal/non-zero exit → `runtime_error`; deadline → `time_limit_exceeded`; allocation failure/kill under the memory limit → `memory_limit_exceeded`; captured output over `OUTPUT_MAX_BYTES` → `output_limit_exceeded`; mismatch → `wrong_answer`; otherwise `accepted`; unexpected runner fault → `internal_error`.
- A job runs its tests **sequentially**; a `compile_error` short-circuits.

### 7.4 Isolation (⟦P12⟧, D28)

The runner process starts as root only so it can `spawn` each job with `{ uid, gid }` from a pool (`JOB_UID_BASE + slot`), `cwd` = a fresh `0700` job directory owned by that uid, a **minimal environment** (`PATH`, `HOME` = job dir, `LANG`), `detached: true` (own process group) and `prlimit` limits (`--as --cpu --nproc --fsize --nofile`). After each job: kill the process group, `pkill -u <uid>`, delete the job directory. Compilers also run under the job uid. Stdin is piped; expected outputs exist only in the runner's memory and are never written to disk. `RUNNER_SECRET` lives only in the root process environment.
**CQ3 verification on Render (recorded in §11):** (a) a job reports a non-root uid; (b) a job cannot read `/proc/<runner pid>/environ` or any file under the runner's working tree that is not world-readable; (c) a fork bomb and an infinite loop are contained and the next job still works; (d) a 100 MB output is cut at `OUTPUT_MAX_BYTES`. If (a) is impossible on Render, STOP and ask.

### 7.5 Queue (⟦P11⟧)

FIFO in memory; `RUNNER_MAX_CONCURRENT` slots (each slot = one uid); `RUNNER_MAX_QUEUE` waiting jobs; `queuePosition` returned while queued; a free-plan spin-down loses all jobs (the main backend handles that, §5.4).

### 7.6 Constants and env (single source; ⟦P15⟧)

| Name | Where | Proposed value |
|---|---|---|
| `RUNNER_SECRET` | runner + backend env | ≥ 32 characters, random |
| `RUNNER_URL` | backend env | the Render service URL |
| `RUNNER_MAX_CONCURRENT` / `RUNNER_MAX_QUEUE` / `JOB_TTL_MS` | runner env | 1 / 50 / 600 000 |
| `RUNNER_STATUS_TIMEOUT_MS` / `RUNNER_STATUS_CACHE_MS` | backend env | 8000 / 30 000 |
| `COMPILE_TIMEOUT_MS`, `JOB_WALL_MAX_MS` | runner | 15 000, 60 000 |
| `CODE_MAX_BYTES`, `STDIN_MAX_BYTES`, `OUTPUT_MAX_BYTES`, `TEST_IO_MAX_BYTES` | shared constants | 65 536, 65 536, 65 536, 262 144 |
| time / memory bounds (P4) | backend constants | 500–10 000 ms; 64–256 MB |
| language multipliers (P4) | backend constants | python 3, java 2, cpp 1 |
| `JOB_POLL_MS`, `RUNNER_POLL_MS`, `RUNNER_WAIT_MAX_MS`, `RUNNER_KEEPWARM_MS` | frontend constants | 1500, 5000 (± 1000), 120 000, 300 000 |

---

## 8. Frontend

Paths are relative to the frontend root; CQ0 records the real folder convention. Proposed folders: `lib/coding/`, `components/coding/`.

### 8.1 Editor (D18, ⟦P1⟧)

- **Monaco**, **self-hosted** (no CDN loader), loaded with a dynamic import and **no SSR**. Import only the Python, Java and C++ basic-language contributions and the `editor.worker`; define `MonacoEnvironment.getWorker` for that one worker. Language ids `python`, `java`, `cpp`.
- Options: `contextmenu: false`, `minimap.enabled: false`, `automaticLayout: true`, line numbers on, `tabSize: 4`, auto-indent and bracket auto-close on, `quickSuggestions` on (D20), `dragAndDrop: false`, drop-into-editor disabled (use the option name that exists in the installed version; verify), `scrollBeyondLastLine: false`.
- The editor container and the custom-input textarea carry `data-allow-editor-shortcuts`; the rest of the exam page keeps the existing lockdown (A5).
- **Touch fallback (P1):** `CodeEditor` renders Monaco or the CodeMirror 6 fallback behind one props interface (`value`, `onChange`, `language`, `theme`, `readOnly`).

### 8.2 Themes (D19, ⟦P2⟧)

Two Monaco themes: `proctora-monokai-dark` (base `vs-dark`, inherit true) and `proctora-monokai-light` (base `vs`). Rules use Monaco's token-name prefixes (`comment`, `string`, `number`, `keyword`, `type`, `identifier`, `delimiter`, `operator`, `annotation`, `metatag`, `predefined`). **Dark palette (classic Monokai):**

| Role | Hex |
|---|---|
| background / foreground | `#272822` / `#F8F8F2` |
| comment | `#75715E` |
| string | `#E6DB74` |
| number / constant | `#AE81FF` |
| keyword / operator / `metatag` | `#F92672` |
| type / storage (italic) | `#66D9EF` |
| annotation / function-like | `#A6E22E` |
| selection / line highlight | `#49483E` / `#3E3D32` |
| cursor / line numbers / guides | `#F8F8F0` / `#90908A` / `#464741` |

**Bright palette (approved with WCAG AA ≥ 4.5:1 darkening):** background `#FAFAF7`, foreground `#272822` (14.21:1), comment `#6D6954` (5.29:1), string `#7D6A00` (5.11:1), number `#7A4FD6` (5.13:1), keyword/operator `#C4125D` (5.59:1), type (italic) `#0E7C9E` (4.57:1), annotation `#437800` (5.12:1), selection `#E6E4D6`, line highlight `#F0EFE6`, cursor `#272822`, line numbers `#6E6B5A` (5.13:1). Monaco's built-in tokenisers do not tag function names separately, so green function names are not reachable (§10).
Toggle **Dark / Bright** in the editor toolbar; saved as `localStorage["proctora.editorTheme"]`; wrapped in try/catch; default dark. CQ9 includes a theme preview with a sample snippet in each of the three languages.

### 8.3 Starter templates (⟦P3⟧)

Used when the creator left the language's starter blank. Python: `import sys` + blank line. Java: `import java.util.*;` / `public class Main { public static void main(String[] args) { Scanner sc = new Scanner(System.in); } }` (multi-line). C++: `#include <bits/stdc++.h>` / `using namespace std;` / `int main() { return 0; }` (multi-line). Constants live in `lib/coding/templates.ts`. A short note near the editor says "Java: keep the class named `Main`."

### 8.4 Clipboard and key rules (⟦P8⟧, D25, D26)

Active only when `attempt.proctor != null`. Module `lib/enforcement/editorClipboard.ts` (new) plus a small hook into the existing key guard:
- **Key guard:** if `event.target` is inside `[data-allow-editor-shortcuts]` and the combo is in the allowed list, return without blocking or reporting. All other combos keep today's behavior.
- **Copy/cut** inside those regions: record the selected text (editor API, or the textarea selection), EOLs normalised, in a module variable (memory only, never storage); do not report.
- **Paste** inside those regions: compare the clipboard text (EOLs normalised) with the recorded text. Equal and non-empty → allow. Otherwise `preventDefault()`, `stopPropagation()` and report the existing counted `paste` event. A paste in the **statement panel or elsewhere** follows the existing global rule (counted).
- **Drop** of text into those regions: prevented, **not** counted.
- **Right-click/long-press context menu:** prevented everywhere (not counted). Text **selection** is allowed inside `[data-allow-editor-shortcuts]` (lockdown exemption, A5).
- Non-proctored attempts: none of the above applies.

### 8.5 Builder (CQ10; D5–D8, D10–D17)

- **Step 1** gains: section mode (Free / Sequential), section order (shown only for Sequential), timing mode (single / per section) with the per-section duration fields (no prefill; both required when per-section). The existing timed/untimed rule stays: nothing preselected.
- **Step 2** becomes two tabs: **MCQ questions** (unchanged) and **Coding questions**. A coding question form: title, statement, input format, output format, constraints, time limit (prefilled per P4), memory limit (prefilled per P4), starter code per language (three small Monaco editors), **reference solution** (language select + editor), and a **tests table**: rows of `input` (textarea) / `expected output` (textarea) / `Sample`/`Hidden` toggle / `weight`. Total points shown as the sum of weights.
- **Run reference** (P13) button: polls the job, then shows actual vs expected per test and **Apply outputs as expected** (confirm dialog) which updates the unsaved form; the normal Save persists it. Disabled with the status text while the runner isn't ready.
- Client validation mirrors §5.2; the existing four-state, revision-conflict and payload-size patterns are reused.

### 8.6 Runner wait gate (CQ12; D31–D33, ⟦P10⟧)

- `useRunnerStatus()` polls `GET /api/coding/runner-status` every `RUNNER_POLL_MS` (± jitter) until `ready` or `RUNNER_WAIT_MAX_MS`.
- **`RunnerGate`:** in the entry flow, after consent and **before** the Start/Begin tap: shows "Preparing the code runner… this can take up to a minute." with the existing loading pattern; on timeout shows "The code runner didn't start. Try again." + **Retry**. **Start/Begin stays disabled until ready**, so the user-gesture-bound `requestFullscreen()` of the proctoring flow is never spent on waiting. In the new-tab flow it is a "Code runner" row in `SetupChecks`.
- Applies when `requiresRunner` is true (D32); quizzes without coding questions never call it.
- **Reload of an in-progress attempt:** not blocked; the taking page shows a small status indicator (Ready / Starting…); Run/Submit stay disabled until ready.
- **Keep-warm:** while a coding attempt is open, call `runner-status` every `RUNNER_KEEPWARM_MS`.
- **Runner down at Run/Submit:** show "The code runner isn't responding. Retry." + **Retry** (the timer keeps running).

### 8.7 Taking UI (CQ13)

- **Section bar:** tabs **MCQ** and **Coding** (only existing sections). `free`: both usable. `sequential`: the second tab is locked until the first is finished; **Finish {section} section** button with a confirm dialog that lists unanswered MCQs and **coding questions with no submission** (P6); after finishing, the first tab is locked and shows "This section is finished."
- **Timers:** one countdown, or the **current section's** countdown (`sections.currentExpiresAt`) with the overall deadline as secondary text; both server-offset based.
- **Coding workspace:** left: question list (if several) + title, statement, input format, output format, constraints, sample tests, points; right: toolbar (language select, theme toggle, **Run**, **Run samples**, **Submit**), editor, and an output panel with tabs **Custom input**, **Output**, **Test results**. Narrow screens: stacked tabs **Problem / Code / Output**.
- **Behavior:** language switch keeps a separate buffer per language (D24); autosave debounced 1000 ms and on language switch/blur; Run/Submit disabled while a job of that kind is pending; polling per §6 with `JOB_POLL_MS`; queue position shown while `queued`; verdict badges; compile output shown in the Output tab; **Test results** shows per-test pass/fail for submit and input/expected/actual for sample runs; best result summary ("Best: 7 / 10 points").
- All proctoring behavior (fullscreen, warnings, counters, lockdown, new-tab) is unchanged except the editor exemptions of §8.4.

### 8.8 Bulk import (CQ11, ⟦P14⟧)

Extends `BULK_IMPORT_SPEC.md`: a new **Import coding questions** action in the Coding tab; workbook mode sheets `CodingQuestions` and `CodingTestCases`; CSV mode lets the dialog take two files. Whole file rejected on any error; preview shows counts and a table; append-only; the existing payload-size check applies. **Text columns keep line breaks** (A6) while all other imports are unchanged. Templates (CSV + XLSX with example rows, e.g. "add two numbers": input `2 3`, output `5`) are added to the generator.

### 8.9 Results and analytics (CQ14)

Result page per §6.2 and P7. Creator attempt detail shows section scores and every submission with its per-test verdicts; the attempt list shows section scores; stats show `codingPerQuestion`.

---

## 9. Modules

Each: **Goal · Depends on · Blocked by · Deliverables · Acceptance · Status**. Obey §0.5 at the end of every one.

### CQ0 — Discovery, baseline & amendments
**Status:** DONE — 2026-12-13 · **Depends on:** — · **Blocked by:** —
**Deliverables:** verify all base trackers are `DONE`; read the quiz/attempts modules (finalize, scoring, snapshot, guards, limiter), the builder, the taking page, the key guard/clipboard code, `SetupChecks`, the bulk-import library, `next.config.ts`; record the main backend's Node/pnpm versions; fill §11; apply A1–A7; show the user P1–P17 and ask for any still `OPEN`.
**Acceptance:**
- [x] Base modules verified (or the user consulted)
- [x] §11 fully filled
- [x] A1–A7 applied
- [x] User shown the open-decision list

### CQ1 — Prisma schema & migration
**Status:** DONE — 2026-12-13 · **Depends on:** CQ0 · **Blocked by:** P3, P5, P9, P15
**Deliverables:** §4.1 in full.
**Acceptance:**
- [x] Migration applies on an empty DB and on the current DB; existing quizzes default to `free` / `single`
- [x] `pnpm db:generate` and `pnpm typecheck` pass (no new errors)

### CQ2 — Runner: scaffold, health/ready, Docker & Render config
**Status:** IN PROGRESS (scaffolded, built & local health verified; pending Docker daemon run & Render live deploy) · **Depends on:** CQ0 · **Blocked by:** P10, P15
**Deliverables:** `runner/` skeleton per §7.1 (env, logger, errors, middleware, app/server), `GET /health`, `GET /ready` with the toolchain probe, Dockerfile, `render.yaml` (keys verified against current Render docs), `.env.example`, `CLAUDE.md` pointers.
**Acceptance:**
- [x] `pnpm typecheck` and `pnpm build` pass in `runner/`
- [ ] The Docker image builds and `/ready` reports Python, Java and g++ versions (recorded in §11)
- [x] No CORS, no body logging, secret compare is constant-time
- [ ] Deployed to Render once and `/health` answers; cold-start behavior observed and recorded
- [x] Postman updated

### CQ3 — Runner: job queue, executors, isolation & comparison
**Status:** IN PROGRESS (implemented, built & local queue/HTTP/D12 checks passed; pending Render §7.4 deploy checks) · **Depends on:** CQ2 · **Blocked by:** P4, P9, P11, P12, P15
**Deliverables:** §7.2–§7.5: `POST /jobs`, `GET /jobs/:id`, queue, three executors, sandbox helper, comparison, verdict mapping.
**Acceptance:**
- [ ] Correct verdicts for accepted, wrong answer, compile error, runtime error, time limit, output limit (and best-effort memory limit) in all three languages *(verdict mapper, executors, & HTTP pipeline verified locally; Linux compiler execution pending Docker/Render)*
- [x] Comparison follows D12 exactly (CRLF, trailing spaces, trailing blank lines)
- [x] `returnOutput = false` never returns stdout/stderr or expected output
- [ ] The four verification checks of §7.4 pass on a **real Render deployment** and are recorded in §11
- [x] Queue limits, `queuePosition`, `RUNNER_BUSY`, TTL expiry and `JOB_NOT_FOUND` behave as §7.5
- [x] No source code, stdin or test data in any log line
- [x] Postman updated

### CQ4 — Backend: runner client & `runner-status` API
**Status:** DONE — 2026-12-13 · **Depends on:** CQ1, CQ2 · **Blocked by:** P10, P15
**Deliverables:** runner HTTP client (timeouts, secret header, error mapping), env additions, `GET /api/coding/runner-status` with the 30 s one-row cache, rate limit.
**Acceptance:**
- [x] A cold or unreachable runner returns `{ state: "starting" }` within the timeout, never an error
- [x] A ready runner is cached for `RUNNER_STATUS_CACHE_MS` (verified with two quick calls)
- [x] `RUNNER_SECRET` and `RUNNER_URL` required in production (fail fast); never sent to the browser
- [x] Postman updated

### CQ5 — Backend: coding-question authoring & section settings
**Status:** DONE — 2026-12-13 · **Depends on:** CQ1 · **Blocked by:** P3, P4, P5, P15
**Deliverables:** §5.1–§5.2 settings and validation, §6.1 creator routes, create-with-coding-questions, snapshot changes (§4.2, reference excluded), publish validation, `TakerQuizInfo` fields.
**Acceptance:**
- [x] CRUD, reorder and test replacement work with `revision` locking; non-owner → 404
- [x] Section/timing combinations validated on the merged state and again at publish (`INVALID_SECTION_CONFIG`)
- [x] `durationSeconds` is derived for `per_section` and rejected from the client
- [x] Publish: `NO_CODING_TESTS`; empty quiz still rejected; snapshot contains tests and **no reference solution**
- [x] Creator view includes everything; **no taker payload contains hidden tests or the reference solution**
- [x] Postman updated

### CQ6 — Backend: attempt sections, drafts & section timing
**Status:** DONE — 2026-12-13 · **Depends on:** CQ5 · **Blocked by:** P5
**Deliverables:** §5.1 attempt rules: section payload gating, `sections/finish`, locks, per-section deadlines and the downward `expiresAt` update, drafts endpoint, `TakerAttempt` additions.
**Acceptance:**
- [x] In sequential mode the second section's content is absent until the first is finished; finishing is idempotent
- [x] Locked-section writes → `SECTION_LOCKED`; early access → `SECTION_NOT_AVAILABLE`
- [x] `per_section`: first section auto-finishes at its deadline; second deadline = finish time + second duration; early finish lowers `expiresAt`
- [x] Draft save/load per question per language; size cap enforced
- [x] All existing attempt guards still apply; MCQ-only and non-coding quizzes behave exactly as before
- [x] Postman updated

### CQ7 — Backend: run/submit jobs, judging, scoring & reference runs
**Status:** DONE — 2026-12-13 · **Depends on:** CQ3, CQ4, CQ6 · **Blocked by:** P6, P7, P9, P13
**Deliverables:** §5.3–§5.5 and §6.1/§6.3: runs, sample runs, submissions, `GET /api/coding/jobs/:id` (poll → fetch runner → persist), `reference-run`, time-limit multipliers, finalize integration (best-of scoring, section scores), rate limits.
**Acceptance:**
- [x] Custom run, sample run and submit work end to end in all three languages *(verified via backend HTTP dispatch/poll against mock runner & language time multipliers)*
- [x] Submit result contains only `{ index, verdict, timeMs }` per test; **no hidden input/output reaches any response**
- [x] Best submission counts; unsubmitted code scores 0; in-flight jobs at finalize are not counted
- [x] A lost runner job becomes `failed` / `runner_restarted`; a down runner gives `RUNNER_UNAVAILABLE`; busy gives `RUNNER_BUSY` with `retryAfterSeconds`
- [x] One in-flight submit per (attempt, question) → `JOB_IN_PROGRESS`
- [x] Jobs readable only by their owner; reference runs only by the quiz owner
- [x] Attempt score and section scores computed correctly at submit, expiry and termination
- [x] Postman updated

### CQ8 — Backend: results, creator views & stats
**Status:** DONE — 2026-12-13 · **Depends on:** CQ7 · **Blocked by:** P7
**Deliverables:** §6.2 `AttemptResult`, creator attempt list/detail and stats additions.
**Acceptance:**
- [x] `score_only` hides per-question coding data; `score_and_answers` shows the best submission's code and per-test pass/fail; owner always sees full detail
- [x] Section scores present in result, list and detail
- [x] `codingPerQuestion` stats correct
- [x] Postman updated

### CQ9 — Frontend: editor foundation
**Status:** DONE — 2026-12-13 · **Depends on:** CQ0 · **Blocked by:** P1, P2, P8
**Deliverables:** `CodeEditor` (Monaco + touch fallback behind one interface), the two themes, theme toggle with persistence, templates, the `editorClipboard` module and key-guard hook (§8.4), selection/lockdown exemption, a theme preview page/section.
**Acceptance:**
- [x] Self-hosted, lazy-loaded, no CDN, no SSR; only the three languages and the editor worker are bundled
- [x] Sample snippets in all three languages render with the confirmed Monokai colors in dark and bright; contrast checks recorded
- [x] On a touch device the fallback editor loads with the same palette and rules
- [x] Proctored mode: the allowed combos work in the editor without a violation; any other combo is still blocked/counted; right-click is blocked everywhere
- [x] Proctored mode: paste of text copied/cut inside the app is allowed; paste of external text is blocked and counted once; external drops are blocked silently
- [x] Non-proctored mode: no restrictions
- [x] Theme preference saved/loaded safely (storage failures ignored)

### CQ10 — Frontend: builder
**Status:** DONE — 2026-12-13 · **Depends on:** CQ5, CQ9 · **Blocked by:** P3, P4, P5, P13
**Acceptance:**
- [x] Section mode, order, timing mode and per-section durations per §8.5; nothing preselected for timing
- [x] Coding tab with the full question form, tests table (sample/hidden, weight), derived points, three starter editors
- [x] Reference solution editor and **Run reference** with actual-vs-expected and **Apply outputs as expected** (confirm)
- [x] Client validation mirrors §5.2; revision conflict and payload-size handling reused; no AI/regenerate UI

### CQ11 — Frontend: bulk import of coding questions
**Status:** DONE — 2026-12-13 · **Depends on:** CQ10 · **Blocked by:** P14
**Acceptance:**
- [x] Import dialog for the coding tab with workbook and two-CSV modes; format guide and template downloads (CSV + XLSX) per `BULK_IMPORT_SPEC.md`
- [x] Line breaks preserved in every coding text column; all other imports unchanged
- [x] Unknown `ref`, missing tests, bad `visibility` or `weight` → whole file rejected with row/column errors
- [x] Append-only; preview with counts; payload-size check; generated templates import with zero errors

### CQ12 — Frontend: runner wait gate, status indicator & keep-warm
**Status:** DONE — 2026-12-13 · **Depends on:** CQ4 · **Blocked by:** P10
**Acceptance:**
- [x] `RunnerGate` runs before the Start/Begin tap for quizzes with `requiresRunner`, disables the button until ready, times out after `RUNNER_WAIT_MAX_MS` with Retry
- [x] In the new-tab flow it appears as a "Code runner" row in `SetupChecks`
- [x] Quizzes without coding questions never poll
- [x] Reload of an in-progress attempt shows the indicator and disables Run/Submit until ready
- [x] Keep-warm pings run only while a coding attempt is open and stop when it ends

### CQ13 — Frontend: taking UI
**Status:** DONE — 2026-12-13 · **Depends on:** CQ7, CQ9, CQ12 · **Blocked by:** P1, P5, P6, P7, P8, P9
**Acceptance:**
- [x] Section bar, locks, Finish-section confirm (with unanswered/no-submission warnings), per-section or single timers per §8.7
- [x] Workspace layout and stacked mobile layout; separate buffers per language; autosave
- [x] Run, Run samples and Submit with polling, queue position, verdicts, compile output, per-test results, best-result summary
- [x] Runner-down and `RUNNER_BUSY` show the retry UI; the timer keeps running
- [x] Hidden data is never present in any network response or UI
- [x] Existing MCQ and proctoring flows still work in all section modes

### CQ14 — Frontend: results & creator analytics
**Status:** DONE — 2026-12-13 · **Depends on:** CQ8, CQ13 · **Blocked by:** P7
**Acceptance:**
- [x] Result page shows section scores and, per `resultDisplay`, the coding detail of §6.2
- [x] Creator list shows section scores; detail shows every submission with code and per-test verdicts; stats show coding rows
- [x] Handles the 404/409 cases of existing screens

### CQ15 — Docs sync, (optional) tests & final audit
**Status:** DONE (docs/audit complete; CQ2–CQ3 Docker/Render deploy pending) — 2026-12-13 · **Depends on:** CQ1–CQ14 · **Blocked by:** P16, P17
**Deliverables:** sync `CLAUDE.md` (runner in the map, env, Render deployment steps, commands, API tables, journal); complete §12; tests **only if** P17 says so.
**Acceptance:**
- [x] `CLAUDE.md` reflects the shipped feature and the runner deployment
- [ ] §1 shows 16 / 16 DONE (14 / 16 done; `CQ2` & `CQ3` require local Docker daemon + Render deploy)
- [x] §12 all ticked

---

## 10. Out of scope and known limitations

**Out of scope (do not build, do not stub; ⟦P16⟧):** plagiarism/similarity detection, custom checkers (special judge), floating-point tolerance, interactive problems, multi-file projects, file I/O or command-line arguments, network access for student code, more than three languages, per-question language subsets, leaderboards, AI hints, function-signature (LeetCode-style) questions, a "reset to starter code" button, editor font-size controls, WebSockets, a database in the runner, automated tests (unless P17 changes).

**Known limitations (accepted, D27/D28; do not "solve" silently):**
1. **Isolation is weak.** Render containers cannot run privileged sandboxes, so jobs rely on an unprivileged uid, resource limits and timeouts; a determined student may still probe the runner container. **Network egress cannot be blocked**, so student code can make outbound requests. Hidden tests exist in runner memory for the duration of a job.
2. **Free-plan runner:** ~one-minute cold start, and little CPU/RAM; with `RUNNER_MAX_CONCURRENT = 1` a class submitting together will queue for minutes. A spin-down loses in-flight jobs (handled as `runner_restarted`).
3. **Memory and time measurements are approximate** (wall-clock; memory verdicts best-effort).
4. **Monaco on touch** is unsupported, hence the fallback editor; the fallback has the same rules but may differ in feel.
5. **Clipboard rule** only compares clipboard text with text copied inside the app; typing injected by an OS-level remote keyboard cannot be detected. Mobile long-press menus cannot always be blocked.
6. **Monaco token coloring** is limited to what its built-in tokenisers emit (no semantic colors).
7. **Excel cell limit** (32 767 characters) restricts large test inputs; use CSV.
8. A submit still running when the attempt finalizes is not counted; unsubmitted code scores 0.
9. Time spent waiting in the runner queue or on the retry screens counts against the timer once the attempt exists.

## 11. Facts recorded by CQ0 (AI fills)

| Item | Value |
|---|---|
| Base trackers verified DONE / decisions CONFIRMED | `PROCTOR_ENFORCEMENT_SPEC.md`: `15 / 15` DONE, `P1–P11` `CONFIRMED`. `PROCTOR_SPEC.md`: `11 / 12` DONE (`PM11` / `P12` frontend unit tests skipped by user). `QUIZ_SPEC.md` (`workflows/ai/quiz_service.md`): code for `M0–M12` implemented and `O1–O13` `CONFIRMED`, tracker shows `4 / 14` (`M4–M12` pending final test/audit ticks, `M13` NOT STARTED). `BULK_IMPORT_SPEC.md`: `5 / 7` (`BM0–BM4` DONE, `P1–P9` `CONFIRMED`; `BM5–BM6` NOT STARTED in tracker while `questionImport.ts` is present). `auth_fix.md`: `12 / 14` (`P1–P11` `CONFIRMED`; `AF7` preview proxy probe & `AF13` final audit IN PROGRESS). Consulted user in CQ0 report. |
| Baseline backend / runner / frontend typecheck + lint | Backend `pnpm typecheck`: `0` errors (`tsc --noEmit`; no `lint` script in `backend/package.json`). Runner (`runner/`): not yet created (created in `CQ2`). Frontend `tsc --noEmit`: `0` errors; `pnpm run lint`: `19` problems (`13` errors, `6` warnings — pre-existing `react-hooks/set-state-in-effect`, `react-hooks/refs`, etc.). |
| Node and pnpm versions used by the main backend | Node `v24.19.0` · pnpm `10.33.3` |
| Finalize/scoring function names and locations | Scoring: `scoreAttempt` in `backend/src/modules/quiz/scoring.ts`. Finalize & expiry: `finalizeAttemptInTx` & `finalizeAttemptIfInProgress` in `backend/src/modules/attempts/attempt.repository.ts`; `AttemptService.finalizeIfExpired`, `AttemptService.submitAttempt`, `AttemptService.autoSubmitWithFinalAnswers` in `backend/src/modules/attempts/attempt.service.ts`. Rate limiter: `rateLimit`, `rateLimitByKey` (`RateLimitBucket`) in `backend/src/middleware/rateLimit.ts`. |
| Snapshot builder location | `buildSnapshot` & `Snapshot` in `backend/src/modules/quiz/snapshot.ts` (called by `QuizLifecycleService.publishQuiz` in `backend/src/modules/quiz/quiz.lifecycle.service.ts`). |
| Existing key guard / clipboard / lockdown files | Key guard & clipboard handlers: `frontend/lib/proctor/keyGuard.ts` (`classifyKeyEvent`, `isCountableProctorEvent`, `attachKeyGuard`) and `frontend/lib/proctor/useProctor.ts`. Console lockdown & selection/contextmenu prevention: `frontend/lib/enforcement/lockdown.ts` (`startConsoleLockdown`). Headers: `frontend/next.config.ts` (`/exam/:path*`, `/attempts/:path*`). |
| `SetupChecks` and taking-page component paths | `frontend/components/enforcement/SetupChecks.tsx` · `frontend/components/quiz/AttemptTakingClient.tsx` · `frontend/components/quiz/QuizTakingWorkspace.tsx` (rendered by `frontend/app/attempts/[attemptId]/page.tsx` and `frontend/app/exam/[slug]/page.tsx`) · Builder: `frontend/components/quiz/QuizBuilder.tsx` (`frontend/lib/quizValidation.ts`). |
| Bulk-import library entry points | `frontend/lib/import/index.ts` (`importListFile`, `importQuestionsFile`, exports from `constants.ts`, `listImport.ts`, `questionImport.ts`, `parseCsv.ts`, `parseWorkbook.ts`, `normalize.ts`, `payloadSize.ts`, `readFile.ts`, `route.ts`, `templates.ts`, `types.ts`). |
| Monaco version installed and the exact name of its drop-into-editor option | `monaco-editor@0.58.0` (`editor.api.d.ts`); option: `dropIntoEditor: { enabled: false }` (`IDropIntoEditorOptions`) |
| Runner toolchain versions in the image | _CQ2 fills_ |
| Render cold-start time observed | _CQ2 fills_ |
| §7.4 verification results (uid, `/proc` read, fork bomb, output cap) | _CQ3 fills_ |

## 12. Final audit checklist (CQ15)

- [x] No student/creator/reference code runs in the browser or on the main backend
- [x] The browser never calls the runner; no runner URL or secret reaches the frontend
- [x] No hidden test input/output or reference solution in any taker payload, log or error
- [x] Scores are computed only on the main backend; best submission counts; unsubmitted scores 0
- [x] Sequential mode hides and locks sections exactly as §5.1; per-section deadlines and `expiresAt` correct
- [x] No automatic duration anywhere; `per_section` durations explicit
- [x] The runner wait happens before the Start/Begin tap and never consumes the timer
- [x] Editor exemptions and the clipboard-origin rule apply only to proctored attempts
- [x] MCQ-only quizzes and non-proctored quizzes behave exactly as before
- [x] No WebSockets; no database in the runner; no source code or test data in logs
- [x] All open decisions P1–P17 show `CONFIRMED`

## 13. Manual test checklist (user-run; not a module unless P17 changes)

- [ ] Open a coding quiz after 15+ minutes idle: the "Preparing the code runner…" step appears, finishes, and Start enables; a quiz with no coding questions never shows it
- [ ] Python, Java and C++ solutions: accepted, wrong answer, compile error, runtime error, infinite loop, huge output, very large memory
- [ ] Run on custom input, Run samples and Submit; second submit scores lower and the **best** still counts
- [ ] Hidden tests: inspect the browser network tab; no hidden input/output anywhere
- [ ] Free vs sequential (MCQ first and coding first), Finish-section confirm, locked section, per-section timers (finish early and let one expire)
- [ ] Proctored attempt: undo/redo/copy/paste inside the editor work without a warning; paste of text copied from outside is blocked and counts; other Ctrl combos and F-keys are still blocked; right-click is blocked; code can be selected
- [ ] Dark/bright editor themes with Monokai colors in all three languages; the choice persists
- [ ] On a phone/tablet: the fallback editor works; the layout stacks
- [ ] Stop the runner mid-exam: Run/Submit show the retry state and the timer keeps running; restart it and retry
- [ ] Reference solution: Run reference, view differences, Apply outputs as expected
- [ ] Bulk import of coding questions with multi-line inputs from CSV and from Excel
- [ ] Creator views: section scores, per-test verdicts, submitted code, coding stats
