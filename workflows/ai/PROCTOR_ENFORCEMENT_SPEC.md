# PROCTOR_ENFORCEMENT_SPEC.md — Second Screen, VM, New-Tab Exam, Console Lockdown, Single-Device Attempts

> **Audience:** the AI implementing this feature. **Authority:** law for this work. It is an
> **addendum to [`PROCTOR_SPEC.md`](PROCTOR_SPEC.md)** and touches lines of
> [`QUIZ_SPEC.md`](QUIZ_SPEC.md), [`auth_working.md`](auth_working.md) and
> [`auth_fix.md`](auth_fix.md) listed in §2.2. Where they conflict, **this file wins** for the
> amended lines only. [`CLAUDE.md`](CLAUDE.md) is the map/journal. If this file conflicts with a
> `.claude/rules/` file, **stop and tell the user**.
>
> **Scope:** backend (TypeScript Express, Prisma, Postgres, Vercel serverless) and frontend
> (Next.js). **No WebSockets anywhere** (polling only). **Not in scope:** §9.

---

## 0. Operating rules for the implementing AI (read first, obey always)

1. **Never assume.** Anything not written here or in the specs it builds on: **STOP and ask the user.**
2. **Never start a module** whose `Depends on` modules are not `DONE`, or whose `Blocked by`
   open decisions (§2.3) are not `CONFIRMED` by the user.
3. **Base code is reported DONE.** EN0 verifies that every module of `QUIZ_SPEC.md`,
   `PROCTOR_SPEC.md`, `BULK_IMPORT_SPEC.md` (if present) and `auth_fix.md` is `DONE` and their open
   decisions are `CONFIRMED`; if not, STOP and ask.
4. **One module at a time.** Finish, verify, update this file (rule 5), report, stop.
5. **Completion protocol (mandatory, every module):**
   1. Every acceptance checkbox is ticked (`- [x]`).
   2. Backend: `pnpm typecheck` passes with **no new errors** vs the baseline in §10. Frontend:
      typecheck + lint with **no new errors** vs baseline.
   3. Backend endpoint changes: Postman collection updated (standing `CLAUDE.md` decision 7).
   4. **No unit or automated tests are written for this feature** (decision D31: the user tests it
      manually). Do not add a test module or test files.
   5. In **§1 Progress Tracker**: set the row to `DONE — YYYY-MM-DD` (**the real current date**,
      never a guessed one), tick its box, set the module's `**Status:**` line.
   6. Add a Feature Journal entry to `CLAUDE.md`.
   7. Tell the user "Module ENn complete", list files changed, and **stop**.
6. **Do not rename or "improve"** anything here (constants, codes, routes, columns, copy, header
   names). Changes need explicit user approval and an edit to this file first.
7. **Follow existing repo conventions** (layers `routes → controller → service → repository →
   schema`, `AppError` hierarchy, `{ data }` / `{ error }` envelopes, Zod `.strict()`, Prisma only
   inside repositories, no Express objects in services, ESM `.js` import specifiers, `lib/api.ts`
   is the only `fetch` caller, no web storage for tokens).
8. **Security invariants (never violate):**
   - The **server** evaluates every device rule (screens, VM, device class) and is the only
     authority on session/tab binding. The client only reports raw values.
   - The user id and the login-session id (`sid`) come only from the verified access token.
   - Raw device values (GPU strings, core count, memory) are visible **only to the quiz owner**,
     never returned to takers, never written to logs.
   - Taker-facing payloads never contain the event log, `counted` flags, `deviceReport`,
     `vmVerdict`, `flagsReviewedAt`, `proctorFlagged` or `flagDismissedAt`.
   - No `eval` of anything derived from user input. The only allowed dynamic code is the constant
     `Function("debugger")` in §6.5.
   - No cross-tab messaging (BroadcastChannel, `storage` events, `postMessage`) is introduced by
     this feature; the exam document registers no such listeners.
9. **UI rule (theme):** every new or changed screen must reuse the **existing** components, classes
   and tokens (the UI inventory recorded in `auth_fix.md` §10 and re-checked by EN0). **No new
   colors, fonts, shadows, radii or component styles.** If a needed element (for example a
   "check status row") has no existing equivalent: **STOP and ask.**

---

## 1. Progress Tracker (the AI updates this table)

| # | Module | Depends on | Blocked by (open decisions) | Status |
|---|---|---|---|---|
| EN0 | Discovery, baseline & amendments | — | — | `[x]` DONE — 2026-12-05 |
| EN1 | Prisma schema & migration | EN0 | P11 | `[x]` DONE — 2026-12-05 |
| EN2 | Auth: login-session id (`sid`) | EN1 | P1, P11 | `[x]` DONE — 2026-12-05 |
| EN3 | Backend pure rules, constants & schemas | EN1 | P3, P4, P5, P11 | `[x]` DONE — 2026-12-05 |
| EN4 | Backend: quiz enforcement toggles API | EN3 | P11 | `[x]` DONE — 2026-12-05 |
| EN5 | Backend: start/resume enforcement | EN2, EN4 | P1, P3, P4, P5, P8 | `[x]` DONE — 2026-12-05 |
| EN6 | Backend: attempt guards, terminate, active-exam, events | EN5 | P1, P2, P7, P8, P11 | `[x]` DONE — 2026-12-05 |
| EN7 | Backend: creator flags, device report & review | EN6 | P11 | `[x]` DONE — 2026-12-05 |
| EN8 | Frontend: enforcement core library | EN0 | P3, P4, P5, P6, P9 | `[x]` DONE — 2026-12-05 |
| EN9 | Frontend: builder toggles, consent disclosure & entry notices | EN4, EN8 | P10 | `[x]` DONE — 2026-12-05 |
| EN10 | Frontend: launcher & exam tab (`/exam/[slug]`) | EN5, EN8, EN9 | P6, P8, P10 | `[x]` DONE — 2026-12-05 |
| EN11 | Frontend: `ExamLockGuard` & single-device screens | EN6, EN10 | P1, P2, P7, P10 | `[x]` DONE — 2026-12-05 |
| EN12 | Frontend: taking-page integration (lockdown, monitors, polling) | EN6, EN8, EN10 | P5, P8, P9 | `[x]` DONE — 2026-12-05 |
| EN13 | Frontend: creator analytics additions | EN7, EN12 | P10 | `[x]` DONE — 2026-12-05 |
| EN14 | Docs sync & final audit | EN1–EN13 | — | `[x]` DONE — 2026-12-05 |

**Overall: 15 / 15 modules done.** (AI: recompute this line when you finish a module.)

---

## 2. Decision register

### 2.1 Decided by the user (binding). IDs `D<n>`; `Q<n>` = the user's answer to my question n.

