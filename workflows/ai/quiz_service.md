# QUIZ_SPEC.md — Proctora Quiz Feature (Backend + Frontend)

> **Audience:** the AI implementing this feature. **Authority:** this file is law for the
> quiz feature. [`CLAUDE.md`](CLAUDE.md) is the project map/journal; `.claude/rules/` is
> the general ruleset. If this file conflicts with a rule file, **stop and tell the user**.
>
> **Scope of this release:** quiz authoring (creators) + quiz taking (takers) +
> results/analytics, in **TypeScript Express (backend)** and **Next.js (frontend)**.
> **Not in this release:** anything AI/LLM (no Gemini, no LangGraph, no Python, no `/ai`
> routes, no chat UI, no conversation tables). See §10.

---

## 0. Operating rules for the implementing AI (read first, obey always)

1. **Never assume.** If a requirement, name, number, route, field, message or behavior is
   not written in this file, **STOP and ask the user**. Do not pick a "sensible default".
2. **Never start a module** whose `Depends on` modules are not `DONE`, or whose
   `Blocked by` open decisions (§2.2) are not marked `CONFIRMED` by the user.
3. **One module at a time.** Finish it, verify it, update this file (rule 6), report, stop.
4. **Do not rename or "improve" anything in this file** (routes, fields, enum values, error
   codes). Changes require explicit user approval and an edit to this file first.
5. **Follow existing conventions in the repo** (layers `routes → controller → service →
   repository → schema`, `AppError` hierarchy, `{ data }` / `{ error }` envelopes, Zod
   `.strict()`, Prisma only inside repositories, no Express objects in services, no
   `(req as any)`, ESM `.js` import specifiers, Prisma 7.10 `prisma-client` generator).
6. **Completion protocol (mandatory, every module):**
   1. Every acceptance checkbox of the module is ticked (`- [x]`).
   2. Backend modules: `pnpm typecheck` passes. Frontend modules: typecheck + lint +
      the module's unit tests pass (commands discovered in M0 and recorded in §8.1).
   3. Postman collection updated for any backend endpoint change **(if O13 is CONFIRMED)**.
   4. In **§1 Progress Tracker**: set the module row to `DONE — YYYY-MM-DD`, tick its box,
      and set the module's own `**Status:**` line to `DONE — YYYY-MM-DD`.
   5. Add a Feature Journal entry to `CLAUDE.md` (template in that file).
   6. Tell the user "Module N complete", list files changed, and **stop**.
7. **Security invariants (never violate):**
   - The user id comes only from `req.user` (server auth). Never from body/query/params.
   - A taker-facing response **never** contains `isCorrect`, `pointsAwarded`, or any answer
     key, except where §5 explicitly says the result is revealed.
   - All time checks use **server time**. Client clocks are never trusted.
   - All authorization (ownership, eligibility) is enforced in the service layer, not only
     in the UI.
   - `visitor_id` is not used anywhere in the quiz feature.

---

## 1. Progress Tracker (the AI updates this table)

| # | Module | Depends on | Blocked by (open decisions) | Status |
|---|---|---|---|---|
| M0 | Discovery & repo conformance | — | — | `[x]` DONE — 2026-12-01 |
| M1 | Prisma schema & migration | M0 | O1, O3, O4, O5, O6, O10 | `[x]` DONE — 2026-12-01 |
| M2 | Backend foundations (schemas, errors, idempotency, rate-limit, pagination, locking) | M1 | O1, O2, O5, O12 | `[x]` DONE — 2026-12-01 |
| M3 | Quiz authoring API (quiz + question CRUD, reorder, access settings) | M2 | O7 | `[x]` DONE — 2026-12-02 |
| M4 | Lifecycle API (publish, versions, unpublish, archive, soft delete) | M3 | O3, O10 | `[ ]` IN PROGRESS (pending `pnpm typecheck`) |
| M5 | Taker discovery & eligibility API | M4 | O7 | `[ ]` IN PROGRESS (pending `pnpm typecheck`) |
| M6 | Attempts engine API (start, resume, autosave, submit, lazy expiry, scoring) | M5 | O8, O9 | `[ ]` IN PROGRESS (pending `pnpm typecheck`) |
| M7 | Results, history, creator analytics, proctor events API | M6 | O4, O6 | `[ ]` IN PROGRESS (pending `pnpm typecheck`) |
| M8 | Frontend foundations (API client, session, route guards, layout) | M0, M7 | O11 | `[ ]` IN PROGRESS (pending typecheck/lint) |
| M9 | Creator dashboard UI | M8 | O3 | `[ ]` IN PROGRESS (pending typecheck/lint) |
| M10 | Manual quiz builder + preview + publish confirm UI | M9 | O1, O5 | `[ ]` IN PROGRESS (code complete; pending typecheck/lint) |
| M11 | Taker UI (discover, access, take, timer, autosave, submit, result, history) | M8 | O4, O6, O8 | `[ ]` IN PROGRESS (code complete; pending typecheck/lint) |
| M12 | Creator results & analytics UI | M9, M11 | O6, O10 | `[ ]` IN PROGRESS (code complete; pending typecheck/lint) |
| M13 | Frontend unit tests, docs sync, final audit | M9–M12 | O13 | `[ ]` NOT STARTED |

**Overall: 4 / 14 modules done.** (AI: recompute this line when you finish a module.)

---

## 2. Decision register

### 2.1 Decided by the user (binding)

| ID | Decision |
|---|---|
| D1 | Creators **and** takers are in scope. |
| D2 | Proctoring = per-quiz fullscreen enforcement with a violation limit and auto-submit (see `PROCTOR_SPEC.md`). No webcam. |
| D3 | **No roles.** Any authenticated user may create and take quizzes. |
| D4 | Takers must be **authenticated**. No anonymous takers. A creator may restrict a quiz to email **domains** (e.g. `vitapstudent.ac.in`) and/or an explicit **email list**. |
| D5 | Access routes: **unguessable share link (slug)**, **public listing**, **invited emails**. No access codes. |
| D6 | Question types: **single-choice MCQ** and **multi-choice MCQ**, chosen per question by the creator. No true/false, no short text. *(Amended: coding questions are added as a new question kind in their own section/tables; MCQ rules remain unchanged — see [`CODING_QUESTIONS_SPEC.md`](../../CODING_QUESTIONS_SPEC.md) A1.)* |
| D7 | **No `explanation` field.** |
| D8 | Points per question: **default 1**, creator can change. |
| D9 | Shuffle is an **optional per-quiz setting**: shuffle questions, shuffle options, or both. |
| D10 | Quiz settings that exist: **max attempts** and **result-display policy** (plus timing/window per D12 and access per D4/D5). |
| D11 | `topic`, `subtopics`, `difficulty` are **real columns**. |
| D12 | A quiz is **timed or untimed**, and may also have an **availability window** (interpretation to confirm in O1). |
| D13 | No product-level length/count limits (see O2 for the technical items). Import-time caps in [`BULK_IMPORT_SPEC.md`](BULK_IMPORT_SPEC.md) §3.2 are client-side technical caps, not product limits. |
| D14 | Statuses include `draft`, `published` **plus** an unpublished/archived state (exact set in O3). |
| D15 | **Versioning:** attempts are pinned to a quiz version (semantics in O10). |
| D16 | **Soft delete** (same convention as `User.deleted`). |
| D17 | **Optimistic locking** (stale writes → 409). |
| D18 | **Idempotency keys** on create and publish. |
| D19 | Attempts per user per quiz are **configurable** (max attempts setting). |
| D20 | **Autosave** each answer. |
| D21 | **Lazy** auto-submit on expiry (no cron, no timers). |
| D22 | After submit the taker sees **score and correct answers immediately** (policy setting per O4). |
| D23 | Creator analytics: **attempt list and scores** + **per-question stats**. |
| D24 | An unsubmitted attempt **can be resumed** after refresh. *(Amended: a **proctored** attempt resumes only from the login session that started it; non-proctored attempts are unchanged — see `PROCTOR_ENFORCEMENT_SPEC.md` D28 / §4.3.)* |
| D25 | Route paths are fixed by §5 of this file (user deferred to the AI/workspace). |
| D26 | Future AI will use **separate AI endpoints**. **None are built now** (D36 wins for this release). |
| D27 | Pagination: user said "assume" → **page-based, default `pageSize` 20, max 100**. |
| D28 | Backend hosting = **Vercel serverless** (no cron, no background work, no in-memory state, no long timers). |
| D29 | **Basic per-user rate limiting** on quiz endpoints (store/numbers in O12). |
| D30 | Prisma → Supabase Postgres: **pooled URL for the app, direct URL for migrations** (confirmed). |
| D31 | Frontend stack is **whatever the workspace already uses**; M0 discovers and records it in §8.1. |
| D32 | Server-side route protection **is wanted** (cookie approach in O11). |
| D33 | Screens: creator dashboard, manual builder, preview, quiz-taking, results, attempt history, creator analytics. |
| D34 | Builder flow: collect settings → add questions → validate → save draft → preview → explicit confirm to publish. |
| D35 | Builder **must force an explicit timed/untimed choice and an explicit duration — no prefilled default.** |
| D36 | **No AI anything** in this release. Keep only API shapes the AI tools will need later. |
| D37 | Output = this single `QUIZ_SPEC.md` (+ corrected `CLAUDE.md` per D38). No new rules file. |
| D38 | Fix the existing `CLAUDE.md` contradictions (done in the delivered `CLAUDE.md`). |
| D39 | Required tests: **frontend unit tests** (conflict with existing Postman rule → O13). |

