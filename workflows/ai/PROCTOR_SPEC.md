# PROCTOR_SPEC.md — Proctora Proctoring Service (Backend + Frontend)

> **Audience:** the AI implementing this feature. **Authority:** law for proctoring.
> It is an **addendum to [`QUIZ_SPEC.md`](QUIZ_SPEC.md)**. Where the two conflict, **this
> file wins**, but only for the lines listed in §2.2 (Amendments). Anything not amended
> stays governed by `QUIZ_SPEC.md`. [`CLAUDE.md`](CLAUDE.md) is the map/journal.
> If this file conflicts with a `.claude/rules/` file, **stop and tell the user**.
>
> **Scope of this release:** server-authoritative **fullscreen proctoring** with a
> **violation limit**, on phones, tablets and desktop. Backend in TypeScript Express, frontend
> in Next.js. **Not in this release:** webcam, screenshots, orientation lock, DevTools
> detection beyond key presses, any AI. See §8.

---

## 0. Operating rules for the implementing AI (read first, obey always)

1. **Never assume.** Anything not written here or in `QUIZ_SPEC.md`: **STOP and ask the user.**
2. **Never start a module** whose `Blocked by` open decisions (§2.3) are not `CONFIRMED`
   by the user, or whose `Depends on` modules are not `DONE`. (Base-code rule: rule 3.)
3. **Base code is in progress (decision Q2-b).** `QUIZ_SPEC.md` modules M4–M12 are
   "code complete, pending typecheck/lint". This work builds in parallel on that code:
   - PM0 records the baseline typecheck/lint results in §9.
   - You **must not** fix unrelated pre-existing failures, and **must not** mark M4–M12 `DONE`.
   - Your modules must introduce **zero new** typecheck/lint errors versus the baseline.
4. **One module at a time.** Finish, verify, update this file (rule 5), report, stop.
5. **Completion protocol (mandatory, every module):**
   1. Every acceptance checkbox is ticked (`- [x]`).
   2. Backend modules: `pnpm typecheck` passes with no new errors vs baseline. Frontend
      modules: typecheck + lint with no new errors vs baseline (commands in `QUIZ_SPEC.md` §8.1).
   3. Backend endpoint changes: Postman collection updated (O13 is CONFIRMED in `QUIZ_SPEC.md`).
   4. In **§1 Progress Tracker**: set the row to `DONE — YYYY-MM-DD` (**use the real current
      date**, never a guessed one), tick its box, set the module's `**Status:**` line.
   5. Add a Feature Journal entry to `CLAUDE.md`.
   6. Tell the user "Module PMn complete", list files changed, and **stop**.
6. **Do not rename or "improve"** anything here (routes, fields, enum values, error codes,
   file names, constants). Changes need explicit user approval and an edit to this file first.
7. **Follow existing repo conventions** (see `QUIZ_SPEC.md` §0.5).
8. **Security invariants:**
   - The user id comes only from `req.user`.
   - The **server** is the only authority on the violation count and on termination. The
     client displays state; it never decides it.
   - A taker-facing response never contains the proctor event log, `counted` flags, or
     `proctorFlagged`/`flagDismissedAt` (creator-only). See §5.5.
   - All time checks use **server time**.
   - Proctoring never alters how a score is computed.

---

## 1. Progress Tracker (the AI updates this table)

| # | Module | Depends on | Base code required | Blocked by (open decisions) | Status |
|---|---|---|---|---|---|
| PM0 | Discovery, baseline & amendments to QUIZ_SPEC | — | M0 | P13 | `[x]` DONE — 2026-12-02 |
| PM1 | Prisma schema & migration | PM0 | M1 | P3, P9, P14 | `[x]` DONE — 2026-12-02 |
| PM2 | Proctor rules, constants & schemas (pure) | PM1 | M2 | P1, P2, P11, P14 | `[x]` DONE — 2026-12-02 |
| PM3 | Quiz proctoring settings API | PM2 | M3 | P1, P14 | `[x]` DONE — 2026-12-02 |
| PM4 | Attempt start & payload changes | PM3 | M6 | P3, P7, P14 | `[x]` DONE — 2026-12-02 |
| PM5 | Violation reporting & termination API | PM4 | M7 | P2, P3, P14 | `[x]` DONE — 2026-12-02 |
| PM6 | Results, creator fields & review/grant API | PM5 | M7 | P9, P14 | `[x]` DONE — 2026-12-02 |
| PM7 | Frontend proctor core library | PM0 | M8 | P2, P5, P6, P8, P10, P11 | `[x]` DONE — 2026-12-02 |
| PM8 | Builder settings UI & rules/acknowledgment screen | PM3, PM7 | M10, M11 | P1, P4, P7 | `[x]` DONE — 2026-12-02 |
| PM9 | Taking-page integration (overlay, gate, counter, termination) | PM4, PM5, PM7, PM8 | M11 | P4, P8, P10 | `[x]` DONE — 2026-12-02 |
| PM10 | Creator analytics UI (counts, flag, timeline, review) | PM6, PM9 | M12 | P4, P9 | `[x]` DONE — 2026-12-02 |
| PM11 | Frontend unit tests, docs sync, final audit | PM8–PM10 | M13 | P12 | `[ ]` NOT STARTED |

**Overall: 11 / 12 modules done.** (AI: recompute this line when you finish a module.)

---

## 2. Decision register

### 2.1 Decided by the user (binding). IDs = the question numbers the user answered.