| ID | Decision |
|---|---|
| D1 (Q1) | Four **separate creator toggles**, each default **off**, available **only when "proctored mode" is on**: second-screen check, virtual-machine check, new-tab exam, console lockdown. |
| D2 (Q2) | These checks run on **laptops/desktops only**. Phones and tablets **skip** them and keep today's behavior. |
| D3 (Q3) | File name: `PROCTOR_ENFORCEMENT_SPEC.md`. |
| D4 (Q4) | If the browser cannot verify the screens (Firefox, Safari, API missing, or permission denied) the exam is **blocked**. A **notice on the page before the attempt window** says the quiz requires Chrome or Edge. |
| D5 (Q5) | Ask for the `getScreenDetails()` permission (prompt) to get the real screen count. |
| D6 (Q6) | Second screen detected **at start**: **block starting** until it is unplugged. |
| D7 (Q7) | Monitor **at start and continuously** during the exam by **event + polling** (no WebSocket). |
| D8 (Q8) | VM: **strong signal** (known VM GPU name) **blocks** the start; **weak signals** only **flag** for the creator. |
| D9 (Q9) | VM signals allowed: WebGL renderer/vendor, `hardwareConcurrency`, `deviceMemory` only. |
| D10 (Q10) | **Raw values are stored** (GPU strings, core count, memory), visible to the creator. |
| D11 (Q11) | Exam tab isolation: **no opener link, no cross-tab messaging**, **and** the original tab becomes unusable while the exam runs. |
| D12 (Q12) | The original tab shows a blocked "Exam in progress in another tab" screen. |
| D13 (Q13) | If the new tab/pop-up is blocked: show **"allow pop-ups" instructions with a retry**. |
| D14 (Q14) | The attempt (and timer) is created **in the new tab, only after its fullscreen succeeds**. |
| D15 (Q15) | **One active exam tab per attempt**; the newest takes over and the older is blocked (**server-enforced**). |
| D16 (Q16) | Closing the exam tab is **not** a violation; the student resumes via a new tab. |
| D17 (Q17) | Console lockdown includes **all six**: silent `console.*`, DevTools detection, hide questions while DevTools is open, a `debugger` trap, blocked right-click/selection, neutralized React DevTools hook. |
| D18 (Q18) | Lockdown applies **only on the exam tab during proctored attempts**. |
| D19 (Q19) | DevTools detected = a **violation** (same counter). |
| D20 (Q20) | New violations use the **same counter** (the (N+1)th terminates) and the same 2-second coalescing window. |
| D21 (Q21) | The creator sees **per-check flags** in the attempt list and detail. |
| D22 (Q22) | The creator can **mark flagged-but-not-terminated attempts as reviewed**. |
| D23 (Q23) | Use the **existing consent screen** (updated to disclose the new checks). |
| D24 (Q24) | Warnings use the **same generic message** for the new violation types (the existing "other violation" copy). |
| D25 (Q25) | Known limitations in §9 are **accepted**. |
| D26 (new) | **Fill the console with unusable output** so using it is difficult (design in §6.5, numbers in P9). |
| D27 (new) | Proctored exams (new-tab toggle on, desktop) open in a **new tab that closes after the result** (§6.3, details in P6). |
| D28 (new) | **Auth-based attempt:** a proctored attempt belongs to the login session that started it and **cannot be resumed from another device**. To continue elsewhere the ongoing attempt **must be terminated first**. **No WebSockets** (§4.3, details in P1, P2). |
| D29 | `window.open` must not use the `noopener` feature (it makes the return value always `null`, which hides pop-up blocking); isolation uses `w.opener = null` plus the COOP header (§6.3). |
| D30 | Context-menu/selection blocking is now **allowed on lockdown pages**; right-click is **not counted** (the earlier "not counted" rule stands). |
| D31 (Q26) | **No tests in the modules** (the user tests manually). Overrides the standing frontend-test rule for this feature only. Postman upkeep stays (standing rule). |

### 2.2 Amendments to other documents (EN0 applies them, each with a pointer "see PROCTOR_ENFORCEMENT_SPEC.md")

| # | Location | New content |
|---|---|---|
| A1 | `PROCTOR_SPEC.md` §4.2 (matrix) | Add `multi_screen_detected` and `devtools_detected`: **counted** when the attempt's matching enforcement flag is true (§4.4 here). |
| A2 | `PROCTOR_SPEC.md` §5.3 (start) and §5.5 | Start body gains `device`; `TakerAttempt` gains `enforcement`; creator payloads gain flag fields (§5 here). |
| A3 | `PROCTOR_SPEC.md` §8 (out of scope) | Remove "context-menu and text-selection blocking" for lockdown pages (D30). Orientation lock, Keyboard Lock and heartbeat stay out. |
| A4 | `QUIZ_SPEC.md` D24 | A **proctored** attempt resumes only from the login session that started it (D28). Non-proctored attempts are unchanged. |
| A5 | `auth_working.md` / `auth_fix.md` | Access token gains a `sid` claim; `RefreshToken.sessionId` is carried through every rotation and grace re-issue (§4.3). |
| A6 | `CLAUDE.md` | API table, env/headers notes, directory map, journal. |
| A7 | `QUIZ_SPEC.md` §8.6 / `PROCTOR_SPEC.md` §6.3 | For new-tab exams the taking UI renders inside `/exam/[slug]` (§6.3 here), not `/attempts/[id]`. |

### 2.3 OPEN decisions (blocked until the user replies `CONFIRMED` or edits)

Each row shows the **proposal**, which is non-binding until `CONFIRMED`.

| ID | Question | Proposal | Status |
|---|---|---|---|
| P1 | **Single-device rule: scope and meaning of "device".** | "Device" = **login session** (`sid`): two tabs of one browser are one device; another browser, profile, incognito window or machine is another device. Applies to **every proctored attempt**, on all device classes, **regardless of the four toggles**. Non-proctored attempts are unchanged. **Strict:** logging out and back in creates a new session, so the attempt then counts as "another device" and must be terminated to continue. | CONFIRMED |
| P2 | **What "terminate" means.** | From the other device the student sees "You have an ongoing attempt on another device" with a **Terminate and continue** button (confirm dialog). Terminate **finalizes** the old attempt (`auto_submitted`, scored from saved answers, `terminationReason = terminated_from_other_device`, `proctorFlagged = true`), it **counts toward `maxAttempts`**, and it is allowed **only from a different session** (the same session uses normal submit). Afterwards the student starts a new attempt if attempts remain (including creator grants). The old device finds out at its next request or poll (≤ `ATTEMPT_POLL_MS`). | CONFIRMED |
| P3 | **Device-class detection** (D2) and its server cross-check. | Client: `deviceClass = "mobile_tablet"` iff `maxTouchPoints > 0` **and** (`userAgentData.mobile === true` **or** UA matches `/Android\|iPhone\|iPad\|iPod\|Mobile\|Tablet/i` **or** (`platform === "MacIntel"` **and** `maxTouchPoints > 1`, i.e. iPadOS desktop mode)); else `"desktop"`. The client also reports `maxTouchPoints`. Server: treats the device as mobile/tablet only if the client says so **and** `maxTouchPoints ≥ 1` **and** (the `User-Agent`/`Sec-CH-UA-Mobile` header agrees **or** the UA contains `Macintosh` with `maxTouchPoints > 1`); any disagreement → **desktop** (stricter). All of this is client-reported and spoofable (§9). | CONFIRMED |
| P4 | **VM classification rules** (server-side, `enforcement.constants.ts`). | **Strong** (block): renderer **or** vendor matches `/vmware\|virtualbox\|vbox\|parallels\|qemu\|virtio\|hyper-?v\|bochs\|xen\|kvm/i`. **Weak** (flag only): renderer matches `/llvmpipe\|swiftshader\|softpipe\|microsoft basic render/i`, **or** `hardwareConcurrency ≤ 2`, **or** `deviceMemory ≤ 2`. **Unknown** (flag only, `vmVerdict = unknown`): WebGL unavailable or renderer/vendor empty or masked. Otherwise `clear`. Raw values stored per D10. Risk: false positives on cloud PCs, WSL, software-rendered laptops. | CONFIRMED |
| P5 | **Second-screen rules and monitoring.** | Start blocked if `screen.isExtended === true` **or** `screenCount > 1`; blocked as unverifiable if the API is missing, permission isn't `granted`, or `screenCount` is null (D4). During the exam: poll `screen.isExtended` every `SCREEN_POLL_MS = 2000` plus the `screen` `change` event; report `multi_screen_detected` once per **false→true transition** (counted, coalesced). Mirrored displays are undetectable (§9). | CONFIRMED |
| P6 | **New-tab mechanics and what happens at the end** (D27, D29). | Exam route `/exam/[slug]`, opened with `window.open("/exam/<slug>", "_blank")` inside the click handler; blocked if the return is `null`/closed; then `w.opener = null`; the exam documents are served with `Cross-Origin-Opener-Policy: same-origin`. The exam tab **never changes URL** (no navigation, only `router.replace` if ever needed), so its history stays at one entry, which keeps `window.close()` allowed. At the end: exit fullscreen, show "Exam submitted. This tab will close in 5 seconds." (`EXAM_CLOSE_DELAY_MS`), call `window.close()`; if the tab is still open after 500 ms show "You can close this tab now." The **result is shown in the original tab** (§6.4). | CONFIRMED |
| P7 | **How "the original tab becomes unusable" is enforced** (D11, D12). | **Server-driven**, so a reload cannot bypass it: a global `ExamLockGuard` in the authenticated layout polls `GET /api/attempts/active` every `EXAM_LOCK_POLL_MS = 10000` on every route except `/exam/*` and `/auth*`; while an active new-tab attempt of **this session** exists it replaces the page with the blocked screen. This blocks **every non-exam tab of the session**, not only the launching one. When the attempt ends it redirects to that attempt's result. | CONFIRMED |
| P8 | **Tab takeover and end-of-attempt detection** (D15). | Each exam tab generates an in-memory `tabId` (`crypto.randomUUID()`, not stored) and sends `X-Exam-Tab` on every request. The **start/resume** call claims the attempt for that tab (`Attempt.activeTabId`); any other tab's later requests get `409 ATTEMPT_TAB_REPLACED`. The exam tab also polls `GET /api/attempts/:id` every `ATTEMPT_POLL_MS = 15000` to learn quickly that it was replaced, terminated elsewhere, or finalized. | CONFIRMED |
| P9 | **Console lockdown details** (D17, D18, D26). | See §6.5 and the constants table there: no-op `console.*`; initial burst of 500 junk messages at install; while DevTools is detected: floods of `LOCKDOWN_FLOOD_BATCH = 50` messages every `LOCKDOWN_FLOOD_INTERVAL_MS = 250` plus `console.clear()` every third batch, capped at `LOCKDOWN_MAX_MESSAGES_PER_SEC = 400`; detection by debugger-pause timing (threshold `DEVTOOLS_PAUSE_THRESHOLD_MS = 100`, poll `DEVTOOLS_POLL_MS = 500`) **or** a console-getter probe; a continuous `debugger` loop while open; "Begin exam" blocked while DevTools is open; the inert React hook script on **all** `/exam/*` and `/attempts/*` documents in **production builds**. | CONFIRMED |
| P10 | **Wording** for every new screen, notice and the consent disclosure (§7). | As drafted in §7.4. | CONFIRMED |
| P11 | **Technical bundle:** every column, enum, constant, route, error code and header in §4, §5 and §6. | As written in this file. | CONFIRMED |