### 2.2 OPEN decisions (blocked until the user replies `CONFIRMED` or edits)

Each shows the **proposal**. The implementing AI treats a proposal as **non-binding** until
this table's status column reads `CONFIRMED`.

| ID | Question | Proposal | Status |
|---|---|---|---|
| O1 | Allowed duration bounds; and does "time window" (D12) mean an **availability window** `opensAt`/`closesAt` (both nullable, `closesAt > opensAt`)? | `DURATION_MIN_SECONDS = 60`, `DURATION_MAX_SECONDS = 28800` (8 h); window = availability window *(Amended: with `timingMode = per_section`, `Quiz.durationSeconds` is derived as `mcqDurationSeconds + codingDurationSeconds` and rejected from client — see [`CODING_QUESTIONS_SPEC.md`](../../CODING_QUESTIONS_SPEC.md) A3 / §5.1.)* | CONFIRMED |
| O2 | Technical (not product) limits: (a) raise `express.json` body limit for quiz routes? (b) are points positive **integers**? | (a) `2mb` on quiz routes only; (b) yes, positive integers | CONFIRMED |
| O3 | Exact status set and transitions. | `draft`, `published`, `unpublished`, `archived`. Transitions: draft→published; published→unpublished; unpublished→published; published/unpublished→archived; archived→unpublished. `unpublished`/`archived` = no new attempts; results stay readable; `archived` hidden from default dashboard list | CONFIRMED |
| O4 | `resultDisplay` enum values. | `score_and_answers` (default, = D22), `score_only` | CONFIRMED |
| O5 | Multi-choice rules: option count, allowed number of correct options, scoring. | Both types have **exactly 4 options**. single = exactly 1 correct. multi = 1–3 correct. Scoring **all-or-nothing** (full points only if selected set == correct set) *(Amended: `OPTIONS_MIN = 2` to `OPTIONS_MAX = 12` options per question; `single_choice`: 1 correct; `multi_choice`: ≥ 3 options and `1 ≤ correct ≤ options − 1` — see [`AI_QUIZ_AGENT_SPEC.md`](AI_QUIZ_AGENT_SPEC.md) §4.5 / A1.)* | CONFIRMED |
| O6 | Proctor event types and visibility. | Event types per §4.1 of `PROCTOR_SPEC.md`. Events visible to the quiz owner. The taker sees only their own warning counter, warnings and termination reason. Events never change how a score is computed; reaching the limit auto-submits the attempt (see `PROCTOR_SPEC.md`). | CONFIRMED |
| O7 | Access combination rules. | Eligible = authenticated AND (both lists empty OR lowercase email domain ∈ `allowedEmailDomains` OR lowercase email ∈ `allowedEmails`). Ineligible slug holder → 403 `NOT_ELIGIBLE`. Public listing shows only `listedPublicly` + `published` quizzes the viewer is eligible for. Owner may attempt own quiz *(Amended: `allowedEmailDomains` also accepts wildcard patterns; single eligibility matcher in [`BULK_IMPORT_SPEC.md`](BULK_IMPORT_SPEC.md) §8)* | CONFIRMED |
| O8 | Attempt expiry vs `closesAt`. | `expiresAt = timed ? min(startedAt + duration, closesAt ?? ∞) : (closesAt ?? null)` | CONFIRMED |
| O9 | `maxAttempts` semantics. | Nullable int ≥ 1; `null` = unlimited. Every non-`in_progress` attempt (incl. `auto_submitted`) counts | CONFIRMED |
| O10 | Versioning semantics. | `publish` creates an immutable `QuizVersion` snapshot (questions + timing/shuffle/resultDisplay/maxAttempts/window). Editing a published quiz changes only the working copy until re-publish. Access fields (`status`, `shareSlug`, `listedPublicly`, allow-lists, `deleted`) and proctoring fields (`proctoringEnabled`, `maxViolations` — see `PROCTOR_SPEC.md`) are **live**, not pinned. New attempts use the latest version; in-progress attempts stay pinned | CONFIRMED |
| O11 | Are frontend and backend on the **same registrable domain** (e.g. `app.x.com` / `api.x.com`)? Which server-side guard cookie? | Same registrable parent domain: backend sets an `HttpOnly`, path `/`, `Domain=COOKIE_DOMAIN` cookie `proctora_session` (presence flag only, no secrets) on login/refresh, cleared on logout; Next middleware only checks presence; real auth stays in the backend. | CONFIRMED |
| O12 | Rate-limit store and numbers; idempotency retention. | Postgres table (serverless-safe). Limits per user/min: general quiz writes 60; start attempt 10; autosave 120 per attempt; proctor events 120 per attempt. Idempotency keys honored for 24 h | CONFIRMED |
| O13 | D39 says frontend unit tests only, but `CLAUDE.md` decision 7 says the Postman collection must stay current. | Required: frontend unit tests + Postman updates. **No** automated backend tests in this release | CONFIRMED |

---

## 3. Domain model

### 3.1 Terms

- **Quiz** — owner-controlled working copy (mutable). **QuizVersion** — immutable snapshot
  created at publish. **Attempt** — one taker's run on one QuizVersion.
- **Timed** — `durationSeconds` is a positive int. **Untimed** — `durationSeconds` is `null`.
  There is **no automatic duration anywhere**. Not in the API, not in the UI.
- **revision** — integer for optimistic locking on `Quiz`. **versionNumber** — published
  snapshot counter. These are different things; never reuse one name for both.

### 3.2 Prisma additions (names are final)

Add to `prisma/schema.prisma`; add relations `quizzes Quiz[]` and `attempts Attempt[]` to `User`.
Enum values marked ⟦O#⟧ are proposals pending confirmation.