| ID | Decision |
|---|---|
| Q1 | This feature **overrides** the "log-only / never enforced / never shown to taker" rules (D2, O6, §4.12, §8.6, §10 of `QUIZ_SPEC.md`). Exact edits in §2.2. |
| Q2 | Build **in parallel** on the current (unverified) M4–M12 code. |
| Q3 | Test runner: **skipped by the user**. Unit-test module is blocked (P12). |
| Q4 | Devices in scope: **phones, tablets and desktop**. |
| Q5 | Proctoring is a **per-quiz creator toggle, default off**. |
| Q6 | The setting is **live on `Quiz`**, not pinned in the `QuizVersion` snapshot (consequence handled in P3). |
| Q7 | The limit is **creator-configurable** (bounds in P1). |
| Q8 | **One counter**: each violation is one warning; "3 exits" = "3 warnings". |
| Q9 | Counted actions: fullscreen exit, app/tab switch, window blur, Ctrl/Cmd+key, F12/F1–F12, copy/paste, page reload/leave (**but see P2: Q16 conflicts with the last one**). **Not counted:** context menu, screen rotation. |
| Q10 | Violations 1…N each show a warning; the **(N+1)th ends the attempt**. |
| Q11 | On exceeding the limit: **auto-submit with current answers, score kept, flagged to the creator.** |
| Q12 | A terminated attempt **counts toward `maxAttempts`**. |
| Q13 | Device without Fullscreen API (iPhone Safari): **allow it**, log `fullscreen_unsupported` for the creator, and **monitor only app/tab switches**. |
| Q14 | The attempt (and timer) is created **only after fullscreen is successfully entered** (on devices that support it). |
| Q15 | After an exit: warning shown, **questions hidden, timer keeps running** (server time). |
| Q16 | Reload/reopen of an in-progress attempt: **not a violation**; show a **"Tap to continue in fullscreen" gate**. |
| Q17 | **No orientation lock.** |
| Q18 | On Ctrl/Cmd+key or F12: **if not in fullscreen, immediately re-request fullscreen** using that keypress as the user gesture (in addition to blocking/counting per Q9/Q19). |
| Q19 | Blocked keys: Ctrl/Cmd + anything, F1–F12, Alt + anything, PrintScreen. |
| Q20 | **Do not** use the Keyboard Lock API. On leaving fullscreen: blur/hide the question, timer keeps running, ask the taker to return to fullscreen. Esc is simply a fullscreen exit. |
| Q21 | Tab, Enter, Space and arrow keys **stay allowed** (keyboard-operable options). |
| Q22 | Warning UI = **blocking overlay**: "Warning X of N" + a Return/Continue button (counter and wording in P4). |
| Q23 | A **pre-start rules screen with a required acknowledgment checkbox**. |
| Q24 | After a proctor termination the **result page shows the termination reason** to the taker. |
| Q25 | **Server-authoritative counting.** The client reports every violation; the server increments, returns the state and ends the attempt at the limit. Reporting must be **reliable (retry)**. (Heartbeat: P5.) |
| Q26 | The creator sees **both** a violation count + flag in the attempt list **and** the event timeline. |
| Q27 | The creator can **dismiss the flag and grant a fresh attempt** (one combined action, P9). |

### 2.2 Amendments to `QUIZ_SPEC.md` (binding; PM0 applies them and leaves a pointer to this file)

| # | Location in `QUIZ_SPEC.md` | New content |
|---|---|---|
| A1 | D2 | "Proctoring = per-quiz fullscreen enforcement with a violation limit and auto-submit (see PROCTOR_SPEC.md). No webcam." |
| A2 | O6 | Event types per §4.1 of this file. Events visible to the quiz owner. The taker sees only their own warning counter, warnings and termination reason. Events never change how a score is computed; reaching the limit auto-submits the attempt. |
| A3 | §4.12 | Replaced by §5.2 of this file. |
| A4 | §5.3 rows | `POST /api/quizzes/:id/attempts` (new body), `POST /api/attempts/:attemptId/events` (new body, response, status 200), history and result payloads (§5.3–§5.5 here). |
| A5 | §5.4 | `TakerAttempt` and `AttemptResult` gain fields per §5.5. |
| A6 | §5.1 | Quiz create/patch bodies and creator views gain `proctoringEnabled`, `maxViolations`. Creator attempt list/detail gain proctor fields. **New route** `POST /api/quizzes/:id/attempts/:attemptId/proctor-review`. |
| A7 | §5.2 | `TakerQuizInfo` gains `proctored`, `maxViolations`. |
| A8 | §5.5 | New error codes per §5.6 of this file. |
| A9 | §6 | `Settings` schema gains the two fields per §5.1 of this file. |
| A10 | §3.2 | Prisma changes per §4 of this file. |
| A11 | §4.8 (start) | Start rules gain the proctoring body/mode capture (§5.3) and the grant-aware attempt limit (§5.7). |
| A12 | O10 | `proctoringEnabled` and `maxViolations` are **live** fields like the access fields (Q6). |
| A13 | §8.6 | The "Proctor events" bullet is replaced by §6 of this file. "Never shown to the taker as a warning" is deleted. The "never auto-submit from the client alone" rule **stays**: only the server terminates. |
| A14 | §10 | Delete "enforcement of proctor events" from the out-of-scope list. Webcam stays out. |

### 2.3 OPEN decisions (blocked until the user replies `CONFIRMED` or edits)

Each row shows the **proposal**. A proposal is **non-binding** until `CONFIRMED`.