---

## 3. Concepts

- **Enforced checks** = the four toggles, active only when `Quiz.proctoringEnabled` is true **and** the
  device is classed `desktop` (D2). The **effective** values are copied onto `Attempt` at start, like
  the existing proctoring settings.
- **Login session (`sid`)** = a random uuid created at login/verify/Google sign-in and carried through
  every refresh rotation and grace re-issue. It identifies one browser login.
- **Exam tab** = the tab at `/exam/[slug]` for an attempt whose `requireNewTab` is true. Its `tabId`
  lives only in memory.
- **Violation / warning / termination** keep the meaning from `PROCTOR_SPEC.md` §3 (one shared counter,
  N warnings, the (N+1)th violation terminates).

---

## 4. Backend design

### 4.1 Prisma changes (names final; ⟦P11⟧)

```prisma
enum DeviceClass { desktop mobile_tablet }
enum VmVerdict   { clear weak unknown }
// Extend ProctorEventType (existing values stay): ADD multi_screen_detected devtools_detected
// Extend TerminationReason (existing: proctor_violation_limit): ADD terminated_from_other_device

model RefreshToken { sessionId String }            // see migration notes

model Quiz {   // ADD (all default false; only meaningful when proctoringEnabled)
  checkMultiScreen    Boolean @default(false)
  checkVirtualMachine Boolean @default(false)
  requireNewTab       Boolean @default(false)
  consoleLockdown     Boolean @default(false)
}

model Attempt {   // ADD
  sessionId           String?       // owning login session (proctored attempts only)
  deviceClass         DeviceClass?  // effective class used at start (null if not proctored)
  checkMultiScreen    Boolean @default(false)   // EFFECTIVE (toggle AND desktop)
  checkVirtualMachine Boolean @default(false)
  requireNewTab       Boolean @default(false)
  consoleLockdown     Boolean @default(false)
  vmVerdict           VmVerdict?
  deviceReport        Json?         // raw values (creator-only)
  activeTabId         String?
  flagsReviewedAt     DateTime?
}
```

**Migration notes:** (1) `RefreshToken.sessionId`: add nullable, backfill `UPDATE "RefreshToken" SET "sessionId" = id::text`, then set NOT NULL (existing sessions each become their own session; the next rotation inherits it). (2) New enum values via `ALTER TYPE … ADD VALUE`; do not reference them in the same migration. (3) Migration committed.

### 4.2 Pure rules (`src/modules/attempts/enforcement.rules.ts`, no Prisma/Express imports; ⟦P3⟧ ⟦P4⟧ ⟦P5⟧)

- `effectiveDeviceClass(report, headers): DeviceClass` per P3.
- `evaluateScreens(screens): "ok" | "unavailable" | "multiple"` per P5.
- `classifyVm(vm): { verdict: "clear"|"weak"|"unknown"|"strong" }` per P4 (patterns and thresholds are constants in `enforcement.constants.ts`, **the only place they live**).
- Constants: `VM_STRONG_RENDERER_PATTERNS`, `VM_WEAK_RENDERER_PATTERNS`, `VM_WEAK_MAX_CORES = 2`, `VM_WEAK_MAX_MEMORY_GB = 2`, `DEVICE_STRING_MAX = 256`.

### 4.3 Login session and attempt binding (⟦P1⟧, D28)

- `signAccessToken(userId, email, sid)` adds claim `sid`; `AccessTokenPayload` gains `sid: string`; `req.user` gains `sid?: string` (type augmentation in `src/types/http.d.ts`). Tokens issued before deploy have no `sid`.
- `sid` creation: login, `verifyCode`, `googleOAuth` → `randomUUID()` stored in the new `RefreshToken.sessionId`. **Rotation and grace re-issue copy the old row's `sessionId`.** Password reset revokes all rows (sessions die).
- Every attempt route that needs `sid` and finds none → `401 UnauthorizedError` (the existing client 401 path refreshes and retries once, yielding a token with `sid`).
- At attempt creation for a **proctored** quiz: `Attempt.sessionId = req.user.sid`.
- **Binding check** `assertAttemptSession(attempt, sid)`: if `attempt.sessionId != null && attempt.sessionId !== sid` → `409 ATTEMPT_ON_ANOTHER_DEVICE` with `details: { attemptId, startedAt, expiresAt }`. Applied on: start/resume, `GET /api/attempts/:id` (in-progress), autosave, submit, events, `GET /api/attempts/active` (filter), and **not** on result/history reads of finished attempts.
- **Terminate** (§5.1): finalize with `terminated_from_other_device` per P2. Only a **different** session may call it; the same session → `409 TERMINATE_NOT_APPLICABLE`.
- No WebSockets: the other device learns by its next request, or by `ATTEMPT_POLL_MS` polling (§6.6).

### 4.4 Enforcement at start/resume (⟦P3⟧–⟦P5⟧, EN5)

`POST /api/quizzes/:id/attempts` order for a **proctored** quiz (inserts into `QUIZ_SPEC.md` §4.8 / `PROCTOR_SPEC.md` §5.3):
1. Existing validations (acknowledgment, `fullscreenSupported`).
2. If any of the four quiz toggles is on: body must carry `device` (§5.2); else `device` must be absent (422).
3. `deviceClass = effectiveDeviceClass(...)`. Effective flags = quiz toggle **and** `deviceClass === "desktop"`.
4. **Existing in-progress attempt?** → `assertAttemptSession`; (same session) → re-run steps 5–6 on the new report (a resume must also pass); then claim the tab (§4.5) and return it (`resumed: true`).
5. If `checkMultiScreen`: `evaluateScreens` → `unavailable` ⇒ `409 SCREEN_CHECK_UNAVAILABLE`; `multiple` ⇒ `409 MULTIPLE_SCREENS`.
6. If `checkVirtualMachine`: `classifyVm` → `strong` ⇒ `409 VIRTUAL_MACHINE_DETECTED`; otherwise `vmVerdict` = `clear|weak|unknown`.
7. Remaining existing start rules (window, `maxAttempts` with grants, …), then create the attempt storing `sessionId`, `deviceClass`, the four effective flags, `vmVerdict`, `deviceReport` (the sanitized raw values), `activeTabId` = the request's `X-Exam-Tab` (if `requireNewTab`).
A blocked start (409 in steps 5–6) creates **no** attempt and consumes **no** attempt count.

### 4.5 Tab enforcement (⟦P8⟧, EN6)

Applies only when `attempt.requireNewTab` is true. Controllers read `X-Exam-Tab` (validated as uuid, else undefined) and pass it to the service as a plain parameter.
`assertExamTab(attempt, tabId)`: no `tabId` → `409 EXAM_TAB_REQUIRED`; `tabId !== attempt.activeTabId` → `409 ATTEMPT_TAB_REPLACED`. Applied on `GET /api/attempts/:id` (in-progress), autosave, submit, events. **Only the start/resume call claims** (sets `activeTabId`). `GET /api/attempts/active` is exempt (any tab of the session may call it).