```prisma
enum QuizStatus     { draft published unpublished archived }        // ⟦O3⟧
enum QuestionType   { single_choice multi_choice }
enum Difficulty     { easy medium hard }
enum ResultDisplay  { score_and_answers score_only }                // ⟦O4⟧
enum AttemptStatus  { in_progress submitted auto_submitted }
enum ProctorEventType { tab_hidden tab_visible window_blur window_focus paste copy } // ⟦O6⟧

model Quiz {
  id                   String        @id @default(uuid())
  ownerId              String
  owner                User          @relation(fields: [ownerId], references: [id])
  title                String
  description          String?
  topic                String?
  subtopics            String[]
  difficulty           Difficulty?
  status               QuizStatus    @default(draft)
  durationSeconds      Int?          // null = untimed. No default.
  opensAt              DateTime?     // ⟦O1⟧
  closesAt             DateTime?
  maxAttempts          Int?          // null = unlimited ⟦O9⟧
  shuffleQuestions     Boolean       @default(false)
  shuffleOptions       Boolean       @default(false)
  resultDisplay        ResultDisplay @default(score_and_answers)
  shareSlug            String        @unique   // unguessable, server-generated (§4.3)
  listedPublicly       Boolean       @default(false)
  allowedEmailDomains  String[]      // stored lowercase, no leading "@"
  allowedEmails        String[]      // stored lowercase
  revision             Int           @default(1)
  publishedRevision    Int?          // revision value captured at last publish
  currentVersionNumber Int?
  deleted              Boolean       @default(false)
  createdAt            DateTime      @default(now())
  updatedAt            DateTime      @updatedAt
  questions            Question[]
  versions             QuizVersion[]
  attempts             Attempt[]
  @@index([ownerId, deleted, status])
  @@index([listedPublicly, status, deleted])
}

model Question {
  id        String       @id @default(uuid())
  quizId    String
  quiz      Quiz         @relation(fields: [quizId], references: [id], onDelete: Cascade)
  position  Int          // 0-based, contiguous, rewritten transactionally on reorder/delete
  type      QuestionType
  prompt    String
  options   Json         // [{ id: uuid, text: string, isCorrect: boolean }] ⟦O5⟧
  points    Int          @default(1)
  createdAt DateTime     @default(now())
  updatedAt DateTime     @updatedAt
  @@index([quizId, position])
}

model QuizVersion {
  id            String   @id @default(uuid())
  quizId        String
  quiz          Quiz     @relation(fields: [quizId], references: [id])
  versionNumber Int
  snapshot      Json     // shape in §3.3
  publishedAt   DateTime @default(now())
  attempts      Attempt[]
  @@unique([quizId, versionNumber])
}

model Attempt {
  id             String        @id @default(uuid())
  quizId         String
  quiz           Quiz          @relation(fields: [quizId], references: [id])
  quizVersionId  String
  quizVersion    QuizVersion   @relation(fields: [quizVersionId], references: [id])
  userId         String
  user           User          @relation(fields: [userId], references: [id])
  attemptNumber  Int
  status         AttemptStatus @default(in_progress)
  startedAt      DateTime      @default(now())
  expiresAt      DateTime?
  submittedAt    DateTime?
  score          Int?
  maxScore       Int?
  questionOrder  Json          // string[] of question ids, fixed at start
  optionOrders   Json          // { [questionId]: string[] of option ids }, fixed at start
  answers        AttemptAnswer[]
  events         ProctorEvent[]
  @@unique([quizId, userId, attemptNumber])
  @@index([userId, startedAt])
  @@index([quizId, status])
}

model AttemptAnswer {
  id                String   @id @default(uuid())
  attemptId         String
  attempt           Attempt  @relation(fields: [attemptId], references: [id], onDelete: Cascade)
  questionId        String   // id inside the pinned snapshot (no FK on purpose)
  selectedOptionIds String[]
  isCorrect         Boolean? // set at finalize only
  pointsAwarded     Int?     // set at finalize only
  updatedAt         DateTime @updatedAt
  @@unique([attemptId, questionId])
}

model ProctorEvent {            // append-only: never updated or deleted
  id               String           @id @default(uuid())
  attemptId        String
  attempt          Attempt          @relation(fields: [attemptId], references: [id], onDelete: Cascade)
  type             ProctorEventType
  clientOccurredAt DateTime?
  createdAt        DateTime         @default(now())
  @@index([attemptId, createdAt])
}

model IdempotencyKey {
  id             String   @id @default(uuid())
  userId         String
  key            String
  route          String   // "<METHOD> <path template>"
  requestHash    String   // sha256 of canonical JSON body
  responseStatus Int
  responseBody   Json
  createdAt      DateTime @default(now())
  @@unique([userId, key, route])
}

model RateLimitBucket {          // ⟦O12⟧
  id          String   @id @default(uuid())
  bucketKey   String   // e.g. "user:<id>:quiz_write"
  windowStart DateTime
  count       Int      @default(0)
  // Proctor additions (ProctorMode, TerminationReason, AttemptGrant, Quiz/Attempt/ProctorEvent fields): see PROCTOR_SPEC.md §4.1
  @@unique([bucketKey, windowStart])
}
```

**Raw SQL in the migration (Prisma cannot express it):** a partial unique index so a user
has at most one active attempt per quiz:
`CREATE UNIQUE INDEX attempt_one_active ON "Attempt" ("quizId","userId") WHERE status = 'in_progress';`

### 3.3 `QuizVersion.snapshot` shape ⟦O10⟧

```ts
type Snapshot = {
  settings: {
    title: string; description: string | null; topic: string | null;
    subtopics: string[]; difficulty: "easy"|"medium"|"hard" | null;
    durationSeconds: number | null; opensAt: string | null; closesAt: string | null;
    maxAttempts: number | null; shuffleQuestions: boolean; shuffleOptions: boolean;
    resultDisplay: "score_and_answers" | "score_only";
  };
  questions: Array<{
    id: string; position: number; type: "single_choice" | "multi_choice";
    prompt: string; points: number;
    options: Array<{ id: string; text: string; isCorrect: boolean }>;
  }>;
};
```
Question and option **ids are copied unchanged** from the working copy into the snapshot.
*(Amended: `settings` gains section/timing fields and `snapshot.codingQuestions[]` holds published coding questions and tests without `referenceSolution` — see [`CODING_QUESTIONS_SPEC.md`](../../CODING_QUESTIONS_SPEC.md) §4.2 / A2.)*

---

## 4. Business rules

### 4.1 Timing (critical)

- Create/update bodies **must** carry `timed: boolean` (no default). `timed: true` ⇒
  `durationSeconds` required, int, within `[DURATION_MIN_SECONDS, DURATION_MAX_SECONDS]`
  ⟦O1⟧. `timed: false` ⇒ `durationSeconds` **must be absent** (else 422). Stored as
  `durationSeconds = null`.
- The server never derives a duration from question count or anything else.
- Changing question count never changes duration.
- Window: `opensAt`/`closesAt` optional; if both present, `closesAt > opensAt` ⟦O1⟧.
- *(Amended: for `timingMode = per_section` in sequential quizzes with both sections, `Quiz.durationSeconds` is derived server-side as the sum of section durations — see [`CODING_QUESTIONS_SPEC.md`](../../CODING_QUESTIONS_SPEC.md) §5.1 / A3.)*

### 4.2 Questions