| ID | Question | Proposal | Status |
|---|---|---|---|
| P1 | Bounds and default for the creator-set limit (Q7 said "give me min and max"; none was given). | `MAX_VIOLATIONS_MIN = 1`, `MAX_VIOLATIONS_MAX = 10`. When proctoring is on, `maxViolations` is **required**; the builder **prefills 3** (editable). | CONFIRMED |
| P2 | **Counting matrix** (§4.2), the **coalescing window**, and two conflicts: (a) Q9 counts "page reload/leave" but Q16 says reload is **not** a violation; (b) Q13 says monitor only app/tab switches. | (a) Q16 wins: **reload/leave is never counted**; the resume gate logs an uncounted `attempt_resumed`. (b) In `monitor_only` mode, `tab_hidden` and detected PrintScreen key events count; other events are logged uncounted. Alt+key is blocked and logged but never counted. PrintScreen counts in both modes when the browser exposes the key event. `VIOLATION_COALESCE_MS = 2000`: counted events arriving within 2 s of the last counted one are logged uncounted, so one physical action (e.g. leaving the app fires blur + hidden + exit together) is **one** warning (supports Q8). | CONFIRMED |
| P3 | Q6 made the setting live on `Quiz`. What happens to an attempt already in progress when the creator edits it? | Each `Attempt` **copies** `maxViolations` and its mode at start. Edits affect **new attempts only**. | CONFIRMED |
| P4 | Warning wording, language, and whether the "X of N" counter is persistent (you answered only the overlay part of Q22). | English only. A persistent badge "Warnings: n/N" is visible during proctored attempts. Wording in §6.7. | CONFIRMED |
| P5 | Heartbeat so the server notices a silent client? | **No** heartbeat in this release (known limitation §8). | CONFIRMED |
| P6 | Phones: when the screen dims or locks, the page goes hidden and counts as a violation. Keep the screen awake with the Screen Wake Lock API during proctored attempts? | **Yes**; failures are silent; never counted. | CONFIRMED |
| P7 | Acknowledgment (Q23) is a UI checkbox. Should the server verify it? | The start request carries `proctoringAcknowledged: true`, required for proctored quizzes (§5.3). | CONFIRMED |
| P8 | Q15/Q20 say "hide" and "blur". Implementation, and is the timer visible while blocked? | Question content is **unmounted** (replaced by non-informative blurred placeholder blocks), not merely CSS-blurred, because CSS blur can be stripped in DevTools. **The timer stays visible.** | CONFIRMED |
| P9 | Q27 (dismiss and grant): exact mechanics. | **One action only** (`dismiss_and_grant_attempt`). Allowed attempts = `maxAttempts + AttemptGrant.extraAttempts` (+1 per grant). The dismissed attempt's score stays official. If `maxAttempts` is null the flag is dismissed and no grant row is created. | CONFIRMED |
| P10 | The resume gate on a **different device** that cannot do fullscreen while the attempt's mode is `fullscreen`. | **No downgrade.** The gate stays with an explanatory message; the timer keeps running; the attempt may expire. | CONFIRMED |
| P11 | What exactly is a "Ctrl+ command" / "function key"? | A violation is a `keydown` (ignoring `event.repeat`) where `key` is **not** a bare modifier and (`ctrlKey` or `metaKey`) is true → class `ctrl_meta`; or `code` is `F1`–`F12` → class `function` (checked first); or `altKey` is true → class `alt`; or `PrintScreen` (on `keyup` too) → class `printscreen`. A bare Ctrl/Cmd/Alt press alone is ignored. | CONFIRMED |
| P12 | Frontend unit-test runner (Q3 was skipped; `QUIZ_SPEC.md` §8.1 is still waiting). | Jest + Testing Library (the earlier recommendation). | OPEN |
| P13 | M0–M3 are marked DONE `2025-07-14`, which predates the 2026-09 journal. Correct those dates? | **Yes**: M0–M2 = `2026-12-01` (git `ea641fd`), M3 = `2026-12-02` (git `4e97e44`). | CONFIRMED |
| P14 | **Technical design bundle**: every name and rule in §4, §5 and §6 (columns, enums, endpoints, reporting protocol, state machine, `proctorFlagged` meaning = "terminated by proctoring"). | As written in this file. | CONFIRMED |

---

## 3. Concepts

- **Proctored quiz:** `Quiz.proctoringEnabled = true`. **Proctored attempt:** an attempt whose
  `proctorMode` is not null.
- **Mode** (captured at start): `fullscreen` (device supports Fullscreen API) or
  `monitor_only` (it does not; e.g. iPhone Safari). Never changes during an attempt.
- **Violation:** a **counted** event (matrix in §4.2). **Warning:** the overlay shown for a
  violation. Warnings run `1…N` (N = `maxViolations`). The `(N+1)`th violation **terminates**.
- **Termination:** server finalizes the attempt as `auto_submitted`, scores it from the saved
  answers exactly as in `QUIZ_SPEC.md` §4.10, sets `terminationReason`, flags it for the creator.
- **Non-proctored quizzes** behave exactly as today (log-only events, no warnings, no
  limits). Nothing in this file changes them.

---

## 4. Data model

### 4.1 Prisma changes (names are final)

```prisma
// Extend existing enum ProctorEventType (existing values stay):
//   tab_hidden tab_visible window_blur window_focus paste copy
// ADD:
//   fullscreen_enter fullscreen_exit fullscreen_unsupported key_blocked attempt_resumed

enum ProctorMode       { fullscreen monitor_only }
enum TerminationReason { proctor_violation_limit }

model Quiz {   // ADD fields
  proctoringEnabled Boolean @default(false)
  maxViolations     Int?    // null when proctoringEnabled = false
}

model Attempt {   // ADD fields
  proctorMode            ProctorMode?       // null = not a proctored attempt
  maxViolations          Int?               // copied from Quiz at start (P3)
  violationCount         Int                @default(0)
  lastCountedViolationAt DateTime?
  terminationReason      TerminationReason?
  proctorFlagged         Boolean            @default(false)  // true only when terminated by proctoring
  flagDismissedAt        DateTime?
}

model ProctorEvent {   // ADD fields
  clientEventId String   // uuid v4; unique per attempt (idempotent retries)
  detail        String?  // only for key_blocked, e.g. "function:F12", "ctrl_meta:KeyC"
  counted       Boolean  @default(false)
  @@unique([attemptId, clientEventId])
}

model AttemptGrant {
  id            String   @id @default(uuid())
  quizId        String
  userId        String
  extraAttempts Int      @default(0)
  createdAt     DateTime @default(now())
  updatedAt     DateTime @updatedAt
  @@unique([quizId, userId])
}
```

**Migration notes:** (1) `ProctorEvent.clientEventId` is NOT NULL, so **backfill existing rows**
with `gen_random_uuid()::text` before adding the unique index. (2) New enum values are added
with `ALTER TYPE … ADD VALUE`; do **not** reference them in the same migration. (3) Add
relations for `AttemptGrant` to `Quiz` and `User`. (4) Migration committed, not gitignored.

### 4.2 Counting matrix (⟦P2⟧)

