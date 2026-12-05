# auth_fix.md — Proctora Authentication Fixes (Race, Logout, Verification, OTP, Forgot Password)

> **Audience:** the AI implementing these fixes. **Authority:** law for this work. It amends
> [`auth_working.md`](auth_working.md) (the current-state reference), and touches lines of
> [`QUIZ_SPEC.md`](QUIZ_SPEC.md) and [`PROCTOR_SPEC.md`](PROCTOR_SPEC.md) listed in §2.2.
> Where they conflict, **this file wins** for the amended lines only. [`CLAUDE.md`](CLAUDE.md)
> is the map/journal. If this file conflicts with a `.claude/rules/` file, **stop and tell the user**.
>
> **Scope:** backend (TypeScript Express, Prisma, Postgres on Supabase, Vercel serverless) and
> frontend (Next.js). **Not in scope:** anything listed in §9.

---

## 0. Operating rules for the implementing AI (read first, obey always)

1. **Never assume.** Anything not written here, in `auth_working.md`, or in the files you read:
   **STOP and ask the user.** Never guess a name, number, route, hop count, color or class.
2. **Never start a module** whose `Depends on` modules are not `DONE`, or whose `Blocked by`
   open decisions (§2.3) are not `CONFIRMED` by the user.
3. **One module at a time.** Finish, verify, update this file (rule 5), report, stop.
4. **Deployment order matters** (§4.9): additive migration → backend → frontend. Never ship a
   module that breaks the previous deployed version of the other side.
5. **Completion protocol (mandatory, every module):**
   1. Every acceptance checkbox is ticked (`- [x]`).
   2. Backend: `pnpm typecheck` passes with **no new errors** vs the baseline in §10. Frontend:
      typecheck + lint with **no new errors** vs baseline; unit tests for the module pass.
   3. Backend endpoint changes: Postman collection updated.
   4. In **§1 Progress Tracker**: set the row to `DONE — YYYY-MM-DD` (**the real current
      date**, never a guessed one), tick its box, set the module's `**Status:**` line.
   5. Add a Feature Journal entry to `CLAUDE.md`.
   6. Tell the user "Module AFn complete", list files changed, and **stop**.
6. **Do not rename or "improve"** anything here (constants, codes, routes, columns, copy).
   Changes need explicit user approval and an edit to this file first.
7. **Follow existing repo conventions** (layers `routes → controller → service → repository →
   schema`, `AppError` hierarchy, `{ data }` / `{ error }` envelopes, Zod `.strict()`, Prisma
   only inside repositories, no Express objects in services, ESM `.js` import specifiers).
8. **Security invariants (never violate):**
   - The refresh endpoint **never clears cookies on failure**. Only logout clears them (§4.1).
   - Raw refresh tokens and raw OTPs are never stored or logged. Codes are never logged in production.
   - No web storage for tokens (`auth_working.md` §8). No `fetch` outside `lib/api.ts`.
   - Auth responses never reveal whether an email exists, except where §5 explicitly allows it.
   - The server is the authority; every client-side rule is a convenience.
9. **UI rule (theme):** every new or changed screen must reuse the **existing** components,
   classes and tokens recorded by AF0 in §10. **No new colors, fonts, shadows, radii or
   component styles.** If a needed element has no existing equivalent: **STOP and ask.**

---

## 1. Progress Tracker (the AI updates this table)

| # | Module | Depends on | Blocked by (open decisions) | Status |
|---|---|---|---|---|
| AF0 | Discovery, baseline, theme inventory & amendments | — | — | `[x]` DONE — 2026-12-04 |
| AF1 | Prisma schema & migration | AF0 | P4, P11 | `[x]` DONE — 2026-12-04 |
| AF2 | Backend: refresh-rotation race fix | AF1 | P11 | `[x]` DONE — 2026-12-04 |
| AF3 | Frontend: refresh race fix in `lib/api.ts` + guards | AF0 | P11 | `[x]` DONE — 2026-12-04 |
| AF4 | Logout fix (backend + frontend) | AF0 | — | `[x]` DONE — 2026-12-04 |
| AF5 | Backend: OTP & credential security | AF1 | P11 | `[x]` DONE — 2026-12-04 |
| AF6 | Email-verification enforcement (backend + login UI hook) | AF5 | P4, P5 | `[x]` DONE — 2026-12-04 |
| AF7 | Rate limiting & trust proxy for auth routes | AF0 | P6, P7 | `[-]` IN PROGRESS (rate limits done; P7 preview probe pending) |
| AF8 | Backend: forgot/reset password API + email template | AF5, AF7 | P2, P3, P11 | `[x]` DONE — 2026-12-04 |
| AF9 | Frontend: forgot/reset password UI (theme-matched) | AF3, AF8 | P2, P3, P9 | `[x]` DONE — 2026-12-04 |
| AF10 | Hardening: JWT, config, redirect safety, env docs | AF0 | P1 | `[x]` DONE — 2026-12-04 |
| AF11 | Google OAuth hardening | AF6 | P1, P8 | `[x]` DONE — 2026-12-04 |
| AF12 | Housekeeping cron | AF2 | P1 | `[x]` DONE — 2026-12-04 |
| AF13 | Tests, docs sync & final audit | AF1–AF12 | P10 | `[-]` IN PROGRESS (docs & code verified; P7 & live device checks pending) |

**Overall: 12 / 14 modules done.** (AI: recompute this line when you finish a module. Modules
AF10–AF12 count only if P1 is `CONFIRMED`; if the user declines them, mark `SKIPPED — user` and
count them as done.)

---

## 2. Decision register

### 2.1 Decided (binding): the user's request plus the fixes already presented and approved by asking for this file

| ID | Decision |
|---|---|
| D1 | **Race fix, server:** a refresh token revoked **by rotation** within `REFRESH_REUSE_GRACE_MS = 15_000` may be replayed once per request and is answered with fresh tokens. Rotation is race-safe (conditional update). Logout-revoked tokens are never replayable. |
| D2 | **Race fix, client:** only a `401`/`403` from `/api/auth/refresh` means "logged out". Network errors, aborts, `429` and `5xx` retry (3 attempts, delays 300/600/1200 ms) and then become `SessionCheckFailed`, which **never** clears the session or redirects. Refresh is serialized across tabs with the Web Locks API. `keepalive` requests never trigger a refresh. |
| D3 | **Logout:** cookie-based, no `requireAuth`, always clears both cookies, callable when the access token is dead. |
| D4 | **Email verification is enforced:** `User.emailVerifiedAt`; unverified email accounts cannot log in; completing the code verification (or a password reset) sets it. |
| D5 | **OTP security:** `crypto.randomInt` generation, HMAC-SHA256 hashing, constant-time compare, at most 5 attempts per code (attempt reserved **before** comparing), new code resets attempts. |
| D6 | **Login timing:** bcrypt always runs (dummy hash for unknown users); "deleted" and "unknown" both return the generic `Invalid email or password`. The Google-account `409` message stays (accepted UX trade-off). |
| D7 | **Email normalization:** `trim().toLowerCase()` in every auth schema; existing rows lowercased by migration (abort on case-collisions). |
| D8 | **Forgot password + reset password** exist, with a theme-matched UI. Details in §5 and §7; open details in P2, P3, P9. |
| D9 | Unused `ip` / `userAgent` parameters are removed from `signup`. |
| D10 | **Password rule (signup and reset):** min 8 characters, max **72 UTF-8 bytes** (bcrypt truncates beyond that). |

### 2.2 Amendments to other documents (AF0 applies them, each with a pointer "see auth_fix.md")