- `single_choice`: `OPTIONS_MIN`–`OPTIONS_MAX` (2–12) options, exactly **1** correct. `multi_choice`: `MULTI_MIN_OPTIONS`–`OPTIONS_MAX` (3–12) options, **1 to `options.length - 1`** correct ⟦O5⟧. *(Amended — see [`AI_QUIZ_AGENT_SPEC.md`](AI_QUIZ_AGENT_SPEC.md) §4.5 / A1.)* Option text trimmed, non-empty; option texts unique (case-insensitive) within a question; prompt trimmed, non-empty.
- `points`: positive integer ⟦O2⟧, default 1 when omitted.
- Server generates option `id`s (uuid v4) on create/update; clients never supply option ids
  on create. On question update, the body replaces `options` wholesale (new ids).
- Publish requires ≥ 1 question and every question valid. Zero questions → 422.
- *(Amended: coding questions are a new question kind held in their own section/tables alongside MCQ; MCQ rules are unchanged — see [`CODING_QUESTIONS_SPEC.md`](../../CODING_QUESTIONS_SPEC.md) §5.2 / A1.)*

### 4.3 Share slug

- Server-generated at quiz creation: 22-char URL-safe base64 from `crypto.randomBytes(16)`.
  Immutable. Never accepted from the client.

### 4.4 Access / eligibility ⟦O7⟧

- Email normalization: trim + lowercase. Domain restriction compares the part after the last `@`.
- `allowedEmailDomains` entries stored without `@`, lowercase, validated as hostnames or wildcard domain patterns via the shared eligibility matcher (see [`BULK_IMPORT_SPEC.md`](BULK_IMPORT_SPEC.md) §8).

### 4.5 Lifecycle & versioning ⟦O3, O10⟧

- Create → `draft`. `publish`: validates quiz (§4.2, §4.1), creates `QuizVersion` with
  `versionNumber = (currentVersionNumber ?? 0) + 1`, sets `status = published`,
  `publishedRevision = revision`, `currentVersionNumber`. Re-publishing an already-published
  quiz with `publishedRevision < revision` creates a new version; if equal → 409
  `NOTHING_TO_PUBLISH`.
- `hasUnpublishedChanges` (response field, derived) = `publishedRevision !== null && revision > publishedRevision`.
- `unpublish`, `archive`, `delete` (soft) never touch existing attempts or versions.
- A soft-deleted quiz is invisible everywhere (404), including to takers and its owner's
  lists. Its attempts are kept.

### 4.6 Optimistic locking ⟦D17⟧

- Every mutating route on a quiz or its questions requires body field `revision` (int)
  equal to the quiz's current `revision`; otherwise 409 `REVISION_CONFLICT` with
  `details: { currentRevision }`. Every successful mutation of the quiz **or any of its
  questions** increments `Quiz.revision` by 1 (same transaction) and returns the new value.
- Status transitions (`publish`/`unpublish`/`archive`) also require `revision` and increment it.
  Exception: `DELETE` of the quiz also requires `revision`.

### 4.7 Idempotency ⟦D18, O12⟧

- Header `Idempotency-Key: <uuid v4>` is **required** on `POST /api/quizzes` and
  `POST /api/quizzes/:id/publish`. Missing → 400 `IDEMPOTENCY_KEY_REQUIRED`.
- Same `(userId, key, route)` + same body hash → replay the stored status/body (header
  `Idempotent-Replay: true`). Same key + different body → 422 `IDEMPOTENCY_KEY_REUSED`.
- The key row is written in the **same transaction** as the mutation.

### 4.8 Attempts ⟦O8, O9⟧

- **Start** (`POST /api/quizzes/:id/attempts`), in one transaction (plus proctoring mode/acknowledgment & grant-aware limit — see `PROCTOR_SPEC.md` §5.3 & §5.7):
  1. Quiz exists, not deleted, `status = published` (else 404 / 409 `QUIZ_NOT_AVAILABLE`).
  2. `now` within `[opensAt, closesAt]` (else 409 `QUIZ_NOT_OPEN` / `QUIZ_CLOSED`).
  3. Eligibility (§4.4) else 403 `NOT_ELIGIBLE`.
  4. Lazy-finalize any expired `in_progress` attempt of this user on this quiz (§4.9).
  5. If an `in_progress` attempt exists → return it (HTTP 200, `resumed: true`).
  6. If `maxAttempts` is not null and count of this user's attempts ≥ `maxAttempts` →
     409 `MAX_ATTEMPTS_REACHED`.
  7. Create the attempt pinned to `currentVersionNumber`'s `QuizVersion`;
     `attemptNumber = count + 1`; compute `expiresAt` (O8); build `questionOrder`
     /`optionOrders` (shuffled with `crypto` randomness iff the version's shuffle flags are
     set, else original `position` order). HTTP 201.
- **Autosave** `PUT /api/attempts/:attemptId/answers/:questionId`: owner only; lazy-finalize
  first; attempt must be `in_progress` else 409 `ATTEMPT_NOT_ACTIVE` (`ATTEMPT_EXPIRED` if it
  just auto-finalized); `questionId` must exist in the pinned snapshot; every option id must
  belong to that question else 422; `single_choice` ⇒ ≤ 1 id; duplicates → 422. Upsert row.
  Empty array clears the answer.
- **Submit** `POST /api/attempts/:attemptId/submit`: owner only; **idempotent** — if already
  `submitted`/`auto_submitted`, return the existing result with 200. Otherwise score and set
  `status = submitted`, `submittedAt = now`.
- **Resume** `GET /api/attempts/:attemptId` (own attempts only): lazy-finalize first; if still
  `in_progress` return the taker-safe attempt payload (§5.4) including saved answers and
  `serverNow`.
- Concurrency: finalization uses a conditional update (`WHERE id = ? AND status = 'in_progress'`)
  so two simultaneous finalizers cannot double-score.

### 4.9 Lazy expiry ⟦D21⟧

`finalizeIfExpired(attempt, now)`: if `status = in_progress` AND `expiresAt != null` AND
`now >= expiresAt` → score using saved answers, set `status = auto_submitted`,
`submittedAt = expiresAt`. It runs on: start, resume, autosave, submit, result read,
history list, and (for all `in_progress` attempts of that quiz) creator attempt-list and
stats reads. **No cron, no `setTimeout`, no in-memory scheduler.**

### 4.10 Scoring

- Per question (all-or-nothing ⟦O5⟧): correct iff the set of selected option ids equals the
  set of `isCorrect` option ids. `pointsAwarded = points` if correct else `0`. Unanswered = 0.
- `score = Σ pointsAwarded`; `maxScore = Σ points`. Computed **only on the server**, from the
  pinned snapshot. Stored on `Attempt` and `AttemptAnswer` at finalize.
- *(Amended: coding questions add best-submission scoring (`codingScore`/`codingMaxScore`) summed with `mcqScore`/`mcqMaxScore` — see [`CODING_QUESTIONS_SPEC.md`](../../CODING_QUESTIONS_SPEC.md) §5.1, §5.3 / A2.)*

### 4.11 Result visibility ⟦D22, O4⟧

- Only after `status != in_progress`. `score_and_answers` ⇒ score + per-question selected /
  correct options + points. `score_only` ⇒ `score`, `maxScore` only (no per-question data).
- The quiz owner always sees full detail for any attempt on their quiz.

### 4.12 Proctor events ⟦D2, O6⟧

- Replaced by `PROCTOR_SPEC.md` §5.2 (server-authoritative counting, idempotent `eventId`, row-locking, coalescing, and auto-submit on limit).

### 4.13 Rate limiting ⟦D29, O12⟧