| Event | `fullscreen` mode | `monitor_only` mode |
|---|---|---|
| `fullscreen_exit` | **counted** | not counted |
| `tab_hidden` | **counted** | **counted** |
| `window_blur` | **counted** | not counted |
| `copy` | **counted** | not counted |
| `paste` | **counted** | not counted |
| `key_blocked` class `ctrl_meta` | **counted** | not counted |
| `key_blocked` class `function` | **counted** | not counted |
| `key_blocked` class `alt` | not counted | not counted |
| `key_blocked` class `printscreen` | **counted** | **counted** |
| `tab_visible`, `window_focus`, `fullscreen_enter`, `fullscreen_unsupported`, `attempt_resumed` | never | never |
| `multi_screen_detected` | **counted** when `attempt.checkMultiScreen` is true, else uncounted *(see `PROCTOR_ENFORCEMENT_SPEC.md` §4.6)* | not counted |
| `devtools_detected` | **counted** when `attempt.consoleLockdown` is true, else uncounted *(see `PROCTOR_ENFORCEMENT_SPEC.md` §4.6)* | not counted |

Plus the coalescing rule: a countable event within `VIOLATION_COALESCE_MS` of
`lastCountedViolationAt` is stored with `counted = false`.
**Not counted, not blocked, not built:** context menu, rotation, reload/leave (⟦P2⟧).

### 4.3 `detail` format (⟦P11⟧)

Regex: `^(function:F([1-9]|1[0-2])|ctrl_meta:[A-Za-z0-9]{1,32}|alt:[A-Za-z0-9]{1,32}|printscreen)$`.
Required when `type = key_blocked`, forbidden otherwise (422). The server derives the class
from the prefix. The suffix is `event.code` (never the typed character).

---

## 5. Backend rules and API

### 5.1 Quiz settings (changes to create/patch bodies)

New optional fields: `proctoringEnabled: boolean`, `maxViolations: int`.
- Absent on create ⇒ `proctoringEnabled = false`, `maxViolations = null`.
- Validated on the **merged** state (current values + patch): if the effective
  `proctoringEnabled` is true, `maxViolations` must be present (in the body or already stored)
  and within `[MAX_VIOLATIONS_MIN, MAX_VIOLATIONS_MAX]`. If it is false, a body carrying
  `maxViolations` → 422. Setting `proctoringEnabled: false` stores `maxViolations = null`.
- Both fields are **live** (A12): they apply without a re-publish. Whether such a mutation
  flips `hasUnpublishedChanges` must follow what the existing implementation already does for
  access fields (`listedPublicly`, allow-lists). PM0 records that behaviour in §9. Every such
  mutation still increments `revision`.

### 5.2 Violation reporting: `POST /api/attempts/:attemptId/events` (replaces §4.12)

Owner only. Body (strict): `{ eventId, type, detail?, clientOccurredAt? }`.
- `eventId`: uuid v4. **Required if the attempt is proctored**; optional otherwise (server
  generates one), so the existing M11 sender keeps working.
- `type`: any value of the extended `ProctorEventType`. `detail`: per §4.3.

Server procedure (one transaction, row-locked on the attempt):
1. Load the attempt (non-owner → 404). Run `finalizeIfExpired` first. If the attempt is not
   `in_progress` → 409 `ATTEMPT_NOT_ACTIVE` (or `ATTEMPT_EXPIRED` if it just expired).
2. If `(attemptId, eventId)` already exists → return the **current** state with
   `duplicate: true`. Nothing is written.
3. `countable` = attempt is proctored and the matrix (§4.2) says counted for its mode.
4. If `countable` and (`lastCountedViolationAt` is null or older than `VIOLATION_COALESCE_MS`):
   `counted = true`; atomically `violationCount += 1`, `lastCountedViolationAt = now`.
   Otherwise `counted = false`.