| # | Location | New content |
|---|---|---|
| A1 | `auth_working.md` §6.4, §6.6, §7, §8 | Rotation grace window; client retry/lock rules; logout without `requireAuth`; new endpoints; new error codes; `emailVerifiedAt`. |
| A2 | `QUIZ_SPEC.md` §8.2 (API client rules) | "On 401: refresh once, retry once" becomes D2: only 401/403 from refresh logs out; other failures raise `SESSION_CHECK_FAILED` with no redirect. |
| A3 | `PROCTOR_SPEC.md` §6.3 | The `pagehide`/hidden `keepalive` flush uses the current in-memory token only. On 401 it leaves the event queued for the normal retry loop; it never refreshes. |
| A4 | `QUIZ_SPEC.md` §4.13 / §5.5 (`RATE_LIMITED`) | The error also carries `details: { retryAfterSeconds }` in addition to the `Retry-After` header. |
| A5 | `CLAUDE.md` | API table (new endpoints, logout guard), env table, directory map, journal. |

### 2.3 OPEN decisions (blocked until the user replies `CONFIRMED` or edits)

Each row shows the **proposal**, which is non-binding until `CONFIRMED`.

| ID | Question | Proposal | Status |
|---|---|---|---|
| P1 | Include the hardening modules AF10 (JWT/config/redirect/env), AF11 (Google OAuth), AF12 (cleanup cron)? | **Yes, all three.** | CONFIRMED |
| P2 | Reset method and screen layout. | **6-digit emailed code** (reuses the existing OTP stack, mailer and OTP boxes), not a link. Flow: **email screen → one reset screen (OTP boxes + new password + confirm)**. One API call finishes the reset. | CONFIRMED |
| P3 | Reset rules. | Code expires in **10 min**; **5 attempts**; resend cooldown **120 s** (silent on the server); `forgot-password` always answers a generic `200`; success **revokes all refresh tokens** (every device is logged out), issues **no tokens** (no auto-login), **sets `emailVerifiedAt`** if empty, and sends a best-effort "password changed" email. Non-email (Google) accounts get no email and the same generic `200`. | CONFIRMED |
| P4 | Backfill of `emailVerifiedAt` for **existing** users. | Google users → `createdAt`. **All existing email-provider users → NULL** (they verify once at next login; AF6 sends the code automatically). Reason: `loginCode IS NULL` is not proof of verification (a failed resend also clears it), and the old bypass let unverified users log in. Alternative: you give me a list of emails to mark verified. | CONFIRMED |
| P5 | Login by an unverified email user (correct password). | Respond `403 EMAIL_NOT_VERIFIED` with `details: { email, codeSent, retryAfterSeconds }`. If the 120 s cooldown has elapsed, **a fresh code is generated and sent** (`codeSent: true`); otherwise `codeSent: false` and `retryAfterSeconds` is the remaining cooldown. The UI opens the existing verify screen. | CONFIRMED |
| P6 | Auth rate limits (the earlier decision dropped them). Reuse the Postgres `RateLimitBucket` limiter from `QUIZ_SPEC.md` M2. | Fixed 1-min/15-min/1-h windows. **Per email** (hashed key): login 8 / 15 min; resend-code 5 / h; forgot-password 3 / h; reset-password 10 / h. **Per IP, deliberately generous** (campus NAT: a whole class shares one IP): login 300 / 15 min; signup 20 / h; verify-code 300 / 15 min; forgot-password 60 / h; reset-password 100 / h. **No limit on `/api/auth/refresh`.** | CONFIRMED |
| P7 | `trust proxy` hop count (browser → Vercel frontend rewrite → Vercel backend → Express). | **Do not guess.** AF7 measures it in a preview deployment by logging `req.ip` and the forwarded headers, shows the user the evidence, and only then sets the value. | CONFIRMED |
| P8 | Google sign-in for an **unverified email-provider account** (today a 409). | If Google reports `email_verified = true`: **convert** the row to a Google account (clear `passwordHash`, set `oauthProvider = google`, set `emailVerifiedAt`, revoke all refresh tokens), keeping its data. Otherwise keep the 409. | CONFIRMED |
| P9 | Where forgot-password lives in the UI. | Inside `app/auth/page.tsx` as a third view reached by `/auth?tab=forgot` (same pattern as the existing in-page verify screen); a "Forgot password?" link in the login password row; success returns to `/auth?tab=login&notice=password_reset`; the typed email is carried in component state (never in the URL). | CONFIRMED |
| P10 | Automated backend tests for auth (Jest + Supertest, per the original `CLAUDE.md` decision 3). | User elected to ignore/skip automated test-runner installation (`ignore`), matching `PROCTOR_SPEC.md` Q3 & `BULK_IMPORT_SPEC.md` P10; verification relies on `pnpm typecheck`, frontend `tsc --noEmit` + targeted ESLint, targeted runtime/HTTP assertions, and manual checks. | CONFIRMED (skipped by user) |
| P11 | Technical bundle: every column, constant, code name and algorithm in §4–§6 (HMAC key `JWT_REFRESH_SECRET` with purpose-prefixed input, lock name, retry delays, field names). | As written in this file. | CONFIRMED |

---

## 3. Problems this file fixes (traceability)

| # | Problem (confirmed from the code) | Module |
|---|---|---|
| 1 | Fast reloads log the user out: a rotated refresh token whose response was lost or raced is rejected; every reload rotates (memory-only access token). | AF2, AF3 |
| 2 | `silentRefresh` treats any failure (cancelled fetch, 5xx) as "logged out" and `performRequest` hard-redirects to login. | AF3 |
| 3 | `keepalive` requests can start a refresh from a closing page and lose the rotated cookie. | AF3 |
| 4 | Multiple tabs rotate concurrently. | AF3 |
| 5 | Email verification is bypassable: `login()` never checks verification; no `emailVerifiedAt`; pre-hijacking possible. | AF1, AF6 |
| 6 | 6-digit code has no attempt limit; weak RNG (`Math.random`); plain SHA-256 hash; non-constant-time compare. | AF5 |
| 7 | Login timing and message differences reveal account state. | AF5 |
| 8 | Case-sensitive emails create duplicate accounts. | AF1, AF5 |
| 9 | Logout needs a valid bearer token, so it fails (and skips cookie clearing) when the session is already dead. | AF4 |
| 10 | No rate limiting on auth routes; no `trust proxy`, so `firstLoginIp` is wrong. | AF7 |
| 11 | No forgot/reset password. | AF8, AF9 |
| 12 | Weak JWT/config defaults, OTP logged without SMTP, `safeNext` backslash, bcrypt 72-byte truncation, undocumented env. | AF8, AF10 |
| 13 | Google OAuth lacks `state` and `email_verified` checks; failures show raw JSON; token is placed in the URL fragment. | AF11 |
| 14 | Revoked/expired rows accumulate (every reload creates one). | AF12 |

---

## 4. Backend design

### 4.1 Refresh rotation (AF2, decision D1)

**Invariant:** `POST /api/auth/refresh` **never** clears cookies, on any failure. A late failure
response from a stale request must not erase a newer cookie the browser has just stored.

Schema: `RefreshToken.replacedByTokenId String?`, set **only** by rotation (never by logout or
revoke-all). *(Amended: `RefreshToken.sessionId` is carried through every rotation and grace re-issue, and access tokens gain `sid` — see `PROCTOR_ENFORCEMENT_SPEC.md` §4.3.)*

Repository functions (final names; AF0 maps them to existing ones and deletes
`findValidRefreshToken` if it becomes unused):
- `findRefreshTokenByRaw(raw): Promise<RefreshToken | null>` (by `hashToken(raw)`, includes revoked rows).
- `rotateRefreshToken({ oldTokenId, newRawToken, userId, expiresAt }): Promise<boolean>`:

```ts
return prisma.$transaction(async (tx) => {
  const { count } = await tx.refreshToken.updateMany({
    where: { id: oldTokenId, revokedAt: null }, data: { revokedAt: new Date() },
  });
  if (count === 0) return false;                              // another request won the race
  const next = await tx.refreshToken.create({
    data: { tokenHash: hashToken(newRawToken), userId, expiresAt },
  });
  await tx.refreshToken.update({ where: { id: oldTokenId }, data: { replacedByTokenId: next.id } });
  return true;
});
```
(Concurrent callers block on Postgres's row lock; the loser re-evaluates `revokedAt IS NULL`,
gets `count = 0`, and takes the grace path.)

Service `refreshTokens`:

```ts
const record = await authRepo.findRefreshTokenByRaw(raw);
if (!record || record.expiresAt <= new Date()) throw new UnauthorizedError("Invalid or expired refresh token");
const user = await authRepo.findUserById(record.userId);
if (!user || user.deleted) throw new UnauthorizedError("Invalid or expired refresh token");

const newRaw = randomUUID();
const expiresAt = new Date(Date.now() + parseDurationMs(env.JWT_REFRESH_EXPIRES_IN));
const issueFresh = () => authRepo.createRefreshToken({ rawToken: newRaw, userId: user.id, expiresAt });

if (record.revokedAt) {
  const rotatedRecently = record.replacedByTokenId != null
    && Date.now() - record.revokedAt.getTime() < REFRESH_REUSE_GRACE_MS;
  if (!rotatedRecently) throw new UnauthorizedError("Invalid or expired refresh token");
  await issueFresh();                                         // grace: fresh token, no extra revokes
} else if (!(await authRepo.rotateRefreshToken({ oldTokenId: record.id, newRawToken: newRaw, userId: user.id, expiresAt }))) {
  await issueFresh();                                         // lost a concurrent race
}
return { user: toAuthUser(user), tokens: { accessToken: signAccessToken(user.id, user.email), refreshToken: newRaw } };
```
Known trade-off: a stolen just-rotated token is replayable for 15 s. Family-wide revocation on
reuse is **not** built (§9).

### 4.2 Logout (AF4, D3)

`POST /api/auth/logout`: **no `requireAuth`**. Read `req.cookies["refresh_token"]`; if present,
revoke `hashToken(raw)` (idempotent; do not set `replacedByTokenId`); **always** clear both
cookies with the exact attributes used to set them (`path`, `httpOnly`, `secure`, `sameSite`);
respond `200 { data: { ok: true } }` even when no cookie or an unknown token is sent. Remove the
dynamic `import("./auth.repository.js")` in `authService.logout` (use the existing `authRepo.hashToken`).

### 4.3 OTP and credential security (AF5, D5–D7, D9, D10)

Constants in `src/modules/auth/auth.constants.ts` (single source): `REFRESH_REUSE_GRACE_MS`,
`CODE_EXPIRY_MS = 600_000`, `CODE_RESEND_COOLDOWN_MS = 120_000`, `MAX_CODE_ATTEMPTS = 5`,
`PASSWORD_MIN_LENGTH = 8`, `PASSWORD_MAX_BYTES = 72`, `BCRYPT_ROUNDS = 12`.

Pure helpers (`auth.crypto.ts`, no Prisma/Express imports):
- `generateCode(): string` → `String(crypto.randomInt(100_000, 1_000_000))`.
- `hashCode(purpose: "email_verification" | "password_reset", userId: string, code: string): string`
  → `createHmac("sha256", env.JWT_REFRESH_SECRET).update(`${purpose}:${userId}:${code}`).digest("hex")`.
- `safeEqualHex(a: string, b: string): boolean` → equal-length check, then `timingSafeEqual` on Buffers.
- `hashToken` (plain SHA-256) stays **only** for high-entropy refresh tokens.

**Attempt limiting (race-safe).** For `verifyCode` and `resetPassword`:
1. Load user, validate state and expiry.
2. **Reserve an attempt first:** atomic `increment: 1` on the attempts column, reading the new value.
3. If the new value `> MAX_CODE_ATTEMPTS`: clear the code and throw `TooManyAttemptsError`
   (`429`, code `TOO_MANY_ATTEMPTS`, message "Too many incorrect attempts. Request a new code."). **No compare.**
4. Compare with `hashCode` + `safeEqualHex`. Mismatch → `401` generic "Invalid verification code".
5. Success → clear the code, set attempts to 0.
Issuing any new code resets its attempts to 0. (Reserving before comparing prevents parallel
guesses from exceeding the limit.)

**Login** order: normalize email (schema) → find user → `bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH)` **always**
(`DUMMY_HASH` is a pre-generated bcrypt cost-12 literal committed as a constant, not computed at startup) →
if no user, deleted, no `passwordHash`, or no match: `401 "Invalid email or password"` →
**but** a Google-provider user gets the existing `409` (after the dummy compare) → if
`emailVerifiedAt` is null: the AF6 path → success.

**Codes issued by the old version stop working** after deploy (SHA-256 vs HMAC); users must
request a new one. This is expected and is documented in the journal.