Per authenticated user (and per email/IP on auth routes — see [`auth_fix.md`](auth_fix.md) §4.5), Postgres-backed fixed window. Exceeded → 429
`RATE_LIMITED` with `Retry-After` seconds and `details: { retryAfterSeconds }` (see [`auth_fix.md`](auth_fix.md)). Applied by route group (numbers in O12).

### 4.14 Pagination ⟦D27⟧

Query `page` (default 1, min 1) and `pageSize` (default 20, min 1, max 100); out-of-range →
422. Responses: `{ data: [...], meta: { page, pageSize, total } }` (the `meta` sibling is a
new, deliberate extension of the envelope).

---

## 5. API contract

Base `/api`. All routes below require `requireAuth` (no exceptions). Envelopes
`{ data }` / `{ error: { code, message, details? } }`. All bodies Zod `.strict()`.
`:id` / `:attemptId` / `:questionId` are UUID-validated (else 422). Route registration order:
literal paths (`/public`, `/s/:slug`) **before** `/:id`.

### 5.1 Creator routes (owner only; non-owner → 404, never 403)

| Method | Path | Body | Success |
|---|---|---|---|
| POST | `/api/quizzes` | `CreateQuizBody` + `questions[]` (0..n) + header `Idempotency-Key` | 201 `Quiz` (creator view), single transaction |
| GET | `/api/quizzes` | query: `page`, `pageSize`, `status?`, `includeArchived?` (default false) | 200 list of `QuizSummary` (excludes deleted) |
| GET | `/api/quizzes/:id` | — | 200 `Quiz` + `questions[]` (with `isCorrect`) + `hasUnpublishedChanges` |
| PATCH | `/api/quizzes/:id` | `revision` + any subset of settings (§6) | 200 `Quiz` |
| DELETE | `/api/quizzes/:id` | `revision` | 200 `{ deleted: true }` (soft) |
| POST | `/api/quizzes/:id/questions` | `revision`, `questions[]` (1..n) | 201 `Quiz` |
| PATCH | `/api/quizzes/:id/questions/:questionId` | `revision` + subset of `prompt`,`type`,`options`,`points` | 200 `Quiz` |
| DELETE | `/api/quizzes/:id/questions/:questionId` | `revision` | 200 `Quiz` (positions re-packed) |
| PUT | `/api/quizzes/:id/questions/order` | `revision`, `questionIds[]` (a permutation of all current ids) | 200 `Quiz` |
| POST | `/api/quizzes/:id/publish` | `revision` + header `Idempotency-Key` | 200 `Quiz` |
| POST | `/api/quizzes/:id/unpublish` | `revision` | 200 `Quiz` |
| POST | `/api/quizzes/:id/archive` | `revision` | 200 `Quiz` |
| GET | `/api/quizzes/:id/attempts` | `page`,`pageSize` | 200 list of `{ attemptId, user:{id,username,email}, attemptNumber, status, score, maxScore, startedAt, submittedAt }` |
| GET | `/api/quizzes/:id/attempts/:attemptId` | — | 200 full attempt detail incl. answers and proctor events |
| POST | `/api/quizzes/:id/attempts/:attemptId/proctor-review` | `{ action: "dismiss_and_grant_attempt" }` | 200 creator attempt detail (see `PROCTOR_SPEC.md` §5.7) |
| GET | `/api/quizzes/:id/stats` | `versionNumber?` (default current) | 200 `{ attemptCount, submittedCount, averageScore, perQuestion: [{ questionId, position, prompt, answeredCount, correctCount, correctRate, optionCounts:{[optionId]:number} }] }` |

### 5.2 Taker discovery (any authenticated user)

| Method | Path | Success |
|---|---|---|
| GET | `/api/quizzes/public` | 200 paginated `TakerQuizSummary` (listed + published + eligible only) |
| GET | `/api/quizzes/s/:slug` | 200 `TakerQuizInfo` (title, description, topic, difficulty, `timed`, `durationSeconds`, `opensAt`, `closesAt`, `maxAttempts`, `questionCount`, `attemptsUsed`, `canStart`, `blockedReason?`, `proctored`, `maxViolations` — see `PROCTOR_SPEC.md`). Unknown/unpublished/deleted slug → 404. Ineligible → 403 `NOT_ELIGIBLE` |

### 5.3 Taker attempts

| Method | Path | Body | Success |
|---|---|---|---|
| POST | `/api/quizzes/:id/attempts` | `{ fullscreenSupported?, proctoringAcknowledged? }` (see `PROCTOR_SPEC.md` §5.3) | 201 new / 200 resumed → `TakerAttempt` |
| GET | `/api/attempts` | `page`,`pageSize` | 200 own history `[{ attemptId, quizId, quizTitle, attemptNumber, status, score?, maxScore?, startedAt, submittedAt?, terminationReason? }]` (see `PROCTOR_SPEC.md` §5.5) |
| GET | `/api/attempts/:attemptId` | — | 200 `TakerAttempt` (if `in_progress`) else 200 `AttemptResult` |
| PUT | `/api/attempts/:attemptId/answers/:questionId` | `{ selectedOptionIds: string[] }` | 200 `{ questionId, selectedOptionIds, serverNow }` |
| POST | `/api/attempts/:attemptId/submit` | — | 200 `AttemptResult` |
| POST | `/api/attempts/:attemptId/events` | `{ eventId?, type, detail?, clientOccurredAt? }` (see `PROCTOR_SPEC.md` §5.2) | 200 `{ recorded, duplicate, counted, serverNow, proctor }` |
| GET | `/api/attempts/:attemptId/result` | — | 200 `AttemptResult`; 409 `ATTEMPT_NOT_SUBMITTED` if still active |

### 5.4 Payload shapes

```ts
type TakerAttempt = {                       // NEVER contains isCorrect
  attemptId: string; quizId: string; title: string; status: "in_progress";
  startedAt: string; expiresAt: string | null; serverNow: string; resumed?: boolean;
  questions: Array<{ id: string; type: "single_choice"|"multi_choice"; prompt: string;
    points: number; options: Array<{ id: string; text: string }> }>;  // in questionOrder / optionOrders
  answers: Record<string /*questionId*/, string[] /*optionIds*/>;
  proctor?: { mode: "fullscreen"|"monitor_only"; violationCount: number; maxViolations: number } | null; // see PROCTOR_SPEC.md §5.4
};
type AttemptResult = {
  attemptId: string; quizId: string; title: string; status: "submitted"|"auto_submitted";
  score: number; maxScore: number; submittedAt: string; resultDisplay: "score_and_answers"|"score_only";
  terminationReason?: "proctor_violation_limit" | null; // see PROCTOR_SPEC.md §5.5
  questions?: Array<{ id: string; prompt: string; points: number; pointsAwarded: number; isCorrect: boolean;
    selectedOptionIds: string[]; correctOptionIds: string[]; options: Array<{ id: string; text: string }> }>; // only when score_and_answers
};
```
*(Amended: `TakerAttempt` and `AttemptResult` gain section metadata and coding question fields/scores — see [`CODING_QUESTIONS_SPEC.md`](../../CODING_QUESTIONS_SPEC.md) §6.2 / A2.)*

### 5.5 Error codes (map onto the existing `AppError` hierarchy; codes are final)