### 4.6 Counting additions (amends `PROCTOR_SPEC.md` §4.2; D19, D20)

| Event | Counted when | Else |
|---|---|---|
| `multi_screen_detected` | `attempt.checkMultiScreen` is true | logged uncounted |
| `devtools_detected` | `attempt.consoleLockdown` is true | logged uncounted |

Both obey the existing coalescing window (`VIOLATION_COALESCE_MS`), the shared counter and the (N+1)th termination, and follow the existing events-endpoint procedure unchanged. `detail` stays forbidden for these types.

### 4.7 Creator side (EN7, D21, D22)

Derived `flags` on each attempt (computed on read, never stored): `vm_suspected` (`vmVerdict` is `weak` or `unknown`), `multi_screen` (any `multi_screen_detected` event), `devtools` (any `devtools_detected` event), `terminated_other_device` (`terminationReason = terminated_from_other_device`).
`POST /api/quizzes/:id/attempts/:attemptId/proctor-review` body becomes `{ action: "dismiss_and_grant_attempt" | "mark_reviewed" }`:
- `dismiss_and_grant_attempt`: unchanged (`PROCTOR_SPEC.md` §5.7). It also applies to `terminated_from_other_device` attempts (they are `proctorFlagged`).
- `mark_reviewed`: allowed when the attempt has at least one flag and `flagsReviewedAt` is null; sets `flagsReviewedAt = now`; else `409 PROCTOR_REVIEW_NOT_APPLICABLE` / `PROCTOR_REVIEW_ALREADY_DONE`.

### 4.8 Rate limits (extends the existing limiter and `RateLimitBucket`)

`GET /api/attempts/active`: 60 / min / user. `POST /api/attempts/:id/terminate`: 10 / min / user. Existing buckets unchanged.

### 4.9 Deployment order

Additive migration → backend → frontend. EN2 makes old access tokens (no `sid`) get one 401 on attempt routes, which the client heals by refreshing.

---

## 5. API changes

### 5.1 Endpoints

| Method & path | Guard | Body (strict) | Success | Notes |
|---|---|---|---|---|
| `POST /api/quizzes/:id/attempts` | auth; header `X-Exam-Tab` | existing + `device?` | unchanged shape (+ `enforcement`) | §4.4; new 409s |
| `GET /api/attempts/active` | auth | — | `200 { active: ActiveExam \| null, serverNow }` | the caller's in-progress attempt **of this session** with `requireNewTab`; lazily finalizes an expired one first (then `null`) |
| `POST /api/attempts/:attemptId/terminate` | auth | `{}` | `200 { terminated: true }` | §4.3 / P2; owner only; other session only |
| `GET /api/attempts/:attemptId` | auth; `X-Exam-Tab` | — | unchanged (+ `enforcement`) | session + tab guards |
| `PUT …/answers/:questionId`, `POST …/submit`, `POST …/events` | auth; `X-Exam-Tab` | unchanged | unchanged | session + tab guards; events accept the two new types |
| `POST /api/quizzes/:id/attempts/:attemptId/proctor-review` | owner | `{ action }` | `200` creator attempt detail | adds `mark_reviewed` |

Route registration: `GET /api/attempts/active` before `GET /api/attempts/:attemptId`. CORS `allowedHeaders` must include `X-Exam-Tab` (needed in development, where the API is cross-origin).

### 5.2 Payloads

```ts
type DeviceReport = {
  deviceClass: "desktop" | "mobile_tablet";
  maxTouchPoints: number;                           // int ≥ 0
  screens?: { isExtended: boolean | null; screenCount: number | null; apiAvailable: boolean;
              permission: "granted" | "denied" | "prompt" | "unsupported" };
  vm?: { webglVendor: string | null; webglRenderer: string | null;
         hardwareConcurrency: number | null; deviceMemory: number | null };
};
// strings ≤ DEVICE_STRING_MAX, trimmed; `screens` required iff checkMultiScreen; `vm` required iff checkVirtualMachine
type ActiveExam = { attemptId: string; quizId: string; quizSlug: string; title: string;
                    startedAt: string; expiresAt: string | null };
// TakerAttempt adds (null when not proctored):
type Enforcement = { deviceClass: "desktop" | "mobile_tablet"; checkMultiScreen: boolean;
  checkVirtualMachine: boolean; requireNewTab: boolean; consoleLockdown: boolean };
// TakerQuizInfo adds:
//   checks: { multiScreen: boolean; virtualMachine: boolean; newTab: boolean; consoleLockdown: boolean }  (all false if not proctored)
// Creator attempt list/detail add: flags[], flagsReviewedAt, vmVerdict; detail also adds deviceReport.
// AttemptResult / history already carry terminationReason; it may now be "terminated_from_other_device".
```
Quiz create/patch bodies gain the four booleans, validated on the **merged state**: if the effective `proctoringEnabled` is false, any of them being `true` → 422; turning `proctoringEnabled` off stores all four as `false` (same pattern as `maxViolations`). They are **live** fields (like `proctoringEnabled`), copied to the attempt at start.

### 5.3 New error codes (all `409` unless noted)

`ATTEMPT_ON_ANOTHER_DEVICE` (details: `attemptId, startedAt, expiresAt`) · `TERMINATE_NOT_APPLICABLE` · `EXAM_TAB_REQUIRED` · `ATTEMPT_TAB_REPLACED` · `SCREEN_CHECK_UNAVAILABLE` · `MULTIPLE_SCREENS` · `VIRTUAL_MACHINE_DETECTED`. Post-finalize requests keep the existing `ATTEMPT_NOT_ACTIVE`, with `details: { terminationReason }` added when applicable.

---

## 6. Frontend design

Paths are relative to the frontend root; EN0 records the real folder convention. Proposed library folder `lib/enforcement/`.

### 6.1 Constants (`lib/enforcement/constants.ts`, single source)

`SCREEN_POLL_MS = 2000` · `DEVTOOLS_POLL_MS = 500` · `DEVTOOLS_PAUSE_THRESHOLD_MS = 100` · `EXAM_LOCK_POLL_MS = 10000` · `ATTEMPT_POLL_MS = 15000` · `EXAM_CLOSE_DELAY_MS = 5000` · `EXAM_CLOSE_FALLBACK_MS = 500` · `LOCKDOWN_INITIAL_BURST = 500` · `LOCKDOWN_FLOOD_BATCH = 50` · `LOCKDOWN_FLOOD_INTERVAL_MS = 250` · `LOCKDOWN_MAX_MESSAGES_PER_SEC = 400`.

### 6.2 Device, screens and VM probes (`lib/enforcement/device.ts`)

- `detectDeviceClass()` per P3; returns `{ deviceClass, maxTouchPoints }`.
- `requestScreenReport()` **must run from a user gesture** (a "Check my screens" button) because `getScreenDetails()` may prompt:
  ```ts
  const api = typeof (window as any).getScreenDetails === "function";
  if (!api) return { isExtended: (screen as any).isExtended ?? null, screenCount: null, apiAvailable: false, permission: "unsupported" };
  try { const d = await (window as any).getScreenDetails();
        return { isExtended: (screen as any).isExtended ?? null, screenCount: d.screens.length, apiAvailable: true, permission: "granted" }; }
  catch (e) { return { isExtended: (screen as any).isExtended ?? null, screenCount: null, apiAvailable: true,
                       permission: (e as DOMException).name === "NotAllowedError" ? "denied" : "unsupported" }; }
  ```
- `probeVm()`: create an offscreen `<canvas>`, get a WebGL context, read `WEBGL_debug_renderer_info` (`UNMASKED_VENDOR_WEBGL`, `UNMASKED_RENDERER_WEBGL`), plus `navigator.hardwareConcurrency` and `navigator.deviceMemory`; every value `null` when unavailable; never throw.
- `startScreenMonitor(onMultiScreen)`: poll `screen.isExtended` every `SCREEN_POLL_MS` plus `screen.addEventListener("change", …)`; call `onMultiScreen()` on each **false→true transition** only.

### 6.3 New-tab exam (D27, D29; ⟦P6⟧, ⟦P8⟧)