5. Insert the `ProctorEvent` row (append-only).
6. If `counted` and `violationCount > maxViolations` (the attempt's copy): **terminate**:
   score from saved answers (existing finalize/scoring function), `status = auto_submitted`,
   `submittedAt = now`, `terminationReason = proctor_violation_limit`, `proctorFlagged = true`.
   Use the existing conditional update (`WHERE status = 'in_progress'`) so it cannot double-score.

Response **200** (replaces 202):
```ts
{ recorded: true, duplicate: boolean, counted: boolean, serverNow: string,
  proctor: { mode: "fullscreen"|"monitor_only"; violationCount: number; maxViolations: number;
             warningsRemaining: number /* max(0, max - count) */; terminated: boolean;
             terminationReason: "proctor_violation_limit" | null } | null }  // null if not proctored
```
Rate limit: unchanged (120 per attempt per minute, `QUIZ_SPEC.md` O12).

### 5.3 Start attempt: `POST /api/quizzes/:id/attempts` (amends §4.8)

*(Amended by `PROCTOR_ENFORCEMENT_SPEC.md` §4.4 / §5.2: start body gains `device` when any enforcement toggle is on.)*

Body (strict, all optional at schema level): `{ fullscreenSupported?: boolean, proctoringAcknowledged?: boolean }`.
- Quiz **proctored:** both fields required; `proctoringAcknowledged` must be `true`; else 422
  `VALIDATION_ERROR` naming the field (⟦P7⟧).
- Quiz **not proctored:** both fields must be absent (422 if present). Today's clients send no body.
- On **create** (step 7 of §4.8): `proctorMode = fullscreenSupported ? fullscreen : monitor_only`;
  `maxViolations` copied from the quiz (⟦P3⟧). Not proctored ⇒ both null.
- On **resume** (an `in_progress` attempt exists) the stored mode and counters are **returned
  unchanged**; they are never recomputed.
- The attempt-limit check (§4.8 step 6) uses the grant-aware limit in §5.7.

### 5.4 `TakerAttempt` (adds)

`proctor: { mode, violationCount, maxViolations } | null` (null when not proctored). This is
how a reload restores the counter. **No** events, `counted` flags or flags are ever included. *(Amended: `TakerAttempt` gains `enforcement` — see `PROCTOR_ENFORCEMENT_SPEC.md` §5.2.)*

### 5.5 Result, history, creator views

*(Amended: creator attempt payloads gain flag fields `flags`, `vmVerdict`, `flagsReviewedAt`, `deviceReport`, and `proctor-review` gains `mark_reviewed` — see `PROCTOR_ENFORCEMENT_SPEC.md` §4.7 / §5.2.)*

- `AttemptResult` (taker) adds `terminationReason: "proctor_violation_limit" | null`. History items add the same field.
- Creator attempt list items add: `proctorMode`, `violationCount`, `maxViolations`,
  `proctorFlagged`, `terminationReason`, `flagDismissedAt`.
- Creator attempt detail adds the same fields plus `events: Array<{ id, type, detail, counted, clientOccurredAt, createdAt }>` ordered by `createdAt`.
- `TakerQuizInfo` adds `proctored: boolean` and `maxViolations: number | null`.
- Taker-facing payloads never contain `events`, `counted`, `proctorFlagged`, `flagDismissedAt`.

### 5.6 New error codes

| HTTP | `code` | When |
|---|---|---|
| 409 | `PROCTOR_REVIEW_NOT_APPLICABLE` | review on an attempt that is not `proctorFlagged` |
| 409 | `PROCTOR_REVIEW_ALREADY_DONE` | `flagDismissedAt` already set |

(Missing/invalid body fields use the existing `VALIDATION_ERROR` 422; post-finalize events use
the existing `ATTEMPT_NOT_ACTIVE`.)

### 5.7 Creator review: `POST /api/quizzes/:id/attempts/:attemptId/proctor-review` (⟦P9⟧)

Quiz owner only (non-owner → 404). Body (strict): `{ action: "dismiss_and_grant_attempt" }`.
In one transaction: the attempt must have `proctorFlagged = true` and `flagDismissedAt = null`
(else the two 409s above); set `flagDismissedAt = now`; if the quiz's `maxAttempts` is not null,
upsert `AttemptGrant (quizId, userId)` with `extraAttempts + 1`. The score is unchanged.
Response 200: the creator attempt detail. Rate limit: the "general quiz writes" bucket.
**Attempt limit everywhere** (start check, `TakerQuizInfo.canStart`, `attemptsUsed` messaging):
`allowed = maxAttempts + (AttemptGrant.extraAttempts ?? 0)` when `maxAttempts` is not null.

---

## 6. Frontend

Paths are relative to the frontend root; PM0 records the real component directory in §9.
Proposed layout (names final once PM0 confirms they fit the repo): `lib/proctor/{fullscreen,keyGuard,reporter,wakeLock,useProctor}.ts`, `components/proctor/{ProctorOverlay,ProctorBadge,RulesScreen,TerminatedScreen}.tsx`.

### 6.1 Fullscreen support and entry

- `fullscreenSupported = (document.fullscreenEnabled === true && typeof document.documentElement.requestFullscreen === "function")`, **or** the `webkit`-prefixed equivalents (iPad Safari). Everything else is `false` (iPhone Safari at the time of writing).
- The fullscreen element is `document.documentElement`, requested with `{ navigationUI: "hide" }`.
- The **Start/Resume tap handler calls `requestFullscreen()` first, synchronously**, before any network call. Only if it resolves does the client call `POST …/attempts` (Q14). If it rejects on a supported device: **no attempt is created**; show "Couldn't enter fullscreen. Tap to try again."
- On `monitor_only` devices (not supported) the tap goes straight to `POST …/attempts` with `fullscreenSupported: false`; right after the attempt exists the client reports one `fullscreen_unsupported` event.
- After a successful create/resume the client reports `fullscreen_enter` (supported) once.

### 6.2 Listeners (attached only on the taking page, only for proctored attempts)

| Source | Reported as |
|---|---|
| `fullscreenchange` → not fullscreen | `fullscreen_exit` |
| `fullscreenchange` → fullscreen | `fullscreen_enter` |
| `visibilitychange` hidden / visible | `tab_hidden` / `tab_visible` |
| `window` `blur` / `focus` | `window_blur` / `window_focus` |
| `document` `copy` / `paste` | `copy` / `paste` (also `preventDefault()`) |
| `keydown` (capture) / `keyup` for PrintScreen | `key_blocked` with `detail` per §4.3 |

- Key handling (⟦P11⟧): classify; ignore `event.repeat` and bare modifiers; **always** `preventDefault()` and `stopPropagation()` for blocked classes; **allow** Tab, Enter, Space and arrow keys (Q21) unless combined with a blocked modifier.
- **Q18:** on a `ctrl_meta` or `function` key, if `mode = fullscreen` and `document.fullscreenElement` is null, call `requestFullscreen()` inside that same handler.
- Do **not** use the Keyboard Lock API (Q20).
- Remove all listeners and call `document.exitFullscreen()` (after removal, so it is not reported) on: successful submit, termination, auto-finalize, leaving the page.
- *(Amended for coding sections: inside `[data-allow-editor-shortcuts]` regions, allowed editor combos are permitted without counting and paste is allowed when its EOL-normalized text matches in-memory copied/cut text from inside those regions; external pastes stay blocked/counted and drops are blocked silently — see [`CODING_QUESTIONS_SPEC.md`](../../CODING_QUESTIONS_SPEC.md) §8.4 / A4.)*

### 6.3 Reporter (reliability, Q25)

*(Amended for new-tab exams: the taking UI renders inside `/exam/[slug]`, not `/attempts/[id]` — see `PROCTOR_ENFORCEMENT_SPEC.md` §6.3.)*

- `report(type, detail?)` creates `eventId = crypto.randomUUID()` and appends to an in-memory FIFO queue; one request in flight at a time, via the shared API client.
- Retry on network error, 5xx and 429 with backoff 1 s, 2 s, 4 s, 8 s, then 10 s, **indefinitely** while the attempt is active. The same `eventId` is reused on every retry.
- On 409 `ATTEMPT_NOT_ACTIVE`/`ATTEMPT_EXPIRED`: stop, drop the queue, fetch `GET /api/attempts/:id` and show its state.
- On `pagehide` and when the page becomes hidden, flush using `fetch` with `keepalive: true` using the current in-memory token only (the API client exposes `keepalive` without breaking the "only `fetch` caller" rule). On 401 it leaves the event queued for the normal retry loop and never refreshes or redirects (see [`auth_fix.md`](auth_fix.md) A3 / §6.1).
- Every response updates the local `{ violationCount, maxViolations, terminated }` from `proctor`.
- The queue is memory-only; a reload loses unsent events (known limitation §8).

### 6.4 State machine (`useProctor`)

States: `inert` (not proctored) · `gate` · `running` · `warning` · `terminated`.

| From | Trigger | To |
|---|---|---|
| mount | attempt not proctored | `inert` |
| mount | arrived via the Start tap that just entered fullscreen | `running` |
| mount | any other load (reload, reopen, direct link) of an `in_progress` proctored attempt | `gate` |
| `gate` | user taps "Tap to continue" and fullscreen entry succeeds (or mode is `monitor_only`) | `running`, then report `attempt_resumed` |
| `gate` | fullscreen entry fails | stay in `gate` with an error line (⟦P10⟧: no downgrade) |
| `running` | a **counted-type** DOM event (§4.2 for the attempt's mode) | `warning` immediately (optimistic), report it |
| `warning` | user taps Return/Continue **and** preconditions hold (mode `fullscreen`: fullscreen entered; always: page visible) | `running` |
| any active | server response `proctor.terminated = true` | `terminated` |
| any active | successful submit / server says finalized | `inert` |

- Events that occur while in `gate` or `warning` are **still reported** (the server decides whether they count); the overlay stays and its count text refreshes.
- The count shown is always the **server's** `violationCount`; until the first response arrives the overlay shows "Recording…".
- The timer (QUIZ_SPEC §8.2/§8.6) keeps running and stays visible in every state (⟦P8⟧). Expiry is decided by the server as today.

### 6.5 Content blocking (⟦P8⟧)

In `gate` and `warning`: unmount all question and option content and render non-informative blurred placeholder blocks; the overlay is `position: fixed; inset: 0` with the highest z-index. Autosave of already-entered answers is unaffected.

### 6.6 Phone and tablet optimisation

`100dvh` layout; safe-area insets respected; every tap target ≥ 48 px; no hover-only controls; `touch-action: manipulation`; `overscroll-behavior: none` on the taking page (prevents pull-to-refresh); the overlay and its button are reachable without scrolling. Screen Wake Lock (⟦P6⟧): request after entering `running`, re-acquire on `visibilitychange` → visible, release on finish, failures silent.

### 6.7 Copy (proposed English text, ⟦P4⟧; `{n}`/`{N}` are server values)

| Where | Text |
|---|---|
| Badge | `Warnings: {n}/{N}` |
| Warning (fullscreen) | **Warning {n} of {N}.** "You left fullscreen. Your timer is still running. Return to fullscreen to continue." Button: **Return to fullscreen** |
| Warning (other violation) | **Warning {n} of {N}.** "That action isn't allowed during this quiz. Your timer is still running." Button: **Continue** |
| Last warning (`n = N`) | Add: "This is your final warning. One more violation will submit your quiz automatically." |
| Gate | "Your quiz is still in progress and your timer is running. Tap to continue in fullscreen." Button: **Tap to continue** |
| Terminated | "Your quiz was submitted automatically because you exceeded the allowed number of warnings ({N})." Link: **View result** |
| Rules screen | Lists what counts (leaving fullscreen, switching apps/tabs, Ctrl/Cmd or function-key shortcuts, copy/paste), the limit {N}, and the unsupported-device notice: "Your device can't enter fullscreen. Only switching apps or tabs will be monitored." Checkbox: **I understand and agree.** The **Start** button stays disabled until it is ticked. |
| Result page | Shows the Terminated sentence above when `terminationReason` is set. |

### 6.8 Screens touched

Builder step 1: a "Proctoring" section (toggle, default off, with `maxViolations` input prefilled per ⟦P1⟧ when on). Quiz entry `/q/[slug]`: rules screen + acknowledgment when `proctored`. Taking page `/attempts/[attemptId]`: §6.1–§6.6. Result page: termination line. Creator analytics: §7 PM10.

---

## 7. Modules

Each: **Goal · Depends on · Base code · Blocked by · Deliverables · Acceptance · Status**. Obey §0.5 at the end of every one.

### PM0 — Discovery, baseline & amendments
**Status:** DONE — 2026-12-02 · **Depends on:** — · **Base:** M0 · **Blocked by:** P13
**Deliverables:**
- Read `src/modules/attempts/*`, the events route/controller/service/repository, `src/modules/quiz/*`, the M11 taking page and its current proctor listeners/sender, M12 attempt detail, `frontend/lib/api.ts`, and how access fields affect `hasUnpublishedChanges`.
- Run and record the **baseline** `pnpm typecheck` (backend) and frontend typecheck + lint results in §9.
- Apply amendments A1–A14 to `QUIZ_SPEC.md`, each with a one-line pointer "see PROCTOR_SPEC.md".
- Add `PROCTOR_SPEC.md` to the `CLAUDE.md` map.
- Resolve P13 (dates) with the user.
- Show the user the status of P1–P14 and ask for any still `OPEN`.
**Acceptance:**
- [x] §9 fully filled (including baseline results)
- [x] A1–A14 applied
- [x] `CLAUDE.md` references this file
- [x] User shown the open-decision list

### PM1 — Prisma schema & migration
**Status:** DONE — 2026-12-02 · **Depends on:** PM0 · **Base:** M1 · **Blocked by:** P3, P9, P14
**Deliverables:** §4.1 changes, one migration with the backfill and the notes in §4.1, regenerated client.
**Acceptance:**
- [x] Migration applies on an empty DB and on the current DB (existing `ProctorEvent` rows backfilled)
- [x] `@@unique([attemptId, clientEventId])` exists
- [x] New enum values present; none referenced in the same migration
- [x] `pnpm db:generate` and `pnpm typecheck` pass (no new errors)

### PM2 — Proctor rules, constants & schemas (pure)
**Status:** DONE — 2026-12-02 · **Depends on:** PM1 · **Base:** M2 · **Blocked by:** P1, P2, P11, P14
**Deliverables:** `src/modules/attempts/proctor.constants.ts` (`MAX_VIOLATIONS_MIN`, `MAX_VIOLATIONS_MAX`, `VIOLATION_COALESCE_MS`, `PROCTOR_DETAIL_REGEX`); pure `proctorRules.ts` (`classifyDetail`, `isCountable(mode, type, detailClass)`, `shouldCount(lastCountedAt, now)`, `shouldTerminate(count, max)`); Zod schemas for the events body, start body and review body.
**Acceptance:**
- [x] `isCountable` matches the §4.2 matrix for every row and both modes
- [x] `shouldCount` honours the coalescing window at its boundaries
- [x] `detail` regex accepts/rejects exactly §4.3
- [x] No Express/Prisma imports in the pure file
- [x] No constant hardcoded anywhere else

### PM3 — Quiz proctoring settings API
**Status:** DONE — 2026-12-02 · **Depends on:** PM2 · **Base:** M3 · **Blocked by:** P1, P14
**Deliverables:** `proctoringEnabled` / `maxViolations` on create/patch/get, merged-state validation (§5.1), `TakerQuizInfo` fields.
**Acceptance:**
- [x] On → `maxViolations` required and in range; off → carrying `maxViolations` is 422
- [x] Turning off stores `maxViolations = null`
- [x] Merged-state check works for a patch that sends only `maxViolations`
- [x] Mutations increment `revision`; stale → 409
- [x] `hasUnpublishedChanges` behaviour recorded and consistent with access fields
- [x] Postman updated

### PM4 — Attempt start & payload changes
**Status:** DONE — 2026-12-02 · **Depends on:** PM3 · **Base:** M6 · **Blocked by:** P3, P7, P14
**Deliverables:** start body (§5.3), mode/limit capture on create, `TakerAttempt.proctor` (§5.4), existing resume behaviour untouched.
**Acceptance:**
- [x] Proctored quiz: missing/false acknowledgment or missing `fullscreenSupported` → 422
- [x] Non-proctored quiz: any of those fields present → 422; empty body still works
- [x] Mode and `maxViolations` stored on create and **not** recomputed on resume
- [x] `TakerAttempt.proctor` is null for non-proctored attempts and never leaks events/flags
- [x] Postman updated

### PM5 — Violation reporting & termination API
**Status:** DONE — 2026-12-02 · **Depends on:** PM4 · **Base:** M7 · **Blocked by:** P2, P3, P14
**Deliverables:** events route per §5.2 (idempotency by `eventId`, row lock, counting, coalescing, termination), response shape.
**Acceptance:**
- [x] Retry with the same `eventId` returns `duplicate: true` and changes nothing
- [x] Two simultaneous reports cannot double-count or double-score (lock/conditional update)
- [x] Counting follows §4.2 per mode; coalesced events stored `counted = false`
- [x] Violation N allowed with a warning; **violation N+1 terminates** (`auto_submitted`, reason, flag, scored from saved answers)
- [x] Reports after finalize → 409 `ATTEMPT_NOT_ACTIVE`
- [x] `eventId` optional only for non-proctored attempts; M11's existing sender still works
- [x] Non-proctored attempts: events logged, nothing counted, no termination
- [x] Postman updated

### PM6 — Results, creator fields & review/grant API
**Status:** DONE — 2026-12-02 · **Depends on:** PM5 · **Base:** M7 · **Blocked by:** P9, P14
**Deliverables:** §5.5 payload additions, §5.7 review route, grant-aware attempt limit in start and `canStart`.
**Acceptance:**
- [x] Taker result/history show `terminationReason`; no creator-only fields leak
- [x] Creator list/detail show counts, flag, timeline with `counted` and `detail`
- [x] Review: only flagged + not dismissed; the two 409s work; score unchanged
- [x] Grant increases the allowed attempts by exactly 1; none created when `maxAttempts` is null
- [x] Non-owner → 404 on the review route
- [x] Postman updated

### PM7 — Frontend proctor core library
**Status:** DONE — 2026-12-02 · **Depends on:** PM0 · **Base:** M8 · **Blocked by:** P2, P5, P6, P8, P10, P11
**Deliverables:** `fullscreen`, `keyGuard`, `reporter`, `wakeLock`, `useProctor` per §6.1–§6.4, §6.6; API client `keepalive` option; typed models for the new payloads.
**Acceptance:**
- [x] Support detection includes the `webkit` fallback; false on unsupported devices
- [x] Key guard classifies per P11, ignores repeats and bare modifiers, allows Tab/Enter/Space/arrows
- [x] Ctrl/Cmd/function keys outside fullscreen call `requestFullscreen()` in the same handler
- [x] Reporter: FIFO, one in flight, same `eventId` on retry, backoff 1/2/4/8/10 s, stops on 409
- [x] State machine transitions exactly as §6.4
- [x] No `fetch` outside the API client
- [x] Listeners and wake lock fully cleaned up; no event reported by our own `exitFullscreen()`

### PM8 — Builder settings UI & rules/acknowledgment screen
**Status:** DONE — 2026-12-02 · **Depends on:** PM3, PM7 · **Base:** M10, M11 · **Blocked by:** P1, P4, P7
**Acceptance:**
- [x] Builder has a Proctoring toggle, default off; on reveals `maxViolations` prefilled per P1
- [x] Edit page changes the live values on a published quiz without a re-publish
- [x] Rules screen lists what counts, the limit and the unsupported-device notice (§6.7)
- [x] Start disabled until the checkbox is ticked; sends `proctoringAcknowledged: true`
- [x] Non-proctored quizzes show no rules screen and send no body

### PM9 — Taking-page integration
**Status:** DONE — 2026-12-02 · **Depends on:** PM4, PM5, PM7, PM8 · **Base:** M11 · **Blocked by:** P4, P8, P10
**Acceptance:**
- [x] Start taps request fullscreen first; no attempt is created if that fails on a supported device
- [x] `monitor_only` devices start without fullscreen and report `fullscreen_unsupported` once
- [x] Persistent badge `Warnings: n/N`; blocking overlay with the §6.7 copy for each warning
- [x] Content unmounted while in `gate`/`warning`; timer visible and running
- [x] Reload/reopen shows the gate and is **not** counted
- [x] Server `terminated` → terminated screen, listeners removed, fullscreen exited, result link works
- [x] Phone requirements of §6.6 met; non-proctored attempts unchanged

### PM10 — Creator analytics UI
**Status:** DONE — 2026-12-02 · **Depends on:** PM6, PM9 · **Base:** M12 · **Blocked by:** P4, P9
**Acceptance:**
- [x] Attempt list shows `violationCount / maxViolations` and a "Terminated by proctoring" badge
- [x] Detail timeline shows each event with its `counted` state and `detail`
- [x] "Dismiss flag and grant another attempt" appears only for flagged, not-dismissed attempts, behind a confirm dialog; afterwards shows the dismissal date
- [x] 409s handled with clear messages; non-owner 404 handled

### PM11 — Frontend unit tests, docs sync, final audit
**Status:** NOT STARTED · **Depends on:** PM8–PM10 · **Base:** M13 · **Blocked by:** P12
**Deliverables:** unit tests (runner per P12) for: `keyGuard` classification and allow-list; fullscreen support detection; reporter (dedupe, retry/backoff, 409 stop); `useProctor` transitions (every row of §6.4); overlay copy and counter; builder proctoring validation. Sync `CLAUDE.md` (map, data model, API, env, journal). No automated backend tests (`QUIZ_SPEC.md` O13).
**Acceptance:**
- [ ] Each test group above exists and passes
- [ ] `CLAUDE.md` reflects the shipped proctoring feature
- [ ] §1 shows 12 / 12 DONE
- [ ] §10 all ticked

---

## 8. Out of scope and known limitations

**Out of scope (do not build, do not stub):** webcam, screenshot detection, orientation lock,
orientation/rotation handling, context-menu and text-selection blocking *(amended: now allowed on lockdown pages only; right-click stays uncounted — see `PROCTOR_ENFORCEMENT_SPEC.md` D30 / §6.5)*, Keyboard Lock API,
DevTools detection beyond F12/Ctrl-shortcut presses *(amended: multi-screen & DevTools/lockdown added — see `PROCTOR_ENFORCEMENT_SPEC.md`)*, PWA install flow, heartbeat (unless P5
changes), multi-monitor detection, any AI.

**Known limitations (the implementing AI must not try to "solve" these silently):**
1. All reports are **client-sent**. A modified client can omit them; the server cannot see the keyboard or the browser.
2. Browser-reserved shortcuts (Ctrl+W/T/N, F11, Alt+Tab, Esc leaving fullscreen) and DevTools opened from the browser menu **cannot be prevented**; keydown is intercepted where the browser allows it.
3. iPhone Safari cannot enter fullscreen, so those attempts are `monitor_only`.
4. The report queue is memory-only; a reload can lose unsent events.
5. Time spent on the warning overlay and the resume gate counts against the timer.

## 9. Facts recorded by PM0 (AI fills)

| Item | Value |
|---|---|
| Baseline backend `pnpm typecheck` result | Pass (exit code 0, 0 errors via `pnpm --dir c:\project_proctora\backend typecheck`) |
| Baseline frontend typecheck / lint result | `tsc --noEmit`: Pass (exit code 0, 0 errors). `npm run lint`: 21 problems (15 errors, 6 warnings — pre-existing `react-hooks/set-state-in-effect`, `react-hooks/refs`, `react-hooks/exhaustive-deps`, `@typescript-eslint/no-unused-vars`) |
| Files of the existing events route / controller / service / repository | `backend/src/modules/attempts/attempt.routes.ts` (`POST /:attemptId/events`), `attempt.controller.ts` (`addProctorEvent`), `attempt.service.ts` (`addProctorEvent`), `attempt.repository.ts` (`addProctorEvent`) |
| Existing taking-page proctor listeners and sender (files) | Listeners: `frontend/app/attempts/[attemptId]/page.tsx` (`visibilitychange`, `blur`, `focus`, `paste`, `copy`); Sender: `frontend/lib/quizApi.ts` (`quizTakerApi.recordEvent`) |
| Frontend component directory convention | `frontend/components/` (top-level `Navbar.tsx`, `Footer.tsx`, `CookieBanner.tsx`), `frontend/components/ui/`, `frontend/components/quiz/` — `lib/proctor/` + `components/proctor/` fit repo layout |
| How access-field mutations affect `hasUnpublishedChanges` today | `PATCH /api/quizzes/:id` increments `Quiz.revision` on every update (including `listedPublicly`, `allowedEmailDomains`, `allowedEmails`); since `hasUnpublishedChanges = publishedRevision !== null && revision > publishedRevision`, editing access fields on a published quiz flips `hasUnpublishedChanges` to `true` |
| Real DONE dates for M0–M3 (P13) | M0–M2: `2026-12-01` (git `ea641fd`); M3: `2026-12-02` (git `4e97e44`) |

## 10. Final audit checklist (PM11)

- [ ] The server is the only place the violation count and termination are decided
- [ ] One physical action produces at most one counted violation (coalescing)
- [ ] Reload/reopen never counts and always shows the gate
- [ ] No events, `counted` flags or flags in any taker-facing response
- [ ] Non-proctored quizzes behave exactly as before
- [ ] Terminated attempt: scored from saved answers, counted toward `maxAttempts`, flagged
- [ ] Grant raises the allowed attempts by exactly 1 per dismissal
- [ ] No Keyboard Lock, no orientation lock, no heartbeat (unless P5 changed)
- [ ] All open decisions P1–P14 show `CONFIRMED`
- [ ] User-run device checks done: Android Chrome, iPad Safari, desktop Chrome/Firefox/Safari, iPhone Safari (monitor-only)