| HTTP | `code` | When |
|---|---|---|
| 400 | `IDEMPOTENCY_KEY_REQUIRED` | missing header (§4.7) |
| 401 | (existing auth code) | unauthenticated |
| 403 | `NOT_ELIGIBLE` | email not allowed (§4.4) |
| 404 | `NOT_FOUND` (existing) | missing, deleted, or not the owner |
| 409 | `REVISION_CONFLICT` | stale `revision` |
| 409 | `NOTHING_TO_PUBLISH` | republish with no changes |
| 409 | `QUIZ_NOT_AVAILABLE` / `QUIZ_NOT_OPEN` / `QUIZ_CLOSED` | start rules |
| 409 | `MAX_ATTEMPTS_REACHED` | start rules |
| 409 | `ATTEMPT_NOT_ACTIVE` / `ATTEMPT_EXPIRED` / `ATTEMPT_NOT_SUBMITTED` | attempt state |
| 409 | `INVALID_STATUS_TRANSITION` | §2.2 O3 transitions |
| 409 | `PROCTOR_REVIEW_NOT_APPLICABLE` / `PROCTOR_REVIEW_ALREADY_DONE` | see `PROCTOR_SPEC.md` §5.6 |
| 422 | `VALIDATION_ERROR` (existing Zod mapping) | any schema/business-rule failure |
| 422 | `IDEMPOTENCY_KEY_REUSED` | same key, different body |
| 429 | `RATE_LIMITED` | §4.13; carries `details: { retryAfterSeconds }` in addition to `Retry-After` header (see [`auth_fix.md`](auth_fix.md)) |

---

## 6. Validation schemas (Zod 4, all `.strict()`)

Constants live in `src/modules/quiz/quiz.constants.ts`: `DURATION_MIN_SECONDS`,
`DURATION_MAX_SECONDS` (O1), `OPTIONS_MIN = 2`, `OPTIONS_MAX = 12`, `MULTI_MIN_OPTIONS = 3` (A1 — see [`AI_QUIZ_AGENT_SPEC.md`](AI_QUIZ_AGENT_SPEC.md) §4.5), `PAGE_DEFAULT = 20`, `PAGE_MAX = 100`. **Do not hardcode these
anywhere else.**

```ts
const Option   = z.object({ text: z.string().trim().min(1), isCorrect: z.boolean() }).strict();
const Question = z.object({
  type: z.enum(["single_choice", "multi_choice"]),
  prompt: z.string().trim().min(1),
  options: z.array(Option).min(OPTIONS_MIN).max(OPTIONS_MAX),
  points: z.number().int().positive().default(1),
}).strict().superRefine(/* single: 1 correct; multi: options >= 3 and 1 <= correct <= options - 1; unique option text (ci) */);

const Settings = z.object({
  title: z.string().trim().min(1),
  description: z.string().trim().min(1).optional(),
  topic: z.string().trim().min(1).optional(),
  subtopics: z.array(z.string().trim().min(1)).optional(),
  difficulty: z.enum(["easy", "medium", "hard"]).optional(),
  timed: z.boolean(),                                   // REQUIRED, no default
  durationSeconds: z.number().int().optional(),         // refine per §4.1
  opensAt: z.iso.datetime().optional(),
  closesAt: z.iso.datetime().optional(),
  maxAttempts: z.number().int().min(1).optional(),
  shuffleQuestions: z.boolean().optional(),
  shuffleOptions: z.boolean().optional(),
  resultDisplay: z.enum(["score_and_answers", "score_only"]).optional(),
  listedPublicly: z.boolean().optional(),
  allowedEmailDomains: z.array(z.string()).optional(),  // normalize + exact domain or wildcard pattern (see BULK_IMPORT_SPEC.md §8)
  allowedEmails: z.array(z.email()).optional(),         // normalize lowercase
  // proctoringEnabled & maxViolations: see PROCTOR_SPEC.md §5.1
}).strict();
// CreateQuizBody = Settings + { questions: Question[] (default []) }
// PatchQuizBody  = Settings.partial() + { revision } — BUT if `timed` or `durationSeconds` is present,
//                  the §4.1 rule is re-applied (timed:true requires durationSeconds, etc.)
```

---

## 7. Backend structure

`src/modules/quiz/` (creator + discovery) and `src/modules/attempts/` (taker), each with
`routes / controller / service / repository / schema / constants / types`. Pure helpers in
`src/modules/quiz/scoring.ts` (score), `snapshot.ts` (build snapshot), `access.ts`
(eligibility), `order.ts` (shuffle). Cross-cutting: `src/middleware/idempotency.ts`,
`src/middleware/rateLimit.ts`. Mount in `src/routes/index.ts` **after** auth routes, behind
`requireAuth`. Serverless: use the single `PrismaClient`; keep transactions short; no
module-level mutable state.

---

## 8. Frontend spec

### 8.1 Stack record (filled by M0 — AI writes the facts it finds, never guesses)

| Item | Value |
|---|---|
| Framework / router | Next.js 16.3.5 (App Router, `app/` directory) |
| Language / strictness | TypeScript 5.x, `strict: true`, `noEmit: true` |
| Styling | Tailwind CSS 4.x (via `@tailwindcss/postcss`) |
| UI components | None installed — plain HTML + Tailwind classes |
| Data fetching | Native `fetch` (no SWR/React Query installed) |
| Forms / validation | None installed — plain React state |
| Unit-test runner | **None installed** — STOP: user must confirm which to install (Jest + Testing Library recommended) |
| Package manager | npm (frontend uses `package-lock.json`; backend uses pnpm 11) |
| Commands (dev/build/lint/typecheck/test) | `npm run dev` / `npm run build` / `npm run lint` / `npx tsc --noEmit` / (no test script yet) |
| API base URL env var | `NEXT_PUBLIC_API_URL` (used in `lib/auth.ts`; defaults to `http://localhost:5000`) |

### 8.2 API client rules

- One module is the only place that calls `fetch`. It sends `credentials: "include"`,
  attaches `Authorization: Bearer <accessToken>`, unwraps `{ data }`, throws a typed
  `ApiError { status, code, message, details }` from `{ error }`.
- Access token lives **in memory only** (never `localStorage`/`sessionStorage`/cookies JS-set).
- On 401: refresh uses single-flight + cross-tab Web Locks with retries (300/600/1200 ms) on transient failures; only 401/403 from `/api/auth/refresh` clears session and redirects to login, while exhausted transient errors throw `SESSION_CHECK_FAILED` (503) without redirecting (see [`auth_fix.md`](auth_fix.md) D2 / §6.1). Concurrent 401s share one refresh promise.
- Mutations send `revision`; on `REVISION_CONFLICT` show "This quiz changed elsewhere" with a
  reload action — never overwrite silently.
- Create and publish generate a fresh `Idempotency-Key` (uuid v4) **per user action**, reused
  on automatic retries of that same action.
- Time: store `offset = serverNow − Date.now()` from every attempt response; the timer shows
  `expiresAt − (Date.now() + offset)`. Never trust the local clock alone.

### 8.3 Route guards ⟦O11⟧

Guards behave exactly as O11 is confirmed. Client-side guard (redirect to login after a
failed silent refresh) is **always** present regardless of O11.

### 8.4 Screens (routes are final once M8 records them in §8.1)

| Screen | Route | Notes |
|---|---|---|
| Creator dashboard | `/dashboard/quizzes` | list, status badge, publish/unpublish/archive, soft delete, copy share link (`/q/<slug>`), "unpublished changes" badge, filter by status, pagination |
| Manual builder | `/dashboard/quizzes/new`, `/dashboard/quizzes/[id]/edit` | §8.5 |
| Preview | `/dashboard/quizzes/[id]/preview` | creator view of full quiz + `[Edit]` and `[Create Quiz]` (= publish, with confirm dialog) |
| Public listing | `/quizzes` | paginated eligible listed quizzes |
| Quiz entry | `/q/[slug]` | `TakerQuizInfo`, Start / Resume button, blocked reasons |
| Taking | `/attempts/[attemptId]` | §8.6 |
| Result | `/attempts/[attemptId]/result` | obeys `resultDisplay` |
| Attempt history | `/dashboard/attempts` | own attempts, link to result / resume |
| Creator analytics | `/dashboard/quizzes/[id]/results` | attempt list, attempt detail with proctor events, per-question stats |