**Launcher** on `/q/[slug]` (desktop-class, quiz `checks.newTab` true): the Start/Resume button runs, **synchronously in the click handler**:
```ts
const w = window.open(`/exam/${slug}`, "_blank");   // never the "noopener" feature: it forces a null return
if (!w || w.closed) { showPopupBlockedHelp(); return; }   // D13: instructions + Retry button
try { w.opener = null; } catch {}
setLaunched(true);                                   // original tab shows the blocked screen (§6.4)
```
**Headers** (`next.config.ts` `headers()`), for sources `/exam/:path*` **and** `/attempts/:path*` (a reload must keep them): `Cross-Origin-Opener-Policy: same-origin`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, `Content-Security-Policy: frame-ancestors 'none'`. If a CSP already exists, EN0 records it and the AI merges rather than duplicates (STOP and ask if unsure).

**Exam route `/exam/[slug]`** (inside the authenticated layout, excluded from `ExamLockGuard`). One document for the whole exam; **the URL never changes**, so history stays at one entry (this is what keeps `window.close()` allowed). In-document states:

| State | What happens |
|---|---|
| `consent` | the **existing consent screen** (updated disclosure, §7.4) with the required checkbox |
| `setup` | `SetupChecks`: browser/device row, screens row with a **Check my screens** button (§6.2), VM probe (silent), DevTools-closed row (when lockdown); gains a **"Code runner"** row when `requiresRunner` is true (see `CODING_QUESTIONS_SPEC.md` §8.6 / A5). **Begin** stays disabled until every enabled check passes |
| `begin` | tap **Begin exam** → `requestFullscreen()` **first and synchronously**, then `POST /api/quizzes/:id/attempts` with `device`, `fullscreenSupported`, `proctoringAcknowledged` and header `X-Exam-Tab` (D14: no attempt unless fullscreen succeeded) |
| `taking` | the existing taking UI, rendered **inline** (EN12 extracts it into a component used by both `/attempts/[id]` and `/exam/[slug]`) |
| `finished` | exit fullscreen, show the §7.4 notice, wait `EXAM_CLOSE_DELAY_MS`, call `window.close()`; after `EXAM_CLOSE_FALLBACK_MS` still open ⇒ show "You can close this tab now." |
| `blocked-*` | `ATTEMPT_TAB_REPLACED`, `ATTEMPT_ON_ANOTHER_DEVICE`, `SCREEN_CHECK_UNAVAILABLE`, `MULTIPLE_SCREENS`, `VIRTUAL_MACHINE_DETECTED`, `EXAM_TAB_REQUIRED` screens (copy in §7.4) |

A reload of `/exam/[slug]` returns to `consent` (the existing "tap to continue" gate is replaced by this flow); the start call returns the in-progress attempt (`resumed: true`) and claims the tab.
`/attempts/[attemptId]` for a `requireNewTab` attempt shows the `EXAM_TAB_REQUIRED` screen ("Open this exam from the quiz page") with a **Go to quiz page** button; no taking UI renders there.
The `tabId` lives in `lib/examTab.ts` (module variable generated on first use). `lib/api.ts` attaches `X-Exam-Tab` when it is set.
**Phones and tablets, and quizzes with `newTab` off, keep today's same-tab flow.**

### 6.4 `ExamLockGuard` (⟦P7⟧)

A client component in the authenticated layout. On every route except `/exam/*` and `/auth*`, and only when a user is logged in: poll `GET /api/attempts/active` every `EXAM_LOCK_POLL_MS` (also once on mount and on `visibilitychange` → visible).
- `active` non-null → render the **blocked screen** instead of the page: "Your exam is open in another tab" + **Open exam tab again** (runs the §6.3 launcher code; a pop-up block shows the same help) . Remember `lastActive`.
- `active` becomes null after having been non-null → `router.replace("/attempts/<lastActive.attemptId>/result")`.
- The launcher's local `launched` state shows the same screen immediately after opening, with a **Cancel** link (for an exam tab closed before an attempt existed).
- Poll failures (network/5xx) never unblock and never redirect; keep the last state.

### 6.5 Console lockdown (D17, D18, D26; ⟦P9⟧)

Installed **only** when the attempt's effective `consoleLockdown` is true, from the moment the `/exam/[slug]` route mounts (so nothing can be hooked before the attempt) until the exam finishes; `stop()` restores everything. Module `lib/enforcement/lockdown.ts`:

1. **Silent console:** capture `const orig = { ...console }` first, then replace every `console` method with a no-op. The flood uses only `orig`.
2. **Noise generator:** junk only; never any app data, token, answer, or HTML. Kinds: long random hex/base64 strings (1–4 KB), fake warning/error text, large nested objects through `orig.dir`, `orig.table` with random 20×10 data, deep `orig.group` nesting. Obeys `LOCKDOWN_MAX_MESSAGES_PER_SEC`. At install: one burst of `LOCKDOWN_INITIAL_BURST` messages (this fills the console buffer so earlier output is pushed out). **While DevTools is detected:** every `LOCKDOWN_FLOOD_INTERVAL_MS` emit `LOCKDOWN_FLOOD_BATCH` messages and call `orig.clear()` every third batch. **No flooding while DevTools is closed** (protects low-end laptops).
3. **DevTools detector** (`DEVTOOLS_POLL_MS`): (a) **debugger-pause timing**: measure `performance.now()` around the constant `Function("debugger")()`; a delta above `DEVTOOLS_PAUSE_THRESHOLD_MS` ⇒ open. Do **not** write a literal `debugger;` statement (minifiers drop it). (b) **console-getter probe**: log a fresh detached element whose `id` getter flips a flag when a console renders it. Open = (a) or (b). Report `devtools_detected` **once per closed→open transition** (counted). While open: the existing `warning` state (questions unmounted), the **Continue** button disabled, and a continuous `debugger` loop (the same constant `Function`, every 50 ms).
4. **Pre-start:** `SetupChecks` shows the DevTools row failing, and **Begin** disabled, while DevTools is open.
5. **Right-click/selection:** `contextmenu`, `selectstart`, `dragstart` prevented on the exam document; `user-select: none` on exam content. Right-click is **not counted** (D30). *(Amended: text selection and allowed editor shortcuts are permitted inside `[data-allow-editor-shortcuts]` regions — see `CODING_QUESTIONS_SPEC.md` §8.4 / A5.)*
6. **React DevTools hook:** an inline `<script>` in the root layout `<head>`, rendered in **production builds only**, that runs on pathnames starting with `/exam/` or `/attempts/` and defines `window.__REACT_DEVTOOLS_GLOBAL_HOOK__` as a frozen inert object (`isDisabled: true`, `supportsFiber: true`, no-op `inject`, `onCommitFiberRoot`, `onCommitFiberUnmount`, `onPostCommitFiberRoot`, `renderers: new Map()`) with `writable: false, configurable: false`. Best effort (an extension that runs first wins, §9).

### 6.6 Taking-page integration (EN12)

Hook `useEnforcement(attempt)`:
- Install lockdown if `enforcement.consoleLockdown`; start the screen monitor if `enforcement.checkMultiScreen`; report `multi_screen_detected` / `devtools_detected` through the existing reporter (same retry/idempotency).
- Poll `GET /api/attempts/:id` every `ATTEMPT_POLL_MS` (for proctored attempts): if the response, or any request, is `ATTEMPT_ON_ANOTHER_DEVICE`, `ATTEMPT_TAB_REPLACED`, `ATTEMPT_NOT_ACTIVE` or `EXAM_TAB_REQUIRED`, stop all listeners and show the matching screen (§7.4). `ATTEMPT_NOT_ACTIVE` with `terminationReason = terminated_from_other_device` shows "Your attempt was ended because it was continued on another device." and then follows the `finished` state.
- All existing proctoring behavior (fullscreen overlay, warnings, counter, termination screen, wake lock) is unchanged.

---

## 7. UI and wording (⟦P10⟧)

### 7.1 Theme rule

Only existing components and tokens. The consent screen is updated, not replaced (D23). `SetupChecks` rows use the existing list/banner/loading patterns; if none fits, STOP and ask.

### 7.2 Builder (EN9)

Under the existing Proctoring section, when proctoring is on, four toggles (each default **off**) with help text from §7.4. Turning proctoring off hides them and sends them as `false`.

### 7.3 Entry page (EN9)

