# CLAUDE.md — Proctora Backend

> **Living document.** This file is updated on **every** feature added or fix made —
> see the [Feature Journal](#feature-journal) at the bottom. That is a project rule
> ([`.claude/rules/16-documentation.md`](.claude/rules/16-documentation.md)), not a
> courtesy. If you change behavior and don't touch this file, the change is incomplete.
>
> **Authoritative rules live in [`.claude/rules/`](.claude/rules/README.md).** Read
> them before writing or reviewing code. This file is the *map and journal*; the rules
> are the *law*.

---

## 1. What this is

A production-ready, **backend-only** cookie-consent and anonymous visitor tracking
system. It:

- issues and manages an anonymous **`visitor_id`** cookie (server-side UUID v4),
- stores **cookie consent** (necessary / analytics / marketing, extensible) with the
  database as the source of truth and an append-only audit log,
- can **associate** an anonymous visitor with an authenticated user and **reconcile**
  device-level and account-level consent with a **most-recent-wins** policy,
- exposes clean `/api` endpoints for a **separate frontend** to consume later.

**Not in scope:** any frontend code, and (for now) authentication itself — auth is
deferred behind an inert, pluggable seam. See
[`01-scope-and-boundaries.md`](.claude/rules/01-scope-and-boundaries.md) and
[`08-authentication-seam.md`](.claude/rules/08-authentication-seam.md).

## 2. Tech stack

| Concern | Choice |
|---|---|
| Runtime | Node.js, ESM (`"type": "module"`), `NodeNext` (`.js` import specifiers) |
| Language | TypeScript 7.x (native `tsgo`), strict |
| Web | Express 5.2.1 (auto-forwards async rejections to error middleware) |
| ORM | Prisma **7.10** — `prisma-client` generator (ESM) + `@prisma/adapter-pg` |
| DB | PostgreSQL |
| Validation | zod 4.x |
| Logging | pino + pino-http |
| Security headers / CORS | helmet + cors (credentialed) |
| Cookies | cookie-parser (read) + `res.cookie` (write) |
| Tests | Jest 30 + Supertest 7 + `@swc/jest` |
| Package manager | pnpm 11 |

## 3. Request flow

```
HTTP request
  → helmet
  → pino-http (requestLogger)
  → cors({ origin, credentials: true })
  → express.json()
  → cookieParser()
  → GET /            (health check)
  → /api router
       → visitorMiddleware      (resolve/validate/create visitor_id → typed req.visitor,
                                  (re)set cookie with sliding expiration)
       → [requireAuth]          (only POST /api/visitors/associate; inert until wired)
       → controller → service → repository → Prisma 7.10 (pg adapter) → Postgres
  → notFoundHandler             (404 → NotFoundError)
  → errorHandler                (LAST: maps AppError/Zod/Prisma → safe envelope)
```

## 4. Directory map

```
backend/
├─ CLAUDE.md                      ← this file (living)
├─ .claude/rules/                 ← authoritative ruleset (01–16 + README)
├─ prisma/
│  ├─ schema.prisma               ← models: User, AnonymousVisitor, ConsentRecord, ConsentEvent
│  └─ migrations/                 ← COMMITTED (source of truth)
├─ prisma.config.ts               ← Prisma 7 config; datasource URL; import "dotenv/config"
├─ src/
│  ├─ app.ts                      ← middleware chain + /api mount + handlers (exports app)
│  ├─ server.ts                   ← listen(env.PORT) + graceful shutdown
│  ├─ config/
│  │  ├─ env.ts                   ← zod-validated env (fail fast); env, isProduction, isTest
│  │  └─ database.ts              ← single PrismaClient (pg adapter); disconnectPrisma()
│  ├─ core/
│  │  ├─ errors/                  ← AppError hierarchy + index
│  │  ├─ logger/logger.ts         ← pino
│  │  └─ utils/                   ← redact.ts, cookie.ts, visitorId.ts
│  ├─ middleware/
│  │  ├─ visitor.middleware.ts    ← resolve visitor + set cookie
│  │  ├─ auth.middleware.ts       ← requireAuth seam (configureAuth/resetAuth)
│  │  ├─ validate.ts              ← validateBody(schema)
│  │  ├─ errorHandler.ts          ← central error translation
│  │  └─ notFoundHandler.ts       ← 404
│  ├─ modules/
│  │  ├─ visitors/                ← routes, controller, service, repository
│  │  └─ consent/                 ← routes, controller, service, repository, schema,
│  │                                constants, types, reconcile (pure)
│  ├─ routes/index.ts             ← /api aggregator (mounts visitorMiddleware + module routers)
│  ├─ types/http.d.ts             ← Express Request augmentation (req.visitor, req.user)
│  └─ generated/prisma/           ← generated client (gitignored; `prisma generate`)
└─ tests/
   ├─ postman/
   │  └─ postman_collection.json  ← Postman tests for the API
   └─                             ← Jest + Supertest (planned; see rule 14)
```

## 5. Data model

Postgres via the pg driver adapter. Consent is a **separate, hybrid** model (device +
account) with an **append-only audit log**; categories are validated JSON so new ones
need no migration. See [`04-prisma-and-data.md`](.claude/rules/04-prisma-and-data.md)
and [`07-consent.md`](.claude/rules/07-consent.md).

- **`User`** — `id` (uuid PK), `username`, `email` `@unique`, `pictureUrl?`,
  `occupation?`, `oauthProvider` (`email` | `google`), `lastLoggedInAt?`,
  `firstLoginIp?`, `firstLoginBrowser?`, `firstLoginDevice?`, `deleted` (boolean, default false), timestamps.
  Relations: `visitors[]`, `consentRecord?`, `consentEvents[]`, `refreshTokens[]`.
- **`RefreshToken`** — `id` (uuid PK, `jti`), `tokenHash` `@unique`, `userId` FK, `expiresAt`, `revokedAt?`, `createdAt`.
- **`AnonymousVisitor`** — **`id` (uuid PK) IS the `visitor_id` cookie value**;
  `userId?` (nullable FK, `onDelete: SetNull`); `createdAt`, `updatedAt`,
  `lastSeenAt`; `@@index([userId])`.
- **`ConsentRecord`** — current authoritative state, one per scope: `id`, `scope`
  (`device` | `account`), `visitorId?` `@unique`, `userId?` `@unique`, `preferences`
  (Json), `policyVersion` (default 1), timestamps; `@@index([scope])`. (No `status`
  column — status is derived; `updatedAt` is the decision timestamp.)
- **`ConsentEvent`** — append-only audit: `id`, `scope`, `visitorId?`, `userId?`,
  `category`, `status` (`granted` | `denied`), `source?`, `policyVersion`, `createdAt`;
  indexed by `[visitorId, category, createdAt]` and `[userId, category, createdAt]`.

Enums: `ConsentStatus { granted, denied }`, `ConsentScope { device, account }`.

## 6. API reference

Base `/api`; envelopes `{ data }` / `{ error: { code, message, details? } }`. Full
conventions in [`15-api-conventions.md`](.claude/rules/15-api-conventions.md).

| Method | Path | Auth | Body | Success |
|---|---|---|---|---|
| `GET` | `/` | none | — | health |
| `GET` | `/api/consent` | none | — | effective consent (`PENDING` if none) |
| `POST` | `/api/consent` | none | `{ necessary?, analytics, marketing }` | saved consent |
| `PATCH` | `/api/consent` | none | partial (≥1 optional category) | merged consent |
| `GET` | `/api/visitors/me` | none | — | `{ visitorId, associated, consent }` |
| `POST` | `/api/visitors/associate` | **requireAuth** | — (user id from server auth only) | `{ associated: true, consent }` |
| `POST` | `/api/auth/signup` | none | `{email, password, confirmPassword}` | 202 `{ status: "verification_required", email }` |
| `POST` | `/api/auth/login` | none | `{email, password}` | `{ user, accessToken }` |
| `POST` | `/api/auth/verify-code` | none | `{email, code}` | `{ user, accessToken }` |
| `POST` | `/api/auth/resend-code` | none | `{email}` | `{ status: "code_sent" }` |
| `GET` | `/api/auth/google` | none | — | redirects to Google |
| `GET` | `/api/auth/google/callback` | none | — | `{ user, accessToken }` |
| `POST` | `/api/auth/refresh` | none | — (reads refresh cookie) | `{ user, accessToken }` |
| `POST` | `/api/auth/logout` | **requireAuth** | — | `{ ok: true }` |
| `GET` | `/api/auth/me` | **requireAuth** | — | `{ user }` |

Effective consent shape: `{ scope, status, preferences, policyVersion, decidedAt }`
where `status ∈ PENDING | ACCEPTED | REJECTED | PARTIAL`.

## 7. Environment variables

Validated in [`src/config/env.ts`](src/config/env.ts) (fail fast). Documented in
[`.env.example`](.env.example). See
[`13-environment-config.md`](.claude/rules/13-environment-config.md).

| Variable | Required | Default | Notes |
|---|---|---|---|
| `NODE_ENV` | no | `development` | `development`\|`production`\|`test` |
| `PORT` | no | `5000` | listen port |
| `LOG_LEVEL` | no | `info` | pino level (`silent` in tests) |
| `DATABASE_URL` | **yes** | — | Postgres connection string |
| `COOKIE_NAME` | no | `visitor_id` | visitor cookie name |
| `COOKIE_DOMAIN` | no | — | only for cross-subdomain cookies |
| `COOKIE_SECURE` | no | `false` | forced true in prod / `SameSite=None` |
| `COOKIE_SAME_SITE` | no | `lax` | `lax`\|`strict`\|`none` |
| `VISITOR_COOKIE_MAX_AGE` | no | `15552000` | seconds (180 days) |
| `CORS_ORIGIN` | no | `*` | exact origin in prod |
| `JWT_ACCESS_SECRET` | **yes** | — | signs short-lived access tokens |
| `JWT_REFRESH_SECRET` | **yes** | — | signs long-lived refresh tokens |
| `JWT_ACCESS_EXPIRES_IN` | no | `15m` | access token lifetime |
| `JWT_REFRESH_EXPIRES_IN` | no | `7d` | refresh token lifetime |
| `REFRESH_COOKIE_MAX_AGE` | no | `604800` | refresh cookie lifetime in seconds (7 days) |
| `GOOGLE_CLIENT_ID` | **yes** | — | Google OAuth client ID |
| `GOOGLE_CLIENT_SECRET` | **yes** | — | Google OAuth client secret |
| `GOOGLE_CALLBACK_URL` | no | `http://localhost:5000/api/auth/google/callback` | OAuth redirect URI |

## 8. Commands

```bash
pnpm dev                 # tsx watch (dev server)
pnpm build               # prisma generate && tsc -p tsconfig.build.json
pnpm start               # run dist/
pnpm typecheck           # tsc --noEmit (strict gate)
pnpm test                # jest (ESM)
pnpm db:generate         # prisma generate
pnpm db:migrate          # prisma migrate dev (needs real DATABASE_URL)
pnpm db:migrate:deploy   # prisma migrate deploy (CI/prod)
pnpm db:studio           # prisma studio
```

## 9. Key decisions (locked)

1. **Auth deferred** — no login/JWT/passwords here; an inert, pluggable `requireAuth`
   seam gates the one authenticated route. Anonymous features work with no auth.
2. **Consent conflict = most-recent-wins**, per category, by timestamp; every change
   appended to an audit log.
3. **Tests = Jest + Supertest** (transformer `@swc/jest`, because TS 7 breaks ts-jest).
4. **Hybrid consent model** — device-level (per browser) + account-level (per user,
   cross-device source of truth), reconciled on association.
5. **JSON `preferences`** map for categories (extensible without migration; validated
   by zod at the edge).
6. **`visitor_id` is never auth**; **user id never trusted from the client** — see the
   five non-negotiable rules in [`09-security.md`](.claude/rules/09-security.md).
7. **Postman Collection:** The Postman collection (`postman_collection.json`) is maintained in the `tests/postman/` directory and must be kept up to date there.
---

## Feature Journal

> Newest first. One entry per feature/fix, recording **what**, **why**, and **the
> decisions/fixes the AI made** (rule
> [16](.claude/rules/16-documentation.md)). Template:
>
> ```
> ### <YYYY-MM-DD> — <Title>
> **Type:** feature | fix | refactor
> **What & why:** …
> **AI decisions / fixes:** …
> **Files:** …
> **Follow-ups:** …
> ```

### 2026-12-02 — M10, M11 & M12: Quiz builder, preview, taker flow & creator analytics UI (quiz feature)

**Type:** feature
**What & why:** Implemented M10 (manual quiz builder, editor, preview + publish confirm), M11 (public listing, slug entry, Stitch-styled exam taking with server-offset timer, debounced autosave, silent proctor events, result view, attempt history), and M12 (creator results & per-version analytics).
**AI decisions / fixes:**
- **M10:** Created `frontend/lib/quizValidation.ts` mirroring `§4.1` and `§4.2` rules; built `frontend/components/quiz/QuizBuilder.tsx` with D35 explicit unpreselected Timed/Untimed radio + empty minutes input, 3-step stepper with jump-to-error links, per-action `Idempotency-Key` on draft save, `REVISION_CONFLICT` reload banner, and zero AI/regenerate UI. Wired `/dashboard/quizzes/new`, `/dashboard/quizzes/[id]/edit`, and `/dashboard/quizzes/[id]/preview` (`Create Quiz` gated by `ConfirmDialog`).
- **M11:** Created `frontend/lib/useServerTimer.ts` (`offset = serverNow - Date.now()`, server check at 0) and `frontend/lib/useAutosave.ts` (250ms debounced per-question autosave with retry). Built `/quizzes`, `/q/[slug]`, `/attempts/[attemptId]` (using `QuizTakingWorkspace` + silent proctor listeners on taking page only), `/attempts/[attemptId]/result` (respecting `score_only` vs `score_and_answers`), and `/dashboard/attempts`.
- **M12:** Built `/dashboard/quizzes/[id]/results` with 404 non-owner guard, version selector, summary cards, per-question stats table, paginated attempt list, and attempt detail modal showing answers + proctor event timeline.
**Files:** `frontend/lib/{quizApi,quizValidation}.ts`, `frontend/lib/{useServerTimer,useAutosave}.ts`, `frontend/components/quiz/QuizBuilder.tsx`, `frontend/app/dashboard/quizzes/{new,[id]/edit,[id]/preview,[id]/results}/page.tsx`, `frontend/app/{quizzes,q/[slug],attempts/[attemptId],attempts/[attemptId]/result,dashboard/attempts}/page.tsx`, `workflows/ai/quiz_service.md`.
**Follow-ups:** Confirm frontend unit-test runner (§8.1 — Jest + Testing Library vs Vitest) and run `npx tsc --noEmit`, `npm run lint`, and `pnpm typecheck` from `c:\project_proctora` before M13.

### 2026-12-02 — M8 & M9: Frontend foundations, O11 guard, Creator dashboard & Stitch React quiz workspace (quiz feature)

**Type:** feature
**What & why:** Implemented M8 (in-memory auth, centralized `lib/api.ts`, O11 `proctora_session` cookie + Next.js middleware guard, shared four-state UI & confirm dialog, nav links) and M9 (Creator dashboard `/dashboard/quizzes`), plus converted the Stitch quiz-taking HTML (`stitch_proctored_quiz_platform_landing_page/code.html`) into the typed React `QuizTakingWorkspace` component.
**AI decisions / fixes:**
- **Backend O11 (`src/modules/auth/auth.controller.ts`):** Added `HttpOnly` presence-only `proctora_session` cookie (`path: "/"`, `Domain=COOKIE_DOMAIN` when configured) on `login`, `verifyCode`, `googleCallback`, and `refresh`, cleared on `logout`.
- **M8 (`frontend/lib/*`, `frontend/middleware.ts`, `frontend/components/*`, `app/auth/page.tsx`, `app/dashboard/page.tsx`):**
  - Removed all `localStorage` access-token persistence from `lib/auth.ts` and `Navbar.tsx` (in-memory only).
  - Centralized **all** `fetch` calls inside `lib/api.ts` (including `silentRefresh` deduplication, 401 single retry, `{ data, meta }` unwrapping, and typed `ApiError`).
  - Added typed models in `lib/types.ts` and resource wrappers in `lib/quizApi.ts`.
  - Added Next.js `middleware.ts` guarding `/dashboard/:path*`, `/quizzes/:path*`, `/q/:path*`, `/attempts/:path*` via `proctora_session`, paired with client-side `RequireAuth`.
  - Added `StateViews.tsx` (`LoadingState`, `EmptyState`, `ErrorState`, `RevisionConflictBanner`), `ConfirmDialog.tsx`, `DoodleBackground.tsx`, and `components/quiz/QuizTakingWorkspace.tsx` (Stitch React conversion ready for M11).
- **M9 (`frontend/app/dashboard/quizzes/page.tsx`):** Implemented paginated creator quiz list with status filter, `includeArchived` toggle, `hasUnpublishedChanges` badge, share-link copy, confirm dialogs with `revision`, per-action `Idempotency-Key` on publish, `REVISION_CONFLICT` reload banner, and four-state UI.
**Files:** `backend/src/modules/auth/auth.controller.ts`, `frontend/middleware.ts`, `frontend/lib/{types,auth,api,quizApi}.ts`, `frontend/components/{Navbar,CookieBanner}.tsx`, `frontend/components/ui/{RequireAuth,StateViews,ConfirmDialog,DoodleBackground}.tsx`, `frontend/components/quiz/QuizTakingWorkspace.tsx`, `frontend/app/{auth,dashboard}/page.tsx`, `frontend/app/dashboard/quizzes/page.tsx`, `workflows/ai/quiz_service.md`.
**Follow-ups:** Run frontend `npx tsc --noEmit` & `npm run lint` (and backend `pnpm typecheck`) from `c:\project_proctora` before flipping M4–M9 to `DONE`, then continue with M10 (manual quiz builder + preview).

### 2026-12-02 — M7: Results, history, creator analytics & proctor events API (quiz feature)

**Type:** feature
**What & why:** Completed M7 creator analytics endpoints (`GET /api/quizzes/:id/attempts`, `GET /api/quizzes/:id/attempts/:attemptId`, `GET /api/quizzes/:id/stats`), verified taker result/history/proctor event rules, and updated Postman.
**AI decisions / fixes:**
- Created `src/modules/quiz/quiz.analytics.repository.ts`, `quiz.analytics.service.ts`, and `quiz.analytics.controller.ts` for owner-only (`404` for non-owners/deleted) attempt listing, attempt detail, and per-version statistics.
- Creator attempt list, attempt detail, and quiz stats lazily finalize any expired `in_progress` attempts of the quiz before reading/aggregating (`AttemptService.finalizeIfExpired`).
- Creator attempt detail always returns full per-question answers (`isCorrect`, `pointsAwarded`, `selectedOptionIds`, `correctOptionIds`, `options`) regardless of `resultDisplay`, plus ordered `proctorEvents`.
- Quiz stats (`GET /api/quizzes/:id/stats?versionNumber=`) scope `attemptCount`, `submittedCount`, `averageScore`, and per-question `answeredCount`, `correctCount`, `correctRate`, and `optionCounts` strictly to the requested (or current) `QuizVersion`.
- Added `:attemptId` UUID param validation (`422`) and wired all 3 creator analytics routes in `src/modules/quiz/quiz.routes.ts`.
- Added M7 taker & creator endpoints to `tests/postman/postman_collection.json`.
**Files:** `src/modules/quiz/quiz.analytics.{repository,service,controller}.ts`, `src/modules/quiz/quiz.routes.ts`, `tests/postman/postman_collection.json`, `workflows/ai/quiz_service.md`.
**Follow-ups:** Run `pnpm typecheck` in `c:\project_proctora\backend` to verify M4–M7 before marking them `DONE`, then proceed to M8 (Frontend foundations).

### 2026-12-02 — M5 & M6: Taker discovery, eligibility & attempts engine API (quiz feature)

**Type:** feature
**What & why:** Completed M5 (taker discovery & eligibility) and M6 (attempts engine: start/resume, autosave, submit, lazy expiry, all-or-nothing scoring, shuffled order preservation) and updated Postman.
**AI decisions / fixes:**
- **M5 (`quiz.discovery.*`):** Replaced placeholder `req.user!.id` email arguments with `QuizDiscoveryRepository.getUserEmail(userId)` DB lookups; pushed eligibility filtering (`ownerId`, empty allow-lists, domain match, exact email match) into the Prisma `where` clause in `listPublicQuizzes` so pagination and `total` are accurate; lazy-finalized expired active attempts in `getQuizBySlug` before computing `attemptsUsed` / `canStart`; stripped allow-lists and `_count` from taker DTOs; mapped out-of-range pagination query params to `422 VALIDATION_ERROR`.
- **M6 (`src/modules/attempts/*`, `quiz.routes.ts`, `routes/index.ts`):**
  - Mounted `attemptRouter` at `/api/attempts` in `src/routes/index.ts` and `POST /api/quizzes/:id/attempts` on `quizRouter` with `RATE_LIMIT_START_ATTEMPT` (`10/min`).
  - Extended `rateLimit` in `src/middleware/rateLimit.ts` to accept a dynamic bucket-suffix resolver so `autosave` and `proctor_events` enforce `120/min` **per attempt** instead of applying `10/min` globally across all attempt routes.
  - Moved all Prisma access out of `attempt.service.ts` into `attempt.repository.ts`, fixed broken imports (`../quiz/order.js`, `../quiz/scoring.js`), and made `buildTakerAttempt` / `buildResult` public on `AttemptService`.
  - Wrapped `startOrResumeAttempt` in a single `prisma.$transaction` enforcing all 7 steps from `§4.8` in order, with `P2002` fallback on `attempt_one_active` for concurrent starts.
  - Applied `attempt.questionOrder` and `attempt.optionOrders` when building `TakerAttempt` (never exposing `isCorrect` or `pointsAwarded`) and `AttemptResult`.
  - Used conditional `updateMany({ where: { id, status: "in_progress" } })` in `finalizeAttemptIfInProgress` so concurrent finalizers cannot double-score.
  - Fixed `autosaveAnswer` (`422` for foreign question/option ids, duplicates, or `single_choice > 1`; `409 ATTEMPT_EXPIRED` when just auto-finalized) and `getResult` (`409 AttemptNotSubmittedError`), plus lazy expiry and `in_progress` score hiding in `listUserAttempts`.
- Updated `tests/postman/postman_collection.json` with `5. Taker Discovery & Attempts`.
**Files:** `src/modules/quiz/quiz.discovery.{repository,service,controller}.ts`, `src/modules/quiz/quiz.routes.ts`, `src/modules/attempts/attempt.{repository,service,controller,routes}.ts`, `src/middleware/rateLimit.ts`, `src/routes/index.ts`, `tests/postman/postman_collection.json`, `workflows/ai/quiz_service.md`.
**Follow-ups:** Run `pnpm typecheck` from `c:\project_proctora\backend` to verify M4–M6 before flipping them to `DONE`, then proceed to M7 (creator attempt list/detail/stats).

### 2026-12-02 — M4: Lifecycle API fixes & Postman sync (quiz feature)

**Type:** feature
**What & why:** Completed the M4 Lifecycle API requirements (publish with immutable `QuizVersion` snapshot, idempotency persistence, validation 422 responses, transition guards, `hasUnpublishedChanges`, and Postman updates) after O1–O13 were confirmed.
**AI decisions / fixes:**
- Added `QuizValidationError` (422 `VALIDATION_ERROR`) in `src/modules/quiz/quiz.errors.ts` and replaced generic `Error` throws in `quiz.lifecycle.service.ts` so publishing with 0 questions, invalid options/points, or invalid timing/window returns 422.
- Fixed `quiz.lifecycle.controller.ts` TDZ bug where `responseBody: { data: quiz }` referenced `quiz` before initialization, and added `QuizRepository.publishQuiz` in `quiz.repository.ts` to atomically update status, create `QuizVersion`, increment `revision`, set `publishedRevision` to the post-increment `revision` (`revision + 1`), and persist `IdempotencyKey` in the same transaction.
- Allowed republishing an already-`published` quiz when `revision > publishedRevision`, and allowed `unpublish` from `published` or `archived` per O3.
- Fixed `listForOwner` status filtering in `quiz.repository.ts`, ordered included `questions` by `position` ascending, added `hasUnpublishedChanges` to `GET /api/quizzes/:id` in `quiz.controller.ts`, and added UUID validation for `:id` and `:questionId` params in `quiz.routes.ts`.
- Updated `tests/postman/postman_collection.json` with a `4. Quiz Authoring & Lifecycle` folder covering M3 + M4 endpoints.
**Files:** `src/modules/quiz/quiz.errors.ts`, `quiz.repository.ts`, `quiz.lifecycle.service.ts`, `quiz.lifecycle.controller.ts`, `quiz.controller.ts`, `quiz.routes.ts`, `tests/postman/postman_collection.json`, `workflows/ai/quiz_service.md`.
**Follow-ups:** Run `pnpm typecheck` from `c:\project_proctora\backend` (requires fixing pre-existing `src/modules/attempts/` compile errors when M6 is worked on) before flipping M4 to `DONE`, then proceed one module at a time to M5.

### 2025-07-14 — M3: Quiz authoring API (quiz feature)

**Type:** feature
**What & why:** Implemented all quiz authoring endpoints from §5.1 except publish/unpublish/archive/delete/attempts/stats. Includes slug generation, access‑field normalization, revision increments, and proper transaction handling.
**AI decisions / fixes:**
- Created `quiz.repository.ts` with all CRUD operations, slug generation (`crypto.randomBytes`), and transaction‑safe updates.
- Created `quiz.service.ts` that normalizes email domains/emails, validates revision conflicts, and handles business‑logic errors.
- Created `quiz.controller.ts` with route handlers for all authoring endpoints, integrated with validation middleware.
- Created `quiz.routes.ts` mounting all routes behind `requireAuth` and rate limiting (60/min).
- **Create quiz** (`POST /api/quizzes`): single transaction creates quiz + questions + idempotency row (if key present).
- **Get quiz** (`GET /api/quizzes/:id`): returns quiz with questions including `isCorrect`; non‑owner → 404.
- **List quizzes** (`GET /api/quizzes`): paginated, filtered by status, includes `hasUnpublishedChanges` derived field.
- **Update quiz** (`PATCH /api/quizzes/:id`): validates timing rules (§4.1), normalizes access fields, increments revision.
- **Delete quiz** (`DELETE /api/quizzes/:id`): soft delete (sets `deleted: true`).
- **Add questions** (`POST /api/quizzes/:id/questions`): batch add with generated option ids.
- **Update question** (`PATCH /api/quizzes/:id/questions/:questionId`): replaces options wholesale with new ids.
- **Delete question** (`DELETE /api/quizzes/:id/questions/:questionId`): deletes and re‑packs positions.
- **Reorder questions** (`PUT /api/quizzes/:id/questions/order`): rejects non‑permutations.
- Every mutation increments `Quiz.revision`; stale `revision` → 409 `REVISION_CONFLICT`.
- Updated `src/routes/index.ts` to mount `/api/quizzes` router.
- All files pass `pnpm typecheck`.
**Files:** `src/modules/quiz/quiz.repository.ts`, `quiz.service.ts`, `quiz.controller.ts`, `quiz.routes.ts`; `src/routes/index.ts`.
**Follow-ups:** M4 (Lifecycle API) is blocked by O3, O10.

### 2025-07-14 — M2: Backend foundations (quiz feature)

**Type:** feature
**What & why:** Implemented all backend foundations for the quiz feature: constants, Zod schemas, error classes, idempotency middleware, rate limiting, pagination, revision checking, and four pure helpers (scoring, snapshot, access, order).
**AI decisions / fixes:**
- Created `quiz.constants.ts` with all magic numbers (duration bounds, option counts, pagination limits).
- Created comprehensive Zod schemas in `quiz.schema.ts` with timing refinement (§4.1) and option validation (§4.2/O5).
- Extended `AppError` with all quiz-specific error codes from §5.5 in `quiz.errors.ts`.
- Built `idempotency.ts` middleware that checks/stores idempotency keys in Postgres, replays identical requests, rejects reused keys with different bodies.
- Built `rateLimit.ts` middleware with Postgres-backed fixed‑window limiting; returns 429 with `Retry‑After` header.
- Added `pagination.ts` and `revision.ts` utility helpers.
- Created four pure helpers (no Express/Prisma imports): `scoring.ts` (all‑or‑nothing scoring), `snapshot.ts` (QuizVersion snapshot builder), `access.ts` (eligibility check), `order.ts` (crypto‑random shuffle).
- Updated `errorHandler.ts` to emit `Retry‑After` header for `RateLimitedError`.
- Updated `app.ts` with 2 MB body‑limit for `/api/quizzes` and `/api/attempts` routes (O2).
- All files pass `pnpm typecheck`.
**Files:** `src/modules/quiz/quiz.constants.ts`, `quiz.schema.ts`, `quiz.errors.ts`; `src/middleware/idempotency.ts`, `rateLimit.ts`; `src/core/utils/pagination.ts`, `revision.ts`; `src/modules/quiz/scoring.ts`, `snapshot.ts`, `access.ts`, `order.ts`; `src/middleware/errorHandler.ts`, `src/app.ts`.
**Follow-ups:** M3 (Quiz authoring API) is blocked by O7.

### 2025-07-14 — M0: Discovery & repo conformance (quiz feature)

**Type:** docs
**What & why:** Executed M0 of the quiz feature spec. Discovered the real repo state, filled §8.1 (frontend stack) and §11 (AppError hierarchy, auth shape) in `quiz_service.md`, and updated two stale rule files.
**AI decisions / fixes:**
- `01-scope-and-boundaries.md` rewritten: project is now full-stack (backend + Next.js frontend).
- `08-authentication-seam.md` rewritten: reflects the live `jwtResolver` (not the old inert seam description).
- §8.1 filled: Next.js 16 App Router, TypeScript strict, Tailwind 4, no UI lib, no test runner installed.
- §11 filled: AppError subclasses, error codes, `requireAuth` import path, `req.user` shape.
- ⚠️ Flagged: `frontend/lib/auth.ts` stores access token in `localStorage` — this conflicts with §8.2 (in-memory only). Must be fixed in M8.
- ⚠️ Flagged: No unit-test runner installed in the frontend — user must confirm which to install before M13.
- Presented all O1–O13 open decisions to the user for confirmation.
**Files:** `workflows/ai/quiz_service.md`, `backend/.claude/rules/01-scope-and-boundaries.md`, `backend/.claude/rules/08-authentication-seam.md`, `backend/CLAUDE.md`.
**Follow-ups:** User must confirm O1–O13 before M1 can start. User must pick a frontend unit-test runner.

### 2026-09-13 — Notifications module (waitlist/subscribe)

**Type:** feature
**What & why:** Added a `Notification` model and endpoints to let authenticated users subscribe to waitlists/notifications from the dashboard.
**AI decisions / fixes:**
- **Data model:** Added a `Notification` table to Postgres holding `userId` and `email` with a `@unique` constraint on `email` to guarantee users can only be subscribed once.
- **Service layer:** `notification.service.ts` looks up the `User` to grab their email, checks if they're already subscribed to avoid unique constraint errors, and returns either `subscribed` or `already_subscribed`.
- **Frontend wire-up:** Added state logic to the dashboard "Notify me when ready" button to handle loading, success, already subscribed, and error states gracefully with color shifts.
- **Rules applied:** Followed `04-prisma-and-data.md` by housing Prisma logic in `notification.repository.ts`, followed `03-service-layer.md` by keeping Express objects out of `notification.service.ts`.
**Files:** `prisma/schema.prisma`, `src/modules/notifications/*`, `src/routes/index.ts`, `frontend/app/dashboard/page.tsx`
**Follow-ups:**

### 2026-09-13 — Authentication module (JWT + Google OAuth)

**Type:** feature
**What & why:** Implemented a full authentication service including Google OAuth 2.0 and email/password sign-up/login. JWT access tokens (short-lived) and HttpOnly refresh tokens (long-lived) are issued upon successful authentication. A single `User` table holds both OAuth and email/password users with conflict guards in place.
**AI decisions / fixes:**
- **Data model:** Upgraded the placeholder `User` model to a production-ready schema with `username`, `email`, `pictureUrl`, `oauthProvider`, and device tracking fields. Added a `RefreshToken` model to track issued refresh tokens (stored as SHA-256 hashes, not raw tokens) for secure rotation and revocation.
- **Seam wired:** Replaced the inert `userResolver` in `auth.middleware.ts` with `jwtResolver` that verifies the access token's signature and expiry, attaching the verified user `id` to `req.user`. Tests can still mock it via `configureAuth()`.
- **Security:** Added strict Zod schemas for signup/login with `.strict()` to prevent body smuggling. Handled Passport Google strategy typing by explicitly letting TypeScript infer the `done` callback to avoid overload mismatch due to `passReqToCallback`. Placed the refresh token in an `HttpOnly`, `Strict` cookie scoped to `/api/auth` path.
- **Rules applied:** Complied with rule 04 (Prisma operations inside repository), rule 03 (no res/req objects in service layer), and rule 08 (Authentication seam is used).
**Files:** `prisma/schema.prisma`, `src/config/env.ts`, `src/modules/auth/*`, `src/middleware/auth.middleware.ts`, `src/routes/index.ts`, `src/types/http.d.ts`, `.env.example`.
**Follow-ups:** The initial rate limiting was dropped from the scope per user request. 

### 2026-09-13 — Project ruleset + living CLAUDE.md

**Type:** docs
**What & why:** Authored [`.claude/rules/`](.claude/rules/README.md) (README index +
16 detailed rule files) capturing every binding constraint, and created this
`CLAUDE.md` as the living project map + journal, per the owner's request.
**AI decisions / fixes:**
- Split rules into one-concern files (scope, TS, architecture, Prisma, visitor
  identity, cookies, consent, auth seam, security, error handling, logging, validation,
  env, testing, API conventions, documentation), each with Rule / Why / How /
  Do / Don't and RFC-2119 keywords.
- Recorded the two mid-build **deviations** from the original plan so docs match code:
  (1) the visitor cookie is set on **every** request (sliding expiration), which
  changes the "returning visitor" test assertion; (2) `patchConsent` only logs a
  category event when the value actually changed.
- Made "update `CLAUDE.md` on every change" itself an enforced rule (16).
**Files:** `.claude/rules/*.md` (17 files), `CLAUDE.md`.
**Follow-ups:** `.gitignore` fix (track `.claude/rules/`; stop ignoring
`prisma/migrations/`); rewrite malformed `.env.example`; author the Jest test suite
(16 scenarios) and verify `pnpm build` + `pnpm test`.

### 2026-09-13 — Cookie-consent & anonymous visitor tracking (initial build)

**Type:** feature
**What & why:** Implemented the full backend feature on a bare Express 5 skeleton:
anonymous visitor identity, env-driven cookies, DB-authoritative consent with audit
log, visitor↔user association with most-recent-wins reconciliation, and the deferred
auth seam — exposed as `/api` endpoints.
**AI decisions / fixes:**
- **Established** module/Prisma/error/auth conventions from scratch (the skeleton had
  none): layered `routes → controller → service → repository → schema`, a single
  `AppError` hierarchy + central `errorHandler`, one `PrismaClient`, one pino logger.
- **Data model:** made `AnonymousVisitor.id` the cookie value itself (single-lookup,
  duplicate-proof under the PK); stored consent as a JSON `preferences` map with a
  derived status (no `status` column) and a separate append-only `ConsentEvent` log;
  hybrid device/account `ConsentRecord` keyed by `visitorId`/`userId` with `scope`.
- **Prisma 7.10 specifics:** new `prisma-client` ESM generator, `@prisma/adapter-pg`
  driver adapter, datasource URL in `prisma.config.ts` with `import "dotenv/config"`
  (v7 doesn't auto-load `.env`); import types/`Prisma` namespace from the generated
  path. Verified `Prisma.PrismaClientKnownRequestError` / `PrismaClientValidationError`
  are runtime values so `instanceof` mapping (P2002→409, P2025→404) works.
- **Security:** `associate` takes the user id only from `req.user` (server auth), never
  the body; consent schemas are `.strict()` to reject smuggled keys; visitor ids are
  UUID-v4 validated + existence-checked and never treated as auth; ids are logged only
  via `redactId`; the error handler hides internals/stack in production.
- **Express 5:** relied on automatic async-rejection forwarding (no `asyncHandler`
  wrapper); accounted for read-only `req.query`.
- **Typed request** via `src/types/http.d.ts` declaration merging (no `(req as any)`).
- Loosened `normalizePreferences` input to `Record<string, unknown>` so Prisma
  `JsonValue` reads are handled safely; forced `necessary: true` in normalization.
**Files:** `prisma/schema.prisma`, `prisma.config.ts`, `src/config/{env,database}.ts`,
`src/core/{errors,logger,utils}/*`, `src/middleware/*`, `src/modules/{visitors,consent}/*`,
`src/routes/index.ts`, `src/types/http.d.ts`, `src/app.ts`, `src/server.ts`.
**Follow-ups:** tests (16 scenarios), initial migration, `.env.example`, `.gitignore`
fixes. Typecheck (`pnpm typecheck`) passes.
```