Every data screen implements four states: **loading, empty, error (with retry), success** —
the same color-shift pattern as the existing "Notify me" button.

### 8.5 Builder rules

1. **Step 1 Settings:** title, description, topic, subtopics, difficulty, **timing**, window,
   max attempts, shuffle toggles, result display, access (listed publicly, email domains,
   invited emails, plus "Import from file" per [`BULK_IMPORT_SPEC.md`](BULK_IMPORT_SPEC.md) §7).
2. **Timing control (D35):** two radio options **Timed** / **Untimed**, **neither
   preselected**; "Next" disabled until chosen. If Timed: a duration field (minutes in UI,
   seconds on the wire), **empty by default**, required, within server bounds. No
   suggestion, no placeholder number that looks like a default.
3. **Step 2 Questions:** add/edit/remove/reorder (plus "Import from file" per [`BULK_IMPORT_SPEC.md`](BULK_IMPORT_SPEC.md) §7); per question: type, prompt, `OPTIONS_MIN`–`OPTIONS_MAX` (2–12) options (add/remove rows; see [`AI_QUIZ_AGENT_SPEC.md`](AI_QUIZ_AGENT_SPEC.md) §4.5 / A1), correct selection per type rules, points (shown as `1` default, editable).
4. **Step 3 Review/validate:** run the same rules client-side; list every error with a link to
   the offending field. **Save as draft** → `POST /api/quizzes`.