On `/q/[slug]` for desktop-class devices: when `checks.multiScreen` is true, show the Chrome/Edge notice (D4) **before** the Start button; when `checks.newTab` is true, the Start button text becomes "Open exam in a new tab". Phones/tablets see neither.

### 7.4 Copy (proposed English)

| Where | Text |
|---|---|
| Builder toggles | **Check for multiple screens** — "Blocks the exam if a second display is connected. Students must use Chrome or Edge on a laptop or desktop and allow the multiple-screens permission. Not applied on phones or tablets." · **Check for virtual machines** — "Blocks known virtual machines and flags suspicious devices for you." · **Open the exam in a new tab** — "The exam runs in its own tab, which closes after the result." · **Lock down the browser console** — "Makes developer tools hard to use and counts opening them as a violation." |
| Chrome/Edge notice | "This quiz requires Google Chrome or Microsoft Edge on a laptop or desktop with a single screen." |
| Consent disclosure (added lines, only for enabled checks) | "We check how many screens are connected." · "We read your graphics adapter name, CPU core count and memory to detect virtual machines; the creator can see these values." · "The exam opens in a new tab that closes when you finish." · "Developer tools are restricted; opening them counts as a violation." · "An attempt can only continue on the device where it started." |
| Pop-up blocked | "Your browser blocked the exam tab. Allow pop-ups for this site, then try again." Button: **Try again** |
| Launcher blocked screen | "Your exam is open in another tab." / "Finish it there. This page updates when you're done." Buttons: **Open exam tab again**, **Cancel** |
| Setup rows | "Browser and device" · "Screens" with button **Check my screens** · "Virtual machine check" · "Developer tools closed" · statuses: "Checking…", "Passed", "Action needed" |
| `SCREEN_CHECK_UNAVAILABLE` | "We couldn't verify your screens. Use Chrome or Edge on a laptop or desktop and allow the multiple-screens permission when asked." |
| `MULTIPLE_SCREENS` | "More than one screen is connected. Disconnect the extra displays and try again." |
| `VIRTUAL_MACHINE_DETECTED` | "This quiz can't be taken in a virtual machine." |
| `ATTEMPT_ON_ANOTHER_DEVICE` | "You have an ongoing attempt on another device." / "Terminate it to continue here. It will be submitted with the answers saved so far and counts as one attempt." Buttons: **Terminate and continue** (confirm dialog), **Cancel** |
| `ATTEMPT_TAB_REPLACED` | "This exam was opened in another tab. Close this tab." |
| `EXAM_TAB_REQUIRED` | "Open this exam from the quiz page." Button: **Go to quiz page** |
| Ended elsewhere | "Your attempt was ended because it was continued on another device." |
| Exam finished (exam tab) | "Exam submitted. This tab will close in {n} seconds." / fallback "You can close this tab now." |
| Warnings for the new violations | the existing generic "other violation" copy (D24) |
| Result page (terminated elsewhere) | "Your attempt was ended because it was continued on another device." |

---

## 8. Modules

Each: **Goal · Depends on · Blocked by · Deliverables · Acceptance · Status**. Obey §0.5 at the end of every one. **No test files** (D31).

### EN0 — Discovery, baseline & amendments
**Status:** DONE — 2026-12-05 · **Depends on:** — · **Blocked by:** —
**Deliverables:** verify all base trackers are `DONE` and their decisions `CONFIRMED`; read `auth.service.ts`, `auth.repository.ts`, `auth.middleware.ts`, `src/types/http.d.ts`, the attempts module (start, guards, events, finalize), `PROCTOR_SPEC.md` code (reporter, `useProctor`, taking page, rules screen), `next.config.ts` (existing headers/CSP), `middleware.ts`, the authenticated layout, `lib/api.ts`, the consent/rules component. Fill §10 (including the UI inventory check for a "check status row"). Apply A1–A7. Show the user P1–P11 and ask for any still `OPEN`.
**Acceptance:**
- [x] Base modules verified (or the user consulted)
- [x] §10 fully filled
- [x] A1–A7 applied
- [x] User shown the open-decision list

### EN1 — Prisma schema & migration
**Status:** DONE — 2026-12-05 · **Depends on:** EN0 · **Blocked by:** P11
**Deliverables:** §4.1 in full, with the backfill and notes.
**Acceptance:**
- [x] Migration applies on an empty DB and on the current DB; every existing `RefreshToken` has a `sessionId`
- [x] New enum values present and not referenced in the same migration
- [x] `pnpm db:generate` and `pnpm typecheck` pass (no new errors)

### EN2 — Auth: login-session id
**Status:** DONE — 2026-12-05 · **Depends on:** EN1 · **Blocked by:** P1, P11
**Deliverables:** §4.3 auth parts: `sid` in access tokens, `req.user.sid`, `RefreshToken.sessionId` created at login/verify/Google and copied on rotation and grace re-issue; type augmentations.
**Acceptance:**
- [x] A fresh login yields a token with `sid`; refresh and grace paths keep the **same** `sid`
- [x] A new login on another browser yields a different `sid`
- [x] Password reset still revokes all sessions
- [x] Tokens without `sid` still work on non-attempt routes
- [x] `pnpm typecheck` no new errors; Postman updated

### EN3 — Backend pure rules, constants & schemas
**Status:** DONE — 2026-12-05 · **Depends on:** EN1 · **Blocked by:** P3, P4, P5, P11
**Deliverables:** §4.2: `enforcement.constants.ts`, `enforcement.rules.ts`, Zod schemas for `device`, the terminate body and the extended review body.
**Acceptance:**
- [x] `effectiveDeviceClass`, `evaluateScreens`, `classifyVm` implement P3–P5 exactly
- [x] All thresholds and patterns exist only in the constants file
- [x] Strings are trimmed and capped at `DEVICE_STRING_MAX`; `device` schema is `.strict()`
- [x] No Express/Prisma imports in the rules file

### EN4 — Backend: quiz enforcement toggles API
**Status:** DONE — 2026-12-05 · **Depends on:** EN3 · **Blocked by:** P11
**Deliverables:** the four toggles on create/patch/get, merged-state validation (§5.2), `TakerQuizInfo.checks`.
**Acceptance:**
- [x] Any toggle `true` while proctoring is off → 422; turning proctoring off stores all four `false`
- [x] A patch sending one toggle validates against the merged state
- [x] Mutations increment `revision`; stale → 409
- [x] `checks` is all-false for non-proctored quizzes
- [x] Postman updated

### EN5 — Backend: start/resume enforcement
**Status:** DONE — 2026-12-05 · **Depends on:** EN2, EN4 · **Blocked by:** P1, P3, P4, P5, P8
**Deliverables:** §4.4 and the start part of §4.5 (tab claim); `device` body handling; new 409s; stored attempt fields.
**Acceptance:**
- [x] `device` required iff any toggle is on, otherwise 422 if present
- [x] Screens: `unavailable` → `SCREEN_CHECK_UNAVAILABLE`; `multiple` → `MULTIPLE_SCREENS`; blocked starts create no attempt and consume no attempt count
- [x] VM: `strong` → `VIRTUAL_MACHINE_DETECTED`; weak/unknown/clear stored in `vmVerdict`; raw values in `deviceReport`
- [x] Mobile/tablet (per P3) skips all four checks and stores the effective flags as `false`
- [x] Resume from the **same** session re-runs the device checks and claims the tab; from **another** session → `ATTEMPT_ON_ANOTHER_DEVICE`
- [x] `sessionId` stored for every proctored attempt; non-proctored attempts untouched
- [x] Postman updated

### EN6 — Backend: attempt guards, terminate, active-exam, events
**Status:** DONE — 2026-12-05 · **Depends on:** EN5 · **Blocked by:** P1, P2, P7, P8, P11
**Deliverables:** §4.3 binding checks and §4.5 tab checks on the listed routes; `POST /terminate`; `GET /active`; the two new event types in counting (§4.6); rate limits (§4.8); `ATTEMPT_NOT_ACTIVE` details; CORS `X-Exam-Tab`.
**Acceptance:**
- [x] Autosave/submit/events/GET from another session → `ATTEMPT_ON_ANOTHER_DEVICE`; result reads of finished attempts still work for the owner
- [x] A second exam tab claiming via start makes the first tab's next request return `ATTEMPT_TAB_REPLACED`; a request with no `X-Exam-Tab` on a `requireNewTab` attempt → `EXAM_TAB_REQUIRED`
- [x] Terminate: other session only; finalizes with `terminated_from_other_device`, scored from saved answers, `proctorFlagged = true`, counts toward `maxAttempts`; same session → `TERMINATE_NOT_APPLICABLE`; the old device then gets `ATTEMPT_NOT_ACTIVE` with the reason
- [x] `GET /active` returns only this session's in-progress `requireNewTab` attempt, lazily finalizes an expired one, and is registered before `/:attemptId`
- [x] `multi_screen_detected` / `devtools_detected` count only when the matching attempt flag is true, with coalescing and the shared counter
- [x] Postman updated