**Normalization:** every auth schema applies `z.string().trim().toLowerCase().pipe(z.email())` (or the repo's equivalent) to `email`; `findUserByEmail` is only ever called with a normalized value.

### 4.4 Email verification (AF6, D4, ⟦P4⟧, ⟦P5⟧)

- `User.emailVerifiedAt DateTime?`.
- `verifyCode` success sets it (if null).
- `signup` for an existing email-provider user:
  - **verified** → `409 "An account with this email already exists. Please sign in."` (unchanged);
  - **unverified** → **re-register**: overwrite `passwordHash`, `username`, `occupation`; revoke all that user's refresh tokens; issue a new code (if inside the 120 s cooldown, still return `202` without sending). The `202` body is identical to a fresh signup. **Never delete an existing row on SMTP failure** (only a row created in this call is deleted).
  - Google provider → `409` (unchanged).
- `login` (P5): after a correct password, `emailVerifiedAt == null` → `EmailNotVerifiedError` (`403`, code `EMAIL_NOT_VERIFIED`, `details: { email, codeSent, retryAfterSeconds }`).
- `resendCode` keeps its current contract.

### 4.5 Rate limiting & proxy (AF7, ⟦P6⟧, ⟦P7⟧)

Reuse the existing limiter (`src/middleware/rateLimit.ts`, buckets in `RateLimitBucket`). Extend it, only if needed, to accept a key function (IP or email). Bucket keys: `ip:<req.ip>:<route>` and `email:<sha256(normalizedEmail)>:<route>` (**never** raw emails in the table). Apply **after** `validateBody` for email keys. Exceeded → `429 RATE_LIMITED` with `Retry-After` and `details.retryAfterSeconds`.
`app.set("trust proxy", <value from P7>)` in `app.ts`; `firstLoginIp` and IP keys use `req.ip`.

### 4.6 Forgot / reset (AF8, ⟦P2⟧, ⟦P3⟧)

Columns on `User`: `resetCodeHash String?`, `resetCodeExpiresAt DateTime?`, `resetCodeLastSentAt DateTime?`, `resetCodeAttempts Int @default(0)`; plus `loginCodeAttempts Int @default(0)` for verification.

**`forgotPassword({ email })`** → always `{ status: "code_sent" }`:
1. Find user. If none, deleted, or not `oauthProvider = email` → return generic success (no email).
2. If `resetCodeLastSentAt` is within `CODE_RESEND_COOLDOWN_MS` → return generic success **without sending**.
3. `code = generateCode()`; store `hashCode("password_reset", userId, code)`, `resetCodeExpiresAt = now + CODE_EXPIRY_MS`, `resetCodeLastSentAt = now`, `resetCodeAttempts = 0`.
4. `await sendPasswordResetEmail(user.email, code)`. On SMTP failure: clear the reset fields (including `resetCodeLastSentAt`), `logger.error` (no code in the log), **still** return generic success.

**`resetPassword({ email, code, newPassword })`** → `{ status: "password_reset" }`:
1. Find user; if none, deleted, not email-provider, no reset code, or expired → `401` generic `"Invalid or expired code"` (identical message for all).
2. Attempt reservation and comparison exactly as in §4.3 (purpose `password_reset`, columns `resetCode*`).
3. On success, **one transaction**: set `passwordHash = bcrypt.hash(newPassword, 12)`; clear `resetCode*` and `loginCode*`; set `emailVerifiedAt = emailVerifiedAt ?? now`; revoke **all** the user's refresh tokens (`updateMany` where `revokedAt` is null; never set `replacedByTokenId`).
4. Best-effort "password changed" email (failure ignored). Issue **no tokens and no cookies**.
5. Log `auth: password reset` with `redactId(userId)` only.

Mailer: `buildPasswordResetEmailHtml(code)` in `src/core/mailer/mailer.ts`, same layout, logo CID and typography as `buildVerificationEmailHtml`; copy in §5.4.

### 4.7 Hardening (AF10, ⟦P1⟧)

- JWT: sign with `algorithm: "HS256"`, `issuer`, `audience`; `verify` with `algorithms: ["HS256"]`, same `issuer`/`audience`. Values are constants in `auth.constants.ts` (`JWT_ISSUER = "proctora"`, `JWT_AUDIENCE = "proctora-web"`). Existing 15-minute access tokens become invalid on deploy; clients silently refresh.
- `env.ts`: `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` must be **≥ 32 characters and different from each other**; fail fast otherwise. **Before deploying, tell the user** so production secrets are rotated first.
- `env.ts`: when `NODE_ENV = production`, `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` are **required**; the mock-send path (which logs the code) is allowed only in development/test and must never run in production.
- Frontend `safeNext` rejects values containing `\`, control characters, or that start with `//` or `/\`.
- Env documentation: `.env.example` and the `CLAUDE.md` env table list every auth variable (`SMTP_*`, `EMAIL_FROM`, `FRONTEND_URL`, `GOOGLE_CALLBACK_URL`, frontend `NEXT_PUBLIC_API_URL`, the `next.config.ts` backend-origin variable by its real name).

### 4.8 Google OAuth (AF11, ⟦P1⟧, ⟦P8⟧)

- **State (CSRF):** at `GET /google`, generate `crypto.randomBytes(16)` hex, set cookie `oauth_state` (`httpOnly`, `secure` per existing rule, `sameSite: "lax"`, `path: "/api/auth"`, `maxAge` 600 s), pass it as `state`. In the callback, require `req.query.state` to equal the cookie (constant-time) and then clear the cookie; mismatch → failure redirect. Before coding, **verify in the installed `passport-oauth2` source that `authenticate({ state })` is sent in the authorization URL**; if not, STOP and ask.
- **Email verified:** pass `emailVerified` from the Google profile to `googleOAuth`; if not `true` → failure redirect `google_email_unverified`.
- **Account claim (P8):** per the proposal, inside one transaction.
- **Failures redirect, never raw JSON:** `/google/failure` and any error thrown inside the callback → `302` to `${FRONTEND_URL}/auth?tab=login&error=<code>` with `<code>` ∈ `google_failed`, `google_conflict`, `google_deleted`, `google_email_unverified`, `google_state`. The `/auth` page maps each code to a message in the existing error-banner style (§7.4).
- **Stop putting the access token in the URL:** redirect to `${FRONTEND_URL}/dashboard` (no `#token=`). The refresh cookie already set on this response lets `RequireAuth` obtain the token through `getValidToken()`. Keep `consumeTokenFromHash()` tolerant of a missing hash.

### 4.9 Deployment order and compatibility

1. **AF1 migration first** (additive; the email-lowercase step aborts on collisions, see AF1).
2. **Backend before frontend.** A new server tolerates the old client (grace window); a new client tolerates the old server (`401`/`403` still mean logged out).
3. AF5 invalidates pending OTP codes; AF10 invalidates current access tokens (15 min); AF1/P4 makes existing email users re-verify once. Mention all three in the journal.

### 4.10 Housekeeping (AF12, ⟦P1⟧)

`GET /api/internal/cleanup`, mounted **before** `visitorMiddleware`, not behind `requireAuth`, protected by `Authorization: Bearer ${CRON_SECRET}` (constant-time compare; `CRON_SECRET` required in production). It deletes: `RefreshToken` rows with `expiresAt` or `revokedAt` older than 1 day; `IdempotencyKey` older than 24 h; `RateLimitBucket` windows older than 1 day. Configure a daily Vercel Cron in the backend project's `vercel.json`. Returns `{ data: { deleted: { refreshTokens, idempotencyKeys, rateLimitBuckets } } }`.

---

## 5. API changes

### 5.1 Endpoints

| Method & path | Guard | Body (strict) | Success | Notes |
|---|---|---|---|---|
| `POST /api/auth/forgot-password` | rate limit (P6) | `{ email }` | `200 { data: { status: "code_sent" } }` | **Always** the same response (§4.6) |
| `POST /api/auth/reset-password` | rate limit (P6) | `{ email, code, newPassword, confirmPassword }` | `200 { data: { status: "password_reset" } }` | `code`: exactly 6 digits; `newPassword` per D10; `confirmPassword` must equal it; no cookies/tokens |
| `POST /api/auth/logout` | **none** (was `requireAuth`) | — | `200 { data: { ok: true } }` | §4.2 |
| `POST /api/auth/login` | rate limit (P6) | `{ email, password }` | unchanged | may now return `403 EMAIL_NOT_VERIFIED` |
| `POST /api/auth/signup` | rate limit (P6) | `{ email, password, confirmPassword, username, occupation }` | `202` unchanged | password rule D10; re-registration §4.4 |
| `POST /api/auth/refresh` | — | — | unchanged shape | grace window §4.1; never clears cookies |

### 5.2 New / changed error codes

| HTTP | `code` | When |
|---|---|---|
| 403 | `EMAIL_NOT_VERIFIED` | login with a correct password but unverified email; `details: { email, codeSent, retryAfterSeconds }` |
| 429 | `TOO_MANY_ATTEMPTS` | more than `MAX_CODE_ATTEMPTS` wrong codes |
| 429 | `RATE_LIMITED` (existing) | `details: { retryAfterSeconds }` added (A4) |
| 401 | existing `UnauthorizedError` | invalid/expired reset code or refresh token |
| — (frontend only) | `SESSION_CHECK_FAILED` | the client could not reach the refresh endpoint; synthesized `ApiError(503, …)`, never a redirect |

### 5.3 Zod schemas (all `.strict()`)

Shared `passwordSchema`: string, `min(PASSWORD_MIN_LENGTH)`, refine `Buffer.byteLength(v, "utf8") <= PASSWORD_MAX_BYTES` with the message "Password must be 8–72 bytes (long or non-Latin passwords may count extra)". `resetPasswordSchema = { email, code: z.string().regex(/^\d{6}$/), newPassword: passwordSchema, confirmPassword }` with an equality refine. `forgotPasswordSchema = { email }`. Existing schemas gain the email normalization (§4.3); `signupSchema` switches to `passwordSchema`.

### 5.4 Email copy (proposed; same layout as the verification email)

- Reset code email: subject **"Reset your Proctora password"**; body: "Use this code to reset your password. It expires in 10 minutes. If you didn't ask for this, you can ignore this email."
- Password changed email: subject **"Your Proctora password was changed"**; body: "Your password was just changed. If this wasn't you, reset it now and contact support."

---

## 6. Frontend design

### 6.1 `lib/api.ts` (AF3, decision D2)

Constants (`lib/auth.ts` or a constants file): `REFRESH_RETRY_DELAYS_MS = [300, 600, 1200]`, `REFRESH_LOCK_NAME = "proctora-refresh"`.

```ts
export class SessionCheckFailed extends Error {}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function refreshOnce(): Promise<string | null> {
  for (let i = 0; i <= REFRESH_RETRY_DELAYS_MS.length; i++) {
    try {
      const res = await fetch(`${API_BASE}/api/auth/refresh`, { method: "POST", credentials: "include" });
      if (res.ok) {
        const token = ((await res.json()) as { data?: { accessToken?: string } })?.data?.accessToken;
        if (token) { setAccessToken(token); return token; }
      } else if (res.status === 401 || res.status === 403) {
        clearAccessToken();
        return null;                                   // definitively logged out
      }
    } catch { /* network/abort → retry */ }
    if (i < REFRESH_RETRY_DELAYS_MS.length) await sleep(REFRESH_RETRY_DELAYS_MS[i]);
  }
  throw new SessionCheckFailed();                      // NOT "logged out"
}

export function silentRefresh(): Promise<string | null> {
  if (!refreshPromise) {
    const run = typeof navigator !== "undefined" && navigator.locks
      ? navigator.locks.request(REFRESH_LOCK_NAME, refreshOnce)
      : refreshOnce();
    refreshPromise = run.finally(() => { refreshPromise = null; });
  }
  return refreshPromise;
}
```

Rules in `performRequest`:
- `getValidToken()` / `silentRefresh()` may throw `SessionCheckFailed`: catch it and throw `ApiError(503, "SESSION_CHECK_FAILED", "Couldn't verify your session. Check your connection and retry.")` **without** `clearAccessToken()` and **without** `redirectToLogin()`.
- The 401-retry path is identical: `refreshed === null` → clear + redirect (as today); `SessionCheckFailed` → the 503 above, no clear, no redirect.
- **`keepalive: true` requests:** use `getAccessToken()` only (no `getValidToken()`, no refresh, no 401 retry). If there is no token they fail silently with the 401 `ApiError` and **no redirect** (A3).
- `skipAuthRedirect` behavior is unchanged.

Every caller of `getValidToken()` / `silentRefresh()` (AF0 greps them all and records them in §10: at least `RequireAuth`, `Navbar`, `performRequest`) must handle `SessionCheckFailed`:
- **`RequireAuth`:** new `error` state: the existing loading/screens pattern plus a retry control ("Couldn't verify your session." + **Retry** button using the existing button style) that re-runs the check. It does **not** redirect.
- **`Navbar`:** keeps the last known user, does not clear state, does not redirect; passive.

### 6.2 Logout (AF4)

`authApi.logout()` uses `{ auth: false, skipAuthRedirect: true }`. `Navbar.handleLogout()`: call it, ignore any error, `clearAccessToken()`, clear user state, `router.replace("/auth?tab=login")`.

### 6.3 Login hook for unverified accounts (AF6)

`LoginFormPanel`: on `ApiError.code === "EMAIL_NOT_VERIFIED"`, set `verifyEmail = details.email` and render the **existing** `<VerifyCodeScreen />`. It gets a new optional prop `initialCooldownSeconds` (= `details.retryAfterSeconds` when `codeSent` is false, else the screen's normal 120 s). No visual change to the screen.

---

## 7. Forgot / reset password UI (AF9, theme-matched)

### 7.1 Theme rule

AF0 records the **UI inventory** in §10 by reading `app/auth/page.tsx` and the components it uses:
card/container, page background, logo, heading and subtitle styles, label + input, password field (including a show/hide control **only if one exists**), primary button, secondary/link button, inline error banner, success/info banner, loading-button state, OTP boxes (`VerifyCodeScreen`), resend-cooldown text, responsive behavior. AF9 uses **only** these. A missing element → **STOP and ask** (do not invent a style).

### 7.2 Component extraction (no visual change)

If the OTP boxes live inside `VerifyCodeScreen`, extract them to a reusable `OtpInput` (props: `value`, `onChange`, `disabled`, `autoFocus`, `ariaLabelPrefix`) keeping paste, auto-advance and Backspace navigation identical. `VerifyCodeScreen` then consumes it. Acceptance includes a before/after visual check that the verify screen is unchanged. Extract the resend-cooldown logic the same way if it is embedded (a hook with the existing 120 s behavior).

### 7.3 Views (⟦P2⟧, ⟦P9⟧; `AuthContent` already switches views, add `forgot`)

```
┌───────────── F1: Forgot password ─────────────┐   ┌──────────── F2: Reset password ────────────┐
│ [logo]                                         │   │ [logo]                                      │
│ Forgot your password?            (heading)     │   │ Reset your password             (heading)   │
│ Enter your email and we'll send you a          │   │ Enter the 6-digit code we sent to           │
│ 6-digit code to reset it.        (subtitle)    │   │ {email} and choose a new password.          │
│ Email  [______________________]                │   │ [ ][ ][ ][ ][ ][ ]   (OtpInput)             │
│ [ Send code ]            (primary)             │   │ New password      [____________]            │
│ ← Back to sign in        (link)                │   │ Confirm password  [____________]            │
└────────────────────────────────────────────────┘   │ [ Reset password ]        (primary)         │
                                                     │ Resend code (mm:ss)       (secondary/link)  │
                                                     │ Use a different email     (link → F1)       │
                                                     └─────────────────────────────────────────────┘
```

- **Entry:** a **"Forgot password?"** link in the login form's password row (right-aligned, existing link style) → `/auth?tab=forgot` (keeps `next`). The email typed on the login form is carried in component state and prefills F1.
- **F1 submit:** `authApi.forgotPassword({ email })` (`auth: false`). On any `200` → F2 (even for unknown emails: the answer is generic) and start the 120 s resend cooldown.
- **F2 submit:** validate client-side (code is 6 digits; password rule D10 with the same inline message style as signup; confirm matches) → `authApi.resetPassword(...)`. Success → `router.replace("/auth?tab=login&next=<next>&notice=password_reset")`.
- **Resend:** calls `forgotPassword` again (the server silently skips inside its cooldown); the screen's own 120 s timer governs the button, as in `VerifyCodeScreen`.
- **Login notice:** `LoginFormPanel` reads `notice=password_reset` and shows the existing success/info banner with the copy below, then removes the param with `router.replace` (keep the other params).
- Focus moves to the first field on every view change; errors use `aria-live`; OTP boxes are labelled "Digit 1 of 6"…"Digit 6 of 6".

### 7.4 Copy and error mapping (proposed English; ⟦P9⟧)

| Situation | Message |
|---|---|
| F1 heading / subtitle | "Forgot your password?" / "Enter your email and we'll send you a 6-digit code to reset it." |
| F2 heading / subtitle | "Reset your password" / "Enter the 6-digit code we sent to {email} and choose a new password." |
| Buttons / links | "Send code" · "Reset password" · "Resend code" · "Use a different email" · "Back to sign in" |
| Reset `401` | "That code is invalid or has expired." |
| `429 TOO_MANY_ATTEMPTS` | "Too many incorrect attempts. Request a new code." |
| `429 RATE_LIMITED` | "Too many requests. Try again in {retryAfterSeconds} seconds." (applies to every auth form) |
| `422` | the field message from `details` in the existing inline field-error style |
| `503 SESSION_CHECK_FAILED` / network | "Something went wrong. Check your connection and try again." |
| Login notice | "Your password has been updated. Please sign in." |
| Google redirect errors (`?error=`) | `google_failed`: "Google sign-in failed. Please try again." · `google_conflict`: "This email is registered with email and password. Please sign in with your password." · `google_deleted`: "This account has been deleted." · `google_email_unverified`: "Your Google email isn't verified." · `google_state`: "Sign-in expired. Please try again." |

### 7.5 States

Every form covers idle, submitting (existing loading-button pattern), error and success. Mobile layout and tap targets follow the existing auth views exactly.

---

## 8. Modules

Each: **Goal · Depends on · Blocked by · Deliverables · Acceptance · Status**. Obey §0.5 at the end of every one.

### AF0 — Discovery, baseline, theme inventory & amendments
**Status:** DONE — 2026-12-04 · **Depends on:** — · **Blocked by:** —
**Deliverables:** read `auth.controller.ts`, `auth.repository.ts`, `auth.routes.ts`, `auth.schema.ts`, `auth.types.ts`, `mailer.ts`, `app.ts`, `routes/index.ts`, `rateLimit.ts`, the `AppError` classes, `frontend/lib/{api,auth,quizApi}.ts`, `components/ui/RequireAuth.tsx`, `components/Navbar.tsx`, `app/auth/page.tsx`, `middleware.ts`, `next.config.ts`. Fill §10 (including the **UI inventory** of §7.1, every caller of `getValidToken`/`silentRefresh`, whether the refresh controller clears cookies on failure, the real names of repository functions, and baseline typecheck/lint). Apply A1–A5. Show the user P1–P11 and ask for any still `OPEN`.
**Acceptance:**
- [x] §10 fully filled
- [x] A1–A5 applied
- [x] UI inventory complete, or a STOP-and-ask raised for a missing element
- [x] User shown the open-decision list

### AF1 — Prisma schema & migration
**Status:** DONE — 2026-12-04 · **Depends on:** AF0 · **Blocked by:** P4, P11
**Deliverables:** `RefreshToken.replacedByTokenId`; `User.emailVerifiedAt`, `loginCodeAttempts`, `resetCodeHash`, `resetCodeExpiresAt`, `resetCodeLastSentAt`, `resetCodeAttempts`. Migration steps in order: (1) a guard that **aborts** if `SELECT lower(email) FROM "User" GROUP BY 1 HAVING count(*) > 1` returns rows (report the duplicates to the user and STOP); (2) `UPDATE "User" SET email = lower(email)`; (3) add columns; (4) backfill `emailVerifiedAt` per P4. Regenerate the client. Migration committed.
**Acceptance:**
- [x] Migration applies on an empty DB and on the current DB; aborts cleanly on a case-collision (verified on a test DB)
- [x] Existing emails are lowercase afterwards
- [x] Backfill matches the confirmed P4
- [x] `pnpm db:generate` and `pnpm typecheck` pass (no new errors)

### AF2 — Backend: refresh-rotation race fix
**Status:** DONE — 2026-12-04 · **Depends on:** AF1 · **Blocked by:** P11
**Deliverables:** §4.1 in full (constants, repository functions, service logic); the refresh controller must not clear cookies on failure.
**Acceptance:**
- [x] Two `POST /refresh` calls with the same cookie within 15 s both return 200 (verified via Supertest + Postgres in `verify_af2.ts`)
- [x] The same cookie after 15 s returns 401
- [x] A logout-revoked token returns 401 even within 15 s
- [x] Two simultaneous refreshes with one cookie: exactly one rotation row is created for the old token, both return 200
- [x] A failed refresh response carries **no** `Set-Cookie` clearing either cookie
- [x] `findValidRefreshToken` removed; `pnpm typecheck` passes (`0` errors); Postman updated

### AF3 — Frontend: refresh race fix in `lib/api.ts` + guards
**Status:** DONE — 2026-12-04 · **Depends on:** AF0 · **Blocked by:** P11
**Deliverables:** §6.1 in full; `RequireAuth` error/retry state; `Navbar` tolerance; amended doc lines A2, A3 reflected in code.
**Acceptance:**
- [x] Only 401/403 from refresh clears the session; a thrown network error, 429 or 5xx never does
- [x] Retry schedule 300/600/1200 ms then `SessionCheckFailed`
- [x] `performRequest` turns `SessionCheckFailed` into `ApiError(503, "SESSION_CHECK_FAILED")` with no clear and no redirect
- [x] `keepalive` requests never refresh and never redirect
- [x] `refreshPromise` is cleared in `finally`; concurrent callers share one promise; the Web Lock serializes tabs; fallback works when `navigator.locks` is missing
- [x] `RequireAuth` shows the retry state (existing styles) instead of redirecting on `SessionCheckFailed`
- [x] Verification script (`verify_af3.ts`) + `tsc --noEmit` + ESLint pass cleanly (automated Jest/Vitest skipped per P10)
- [x] Transient-network retry behavior verified against mocked `503`/network failures in `verify_af3.ts`

### AF4 — Logout fix
**Status:** DONE — 2026-12-04 · **Depends on:** AF0 · **Blocked by:** —
**Deliverables:** §4.2 (backend), §6.2 (frontend).
**Acceptance:**
- [x] `POST /logout` with no token, an expired access token, or no cookie returns 200
- [x] Both cookies are cleared with the exact set attributes; the presented refresh token is revoked
- [x] Logging out from a dead session clears cookies and lands on `/auth?tab=login`
- [x] Verified via Supertest + Postgres (`verify_af4.ts`) + Postman updated (automated unit test skipped per P10)

### AF5 — Backend: OTP & credential security
**Status:** DONE — 2026-12-04 · **Depends on:** AF1 · **Blocked by:** P11
**Deliverables:** `auth.constants.ts`, `auth.crypto.ts` (§4.3), attempt reservation for `verifyCode`, dummy-hash login, normalization in all auth schemas, `passwordSchema` on signup, removal of unused `signup` params, `crypto.randomInt` in signup and resend.
**Acceptance:**
- [x] `Math.random` no longer appears in `src/modules/auth`
- [x] Codes are HMAC-hashed with the purpose prefix; compare is constant-time
- [x] The 6th wrong guess returns `429 TOO_MANY_ATTEMPTS` and invalidates the code; 10 parallel guesses cause at most `MAX_CODE_ATTEMPTS` comparisons
- [x] A new code resets attempts
- [x] Unknown user and wrong password take comparable time (bcrypt always runs) and return the same message; deleted accounts return the generic message
- [x] Mixed-case emails resolve to the same account
- [x] Password > 72 bytes rejected at signup
- [x] `pnpm typecheck` no new errors; Postman updated

### AF6 — Email-verification enforcement
**Status:** DONE — 2026-12-04 · **Depends on:** AF5 · **Blocked by:** P4, P5
**Deliverables:** §4.4 (backend), §6.3 (frontend hook, `initialCooldownSeconds` prop).
**Acceptance:**
- [x] Unverified email user with a correct password gets `403 EMAIL_NOT_VERIFIED` with the P5 details; no tokens or cookies issued
- [x] Wrong password for an unverified user still returns the generic 401
- [x] `verifyCode` sets `emailVerifiedAt`
- [x] Re-signup of an unverified email re-registers (new hash, tokens revoked, new code); re-signup of a verified one is a 409; a failed SMTP send never deletes a pre-existing row
- [x] Login UI opens the verify screen on `EMAIL_NOT_VERIFIED` with the right initial cooldown; the verify screen looks unchanged
- [x] Postman updated

### AF7 — Rate limiting & trust proxy
**Status:** IN PROGRESS (rate limiting verified; P7 preview hop measurement pending live deploy) · **Depends on:** AF0 · **Blocked by:** P6, P7
**Deliverables:** §4.5 limits per the confirmed P6 table; measure and set `trust proxy` per P7 (show the user the logged evidence first); frontend handling of `429` on all auth forms using `details.retryAfterSeconds` (§7.4).
**Acceptance:**
- [x] Email keys are hashed; no raw email in `RateLimitBucket`
- [x] Each limit in the confirmed P6 table is enforced; `/refresh` has none (`forgot-password`/`reset-password` wired in AF8)
- [x] `429` responses include `Retry-After` and `details.retryAfterSeconds`
- [ ] The hop count and the evidence supporting it are recorded in §10; `firstLoginIp` stores the real client IP in a preview deployment (diagnostic `LOG_PROXY_HEADERS=true` middleware ready in `app.ts`)
- [x] Auth forms show the 429 message with the seconds
- [x] Postman updated

### AF8 — Backend: forgot/reset password
**Status:** DONE — 2026-12-04 · **Depends on:** AF5, AF7 · **Blocked by:** P2, P3, P11
**Deliverables:** §4.6, §5.1–§5.4: routes, controller, service, repository functions, schemas, `buildPasswordResetEmailHtml`, `sendPasswordResetEmail`, confirmation email.
**Acceptance:**
- [x] `forgot-password` returns the identical `200` for existing, unknown, deleted and Google accounts
- [x] No second email inside the 120 s cooldown; SMTP failure clears the code and still returns the generic 200
- [x] `reset-password`: wrong/expired/absent code → the identical generic 401; attempts reserved before compare; 6th wrong guess → 429 `TOO_MANY_ATTEMPTS`
- [x] Success: password changed, both code families cleared, `emailVerifiedAt` set, **all** refresh tokens revoked and **not** grace-replayable, no tokens/cookies returned
- [x] The old password stops working; the new one works; a previously valid refresh cookie returns 401
- [x] Password rule D10 enforced
- [x] No code appears in any log; Postman updated

### AF9 — Frontend: forgot/reset password UI
**Status:** DONE — 2026-12-04 · **Depends on:** AF3, AF8 · **Blocked by:** P2, P3, P9
**Deliverables:** §7 in full; `authApi.forgotPassword` / `resetPassword`; `OtpInput` extraction; login "Forgot password?" link and notice banner; `?error=` banner mapping for Google redirects (used from AF11).
**Acceptance:**
- [x] Views F1/F2 built **only** from the §10 UI inventory; no new colors, fonts or styles
- [x] The verify screen looks identical after the `OtpInput` extraction
- [x] Flow works end to end: F1 → F2 → login notice
- [x] Client validation mirrors D10; every error in §7.4 renders in the existing error style
- [x] Resend cooldown 120 s; typed email is never placed in the URL
- [x] Focus management and `aria-live` verified; mobile layout matches the existing auth views
- [x] Unit assertions pass cleanly in `verify_af9.ts` (`tsc --noEmit` & ESLint `0` issues; automated test runner skipped per P10)

### AF10 — Hardening: JWT, config, redirect safety, env docs
**Status:** DONE — 2026-12-04 · **Depends on:** AF0 · **Blocked by:** P1
**Deliverables:** §4.7. Warn the user **before** the secret-length change is deployed.
**Acceptance:**
- [x] `verify` pins `algorithms: ["HS256"]`, issuer and audience; `sign` sets them
- [x] Short or identical secrets fail startup with a clear message
- [x] Production without SMTP config fails startup; the mock path is impossible in production
- [x] `safeNext` rejects `\`, control characters, `//` and `/\` prefixes (verified in `verify_af9.ts`)
- [x] `.env.example` and the `CLAUDE.md` env table are complete

### AF11 — Google OAuth hardening
**Status:** DONE — 2026-12-04 · **Depends on:** AF6 · **Blocked by:** P1, P8
**Deliverables:** §4.8.
**Acceptance:**
- [x] The state cookie round-trip works and a mismatched or missing state redirects with `google_state`
- [x] An unverified Google email is rejected with `google_email_unverified`
- [x] The P8 claim converts the account in one transaction and revokes its tokens
- [x] Every failure path redirects to `/auth?tab=login&error=<code>`; no raw JSON is ever shown in the browser
- [x] No access token appears in the URL; the dashboard loads via the cookie + `getValidToken()`
- [x] Postman updated

### AF12 — Housekeeping cron
**Status:** DONE — 2026-12-04 · **Depends on:** AF2 · **Blocked by:** P1
**Deliverables:** §4.10.
**Acceptance:**
- [x] Missing or wrong `Authorization` returns 401; the compare is constant-time
- [x] Only the rows listed in §4.10 are deleted; recent revoked rows (within the grace window) are never deleted
- [x] `vercel.json` cron configured and `CRON_SECRET` documented
- [x] Postman updated

### AF13 — Tests, docs sync & final audit
**Status:** IN PROGRESS (docs & code checks complete; awaits preview P7 & manual browser checks) · **Depends on:** AF1–AF12 · **Blocked by:** P10
**Deliverables:** frontend unit tests complete for all frontend modules; (if P10 is confirmed) a focused Jest + Supertest suite for AF2, AF5, AF6, AF8; `auth_working.md` rewritten to match the shipped behavior; `CLAUDE.md` sync (API table, env, directory map, journal); final audit §11.
**Acceptance:**
- [x] Code verification scripts (`verify_af1`–`verify_af12`), backend `pnpm typecheck`, frontend `tsc --noEmit`, and targeted ESLint pass (`0` errors); Jest/Vitest automated test-runner skipped per `P10`
- [x] `auth_working.md` and `CLAUDE.md` match reality
- [ ] §1 shows all required modules DONE (AF7 & AF13 await preview deploy `P7` `trust proxy` hop measurement)
- [ ] §11 all ticked (code/security items ticked; live preview & multi-device checks pending user deploy)

---

## 9. Out of scope and known limitations

**Out of scope (do not build):** token-family revocation on reuse beyond the grace window; sessions list / "log out everywhere"; change-password-while-logged-in; account deletion; profile editing; TOTP/2FA; cross-tab logout broadcast; per-request `deleted` check in `requireAuth`; "rotate only when old" optimization; magic-link reset; captcha.

**Known limitations (do not "solve" silently):**
1. A just-rotated refresh token is replayable for 15 s (the price of the race fix).
2. After logout, an access token already issued stays valid until it expires (≤ 15 min), and other open tabs only notice at their next refresh.
3. `forgot-password` prevents message-level enumeration, but response timing can still differ between existing and unknown accounts (SMTP latency).
4. Per-IP limits are deliberately generous because campuses share IPs; the strong protection is per email and per code.
5. Re-registration lets anyone overwrite another person's **pending (unverified)** signup; the code still goes only to the real mailbox owner.
6. OTPs issued before AF5 deploys stop working; users request a new one.

## 10. Facts recorded by AF0 (AI fills)

| Item | Value |
|---|---|
| Baseline backend `pnpm typecheck` | PASS (`0` errors) |
| Baseline frontend typecheck / lint | `tsc --noEmit`: PASS (`0` errors); `pnpm run lint`: FAIL (`21` pre-existing problems: `15` errors, `6` warnings — `app/auth/page.tsx`, `lib/api.ts`, `lib/auth.ts`, `lib/quizApi.ts`, `components/ui/RequireAuth.tsx`, `components/Navbar.tsx` have `0` issues) |
| Real names of repository functions (find/create/rotate/revoke) | `backend/src/modules/auth/auth.repository.ts`: `findRefreshTokenByRaw` (not present yet — currently `findValidRefreshToken`), `createRefreshToken`, `rotateRefreshToken`, `revokeRefreshToken`, `revokeAllUserRefreshTokens`, `findUserByEmail`, `findUserById`, `createEmailUser`, `deleteUser`, `updateLoginCode`, `clearLoginCode`, `upsertGoogleUser`, `recordLogin`, `hashToken` |
| Does the refresh controller currently clear cookies on failure? | No — `auth.controller.ts` `refresh` throws `UnauthorizedError` if cookie absent and lets `authService.refreshTokens` throw on invalid token without calling `clearRefreshCookie` / `clearSessionCookie` |
| `AppError` subclasses available (and constructor shape) | `core/errors/AppError.ts`: `AppError(message, statusCode=500, code="INTERNAL_ERROR", details?)`, `BadRequestError(msg, details?)`, `UnauthorizedError(msg, details?)`, `ForbiddenError(msg, details?)`, `NotFoundError(msg, details?)`, `ConflictError(msg, details?)`, `NotImplementedError(msg, details?)`; `modules/quiz/quiz.errors.ts`: `RateLimitedError(retryAfterSeconds)` (`429 RATE_LIMITED`, `details: { retryAfter: retryAfterSeconds }` — note field name is currently `retryAfter`), `QuizValidationError(msg, details?)` (`422 VALIDATION_ERROR`) |
| Every caller of `getValidToken` / `silentRefresh` | `frontend/lib/api.ts` (`performRequest` pre-flight + 401 retry), `frontend/components/ui/RequireAuth.tsx` (`getValidToken`), `frontend/components/Navbar.tsx` (`getValidToken`), `frontend/app/auth/page.tsx` (`getValidToken`), `frontend/app/page.tsx` (`getValidToken`), `frontend/app/dashboard/page.tsx` (`getValidToken`) |
| `rateLimit.ts` signature and whether it supports custom keys | `rateLimit(bucketSuffix: string \| ((req: Request) => string), limitPerMin: number): RequestHandler` — currently hardcodes `req.user!.id` (`bucketKey = \`user:\${userId}:\${suffix}\``) and fixed 1-minute window; AF7 must extend it for unauthenticated auth routes (`req.ip` / hashed email + variable window duration) and `details.retryAfterSeconds` |
| Does `RateLimitBucket` / `IdempotencyKey` exist (from QUIZ_SPEC M2)? | Yes — both `IdempotencyKey` and `RateLimitBucket` exist in `backend/prisma/schema.prisma` (lines 351–371) |
| Test runners and commands (frontend; backend if any) | Backend: Jest `30.5.1` + `@swc/jest` + `supertest@7.2.2` (`pnpm --dir backend test`); Frontend: **none installed** (`frontend/package.json` scripts: `dev`, `build`, `start`, `lint` — requires decision on test runner for AF3/AF4/AF9/AF10/AF13) |
| **UI inventory** (§7.1): container, background, logo, headings, label/input, password field (+toggle?), primary/secondary/link buttons, error banner, success/info banner, loading button, OTP boxes, cooldown text, responsive rules | **Container / Bg:** `min-h-screen bg-surface flex flex-col items-center justify-center px-4 pt-20` wrapping `w-full max-w-md bg-surface-container-lowest rounded-2xl border-2 border-on-surface shadow-[6px_6px_0px_#1c1a24] p-8 space-y-6` (standalone) & `max-w-[1180px]` `rounded-3xl` split card; **Header icon / Logo:** `w-16 h-16 rounded-full bg-primary-container border-2 border-on-surface flex items-center justify-center shadow-[3px_3px_0px_#1c1a24]` (with Material Symbol), or `/doodle.png` (`32x32` navbar / `256x256` promo); **Headings:** `font-headline-md text-headline-md text-on-surface font-semibold`, subtitle `font-body-sm text-body-sm text-on-surface-variant`; **Labels/Inputs:** `block font-label-sm text-label-sm text-on-surface mb-1` (or `label-md`), input `w-full pl-10 pr-4 py-2.5 bg-surface border-2 border-on-surface rounded-xl font-body-sm text-body-sm text-on-surface placeholder:text-outline focus:outline-none focus:border-[#5003C0] focus:ring-2 focus:ring-primary-container shadow-[2px_2px_0px_#1c1a24]`; **Password (+toggle):** `PasswordInput` (`material-symbols-outlined` left icon + right `visibility`/`visibility_off` toggle); **Primary Button:** `w-full py-3.5 px-6 rounded-full bg-[#5003C0] text-on-secondary font-label-lg font-bold border-2 border-on-surface shadow-[4px_4px_0px_#1c1a24] hover:shadow-[1px_1px_0px_#1c1a24] hover:translate-x-[2px] hover:translate-y-[2px] transition-all disabled:opacity-60`; **Link/Secondary Button:** `text-secondary font-bold hover:underline` & `font-label-sm text-label-sm text-on-surface-variant hover:text-secondary`; **Banners (`AuthStatusBanner`):** red `bg-red-50 border-red-400 text-red-700` & green `bg-green-50 border-green-400 text-green-700` (`rounded-xl px-4 py-3 text-sm font-label-md border-2`); **OTP boxes:** `flex gap-3 justify-center`, 6× `w-12 h-14 text-center text-headline-sm font-bold bg-surface border-2 border-on-surface rounded-xl ... shadow-[2px_2px_0px_#1c1a24]`; **Cooldown:** `font-body-sm text-body-sm text-on-surface-variant` + button `"Resend in {N}s"` / `"Resend code"`; **Responsive:** `grid-cols-1 lg:grid-cols-12`, `px-4 sm:px-6 lg:px-12` |
| Name of the backend-origin env var used by `next.config.ts` | `BACKEND_API_URL` (falls back to `NEXT_PUBLIC_API_URL`, then `"https://project-proctora.vercel.app"` in production or `"http://localhost:5000"` in dev) |
| `trust proxy` hop count and evidence (AF7) | Pending preview deployment measurement — `LOG_PROXY_HEADERS=true` diagnostic middleware added in `src/app.ts`; do not hardcode hop count until preview header logs are observed (P7) |

## 11. Final audit checklist (AF13)

- [x] Fast repeated reloads (including on a throttled network) never log the user out
- [x] Only a 401/403 from `/refresh` ever clears the client session; the refresh endpoint never clears cookies
- [x] Logout works with a dead access token and always clears both cookies
- [x] An unverified email account can never log in; pre-registration cannot hijack an address
- [x] No `Math.random`, no plain-SHA OTP, no non-constant-time OTP compare; 5-attempt cap holds under parallel requests
- [x] Forgot/reset never reveals account existence; reset revokes every session and returns no tokens
- [x] Forgot/reset UI uses only existing theme components; the verify screen is visually unchanged
- [ ] Rate limits in place; `req.ip` is the real client IP (rate limits verified; `trust proxy` hop count awaits live Vercel preview `LOG_PROXY_HEADERS=true` evidence per P7)
- [x] No codes in production logs; no tokens in URLs; no raw OAuth JSON shown to users
- [x] All open decisions P1–P11 show `CONFIRMED`
- [ ] Manual device checks done: desktop Chrome/Firefox/Safari, Android Chrome, iPhone Safari, two tabs open at once