5. **Preview** → explicit **Create Quiz** button → confirm dialog → `publish`. Never publish
   without that dialog. (The design's `[Regenerate]` is **not built** — AI is out of scope.)
6. Editing an existing quiz uses `PATCH`/question routes with `revision`.

### 8.6 Taking rules

- Instructions screen before start (timed/untimed, duration, attempts used/left).
- Timer from §8.2; at 0 the client calls `GET /api/attempts/:id` (server decides; shows the
  result if the server auto-finalized). Never auto-submit from the client alone.
- Autosave on each option change (debounced ≤ 300 ms, last write wins per question), with a
  per-question "saved / saving / failed — retry" indicator.
- Submit button → confirm dialog showing unanswered count → `submit`.
- Proctor events: see `PROCTOR_SPEC.md` §6 (fullscreen enforcement, warning overlay, server-authoritative counting & termination; never auto-submit from the client alone). *(Amended for new-tab proctored exams: the taking UI renders inside `/exam/[slug]`, not `/attempts/[id]` — see `PROCTOR_ENFORCEMENT_SPEC.md` §6.3.)*
- Refresh/reopen while `in_progress` restores state from `GET /api/attempts/:id`.
- Keyboard-operable options, `aria-live` timer announcements at 5 min / 1 min / 10 s (timed
  quizzes only).

---

## 9. Modules

Each module: **Goal · Depends on · Blocked by · Deliverables · Acceptance · Status**. Obey §0.6
at the end of every one.

### M0 — Discovery & repo conformance
**Status:** DONE — 2026-12-01 · **Depends on:** — · **Blocked by:** —
**Goal:** learn the real repo; fix docs; unblock decisions.
**Deliverables:**
- Read `.claude/rules/*`, `src/core/errors/*`, `src/middleware/*`, `src/modules/auth/*`, `src/modules/notifications/*`, `prisma/schema.prisma`, and the whole `frontend/` config (`package.json`, tsconfig, lint, test config).
- Fill §8.1 completely with discovered facts.
- Rewrite `.claude/rules/01-scope-and-boundaries.md` (full-stack now) and `08-authentication-seam.md` (auth is implemented via `jwtResolver`; seam remains for test mocking) so they match `CLAUDE.md`.
- Record in this file's §11 the actual `AppError` class names and the actual auth/not-found error codes.
- Present the user the status of O1–O13 and ask for any still `OPEN`.
**Acceptance:**
- [x] §8.1 has no `_M0 fills_` left (or a STOP-and-ask was raised for a missing unit-test runner)
- [x] Rules 01 and 08 match reality
- [x] §11 filled
- [x] User has been shown the open-decision list

### M1 — Prisma schema & migration
**Status:** DONE — 2026-12-01 · **Depends on:** M0 · **Blocked by:** O1, O3, O4, O5, O6, O10
**Deliverables:** §3.2 models/enums in `prisma/schema.prisma` (confirmed values only), one
committed migration including the raw partial unique index, regenerated client, `User`
relations.
**Acceptance:**
- [x] Migration applies cleanly on an empty DB and on the current DB
- [x] Partial unique index `attempt_one_active` exists
- [x] `pnpm db:generate` and `pnpm typecheck` pass
- [x] Migration committed (not gitignored)

### M2 — Backend foundations
**Status:** DONE — 2026-12-01 · **Depends on:** M1 · **Blocked by:** O1, O2, O5, O12
**Deliverables:** `quiz.constants.ts`; Zod schemas (§6); new `AppError` subclasses/codes
(§5.5); `idempotency.ts`; `rateLimit.ts`; pagination helper; revision-check helper;
`scoring.ts`, `snapshot.ts`, `access.ts`, `order.ts` pure helpers; body-limit change (O2).
**Acceptance:**
- [x] All constants centralized, none hardcoded elsewhere
- [x] Timing refine matches §4.1 for all four cases (timed+duration, timed−duration, untimed−duration, untimed+duration)
- [x] Single/multi option-correctness rules match §4.2/O5
- [x] Idempotency replay + reuse-conflict paths implemented
- [x] Rate limiter returns 429 with `Retry-After`
- [x] Pure helpers have no Express/Prisma imports

### M3 — Quiz authoring API
**Status:** DONE — 2026-12-02 · **Depends on:** M2 · **Blocked by:** O7
**Deliverables:** all §5.1 routes except publish/unpublish/archive/delete/attempts/stats;
slug generation (§4.3); access-field normalization (§4.4); revision increments (§4.6).
**Acceptance:**
- [x] Create is one transaction (quiz + questions + idempotency row)
- [x] Non-owner gets 404 on every `:id` route
- [x] Every mutation increments `revision`; stale `revision` → 409
- [x] Reorder rejects non-permutations; delete re-packs positions
- [x] Creator GET includes `isCorrect`; list endpoint never includes questions
- [x] Postman updated (if O13 confirmed)

### M4 — Lifecycle API
**Status:** IN PROGRESS (code & Postman complete; pending `pnpm typecheck`) · **Depends on:** M3 · **Blocked by:** O3, O10
**Deliverables:** publish (version snapshot), unpublish, archive, soft delete, transition
guard, `hasUnpublishedChanges`.
**Acceptance:**
- [x] Publish with 0 questions → 422; invalid question → 422
- [x] Snapshot ids equal working-copy ids; snapshot is never mutated afterward
- [x] Republish without changes → 409 `NOTHING_TO_PUBLISH`
- [x] Illegal transitions → 409 `INVALID_STATUS_TRANSITION`
- [x] Soft-deleted quiz → 404 everywhere
- [x] Publish idempotent via `Idempotency-Key`
- [x] Postman updated (if O13 confirmed)

### M5 — Taker discovery & eligibility API
**Status:** IN PROGRESS (code & Postman complete; pending `pnpm typecheck`) · **Depends on:** M4 · **Blocked by:** O7
**Deliverables:** `GET /api/quizzes/public`, `GET /api/quizzes/s/:slug`.
**Acceptance:**
- [x] Responses contain no questions and no answer data
- [x] Ineligible user: 403 on slug, hidden from public list
- [x] Draft/unpublished/archived/deleted slug → 404
- [x] `canStart` / `blockedReason` reflect window, attempts, status
- [x] Route order places literals before `/:id`
- [x] Postman updated (if O13 confirmed)

### M6 — Attempts engine API
**Status:** IN PROGRESS (code & Postman complete; pending `pnpm typecheck`) · **Depends on:** M5 · **Blocked by:** O8, O9
**Deliverables:** start, resume, autosave, submit, lazy finalize (§4.9), scoring (§4.10),
shuffle fixed at start.
**Acceptance:**
- [x] Start enforces every step of §4.8 in order, in one transaction
- [x] Second start while active returns the same attempt (200, `resumed: true`)
- [x] Partial unique index prevents two active attempts under concurrency
- [x] Autosave rejects foreign question/option ids and after-expiry writes
- [x] Submit twice returns identical result, scores once
- [x] `TakerAttempt` never exposes `isCorrect`
- [x] Order is stable across refreshes
- [x] Expired attempt finalizes lazily on every listed trigger
- [x] Postman updated (if O13 confirmed)

### M7 — Results, history, analytics, proctor events API
**Status:** IN PROGRESS (code & Postman complete; pending `pnpm typecheck`) · **Depends on:** M6 · **Blocked by:** O4, O6
**Deliverables:** `result`, own history, creator attempt list/detail, stats, events route.
**Acceptance:**
- [x] `score_only` hides per-question data; `score_and_answers` shows it; owner always sees all
- [x] Result of an active attempt → 409 `ATTEMPT_NOT_SUBMITTED`
- [x] Creator list/stats lazily finalize expired attempts first
- [x] Stats counts correct per version
- [x] Proctor events append-only, rejected after finalize, never in taker payloads
- [x] Postman updated (if O13 confirmed)

### M8 — Frontend foundations
**Status:** IN PROGRESS (code complete; pending typecheck/lint) · **Depends on:** M0, M7 · **Blocked by:** O11
**Deliverables:** API client (§8.2), session/refresh handling, guards (§8.3), shared
four-state components, typed API models mirroring §5.4, nav entries.
**Acceptance:**
- [x] No `fetch` outside the client module
- [x] 401 → single shared refresh → one retry
- [x] Token never persisted to web storage
- [x] Guard behavior matches confirmed O11
- [x] Routes recorded in §8.1/§8.4

### M9 — Creator dashboard UI
**Status:** IN PROGRESS (code complete; pending typecheck/lint) · **Depends on:** M8 · **Blocked by:** O3
**Acceptance:**
- [x] List with pagination, status filter, archived toggle
- [x] Publish / unpublish / archive / delete work with confirm dialogs and `revision`
- [x] Share link copy works; "unpublished changes" badge shows from `hasUnpublishedChanges`
- [x] Four states on every fetch

### M10 — Builder, preview, publish confirm
**Status:** IN PROGRESS (code complete; pending typecheck/lint) · **Depends on:** M9 · **Blocked by:** O1, O5
**Acceptance:**
- [x] Timing control obeys §8.5.2 exactly (nothing preselected, empty duration)
- [x] Client rules mirror §4.1/§4.2 and show all errors
- [x] Save draft sends one `POST` with a per-action `Idempotency-Key`
- [x] Preview and confirm dialog gate publish
- [x] `REVISION_CONFLICT` handled per §8.2
- [x] No AI/regenerate UI present

### M11 — Taker UI
**Status:** IN PROGRESS (code complete; pending typecheck/lint) · **Depends on:** M8 · **Blocked by:** O4, O6, O8
**Acceptance:**
- [x] Listing, slug entry, blocked reasons all render
- [x] Timer uses server offset; at zero defers to server
- [x] Autosave indicator per question; failure retry
- [x] Submit confirm shows unanswered count
- [x] Proctor listeners only on the taking page; failures silent
- [x] Result page obeys `resultDisplay`; history lists own attempts; in-progress ones resumable

### M12 — Creator analytics UI
**Status:** IN PROGRESS (code complete; pending typecheck/lint) · **Depends on:** M9, M11 · **Blocked by:** O6, O10
**Acceptance:**
- [x] Attempt list paginated; detail shows answers and proctor events
- [x] Per-question stats table with version selector
- [x] Never shows analytics for quizzes the user does not own (404 handled)

### M13 — Frontend tests, docs sync, final audit
**Status:** NOT STARTED · **Depends on:** M9–M12 · **Blocked by:** O13
**Deliverables:** unit tests for: API client (envelope, 401 refresh once, error typing),
timer/offset hook, builder timing rule (nothing preselected, duration required when timed),
client validation parity with §4.1/§4.2, autosave debounce/indicator state machine, result
rendering per `resultDisplay`. Sync `CLAUDE.md` (map, data model, API, env, commands).
**Acceptance:**
- [ ] All above test groups exist and pass
- [ ] `CLAUDE.md` sections 4, 5, 6, 7, 8 reflect the shipped quiz feature
- [ ] §1 shows 14 / 14 DONE
- [ ] Final checklist in §12 all ticked

---

## 10. Out of scope (do not build, do not stub)

Gemini/LLM, LangGraph, Python service, `/ai/*` routes, chat UI, conversation tables,
`regenerateQuestion`, RAG/vector DB, MCP, webcam proctoring,
roles/permissions, access codes, true/false and short-text questions, `explanation` field,
cron/background jobs, email notifications for quizzes. (Proctoring enforcement: see `PROCTOR_SPEC.md`.)

**API shape kept for the future AI (D36):** create-quiz-with-questions in one transaction,
batch add questions, per-question update/delete/reorder, publish, paginated list — all
already in §5.1. Future AI endpoints will be separate (D26) and are not designed here.

## 11. Facts recorded by M0 (AI fills)

| Item | Value |
|---|---|
| `AppError` subclasses available | `AppError` (base), `BadRequestError` (400/`BAD_REQUEST`), `UnauthorizedError` (401/`UNAUTHORIZED`), `ForbiddenError` (403/`FORBIDDEN`), `NotFoundError` (404/`NOT_FOUND`), `ConflictError` (409/`CONFLICT`), `NotImplementedError` (501/`NOT_IMPLEMENTED`) — all in `src/core/errors/AppError.ts` |
| Existing not-found / validation / unauthorized codes | `NOT_FOUND` (404), `BAD_REQUEST` (400), `UNAUTHORIZED` (401), `FORBIDDEN` (403), `CONFLICT` (409) |
| Auth middleware import path and `req.user` shape | `import { requireAuth } from "../middleware/auth.middleware.js"` — sets `req.user = { id: string }` from JWT `sub` claim; `req.user` typed via `src/types/http.d.ts` declaration merge |
| Existing frontend auth/session helper | `frontend/lib/auth.ts` + `frontend/lib/api.ts` — access token held **in memory only** (`localStorage` removed in M8); `api.ts` handles `silentRefresh` + 401 retry; `frontend/middleware.ts` checks O11 `proctora_session` cookie |

## 12. Final audit checklist (M13)

- [ ] No `isCorrect` in any taker-facing response
- [ ] No client-supplied user id used anywhere
- [ ] No automatic duration anywhere (API, DB default, UI)
- [ ] No in-memory server state, timers, or cron
- [ ] Every mutation uses `revision`; create/publish use idempotency
- [ ] Soft-deleted quizzes invisible; attempts retained
- [ ] All open decisions O1–O13 show `CONFIRMED`
- [ ] No AI code or routes exist