### EN7 — Backend: creator flags, device report & review
**Status:** DONE — 2026-12-05 · **Depends on:** EN6 · **Blocked by:** P11
**Deliverables:** §4.7: derived `flags`, `vmVerdict`, `flagsReviewedAt`, `deviceReport` in creator detail, `mark_reviewed`.
**Acceptance:**
- [x] Flags derive correctly from verdict/events/termination reason
- [x] `deviceReport` appears only in the owner's detail (never in any taker payload)
- [x] `mark_reviewed` rules and 409s as §4.7; `dismiss_and_grant_attempt` works for `terminated_from_other_device`
- [x] Non-owner → 404
- [x] Postman updated

### EN8 — Frontend: enforcement core library
**Status:** DONE — 2026-12-05 · **Depends on:** EN0 · **Blocked by:** P3, P4, P5, P6, P9
**Deliverables:** `lib/enforcement/{constants,device,lockdown,devtools,noise,examTab}.ts`; `X-Exam-Tab` support in `lib/api.ts`; headers in `next.config.ts`; the inert React hook script (§6.5.6); typed models for the new payloads. **No React components here.**
**Acceptance:**
- [x] All constants in one file; none hardcoded elsewhere
- [x] `detectDeviceClass`, `requestScreenReport`, `probeVm`, `startScreenMonitor` per §6.2 (never throw, `null` for missing values, monitor fires on false→true only)
- [x] Lockdown: `orig` captured before no-op replacement; flood uses only `orig`; flood only while DevTools is detected; rate cap respected; `stop()` restores `console`
- [x] Debugger trap uses the constant `Function`, no literal `debugger;` in source
- [x] Headers present for `/exam/:path*` and `/attempts/:path*`; any existing CSP merged, not duplicated
- [x] `lib/api.ts` is still the only `fetch` caller

### EN9 — Frontend: builder toggles, consent disclosure & entry notices
**Status:** DONE — 2026-12-05 · **Depends on:** EN4, EN8 · **Blocked by:** P10
**Acceptance:**
- [x] Four toggles appear only when proctoring is on, default off, with the §7.4 help text; they save via create/patch
- [x] Turning proctoring off hides them and sends `false`
- [x] The existing consent screen lists the extra lines for enabled checks only; its look is unchanged
- [x] Chrome/Edge notice shows before Start when `checks.multiScreen` (desktop-class only); button text per §7.3

### EN10 — Frontend: launcher & exam tab
**Status:** DONE — 2026-12-05 · **Depends on:** EN5, EN8, EN9 · **Blocked by:** P6, P8, P10
**Deliverables:** launcher (§6.3), `/exam/[slug]` with the states in §6.3, `SetupChecks`, finish-and-close, all `blocked-*` screens, `/attempts/[id]` guard screen for new-tab attempts.
**Acceptance:**
- [x] `window.open` runs synchronously in the click handler without `noopener`; a blocked pop-up shows the help with **Try again**
- [x] The exam URL never changes during the exam; no `router.push` is used in the exam tab
- [x] `requestFullscreen()` is called first in the **Begin** tap; no attempt exists unless it succeeded; the start call sends `device` and `X-Exam-Tab`
- [x] Setup rows gate **Begin**; the screens row works only from the **Check my screens** click
- [x] Finish: fullscreen exited, notice shown, `window.close()` called after the delay, fallback text after `EXAM_CLOSE_FALLBACK_MS`
- [x] Reloading `/exam/[slug]` returns to `consent` and resumes via the start call
- [x] Phones/tablets and `newTab`-off quizzes keep the same-tab flow unchanged

### EN11 — Frontend: `ExamLockGuard` & single-device screens
**Status:** DONE — 2026-12-05 · **Depends on:** EN6, EN10 · **Blocked by:** P1, P2, P7, P10
**Acceptance:**
- [x] Guard polls every `EXAM_LOCK_POLL_MS` on every non-exam, non-auth route and blocks the whole page while an active new-tab attempt of this session exists; a reload does not bypass it
- [x] **Open exam tab again** relaunches via §6.3; **Cancel** works for the local launched state
- [x] When the attempt ends the page redirects to that attempt's result; poll failures never unblock or redirect
- [x] `ATTEMPT_ON_ANOTHER_DEVICE` shows the terminate screen with a confirm dialog; success returns to the entry page with Start available
- [x] No cross-tab messaging introduced

### EN12 — Frontend: taking-page integration
**Status:** DONE — 2026-12-05 · **Depends on:** EN6, EN8, EN10 · **Blocked by:** P5, P8, P9
**Deliverables:** extract the taking UI into a shared component used by `/attempts/[id]` and `/exam/[slug]` (no visual change); `useEnforcement` (§6.6).
**Acceptance:**
- [x] The taking page looks and behaves exactly as before for non-enforced attempts
- [x] Lockdown installs/stops with the attempt; DevTools opening produces one counted `devtools_detected` per open transition, shows the existing warning, keeps **Continue** disabled while open
- [x] Second screen connected mid-exam produces one counted `multi_screen_detected` per transition
- [x] Polling every `ATTEMPT_POLL_MS` detects replaced tab / other device / terminated elsewhere and shows the §7.4 screens
- [x] All existing proctoring behavior still works

### EN13 — Frontend: creator analytics additions
**Status:** DONE — 2026-12-05 · **Depends on:** EN7, EN12 · **Blocked by:** P10
**Acceptance:**
- [x] Attempt list shows per-check flag badges (VM suspected, multiple screens, DevTools, other device) and a reviewed marker
- [x] Detail shows `vmVerdict`, the raw device report, and the event timeline with the new types
- [x] **Mark as reviewed** appears only for flagged, unreviewed attempts and handles the 409s; the existing dismiss-and-grant still works

### EN14 — Docs sync & final audit
**Status:** DONE — 2026-12-05 · **Depends on:** EN1–EN13 · **Blocked by:** —
**Deliverables:** sync `CLAUDE.md` (API table, headers, directory map, journal); complete §11.
**Acceptance:**
- [x] `CLAUDE.md` reflects the shipped feature
- [x] §1 shows 15 / 15 DONE
- [x] §11 all ticked

---

## 9. Out of scope and known limitations

**Out of scope (do not build):** WebSockets/SSE; webcam; screenshot or clipboard monitoring beyond what exists; orientation lock; Keyboard Lock; heartbeat enforcement; family revocation; a "blocked-start" log for creators; automated tests (D31); mobile/tablet enforcement (D2); any "console" feature beyond §6.5.

**Known limitations (accepted, D25; do not "solve" silently):**
1. **Second screen:** mirrored displays and a second device (phone or laptop) are invisible to the browser. Detection exists only in Chromium; Firefox/Safari are blocked by D4.
2. **VM:** detection is heuristic and spoofable, and may false-positive on cloud PCs, WSL or software-rendered laptops.
3. **Console/DevTools** cannot be disabled by a website. "Deactivate breakpoints", blackboxing, or opening DevTools in a way that avoids the probes defeats detection; the flood only makes use harder. An extension that injects before the page (including React DevTools) can win the hook race. Browser extensions run in every tab and cannot be blocked.
4. **New tab:** other tabs can still run their own JS and share your origin's storage; the exam document only refuses to listen. `window.close()` is not guaranteed in every browser, hence the fallback text. Pop-up blockers may need user action.
5. **Spoofing:** device class, screen and VM values are client-reported; a spoofed user agent plus touch points can make a desktop look like a phone and skip the checks.
6. **Single-device rule:** it follows the login session, so logging out and back in on the same machine requires terminating first. Polling means the old device may keep going for up to `ATTEMPT_POLL_MS` before it is stopped (its own requests are rejected immediately).
7. The guard polls every 10 seconds, so the original tab can lag up to that long when an exam ends.
8. The console flood costs CPU/memory only while DevTools is detected; it is capped but may still slow very weak machines.
9. Time spent on setup, blocked screens and the terminate dialog counts against the timer once the attempt exists.

## 10. Facts recorded by EN0 (AI fills)

| Item | Value |
|---|---|
| Base trackers verified DONE / decisions CONFIRMED | **NO — user consultation required per §0.3:** `quiz_service.md` (`QUIZ_SPEC.md`): `4 / 14` DONE (`M4–M12` `IN PROGRESS`, `M13` `NOT STARTED`, decisions `O1–O13` `CONFIRMED`); `PROCTOR_SPEC.md`: `11 / 12` DONE (`PM11` `NOT STARTED`, `P12` unit-test runner `OPEN` though Q3 skipped tests); `BULK_IMPORT_SPEC.md`: `5 / 7` DONE (`BM5`, `BM6` `NOT STARTED`, `P1–P10` `CONFIRMED`); `auth_fix.md`: `12 / 14` DONE (`AF7` `IN PROGRESS` pending preview `P7` probe, `AF13` `IN PROGRESS`, `P1–P11` `CONFIRMED`). |
| Baseline backend `pnpm typecheck` | PASS (`0` errors via `pnpm --dir c:\project_proctora\backend run typecheck`) |
| Baseline frontend typecheck / lint | `tsc --noEmit`: PASS (`0` errors); `pnpm run lint`: FAIL (`22` pre-existing problems: `16` errors, `6` warnings across `attempts/[attemptId]/page.tsx`, `attempts/[attemptId]/result/page.tsx`, `dashboard/attempts/page.tsx`, `useServerTimer.ts`, etc.; `lib/api.ts`, `RequireAuth.tsx`, `RulesScreen.tsx`, `QuizTakingWorkspace.tsx` have `0` issues) |
| Real names of auth token/session functions (sign, issue, rotate) | `backend/src/modules/auth/auth.service.ts`: `signAccessToken`, `verifyAccessToken`, `issueRefreshToken`, `refreshTokens` (`login`, `verifyCode`, `googleOAuth`); `auth.repository.ts`: `createRefreshToken`, `findRefreshTokenByRaw`, `rotateRefreshToken`, `revokeRefreshToken`, `revokeAllUserRefreshTokens` |
| `req.user` type and where it is populated | `backend/src/types/http.d.ts` (`Express.User { id: string }`); populated exclusively in `backend/src/middleware/auth.middleware.ts` (`requireAuth` calling `userResolver` / `jwtResolver`) |
| Attempts module files (start, guards, events, finalize, terminate-capable function) | `backend/src/modules/attempts/{attempt.routes.ts, attempt.controller.ts, attempt.service.ts, attempt.repository.ts, proctor.constants.ts, proctor.schema.ts, proctorRules.ts}`; `AttemptService`: `startAttempt`, `finalizeIfExpired`, `getAttempt`, `autosaveAnswer`, `autoSubmitWithFinalAnswers`, `submitAttempt`, `getAttemptResult`, `listUserAttempts`, `addProctorEvent`; `attempt.repository.ts`: `startOrResumeAttempt`, `finalizeAttemptInTx` (conditional `status = "in_progress"` atomic finalize/terminate helper), `finalizeAttemptIfInProgress`, `recordProctorEvent` |
| Existing headers/CSP in `next.config.ts` and `middleware.ts` | `frontend/next.config.ts`: only `images.remotePatterns` and `rewrites()` (`/api/:path*` → `backendOrigin/api/:path*`); **no `headers()` or CSP configured yet**. `frontend/middleware.ts`: checks `proctora_session` cookie on same-host deploys for `/dashboard/:path*`, `/quizzes/:path*`, `/q/:path*`, `/attempts/:path*` (does not set response security headers or CSP). Backend `app.ts` uses default `helmet()` and `cors({ origin, credentials: true })` (no custom `allowedHeaders` list yet) |
| Authenticated layout file and where `ExamLockGuard` mounts | Only `frontend/app/layout.tsx` (`RootLayout`) exists (renders `<Navbar />`, `{children}`, `<Footer />`, `<CookieBanner />`); no `(authenticated)/layout.tsx` route group exists — every authenticated page wraps itself in `<RequireAuth>` (`frontend/components/ui/RequireAuth.tsx`). `ExamLockGuard` should mount in `RootLayout` (or a client wrapper inside `RootLayout`) gated to authenticated users and excluding `/exam/*` & `/auth*` |
| Taking page / consent screen component paths | Taking pages/components: `frontend/app/attempts/[attemptId]/page.tsx`, `frontend/components/quiz/QuizTakingWorkspace.tsx`, `frontend/lib/proctor/{useProctor.ts, reporter.ts, fullscreen.ts, keyGuard.ts, wakeLock.ts}`; consent/rules entry & component: `frontend/app/q/[slug]/page.tsx`, `frontend/components/proctor/RulesScreen.tsx`; builder: `frontend/components/quiz/QuizBuilder.tsx`; analytics: `frontend/app/dashboard/quizzes/[id]/results/page.tsx` |
| Does the UI inventory contain a "check status row" pattern? | **NO explicit multi-step check status row component found.** Closest existing patterns are status banners/badges (`bg-primary-container` / `bg-surface-container` / `bg-error-container` rounded cards with `border-2 border-on-surface`, `shadow-[2px_2px_0px_#1c1a24]`, and Material Symbols icons in `StateViews.tsx` and `RulesScreen.tsx`). **User confirmed `"continue"` on 2026-12-05:** P1–P11 `CONFIRMED`, proceed atop existing base trackers, and style `SetupChecks` rows using existing rounded bordered card/badge tokens. |
| Frontend lib/component folder convention | `frontend/lib/` (top-level utilities `api.ts`, `auth.ts`, `quizApi.ts`, `types.ts` + feature folders `lib/proctor/`, `lib/import/`) and `frontend/components/` (top-level chrome + `components/ui/`, `components/proctor/`, `components/quiz/`). Proposed `lib/enforcement/` matches convention |

## 11. Final audit checklist (EN14)

- [x] Every device rule is decided on the server; no client-only enforcement
- [x] A blocked start creates no attempt and consumes no attempt count
- [x] No taker payload contains `deviceReport`, `vmVerdict`, `counted`, event logs or review fields
- [x] A proctored attempt can only be resumed from the session that started it; terminate works only from another session and counts toward `maxAttempts`
- [x] The exam tab URL never changes; `window.open` has no `noopener` feature; COOP is set on `/exam/*` and `/attempts/*`
- [x] Non-exam tabs of the session are blocked server-driven and survive a reload
- [x] Lockdown restores `console` on stop; the flood only runs while DevTools is detected; no literal `debugger;` in source
- [x] Phones/tablets and non-enforced quizzes behave exactly as before
- [x] No WebSockets, no cross-tab messaging, no new tests added
- [x] All open decisions P1–P11 show `CONFIRMED`

## 12. Manual test checklist (user-run; not a module)

- [ ] Desktop Chrome and Edge: single screen passes; second monitor at start is blocked; plugging one in mid-exam adds one warning
- [ ] Desktop Firefox/Safari: blocked with the Chrome/Edge message; the notice shows before Start
- [ ] Deny the screens permission: blocked with `SCREEN_CHECK_UNAVAILABLE`
- [ ] A real VM (VMware/VirtualBox) is blocked; a normal laptop passes
- [ ] Pop-ups blocked: the help appears; **Try again** works after allowing
- [ ] The exam tab opens, goes fullscreen only after **Begin**, finishes, shows the notice and closes (check Chrome and Edge, then a production build)
- [ ] Original tab is blocked during the exam, also after a reload, and shows the result when the exam ends
- [ ] Opening a second exam tab for the same attempt blocks the first
- [ ] Start an attempt on device A, try on device B: terminate screen; terminate; A is stopped within about 15 seconds; B can start a new attempt
- [ ] DevTools: F12 produces a warning, a flood, disabled **Continue**, and a counted violation; closing DevTools allows continuing (test on a **production build**)
- [ ] Phones and tablets: unchanged same-tab behavior, no new checks
- [ ] Creator view shows flags, raw device report, and **Mark as reviewed**
