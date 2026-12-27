# CLAUDE.md — Proctora Backend

> **Living document.** This file is updated on **every** feature added or fix made —
> see the [Feature Journal](#feature-journal) at the bottom. That is a project rule
> ([`.claude/rules/16-documentation.md`](.claude/rules/16-documentation.md)), not a
> courtesy. If you change behavior and don't touch this file, the change is incomplete.
>
> **Authoritative rules live in [`.claude/rules/`](.claude/rules/README.md).** Read
> them before writing or reviewing code. This file is the *map and journal*; the rules
> are the *law*.
>
> **Feature specs:** [`workflows/ai/quiz_service.md`](../workflows/ai/quiz_service.md) (quiz authoring/attempts), [`workflows/ai/PROCTOR_SPEC.md`](../workflows/ai/PROCTOR_SPEC.md) (fullscreen proctoring addendum), [`workflows/ai/PROCTOR_ENFORCEMENT_SPEC.md`](../workflows/ai/PROCTOR_ENFORCEMENT_SPEC.md) (proctor enforcement addendum: multi-screen, VM, new-tab, console lockdown, single-device sessions), [`workflows/ai/BULK_IMPORT_SPEC.md`](../workflows/ai/BULK_IMPORT_SPEC.md) (bulk import addendum + wildcard domains), [`workflows/ai/auth_fix.md`](../workflows/ai/auth_fix.md) (auth security, race, verification & forgot-password fixes), [`CODING_QUESTIONS_SPEC.md`](../CODING_QUESTIONS_SPEC.md) (coding questions, sections, Monaco/CodeMirror editor & Render `runner/` service), and [`workflows/ai/AI_QUIZ_AGENT_SPEC.md`](../workflows/ai/AI_QUIZ_AGENT_SPEC.md) (FastAPI + LangGraph + Gemini quiz agent `ai-service/` + backend `ai` module; addendum A3).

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
│  ├─ schema.prisma               ← auth/visitor/consent/notifications + quiz & proctor enforcement models
│  └─ migrations/                 ← COMMITTED (source of truth)
├─ prisma.config.ts               ← Prisma 7 config; datasource URL; import "dotenv/config"
├─ src/
│  ├─ app.ts                      ← middleware chain (CORS allows X-Exam-Tab) + /api mount + handlers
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
│  │  ├─ auth/                    ← routes, controller, service, repository, schema, types,
│  │  │                             constants, crypto, errors (JWT + sid, OTP HMAC, OAuth CSRF)
│  │  ├─ internal/                ← routes, controller, service, repository (daily cron cleanup)
│  │  ├─ consent/                 ← routes, controller, service, repository, schema,
│  │  │                             constants, types, reconcile (pure)
│  │  ├─ notifications/           ← launch waitlist email signup
│  │  ├─ quiz/                    ← routes, controller, service, repository, schema, constants, errors,
│  │  │                             lifecycle, discovery, analytics, access, order, scoring, snapshot, quiz.qr.ts
│  │  ├─ attempts/                ← attempt.{routes,controller,service,repository}, sectionTiming,
│  │  │                             enforcement.{constants,rules,schema}, proctor.{constants,schema}, proctorRules
│  │  └─ coding/                  ← coding.{routes,controller,service,repository,schema,constants,errors},
│  │                                runner.client.ts (X-Runner-Secret HTTP client to runner/)
│  │  ├─ ai/                      ← ai.{routes,controller,service,repository,schema,constants,errors,client} (proxy to ai-service/)
│  │  ├─ services/                ← services.{routes,service,repository,constants,middleware} (DB-backed service down status + 503 guard)
│  │  └─ admin/                   ← admin.{routes,controller,service,repository,schema,constants,middleware} (email/password + 1st-login OTP admin API)
│  ├─ routes/index.ts             ← /api aggregator (/auth, /admin, /services & /internal before visitorMiddleware)
│  ├─ types/http.d.ts             ← Express Request augmentation (req.visitor, req.user with sid)
│  └─ generated/prisma/           ← generated client (gitignored; `prisma generate`)
└─ tests/
   ├─ postman/
   │  └─ postman_collection.json  ← Postman tests for the API
   └─                             ← Jest + Supertest (planned; see rule 14)

runner/                            ← stateless Render Docker code-runner service (no Prisma/CORS)
├─ Dockerfile                      ← Debian bookworm-slim + Node + python3 + OpenJDK 17 + g++ + util-linux
├─ ../render.yaml                  ← Render Blueprint for runner web service (healthCheckPath: /health)
└─ src/
   ├─ app.ts, server.ts            ← helmet + pino-http (source/test redaction) + no CORS
   ├─ config/env.ts                ← zod env validation (RUNNER_SECRET, capacity, uid pool, work root)
   ├─ middleware/                  ← secretAuth (`X-Runner-Secret`), validate, error/notFound handlers
   └─ modules/{health,jobs}/       ← toolchain probe (`/ready`), FIFO queue, prlimit sandbox, executors

frontend/ (related coding modules)
├─ lib/coding/                     ← constants, templates, themes (Monokai dark/bright), verdicts, useRunnerStatus
├─ lib/enforcement/editorClipboard ← memory-only internal copy/cut tracking for proctored editors
└─ components/coding/              ← CodeEditor, Monaco/CodeMirror backends, RunnerGate, CodingWorkspace

frontend/
├─ lib/aiApi.ts                    ← AI chat API types/client, time-greeting helper, sidebar conversation sync event
├─ lib/serviceStatus.ts            ← Public `/api/services/status` client & `ServiceKey` union
├─ components/ui/{ServiceDownView,ServiceGate}.tsx ← Stitch service-down maintenance screens & route gates
├─ components/ai/AiUiBlocks.tsx    ← Editorial UI renderers (quiz_preview w/ AI badges, confirm, quick_replies, quiz_list, link)
└─ app/dashboard/ai/page.tsx       ← Quillix AI assistant page (empty greeting state, docked composer, usage indicator)

admin-frontend/                    ← standalone Next.js 16 Admin Console (port 3001; completely separate from `frontend/`)
├─ lib/adminApi.ts                 ← `/api/admin/*` client + sessionStorage token management (no Google auth)
└─ app/page.tsx                    ← Email+password sign-in, 1st-login OTP password setup, service switches & admin team manager

ai-service/                        ← stateless Python FastAPI + LangGraph + Gemini AI Quiz Agent (Vercel project; `AI_QUIZ_AGENT_SPEC.md`)
├─ .env / .env.example             ← `GOOGLE_API_KEY`, `AI_SERVICE_SECRET`, `NODE_API_URL`, Gemini & graph limits
└─ app/                            ← (AQ5–AQ11) `main.py`, `config.py`, `security.py`, `schemas/`, `rules/`, `api_client/`, `llm/`, `graph/`, `templates/`
```

## 5. Data model

Postgres (Neon) via the pg driver adapter. Consent is a **separate, hybrid** model (device +
account) with an **append-only audit log**; categories are validated JSON so new ones
need no migration. See [`04-prisma-and-data.md`](.claude/rules/04-prisma-and-data.md)
and [`07-consent.md`](.claude/rules/07-consent.md).

- **`User`** — `id` (uuid PK), `username`, `email` `@unique` (lowercase-normalized), `emailVerifiedAt?`, `pictureUrl?`,
  `occupation?`, `oauthProvider` (`email` | `google`), `lastLoggedInAt?`,
  `firstLoginIp?`, `firstLoginBrowser?`, `firstLoginDevice?`, `loginCode?` (HMAC-SHA256),
  `loginCodeExpiresAt?`, `loginCodeLastSentAt?`, `loginCodeAttempts`, `resetCodeHash?`,
  `resetCodeExpiresAt?`, `resetCodeLastSentAt?`, `resetCodeAttempts`, `deleted`, timestamps.
  Relations: `visitors[]`, `consentRecord?`, `consentEvents[]`, `refreshTokens[]`.
- **`RefreshToken`** — `id` (uuid PK, `jti`), `tokenHash` `@unique`, `userId` FK, `sessionId` (stable login-session id `sid` preserved across rotation), `expiresAt`, `revokedAt?`, `replacedByTokenId?`, `createdAt`.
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
- **`Quiz`** — owner-created assessment: `id`, `ownerId`, `title`, `description?`, `topic?`, `subtopics[]`, `difficulty?`, `status` (`QuizStatus`), `durationSeconds?`, `opensAt?`, `closesAt?`, `maxAttempts?`, `shuffleQuestions`, `shuffleOptions`, `resultDisplay`, `shareSlug` `@unique`, `listedPublicly`, `allowedEmailDomains[]`, `allowedEmails[]`, `revision`, `publishedRevision?`, `currentVersionNumber?`, `proctoringEnabled`, `maxViolations?`, `checkMultiScreen`, `checkVirtualMachine`, `requireNewTab`, `consoleLockdown`, `sectionMode` (`free` | `sequential`), `sectionOrder?` (`mcq_first` | `coding_first`), `timingMode` (`single` | `per_section`), `mcqDurationSeconds?`, `codingDurationSeconds?`, `deleted`, timestamps.
- **`Question`, `CodingQuestion`, `CodingTestCase` & `QuizVersion`** — `Question` (`quizId`, 0-based `position`, `type`, `prompt`, `options` Json, `points`), `CodingQuestion` (`quizId`, `position`, `title`, `statement`, `inputFormat`, `outputFormat`, `constraints?`, `timeLimitMs`, `memoryLimitMb`, `points`, `starterCode` Json, `referenceSolution?` Json), `CodingTestCase` (`codingQuestionId`, `position`, `input`, `expectedOutput`, `isSample`, `weight`), and immutable `QuizVersion` snapshots (`quizId`, `versionNumber`, `snapshot` Json, `publishedAt`; reference solutions excluded).
- **`Attempt`, `AttemptAnswer`, `CodingDraft`, `CodeJob` & `RunnerStatusCache`** — taker attempt state: `id`, `quizId`, `quizVersionId`, `userId`, `attemptNumber`, `status` (`AttemptStatus`), `startedAt`, `expiresAt?`, `submittedAt?`, `score?`, `maxScore?`, `questionOrder` Json, `optionOrders` Json, `firstSectionFinishedAt?`, `firstSectionType?`, proctor & enforcement fields. `CodingDraft` (`[attemptId, codingQuestionId, language]`) persists per-language buffers; `CodeJob` stores `run_custom`/`run_samples`/`submit`/`reference_check` state, `earnedWeight`, `totalWeight`, and `result` JSON; `RunnerStatusCache` caches `/ready` probes for 30 s.
- **`ProctorEvent` & `AttemptGrant`** — deduplicated (`[attemptId, clientEventId]`) proctoring events (`type`, `detail?`, `counted`, `clientOccurredAt?`, `createdAt`) and creator per-user `extraAttempts` grants (`[quizId, userId]`).
- **`IdempotencyKey` & `RateLimitBucket`** — persistent idempotency responses and Postgres-backed fixed-window rate-limit counters.
- **`AiConversation`, `AiMessage` & `AiUsageEvent`** — AI quiz-builder chat state snapshots (`state` JSON <= 64 KB, optimistic `version`, 30-day retention), turn-deduplicated messages (`[conversationId, turnId, role]`), and token usage ledger (`inputTokens`, `outputTokens`, `thinkingTokens`, `totalTokens`, `llmCalls`, `model`).
- **`Admin` & `ServiceStatus`** — standalone administrator accounts (first row seeded `onlyaboutcoc@gmail.com` with `mustResetPassword = true`, email/password + email OTP reset only) and DB-backed service availability switches (`dashboard`, `my_quizzes`, `browse_quizzes`, `my_attempts`, `quillix`).

Enums: `ConsentStatus { granted, denied }`, `ConsentScope { device, account }`, `OAuthProvider { email, google }`, `QuizStatus`, `QuestionType`, `Difficulty`, `ResultDisplay`, `AttemptStatus`, `ProctorEventType` (includes `multi_screen_detected`, `devtools_detected`), `ProctorMode`, `TerminationReason` (`proctor_violation_limit`, `terminated_from_other_device`), `DeviceClass` (`desktop`, `mobile_tablet`), `VmVerdict` (`clear`, `weak`, `unknown`), `SectionMode`, `SectionOrder`, `TimingMode`, `CodeLanguage` (`python`, `java`, `cpp`), `CodeJobKind`, `CodeJobStatus`, `AiMessageRole` (`user`, `assistant`), `AiConversationStatus` (`active`, `archived`).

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
| `POST` | `/api/auth/signup` | none (IP `20/h`) | `{email, password, confirmPassword, username, occupation}` | 202 `{ status: "verification_required", email }` |
| `POST` | `/api/auth/login` | none (IP `300/15m`, Email `8/15m`) | `{email, password}` | `{ user, accessToken }` (403 `EMAIL_NOT_VERIFIED` if unverified) |
| `POST` | `/api/auth/verify-code` | none (IP `300/15m`) | `{email, code}` | `{ user, accessToken }` |
| `POST` | `/api/auth/resend-code` | none (Email `5/h`) | `{email}` | `{ status: "code_sent" }` |
| `POST` | `/api/auth/forgot-password` | none (IP `60/h`, Email `3/h`) | `{email}` | `{ status: "code_sent" }` (always generic 200) |
| `POST` | `/api/auth/reset-password` | none (IP `100/h`, Email `10/h`) | `{email, code, newPassword, confirmPassword}` | `{ status: "password_reset" }` (no cookies/tokens) |
| `GET` | `/api/auth/google` | none (`oauth_state` CSRF cookie) | — | redirects to Google |
| `GET` | `/api/auth/google/callback` | none (CSRF check) | Google query | 302 `/dashboard` or `/auth?tab=login&error=<code>` |
| `GET` | `/api/auth/google/failure` | none | — | 302 `/auth?tab=login&error=google_failed` |
| `POST` | `/api/auth/refresh` | none (cookie, no rate limit) | — (reads refresh cookie) | `{ user, accessToken }` (15s rotation grace; never clears cookies) |
| `POST` | `/api/auth/logout` | **none** (cookie-only) | — | `{ ok: true }` (revokes cookie + clears cookies) |
| `GET` | `/api/auth/me` | **requireAuth** | — | `{ user }` |
| `GET` | `/api/internal/cleanup` | Bearer `CRON_SECRET` (before visitorMiddleware) | — | `{ deleted: { refreshTokens, idempotencyKeys, rateLimitBuckets, aiConversations } }` |
| `GET` | `/api/quizzes/public` | **requireAuth** | query filters | public published quiz directory |
| `GET` | `/api/quizzes/s/:slug` | **requireAuth** | — | taker quiz detail + eligibility + enforcement flags |
| `POST` / `GET` | `/api/quizzes` | **requireAuth** (`Idempotency-Key` on create) | quiz definition + questions | created quiz / owner quiz list |
| `GET` / `PATCH` / `DELETE` | `/api/quizzes/:id` | **requireAuth** (owner) | partial quiz settings + enforcement toggles | quiz / updated quiz / soft delete |
| `GET` | `/api/quizzes/:id/qr` | **requireAuth** (owner) | `?download=1\|true` (optional) | Branded `image/png` QR for `${FRONTEND_URL}/q/:shareSlug` with `public/doodle.png` center badge |
| `POST` / `PATCH` / `DELETE` / `PUT` | `/api/quizzes/:id/questions*` | **requireAuth** (owner) | questions / order | updated questions |
| `POST` | `/api/quizzes/:id/{publish,unpublish,archive,unarchive}` | **requireAuth** (owner) | — | lifecycle transition |
| `POST` | `/api/quizzes/:id/attempts` | **requireAuth** (10/min; `X-Exam-Tab` header) | `{ consentGiven, proctorMode?, deviceReport? }` | start or resume attempt + claimed tab |
| `GET` | `/api/quizzes/:id/attempts` | **requireAuth** (owner) | query filters | creator attempts list with enforcement flags |
| `GET` | `/api/quizzes/:id/attempts/:attemptId` | **requireAuth** (owner) | — | attempt detail, `vmVerdict`, `deviceReport`, `events` |
| `POST` | `/api/quizzes/:id/attempts/:attemptId/proctor-review` | **requireAuth** (owner) | `{ action: "dismiss_and_grant" \| "mark_reviewed" }` | dismiss + grant extra attempt or mark reviewed |
| `POST` | `/api/quizzes/:id/attempts/:attemptId/grant-attempt` | **requireAuth** (owner) | — | grant 1 extra attempt |
| `GET` | `/api/quizzes/:id/stats` | **requireAuth** (owner) | — | per-version quiz stats |
| `GET` | `/api/attempts` | **requireAuth** | — | taker's attempts list |
| `GET` | `/api/attempts/active` | **requireAuth** (`RATE_LIMIT_ACTIVE_EXAM`) | — | `{ attempt: { id, quizId, quizSlug, quizTitle } \| null }` for this `sid` |
| `GET` | `/api/attempts/:attemptId` | **requireAuth** (`X-Exam-Tab` when `requireNewTab`) | — | active attempt state or finalized redirect marker |
| `POST` | `/api/attempts/:attemptId/terminate` | **requireAuth** (`10/min/user`, **different** `sid` only) | — | auto-submits as `terminated_from_other_device` |
| `PUT` | `/api/attempts/:attemptId/answers/:questionId` | **requireAuth** (`120/min`, `X-Exam-Tab`) | `{ selectedOptionIds }` | saved answer (`409` on conflict/end) |
| `POST` | `/api/attempts/:attemptId/{submit,auto-submit}` | **requireAuth** (`X-Exam-Tab`) | optional `answers` on `auto-submit` | finalized scored result |
| `POST` | `/api/attempts/:attemptId/events` | **requireAuth** (`120/min`, `X-Exam-Tab`) | `{ type, clientEventId, detail?, clientOccurredAt? }` | `{ counted, violationCount, autoSubmitted }` |
| `GET` | `/api/attempts/:attemptId/result` | **requireAuth** | — | graded attempt result + section scores (`409` while `in_progress`) |
| `POST` / `PATCH` / `DELETE` / `PUT` | `/api/quizzes/:id/coding-questions*` | **requireAuth** (owner) | coding questions, test cases, starter/reference code, order | updated quiz detail + coding questions |
| `POST` | `/api/quizzes/:id/coding-questions/:cqId/reference-run` | **requireAuth** (owner) | — | `{ jobId }` (runs creator reference solution against tests) |
| `POST` | `/api/attempts/:attemptId/sections/finish` | **requireAuth** (`X-Exam-Tab`) | `{ section }` | updated `TakerAttempt` (unlocks second sequential section) |
| `PUT` | `/api/attempts/:attemptId/coding/:cqId/drafts/:lang` | **requireAuth** (`X-Exam-Tab`) | `{ code }` | `{ updatedAt }` (per-language draft autosave) |
| `POST` | `/api/attempts/:attemptId/coding/:cqId/{runs,sample-runs,submissions}` | **requireAuth** (`X-Exam-Tab`) | `{ language, code, stdin? }` | `202 { jobId }` (custom run, sample tests, or full judging) |
| `GET` | `/api/coding/runner-status` | **requireAuth** | — | `{ state: "ready" \| "starting", checkedAt, cached, serverNow }` |
| `GET` | `/api/coding/jobs/:jobId` | **requireAuth** | — | `JobView` (queued/running/completed/failed; hidden data stripped on `submit`) |
| `POST` | `/api/ai/chat` | **requireAuth** | `{ conversationId?, turnId, message? \| action? }` | `{ conversationId, turnId, reply, ui, usage }` |
| `GET` | `/api/ai/conversations` | **requireAuth** | query `page`, `pageSize` | paginated `{ id, title, lastMessageAt }` |
| `GET` | `/api/ai/conversations/:id` | **requireAuth** (owner) | — | `{ id, title, messages }` |
| `DELETE` | `/api/ai/conversations/:id` | **requireAuth** (owner) | — | `{ deleted: true }` |
| `GET` | `/api/ai/usage` | **requireAuth** | — | `{ quota, used, remaining, resetsAt, approxQuestionsLeft }` |
| `GET` | `/api/services/status` | none | — | `{ services, downMap }` (DB-backed service availability flags) |
| `POST` | `/api/admin/auth/login` | none (rate limited) | `{ email, password? }` | `{ status: "password_reset_required" }` (1st login sends email OTP) or `{ status: "authenticated", accessToken, admin }` |
| `POST` | `/api/admin/auth/request-reset` | none (rate limited) | `{ email }` | sends 6-digit email OTP |
| `POST` | `/api/admin/auth/reset-password` | none (rate limited) | `{ email, code, newPassword, confirmPassword }` | sets password & clears `mustResetPassword` |
| `GET` | `/api/admin/auth/me` | **requireAdminAuth** | — | `{ admin }` |
| `GET` / `POST` | `/api/admin/admins` | **requireAdminAuth** | `{ email }` on POST | list admins / add admin (`mustResetPassword = true`) |
| `GET` / `PATCH` | `/api/admin/services*` | **requireAdminAuth** | `{ isDown, reason? }` on PATCH `/:key` | list or toggle service availability (`dashboard`, `my_quizzes`, `browse_quizzes`, `my_attempts`, `quillix`) |

**Runner-internal endpoints (`runner/`, never called by browser):** `GET /health` (open), `GET /ready` (`X-Runner-Secret`), `POST /jobs` (`X-Runner-Secret`, returns `202 { runnerJobId }`), `GET /jobs/:runnerJobId` (`X-Runner-Secret`, `JOB_NOT_FOUND` 404 after TTL).

**Security & CORS headers:**
- Backend CORS (`src/app.ts`) allows `["Content-Type", "Authorization", "Idempotency-Key", "X-Exam-Tab"]` (`EXAM_TAB_HEADER`).
- Frontend `next.config.ts` sets `Cross-Origin-Opener-Policy: same-origin`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, and `Content-Security-Policy: frame-ancestors 'none'` on `/exam/:path*` and `/attempts/:path*`.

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
| `COOKIE_DOMAIN` | no | — | leave unset behind the frontend `/api` rewrite; cookies are host-only |
| `COOKIE_SECURE` | no | `false` | forced true in prod / `SameSite=None` |
| `COOKIE_SAME_SITE` | no | `lax` | `lax`\|`strict`\|`none` |
| `VISITOR_COOKIE_MAX_AGE` | no | `15552000` | seconds (180 days) |
| `CORS_ORIGIN` | no | `*` | exact origin in prod |
| `FRONTEND_URL` | no | first non-wildcard `CORS_ORIGIN` | public frontend origin; used for OAuth redirect and QR share links (`${FRONTEND_URL}/q/:shareSlug`) |
| `JWT_ACCESS_SECRET` | **yes** | — | signs short-lived access tokens (`>= 32` chars, distinct from refresh secret) |
| `JWT_REFRESH_SECRET` | **yes** | — | signs long-lived refresh tokens + OTP HMAC key (`>= 32` chars, distinct) |
| `JWT_ACCESS_EXPIRES_IN` | no | `15m` | access token lifetime |
| `JWT_REFRESH_EXPIRES_IN` | no | `7d` | refresh token lifetime |
| `REFRESH_COOKIE_MAX_AGE` | no | `604800` | refresh cookie lifetime in seconds (7 days) |
| `GOOGLE_CLIENT_ID` | **yes** | — | Google OAuth client ID |
| `GOOGLE_CLIENT_SECRET` | **yes** | — | Google OAuth client secret |
| `GOOGLE_CALLBACK_URL` | no | `${FRONTEND_URL}/api/auth/google/callback` | OAuth redirect URI; register this frontend-host URL with Google |
| `SMTP_HOST` | prod **yes** | — | SMTP host (required when `NODE_ENV=production`; mock send forbidden in prod) |
| `SMTP_PORT` | no | `587` | SMTP port (`465` for implicit TLS) |
| `SMTP_USER` | prod **yes** | — | SMTP username (required in prod) |
| `SMTP_PASS` | prod **yes** | — | SMTP password (required in prod) |
| `EMAIL_FROM` | prod **yes** | `noreply@proctora.com` | email From header (required in prod) |
| `CRON_SECRET` | prod **yes** | — | Bearer secret required by `GET /api/internal/cleanup` daily Vercel cron |
| `NEXT_PUBLIC_API_URL` | frontend | `""` | frontend public API base URL (empty uses Next.js `/api` rewrite) |
| `BACKEND_API_URL` | frontend | `NEXT_PUBLIC_API_URL` / dev/prod URL | `frontend/next.config.ts` `/api/:path*` rewrite origin |
| `RUNNER_URL` | prod **yes** | `""` | Base URL of the Render `runner/` service (server-side only; never exposed to browser) |
| `RUNNER_SECRET` | prod **yes** | `""` | Shared secret sent in `X-Runner-Secret` to `runner/` |
| `AI_SERVICE_URL` | prod **yes** | `""` | Base URL of the FastAPI `ai-service/` deployment |
| `AI_SERVICE_SECRET` | prod **yes** | `""` | Shared secret (`>= 32` chars) sent in `X-AI-Service-Secret` |
| `AI_SERVICE_TIMEOUT_MS` | no | `30000` | Python AI service request timeout (ms) |
| `AI_USER_TOKEN_QUOTA` | no | `50000` | Per-user daily UTC token budget |
| `AI_QUOTA_WINDOW` | no | `utc_day` | Quota window mode |
| `AI_MESSAGES_PER_HOUR` | no | `60` | Per-user hourly `/api/ai/chat` rate limit |
| `AI_MAX_MESSAGE_CHARS` | no | `4000` | Max user chat message characters |
| `AI_TURN_TOKEN_CAP` | no | `6000` | Max tokens per turn |
| `AI_PROJECT_DAILY_REQUEST_CAP` | no | `900` | Shared daily Gemini LLM call cap |
| `AI_PROJECT_MINUTE_REQUEST_CAP` | no | `15` | Shared per-minute Gemini LLM call cap |
| `AI_TOKENS_PER_QUESTION_ESTIMATE` | no | `500` | Token estimate per question for UI remaining indicator |
| `AI_MAX_STATE_BYTES` | no | `65536` | Max persisted `AiConversation.state` JSON size |

**`runner/` service env (`runner/src/config/env.ts`):** `PORT` (`8080`), `RUNNER_SECRET` (required, ≥ 32 chars), `RUNNER_MAX_CONCURRENT` (`1`), `RUNNER_MAX_QUEUE` (`50`), `RUNNER_JOB_TTL_SECONDS` (`300`), `RUNNER_UID_POOL` (`65534`), `RUNNER_WORK_ROOT` (`/tmp/proctora-jobs`), `RUNNER_READY_CACHE_MS` (`30000`), `LOG_LEVEL` (`info`).

## 8. Commands

```bash
# backend/
pnpm dev                 # tsx watch (dev server)
pnpm build               # prisma generate && tsc -p tsconfig.build.json
pnpm start               # run dist/
pnpm typecheck           # tsc --noEmit (strict gate)
pnpm test                # jest (ESM)
pnpm db:generate         # prisma generate
pnpm db:migrate          # prisma migrate dev (needs real DATABASE_URL)
pnpm db:migrate:deploy   # prisma migrate deploy (CI/prod)
pnpm db:studio           # prisma studio

# runner/ (stateless Render Docker service)
pnpm dev                 # tsx watch src/server.ts
pnpm typecheck           # tsc --noEmit
pnpm build               # tsc -p tsconfig.build.json
pnpm start               # node dist/server.js
```

**Runner Render / Docker deployment steps (`render.yaml`):**
1. Build and smoke-test container locally when Docker daemon is running: `docker build -t proctora-runner ./runner` and verify `/health` and `/ready` (`X-Runner-Secret`).
2. Deploy `render.yaml` Blueprint to Render (`runtime: docker`, `plan: free`, `rootDir: runner`, `dockerfilePath: ./Dockerfile`, `dockerContext: .`, `healthCheckPath: /health`).
3. Set `RUNNER_SECRET` in Render dashboard (shared with main backend `RUNNER_SECRET`) and set backend `RUNNER_URL` to the deployed Render origin; verify `/api/coding/runner-status` transitions to `"ready"` and run CQ3 §7.4 isolation checks in the live container.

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

### 2026-12-27 — Standalone Admin Portal (`admin-frontend/`), Service Down Enforcement & First-Login OTP Flow

**Type:** feature
**What & why:** Added DB-backed service availability switches (`ServiceStatus` for `dashboard`, `my_quizzes`, `browse_quizzes`, `my_attempts`, `quillix`), standalone `Admin` accounts seeded with `onlyaboutcoc@gmail.com` (first-login email OTP password setup, email/password-only auth with zero Google OAuth, admin-only adding of new admins), `requireServiceUp` (`503 SERVICE_DOWN`) backend enforcement across routes, Stitch maintenance gates (`ServiceDownView` + `ServiceGate`) across `frontend/`, and a completely separate `admin-frontend/` Next.js app on port `3001`.
**AI decisions / fixes:**
- Kept administrator authentication completely isolated (`Admin` Prisma table + `proctora-admin` / `proctora-admin-web` JWT claims checked against `Admin`, rejecting regular user tokens and vice versa).
- Seeded `'onlyaboutcoc@gmail.com'` (`mustResetPassword = true`) and all 5 `ServiceStatus` rows directly in migration `20261227053019_admin_and_service_status` plus idempotent repository upserts.
- Wired `requireServiceUp(...)` onto creator quiz routes (`my_quizzes`), public quiz discovery (`browse_quizzes`), attempt routes (`my_attempts`), and AI routes (`quillix`), and wrapped all 5 corresponding Next.js route groups with `ServiceGate` + animated SVG mascot `ServiceDownView`.
**Files:** `backend/prisma/{schema.prisma,migrations/20261227053019_admin_and_service_status/*}`, `backend/src/types/http.d.ts`, `backend/src/routes/index.ts`, `backend/src/modules/{admin,services}/**`, `backend/src/modules/{ai/ai,attempts/attempt,quiz/quiz}.routes.ts`, `backend/tests/postman/postman_collection.json`, `frontend/lib/serviceStatus.ts`, `frontend/components/ui/{ServiceDownView,ServiceGate}.tsx`, `frontend/app/{dashboard,dashboard/quizzes/**,dashboard/attempts,dashboard/ai,quizzes}/page.tsx`, `admin-frontend/**`, `backend/CLAUDE.md`.
**Follow-ups:** Run `cd admin-frontend; pnpm dev` (port `3001`) alongside `backend/` (`:5000`), sign in with `onlyaboutcoc@gmail.com` (leave password blank on 1st login to receive OTP), set password, and test service switches.

### 2026-12-26 — AQ2, AQ3, AQ13: Frontend variable options (2–12), bulk import & Quillix AI Chat UI (`AI_QUIZ_AGENT_SPEC.md`)

**Type:** feature
**What & why:** Completed frontend modules `AQ2` (builder 2–12 options + taking workspace `A–L` letters), `AQ3` (CSV/XLSX bulk import `option_a`–`option_l`, gapless blank validation, `A–L` letters, updated templates & `FormatGuide`), and `AQ13` (`Quillix` chat workspace at `/dashboard/ai`, editorial UI block renderers, time-aware greeting, and hamburger sidebar integration).
**AI decisions / fixes:**
- Matched `frontend/public/ai_chatbot_ui/` Stitch editorial layouts using existing `#fcf8ff` / `#f6f1ff` / `#ffd51e` / `#6a35d9` / `#1c1a24` tokens, Newsreader + Plus Jakarta Sans typography, disabled `Remove` at 2 options and `Add` at 12 options, and reused `AiConversation` sync events.
- Added `Quillix` (`AI Chatbot`) menu item + `+ New Chat` + `Recent Conversations` directly inside the collapsible hamburger sidebar in `Navbar.tsx` below Workspace links, plus time-of-day greeting (`Good Morning/Afternoon/Evening, <Name>` or `Night shift? <Name>` after 9 PM) on fresh/empty chats.
- Verified `pnpm exec tsc --noEmit` (`0` errors) and targeted ESLint (`0` errors on all new/edited chat, builder, validation, layout, and bulk-import files; 1 pre-existing `set-state-in-effect` error on line 149 in `QuizTakingWorkspace.tsx`).
**Files:** `frontend/lib/{aiApi,quizValidation}.ts`, `frontend/lib/import/{constants,questionImport,templates}.ts`, `frontend/components/{Navbar,Footer}.tsx`, `frontend/components/ai/AiUiBlocks.tsx`, `frontend/components/quiz/{QuizBuilder,QuizTakingWorkspace,import/FormatGuide}.tsx`, `frontend/app/dashboard/ai/page.tsx`, `workflows/ai/AI_QUIZ_AGENT_SPEC.md`, `backend/CLAUDE.md`.
**Follow-ups:** Add `GOOGLE_API_KEY` to `ai-service/.env` and execute `AQ14` live Gemini calibration scenarios (`S1–S5`).

### 2026-12-26 — AQ12: Backend `ai` module, quota/rate limits, cleanup & Postman (`AI_QUIZ_AGENT_SPEC.md`)

**Type:** feature
**What & why:** Implemented Node `backend/src/modules/ai/` (`POST /api/ai/chat`, `GET /api/ai/conversations`, `GET /api/ai/conversations/:id`, `DELETE /api/ai/conversations/:id`, `GET /api/ai/usage`), Zod env validation (`AI_*`), strict Python turn response schema, 30-day AI conversation cleanup in `/api/internal/cleanup`, and Postman endpoints.
**AI decisions / fixes:**
- Enforced caller `Authorization` header forwarding without persistence/logging, `turnId` idempotent replay before rate/quota consumption, atomic `RateLimitBucket` turn lock (`409 TURN_IN_PROGRESS`), state invariance on every error path with usage ledger persistence, UTC daily user token quota, and shared project `ai:project:rpm`/`ai:project:rpd` caps (`503 AI_BUSY`).
**Files:** `backend/src/config/env.ts`, `backend/src/routes/index.ts`, `backend/src/modules/internal/{internal.repository,internal.service}.ts`, `backend/src/modules/ai/**`, `backend/.env.example`, `backend/.env`, `backend/tests/postman/postman_collection.json`, `workflows/ai/AI_QUIZ_AGENT_SPEC.md`, `backend/CLAUDE.md`.
**Follow-ups:** User to paste Google AI Studio key into `ai-service/.env` (`GOOGLE_API_KEY`) and begin UI modules (`AQ2`, `AQ3`, `AQ13`) next.

### 2026-12-26 — AQ11: Python results analytics & grounded summary flow (`AI_QUIZ_AGENT_SPEC.md`)

**Type:** feature
**What & why:** Implemented `ai-service/app/graph/nodes/results_flow.py`: anonymous stats computation, canned numbers-only table, PII-free single-call LLM summary with number-grounding post-check fallback, and direct API lookup for per-student queries without calling the LLM.
**AI decisions / fixes:**
- Built exact + rounded numeric allowlist from stats/per-question facts so any hallucinated figure in Gemini's interpretation triggers automatic fallback to the canned table.
- Excluded all student names, emails, and question/quiz IDs from LLM payloads.
- Verified with `uv run ruff check .` (`0`), `uv run mypy app` (`0` across 34 files), and `scripts/verify_aq11.py` (`AQ11_CHECKS_OK`).
**Files:** `ai-service/app/graph/nodes/results_flow.py`, `ai-service/scripts/verify_aq11.py`, `workflows/ai/AI_QUIZ_AGENT_SPEC.md`, `backend/CLAUDE.md`.
**Follow-ups:** Implement Node `ai` module + cleanup cron + Postman + env config (`AQ12`).

### 2026-12-26 — AQ10: Python manage flow & diff-based editing (`AI_QUIZ_AGENT_SPEC.md`)

**Type:** feature
**What & why:** Implemented `manage_flow.py` and diff-based mutation/lifecycle confirmation handlers in `action.py` (`list_quizzes`, `show_quiz`, `edit_quiz`, `publish`, `unpublish`, `archive`, `delete`).
**AI decisions / fixes:**
- Implemented title resolution (`exact` -> `contains` -> `pick_quiz` disambiguation via `phase="pick:<intent>"` -> `QUIZ_NOT_FOUND`), `per_section`/coding preservation guards, one-retry `409` revision re-read + re-diff, fresh re-read `PARTIAL` reporting, and confirmation-gated idempotent `publish`.
- Verified with `uv run ruff check .` (`0`), `uv run mypy app` (`0` across 34 files), and `scripts/verify_aq10.py` (`AQ10_CHECKS_OK`).
**Files:** `ai-service/app/graph/nodes/{manage_flow,action}.py`, `ai-service/scripts/verify_aq10.py`, `workflows/ai/AI_QUIZ_AGENT_SPEC.md`, `backend/CLAUDE.md`.
**Follow-ups:** Implement `results_flow.py` (AQ11) and Node `ai` module (AQ12).

### 2026-12-26 — AQ9: Python create flow (`create_flow.py` & draft save confirmation) (`AI_QUIZ_AGENT_SPEC.md`)

**Type:** feature
**What & why:** Implemented full create-quiz workflow (`ai-service/app/graph/nodes/create_flow.py`, `save_draft` execution in `action.py`): strict explicit timing, extras offering, multi-form question ingestion with batched clarification questions, batched `complete_options` with validation + single retry, seeded random AI option placement, draft editing/regeneration, preview, and confirmed idempotent `POST /api/quizzes`.
**AI decisions / fixes:**
- Routed bare yes/no replies to `ASK_MULTI` (`pending_questions`) directly without burning an LLM call.
- Matched pending clarification entries by prompt or single-item context so multi-question batches with mixed missing fields resolve cleanly in one turn.
- Verified with `uv run ruff check .` (`0`), `uv run mypy app` (`0` across 34 files), and `scripts/verify_aq9.py` (`AQ9_CHECKS_OK`).
**Files:** `ai-service/app/graph/{routing,build}.py`, `ai-service/app/graph/nodes/{create_flow,action}.py`, `ai-service/scripts/verify_aq9.py`, `workflows/ai/AI_QUIZ_AGENT_SPEC.md`, `backend/CLAUDE.md`.
**Follow-ups:** Complete manage flow (AQ10), results flow (AQ11), and Node `ai` module (AQ12).

### 2026-12-26 — AQ8: Python LangGraph core, routing, actions & `/v1/turn` wiring (`AI_QUIZ_AGENT_SPEC.md`)

**Type:** feature
**What & why:** Implemented the stateless `LangGraph` workflow core (`app/templates/replies.py`, `app/graph/{routing,build}.py`, `app/graph/nodes/{guard,understand,action,respond,persist}.py`) and wired `POST /v1/turn` in `app/main.py`.
**AI decisions / fixes:**
- Routed all paths with pure conditional-edge functions (`route_after_guard`, `route_intent`, `route_after_action`), ensuring zero LLM calls on buttons, bare yes/no confirmations, and canned greeting/help/off-topic responses.
- Enforced pending confirmation clearing on free text, state sanitization (`<= AI_MAX_STATE_BYTES` = 65536, capped `recent`), and zero bearer token persistence.
- Verified with `uv run ruff check .` (`0`), `uv run mypy app` (`0` across 34 files), and `scripts/verify_aq8.py` (`AQ8_CHECKS_OK`).
**Files:** `ai-service/app/{main,templates/replies}.py`, `ai-service/app/graph/**`, `ai-service/scripts/verify_aq8.py`, `workflows/ai/AI_QUIZ_AGENT_SPEC.md`, `backend/CLAUDE.md`.
**Follow-ups:** Implement `create_flow` (AQ9), `manage_flow` (AQ10), `results_flow` (AQ11), and Node `ai` module (AQ12).

### 2026-12-26 — AQ7: Python Gemini LLM client, prompts, budgets & usage accounting (`AI_QUIZ_AGENT_SPEC.md`)

**Type:** feature
**What & why:** Implemented `ai-service/app/llm/` (`usage.py`, `budgets.py`, `prompts.py`, `client.py`) using LangChain `init_chat_model(..., model_provider="google_genai", thinking_level=...)` and `with_structured_output(..., method="json_schema", include_raw=True)` with zero sampling params and strict per-turn call/token enforcement.
**AI decisions / fixes:**
- Inspected installed `langchain-google-genai==4.6.1` source in `.venv` to confirm `thinking_level` alias forwarding to `ThinkingConfig`, `UsageMetadata.output_token_details["reasoning"]` thinking-token accounting, and `GOOGLE_API_KEY`/`GEMINI_API_KEY` env loading.
- Replaced `TurnPlan.question_totals` free-form dict with typed `QuestionTotalInput` for strict Gemini JSON schema compatibility.
- Verified with `ruff`, `mypy` (`23` files, `0` issues), and `scripts/verify_aq7.py` (`AQ7_CHECKS_OK understand_est=326 complete_est=112 summarize_est=63`).
**Files:** `ai-service/app/llm/{usage,budgets,prompts,client}.py`, `ai-service/app/schemas/plan.py`, `ai-service/scripts/verify_aq7.py`, `workflows/ai/AI_QUIZ_AGENT_SPEC.md`, `backend/CLAUDE.md`.
**Follow-ups:** User to set `GOOGLE_API_KEY` in `ai-service/.env` before live Gemini smoke calls in AQ14; proceed to AQ8–AQ11 (`graph`) and AQ12 (Node `ai` module).

### 2026-12-26 — AQ6: Python quiz rules mirror & typed backend API client (`AI_QUIZ_AGENT_SPEC.md`)

**Type:** feature
**What & why:** Implemented `ai-service/app/rules/quiz_rules.py` (constants, validators, payload builders, quiz-to-draft loader, and diff calculator matching backend rules) and `ai-service/app/api_client/` (`BackendApiClient` with 14 typed endpoint methods, single retry on transport/`5xx`/`429`, deterministic `uuid5` idempotency keys, and exact `401`/`404`/`409`/`422` error mapping).
**AI decisions / fixes:**
- Preserved coding-quiz integrity in `compute_quiz_diff` by excluding `per_section`/coding fields from patches and never storing bearer tokens on client instances.
- Verified with `uv run ruff check .` (`0`), `uv run mypy app` (`0` across 19 files), and `scripts/verify_aq6.py` (`AQ6_CHECKS_OK`).
**Files:** `ai-service/app/rules/quiz_rules.py`, `ai-service/app/api_client/{errors,endpoints,client}.py`, `ai-service/scripts/verify_aq6.py`, `workflows/ai/AI_QUIZ_AGENT_SPEC.md`, `backend/CLAUDE.md`.
**Follow-ups:** Complete AQ7–AQ11 (`llm` & `graph`) and AQ12 (`backend/src/modules/ai/`).

### 2026-12-26 — AQ0, AQ1, AQ4, AQ5: AI Quiz Agent Foundation (`AI_QUIZ_AGENT_SPEC.md`)

**Type:** feature
**What & why:** Completed discovery/docs alignment (`AQ0`), expanded backend MCQ options from `2..10` to `2..12` (`AQ1`), added additive AI conversation/message/usage Prisma tables (`AQ4`), and scaffolded the stateless `ai-service/` FastAPI + Python 3.13 Vercel service with secret/bearer auth, `.env` template, and Pydantic request/state/UI/plan schemas (`AQ5`).
**AI decisions / fixes:**
- Updated `quiz.constants.ts`, `quiz.schema.ts`, `quiz.lifecycle.service.ts`, and Postman (`Add Variable Option Questions (2-12 options)`) for `OPTIONS_MIN = 2`, `OPTIONS_MAX = 12`, `MULTI_MIN_OPTIONS = 3`, `1 <= correct <= options - 1`.
- Added `AiConversation`, `AiMessage`, `AiUsageEvent` models and `AiMessageRole`/`AiConversationStatus` enums (`20261226172346_ai_quiz_agent_tables`).
- Created `ai-service/` (`pyproject.toml`, `uv.lock`, `.python-version` = `3.13`, `vercel.json`, `.env`, `.env.example`, `app/{config,security,main}.py`, `app/schemas/{api,state,plan,ui}.py`, `scripts/verify_aq5.py`).
**Files:** `workflows/ai/{AI_QUIZ_AGENT_SPEC,quiz_service,BULK_IMPORT_SPEC}.md`, `backend/prisma/{schema.prisma,migrations/20261226172346_ai_quiz_agent_tables/*}`, `backend/src/modules/quiz/{quiz.constants,quiz.schema,quiz.lifecycle.service}.ts`, `backend/tests/postman/postman_collection.json`, `ai-service/**`, `backend/CLAUDE.md`.
**Follow-ups:** Complete Python rules/API client (`AQ6`), LLM (`AQ7`), LangGraph flows (`AQ8–AQ11`), Node `/api/ai/*` module (`AQ12`), then pause before frontend UI (`AQ2`, `AQ3`, `AQ13`).

### 2026-12-15 — Branded Quiz QR Code Generator (`GET /api/quizzes/:id/qr`) & Frontend Share/Download UI

**Type:** feature
**What & why:** Added on-demand branded PNG QR generation (`backend/src/modules/quiz/quiz.qr.ts`, `GET /api/quizzes/:id/qr`) embedding `backend/public/doodle.png` for every quiz's share link (`${env.FRONTEND_URL}/q/${shareSlug}`), plus `Share QR` modal and direct `Download QR` controls on every quiz in the creator dashboard (`frontend/app/dashboard/quizzes/page.tsx`).
**AI decisions / fixes:**
- Generated QR codes dynamically on demand using `qrcode` (Error Correction Level `H`, Royal Purple `#5003C0` modules on `#FFFFFF`, Ink `#1C1A24` + Yellow `#FFD51E` Proctora border frame) composited via `sharp` over a cached `152x152` rounded white badge containing `backend/public/doodle.png` (`124x124`), avoiding stale disk URLs across local/Render/Vercel deploys.
- Added `GET /api/quizzes/:id/qr` (`requireAuth`, owner-only via `QuizRepository.findQrMetaForOwner`) supporting `?download=1|true` (`Content-Disposition: attachment` vs `inline`) and returning `X-Quiz-Share-Url`.
- Extracted shared `executeAuthorizedFetch` in `frontend/lib/api.ts` and exported `apiFetchBlob`, wired `quizCreatorApi.getQrBlob` in `frontend/lib/quizApi.ts`, and added `QuizQrModal` (`frontend/components/ui/QuizQrModal.tsx`) + per-card `Share QR` / `Download QR` actions on `frontend/app/dashboard/quizzes/page.tsx`.
- Added `Get Quiz QR Code (PNG)` and `Download Quiz QR Code (PNG)` requests to `backend/tests/postman/postman_collection.json`.
**Files:** `backend/package.json`, `backend/pnpm-lock.yaml`, `backend/src/modules/quiz/{quiz.qr,quiz.repository,quiz.service,quiz.controller,quiz.routes}.ts`, `backend/tests/postman/postman_collection.json`, `backend/CLAUDE.md`, `frontend/lib/{api,quizApi}.ts`, `frontend/components/ui/QuizQrModal.tsx`, `frontend/app/dashboard/quizzes/page.tsx`.
**Follow-ups:** Ensure `FRONTEND_URL` in production backend env matches the public frontend origin so generated QR codes link to the live domain instead of `http://localhost:3000`.

### 2026-12-13 — Fix local Windows Python runner probe & unbounded QuizBuilder runner polling

**Type:** fix
**What & why:** Resolved local code-runner readiness failing (`503 missing: ["python"]`) on Windows hosts where Microsoft Store's `WindowsApps\python3.exe` alias shadows the real Python installation, and eliminated the unbounded polling loop in `QuizBuilder` Step 2.
**AI decisions / fixes:**
- Added shared `resolvePythonBin()` helper in `runner/src/core/utils/pythonBin.ts` (skips `Microsoft\WindowsApps` stubs, searches real `PATH` entries and standard Windows Python paths or optional `PYTHON_BIN`, verifies `Python 3.` via `--version`, and leaves Linux/Docker `"python3"` untouched). Wired into `HealthService.probePython` and `pythonExecutor`.
- Replaced the untimed `useEffect` poll loop in `frontend/components/quiz/QuizBuilder.tsx` with `useRunnerStatus` (capped at `RUNNER_WAIT_MAX_MS = 120_000 ms` with `"Retry"` support in `CodingQuestionEditorCard.tsx`).
- Fixed invalid placeholder/empty numeric entries in `runner/.env.example`.
- Verified `http://localhost:5100/ready` returns `200` (`Python 3.14.7`, `javac 26.0.2.1`, `g++ 16.2.0`), executed Python/Java/C++ custom jobs (`202` + `accepted`), `runner` `pnpm typecheck && pnpm build` (`0`), and `frontend` `tsc --noEmit` + targeted ESLint (`0`).
**Files:** `runner/src/core/utils/pythonBin.ts`, `runner/src/modules/health/health.service.ts`, `runner/src/modules/jobs/executors/python.ts`, `runner/.env.example`, `frontend/components/quiz/QuizBuilder.tsx`, `frontend/components/quiz/CodingQuestionEditorCard.tsx`, `backend/CLAUDE.md`.
**Follow-ups:**

### 2026-12-13 — CQ12–CQ15: Frontend runner wait gate, coding workspace, results, analytics & docs sync (`CODING_QUESTIONS_SPEC.md`)

**Type:** feature
**What & why:** Completed frontend modules `CQ12–CQ14` and documentation/final audit (`CQ15`): added pre-start runner readiness gate & keep-warm (`CQ12`), section tabs / sequential locks / per-section timers / split-pane Monaco coding workspace with Run/Samples/Submit (`CQ13`), student section/coding breakdown & creator analytics/submission inspector (`CQ14`), and synced `backend/CLAUDE.md` + `CODING_QUESTIONS_SPEC.md` (`CQ15`).
**AI decisions / fixes:**
- **CQ12:** Added `useRunnerStatus` hook (`RUNNER_POLL_MS ± RUNNER_POLL_JITTER_MS`, `RUNNER_WAIT_MAX_MS`, `RUNNER_KEEPWARM_MS`) and `RunnerGate` component. Wired `"Code runner"` row into `SetupChecks` for new-tab proctored exams, `RunnerGate` before Start in `RulesScreen` / unproctored `q/[slug]` quiz cards (never waiting after `requestAppFullscreen()`), compact runner status badge + keep-warm in `AttemptTakingClient` while coding attempt is open, and zero polling when `requiresRunner` is false.
- **CQ13:** Built `CodingWorkspace` (`components/coding/CodingWorkspace.tsx`) with desktop split pane and narrow-screen stacked tabs (`Problem` / `Code` / `Output`), per-language draft buffers with `1000 ms` + blur + switch autosave, Dark/Bright Monokai toggle, Run / Run samples / Submit job polling (`JOB_POLL_MS = 1500 ms`), queue position, verdict badges (`lib/coding/verdicts.ts`), compile/sample output, best-of point tally, and Retry banner for `RUNNER_UNAVAILABLE`/`RUNNER_BUSY` (timer continues unaffected). Updated `AttemptTakingClient` & `QuizTakingWorkspace` with MCQ/Coding tabs, sequential locking, Finish-section confirmation (listing unanswered MCQs and unsubmitted coding questions), and dual countdown/refresh when first section expires in `per_section` mode.
- **CQ14:** Updated `app/attempts/[attemptId]/result/page.tsx` (`sections` summary cards + conditional `Coding Breakdown` on `score_and_answers` only) and `app/dashboard/quizzes/[id]/results/page.tsx` (section scores in attempts table & detail modal, `codingPerQuestion` table, and per-submission code + verdict inspection).
- **CQ15:** Updated `backend/CLAUDE.md` directory map, data model, API table, env vars, and Render deployment commands; verified static security invariants (zero browser→runner secrets/calls, zero `fetch` outside `lib/api.ts`, zero WebSockets, zero Prisma in `runner/`). Note: live Docker build & Render deploy checks in `CQ2`/`CQ3` remain pending user Docker daemon / Render deployment.
**Files:** `frontend/lib/coding/{useRunnerStatus,verdicts}.ts`, `frontend/components/coding/{RunnerGate,CodingWorkspace}.tsx`, `frontend/components/enforcement/SetupChecks.tsx`, `frontend/components/proctor/RulesScreen.tsx`, `frontend/app/q/[slug]/page.tsx`, `frontend/app/exam/[slug]/page.tsx`, `frontend/components/quiz/{AttemptTakingClient,QuizTakingWorkspace}.tsx`, `frontend/app/attempts/[attemptId]/result/page.tsx`, `frontend/app/dashboard/quizzes/[id]/results/page.tsx`, `CODING_QUESTIONS_SPEC.md`, `backend/CLAUDE.md`.
**Follow-ups:** User to run Docker daemon + Render Blueprint deploy (`render.yaml`) to close remaining `CQ2`/`CQ3` container checks and execute §13 manual test plan.

### 2026-12-13 — CQ2: Runner scaffold, health/ready, Dockerfile & Render config (`CODING_QUESTIONS_SPEC.md`)

**Type:** feature
**What & why:** Created the stateless `runner/` TypeScript Express service (`GET /health`, `GET /ready` toolchain probe, constant-time `X-Runner-Secret` middleware, redacted pino logging, no CORS), `runner/Dockerfile`, `runner/.env.example`, and repo-root `render.yaml` Blueprint per `CODING_QUESTIONS_SPEC.md` §7.1–7.2 (`CQ2`), and added runner health/ready checks to Postman.
**AI decisions / fixes:**
- Verified Render Blueprint keys (`runtime: docker`, `plan: free`, `rootDir: runner`, `dockerfilePath: ./Dockerfile`, `dockerContext: .`, `healthCheckPath: /health`, `RUNNER_SECRET` with `sync: false`) against Render docs.
- Added `runner/pnpm-workspace.yaml` and `runner/.npmrc` matching `backend/` so pnpm 11 approves `esbuild` build scripts cleanly; generated `runner/pnpm-lock.yaml`.
- Verified `runner/` `pnpm typecheck` (`0`), `pnpm build` (`0`), `constantTimeEqual`, Postman JSON parse (`8` top-level folders), and built `node dist/server.js` HTTP smoke (`GET /health` `200` with no CORS header, `GET /missing` `404 NOT_FOUND`, `GET /ready` `503 NOT_READY` on host without Linux toolchains, no secret logged).
**Files:** `runner/{package.json,pnpm-lock.yaml,pnpm-workspace.yaml,.npmrc,.env.example,.gitignore,.dockerignore,tsconfig.json,tsconfig.build.json,Dockerfile}`, `runner/src/**`, `render.yaml`, `backend/tests/postman/postman_collection.json`, `CODING_QUESTIONS_SPEC.md`, `backend/CLAUDE.md`.
**Follow-ups:** Start Docker Desktop to verify container build & Python/Java/g++ `/ready` versions (§11), deploy Blueprint to Render to record `/health` + cold-start timing, then close CQ2 and start `CQ3`.

### 2026-12-13 — CQ8: Backend results, creator analytics & coding stats (`CODING_QUESTIONS_SPEC.md`)

**Type:** feature
**What & why:** Extended `AttemptResult`, creator attempt list/detail, and quiz stats with per-section scores, `codingQuestions` breakdowns (`score_and_answers` best submission vs `score_only` hidden), creator submission history, and `codingPerQuestion` statistics (`CQ8`).
**AI decisions / fixes:**
- Updated `AttemptRepository.findCodingSubmitJobsForAttempt` and `AttemptService.buildResult` / `buildResultWithJobs` (`attempt.controller.ts`) to compute `sections` (`mcq`/`coding`), omit per-question coding breakdown on `score_only`, and return each question's `bestSubmission` (`language`, `code`, `tests: [{ index, verdict }]`) on `score_and_answers`.
- Updated `QuizAnalyticsRepository` and `QuizAnalyticsService` (`listQuizAttempts`, `getQuizAttemptDetail`, `getQuizStats`) to include `sections` scores, full creator `codingQuestions` submission history with code/verdicts/earned/time, and `codingPerQuestion` stats (`codingQuestionId`, `title`, `attempted`, `averageEarned`, `total`).
- Verified `pnpm typecheck` (`0` errors) and `ALL_CQ8_VERIFICATION_OK` against Postgres.
**Files:** `backend/src/modules/attempts/{attempt.repository,attempt.service,attempt.controller}.ts`, `backend/src/modules/quiz/{quiz.analytics.repository,quiz.analytics.service}.ts`, `CODING_QUESTIONS_SPEC.md`, `backend/CLAUDE.md`.
**Follow-ups:** Begin frontend workstream with `CQ9` (Monaco editor, Monokai dark/bright themes, CodeMirror 6 touch fallback, and clipboard/shortcut guards).

---

### 2026-12-13 — CQ11: Frontend coding bulk import (workbook + 2-CSV modes & templates) (`CODING_QUESTIONS_SPEC.md`)

**Type:** feature
**What & why:** Extended the browser-side bulk-import library, templates, and quiz builder with coding question import (`CodingQuestions` + `CodingTestCases` workbook & Two-CSV modes), preserving line breaks in coding text/starter/test columns without altering existing MCQ/list imports (`CQ11`).
**AI decisions / fixes:**
- Added `IMPORT_MAX_CODING_QUESTIONS = 100`, `IMPORT_MAX_TESTCASE_ROWS = 2000`, `CodingQuestions` / `CodingTestCases` sheet & column constants, and `CodingImportData` in `frontend/lib/import/{constants,types}.ts`.
- Added newline-preserving cell helpers in `frontend/lib/import/normalize.ts` gated behind `{ preserveNewlines: true }` on `parseCsvBuffer` and `readWorkbookBuffer` so existing MCQ/email/domain whitespace normalization remains unchanged (A6).
- Implemented `parseCodingImport` (`frontend/lib/import/codingImport.ts`) and `importCodingWorkbookFile` / `importCodingCsvFiles` (`frontend/lib/import/index.ts`) validating unique/known `ref`, missing tests, `sample`/`hidden` visibility, positive integer weights, and byte/length limits, rejecting the entire upload cleanly on any error.
- Extended `frontend/lib/import/templates.ts`, `frontend/components/quiz/import/FormatGuide.tsx`, built `CodingImportDialog.tsx`, wired **Import coding questions** into `QuizBuilder.tsx`, and updated `preview/page.tsx` to display coding questions in preview.
- Verified `CODING_CSV_ROUNDTRIP_OK`, `CODING_XLSX_ROUNDTRIP_OK`, `CODING_IMPORT_ERRORS_OK`, `MCQ_UNCHANGED_OK`, `tsc --noEmit` (`0` errors), and targeted ESLint (`0` errors in all newly created/edited CQ9–CQ11 code; 1 pre-existing `react-hooks/set-state-in-effect` error on untouched `preview/page.tsx:48`).
**Files:** `frontend/lib/import/{constants,types,normalize,parseCsv,parseWorkbook,codingImport,templates,index}.ts`, `frontend/components/quiz/import/{FormatGuide,CodingImportDialog}.tsx`, `frontend/components/quiz/QuizBuilder.tsx`, `frontend/app/dashboard/quizzes/[id]/preview/page.tsx`, `CODING_QUESTIONS_SPEC.md`, `backend/CLAUDE.md`.
**Follow-ups:** Stop at `CQ11` per user instruction; remaining modules are `CQ12–CQ15` plus Docker/Render live deploy checks for `CQ2`/`CQ3`.

### 2026-12-13 — CQ10: Frontend coding quiz builder & reference runner (`CODING_QUESTIONS_SPEC.md`)

**Type:** feature
**What & why:** Extended frontend API types, client wrappers, builder validation, and `QuizBuilder` / `CodingQuestionEditorCard` with Step 1 section/timing controls, Step 2 Coding tab, test-case table, starter-code editors, and creator reference-solution runner with confirmable output application (`CQ10`).
**AI decisions / fixes:**
- Updated `frontend/lib/types.ts` and `frontend/lib/quizApi.ts` with all §6.1–§6.3 coding/section contracts (`codingApi`, `quizCreatorApi` coding CRUD/reorder/reference-run, and `quizTakerApi` coding/section methods).
- Updated `frontend/lib/quizValidation.ts` (`validateSettings`, `validateCodingQuestions`, `validateQuizBuilder`) enforcing §5.1/§5.2 section/timing combinations, derived `per_section` durations, plain-text/byte limits, and test weights.
- Built `frontend/components/quiz/CodingQuestionEditorCard.tsx` and updated `frontend/components/quiz/QuizBuilder.tsx` with Step 1 Free/Sequential & Single/Per-section controls (nothing preselected for Timed/Untimed, empty per-section inputs), Step 2 `MCQ questions` / `Coding questions` tabs, derived question points, optional starter `CodeEditor`s, and **Run reference** polling + **Apply outputs as expected** (`ConfirmDialog`), plus zero AI/regenerate UI.
- Verified `tsc --noEmit` (`0` errors) and targeted ESLint across all CQ10 files (`0` errors, `0` warnings).
**Files:** `frontend/lib/{types,quizApi,quizValidation}.ts`, `frontend/components/quiz/{CodingQuestionEditorCard,QuizBuilder}.tsx`, `CODING_QUESTIONS_SPEC.md`, `backend/CLAUDE.md`.
**Follow-ups:** Proceed to `CQ11` (bulk import of coding questions with workbook + two-CSV modes and text-preserving newlines).

### 2026-12-13 — CQ9: Frontend editor foundation (Monaco, CodeMirror fallback, themes & proctor hooks) (`CODING_QUESTIONS_SPEC.md`)

**Type:** feature
**What & why:** Installed self-hosted `monaco-editor@0.58.0` and modular CodeMirror 6 touch fallback, implemented Monokai Dark and WCAG AA-compliant Bright palettes, starter templates, in-memory proctored editor clipboard/shortcut exemptions, selection lockdown exemption, and the `/coding-preview` theme preview (`CQ9`).
**AI decisions / fixes:**
- Verified `monaco-editor@0.58.0` option name `dropIntoEditor: { enabled: false }` (`IDropIntoEditorOptions`) and ESM export layout (`monaco-editor/editor.js`, `languages/definitions/{python,java,cpp}/register.js`, `editor/editor.worker.js`), recording them in `CODING_QUESTIONS_SPEC.md` §11.
- Created `frontend/lib/coding/{constants,templates,themes}.ts` (`proctora-monokai-dark`, `proctora-monokai-light`, try/catch `localStorage["proctora.editorTheme"]`) and `frontend/components/coding/{CodeEditor,MonacoCodeEditor,TouchCodeMirrorEditor,ThemePreviewPanel}.tsx` + `frontend/app/coding-preview/page.tsx`.
- Created `frontend/lib/enforcement/editorClipboard.ts` and hooked `[data-allow-editor-shortcuts]` shortcut exemptions, internal copy/cut-vs-paste comparison, silent external drop blocking, everywhere right-click suppression, and text-selection exemptions into `keyGuard.ts`, `useProctor.ts`, `lockdown.ts`, and `globals.css`.
- Verified `tsc --noEmit` (`0` errors), targeted ESLint across all 12 CQ9 files (`0` errors, `0` warnings), `CONTRAST_AA_OK`, and `CLIPBOARD_MEMORY_OK`.
**Files:** `frontend/package.json`, `frontend/app/{globals.css,coding-preview/page.tsx}`, `frontend/lib/coding/{constants,templates,themes}.ts`, `frontend/lib/enforcement/{editorClipboard,lockdown}.ts`, `frontend/lib/proctor/{keyGuard,useProctor}.ts`, `frontend/components/coding/{CodeEditor,MonacoCodeEditor,TouchCodeMirrorEditor,ThemePreviewPanel}.tsx`, `CODING_QUESTIONS_SPEC.md`, `backend/CLAUDE.md`.
**Follow-ups:** Proceed to `CQ10` (quiz builder sections, coding questions tab, tests table & reference solution runner).

### 2026-12-13 — CQ7: Backend coding jobs, judging, scoring & reference runs (`CODING_QUESTIONS_SPEC.md`)

**Type:** feature
**What & why:** Implemented custom runs, sample runs, submissions, creator reference runs, `GET /api/coding/jobs/:jobId` polling/persistence, language time-limit multipliers, single in-flight submit locking, and best-of coding scoring + section scores across all attempt finalization paths (`CQ7`).
**AI decisions / fixes:**
- Added `computeCodingScore` in `src/modules/quiz/scoring.ts` and `RunCustomBodySchema` / `RunTestsBodySchema` / `EmptyStrictBodySchema` / `JobView` in `src/modules/coding/coding.schema.ts` with 422 `VALIDATION_ERROR` responses on oversized `code`/`stdin`.
- Extended `coding.repository.ts`, `coding.service.ts`, `coding.controller.ts`, `coding.routes.ts`, `attempt.routes.ts`, and `quiz.routes.ts` with `POST /runs`, `POST /sample-runs`, `POST /submissions` (guarded by `codejob_one_inflight_submit` `409 JOB_IN_PROGRESS`), `POST /reference-run`, and `GET /api/coding/jobs/:jobId` (owner-only 404, `submit` strictly stripped to `{ index, verdict, timeMs }`, `runner_restarted`, `RUNNER_UNAVAILABLE`, `RUNNER_BUSY`).
- Integrated transactional `scoreAttemptWithCodingInTx` (`mcqScore`, `mcqMaxScore`, `codingScore`, `codingMaxScore`, `score`, `maxScore`) across `finalizeAttemptTransactional`, `saveAnswersAndFinalizeExpired`, lazy expiry, `terminateAttemptFromOtherDevice`, and proctor termination in `attempt.repository.ts` & `attempt.service.ts`.
- Updated `backend/tests/postman/postman_collection.json` and verified `pnpm typecheck` (`0` errors) plus `ALL_CQ7_VERIFICATION_OK`.
**Files:** `backend/src/modules/quiz/{scoring,quiz.routes}.ts`, `backend/src/modules/coding/{coding.schema,coding.repository,coding.service,coding.controller,coding.routes}.ts`, `backend/src/modules/attempts/{attempt.repository,attempt.service,attempt.routes}.ts`, `backend/tests/postman/postman_collection.json`, `CODING_QUESTIONS_SPEC.md`, `backend/CLAUDE.md`.
**Follow-ups:** Proceed to `CQ8` (AttemptResult, creator attempt list/detail, and coding stats).

### 2026-12-13 — CQ6: Backend attempt sections, drafts & section timing (`CODING_QUESTIONS_SPEC.md`)

**Type:** feature
**What & why:** Implemented sequential/free section gating, per-section deadline tracking and manual `POST /api/attempts/:attemptId/sections/finish`, code draft persistence (`PUT /api/attempts/:attemptId/coding/:cqId/drafts/:language`), and `TakerAttempt` section/coding payloads (`CQ6`).
**AI decisions / fixes:**
- Created `src/modules/attempts/sectionTiming.ts` (`evaluateAttemptSections`, `computeManualSectionFinishDates`) handling free vs sequential gating, `mcq_first`/`coding_first` order, lazy first-section deadline notices (`firstSectionFinishedAt = firstDeadline`), and downward `expiresAt` updates on early section finish.
- Added `AttemptRepository.finishFirstSection` (transactional row-lock, idempotent finish, lazy expiry & section deadline sync), `applySectionAutoFinishIfNeeded`, `upsertCodeDraft`, and `findCodingSubmitJobsForAttempt`.
- Updated `AttemptService.autosaveAnswer` and `AttemptService.saveCodeDraft` to enforce `409 SECTION_LOCKED` / `409 SECTION_NOT_AVAILABLE`, `CODE_MAX_BYTES` (422 `VALIDATION_ERROR`), and all active attempt guards (`sid`, `X-Exam-Tab`).
- Updated `AttemptService.buildTakerAttempt` with `sections`, accessible-only `questions` / `codingQuestions` (samples only, no hidden tests or `referenceSolution`), `drafts`, and `codingProgress`.
- Updated `backend/tests/postman/postman_collection.json` and verified `pnpm typecheck` (`0` errors) plus `ALL_CQ6_VERIFICATION_OK`.
**Files:** `backend/src/modules/coding/coding.schema.ts`, `backend/src/modules/attempts/{sectionTiming,attempt.repository,attempt.service,attempt.controller,attempt.routes}.ts`, `backend/tests/postman/postman_collection.json`, `CODING_QUESTIONS_SPEC.md`, `backend/CLAUDE.md`.
**Follow-ups:** Proceed to `CQ7` (run/submit/reference jobs, judging, scoring & lazy finalization integration).

### 2026-12-13 — CQ5: Backend coding-question authoring & section settings (`CODING_QUESTIONS_SPEC.md`)

**Type:** feature
**What & why:** Implemented coding-question CRUD/reorder/test-replacement endpoints, `createQuiz` support for `codingQuestions[]`, merged-state & publish section/timing validation (`sectionConfig.ts`), snapshot updates (excluding `referenceSolution`), and `TakerQuizInfo` coding/section fields (`CQ5`).
**AI decisions / fixes:**
- Created `src/modules/coding/coding.schema.ts` and `src/modules/quiz/sectionConfig.ts` (`resolveSectionSettings` validating `sectionMode`/`sectionOrder`/`timingMode`, deriving `durationSeconds = mcqDurationSeconds + codingDurationSeconds`, and rejecting client-supplied `durationSeconds` or invalid combinations with `422 INVALID_SECTION_CONFIG`).
- Updated `quiz.schema.ts`, `quiz.repository.ts`, `quiz.service.ts`, `quiz.controller.ts`, and `quiz.routes.ts` with `POST /coding-questions`, `PATCH /coding-questions/:cqId`, `DELETE /coding-questions/:cqId`, and `PUT /coding-questions/order`, all with `revision` optimistic locking and full `QUIZ_CREATOR_INCLUDE` responses.
- Updated `snapshot.ts` (`buildSnapshot`), `quiz.lifecycle.service.ts` (enforcing `422 NO_CODING_TESTS`, empty-quiz rejection, and excluding `referenceSolution` from `QuizVersion.snapshot`), and `quiz.discovery.{repository,service}.ts` (`hasMcq`, `hasCoding`, `sectionMode`, `sectionOrder`, `timingMode`, `requiresRunner`).
- Updated `backend/tests/postman/postman_collection.json` and verified `pnpm typecheck` (`0` errors) plus `ALL_CQ5_VERIFICATION_OK` against Postgres.
**Files:** `backend/src/modules/coding/coding.schema.ts`, `backend/src/modules/quiz/{sectionConfig,quiz.schema,quiz.repository,quiz.service,quiz.lifecycle.service,quiz.controller,quiz.routes,snapshot,quiz.discovery.repository,quiz.discovery.service}.ts`, `backend/tests/postman/postman_collection.json`, `CODING_QUESTIONS_SPEC.md`, `backend/CLAUDE.md`.
**Follow-ups:** Proceed to `CQ6` (attempt sections, drafts & section timing).

### 2026-12-13 — CQ4: Backend runner client & `runner-status` API (`CODING_QUESTIONS_SPEC.md`)

**Type:** feature
**What & why:** Added server-only HTTP client for `runner/`, production-enforced `RUNNER_URL`/`RUNNER_SECRET` env config, coding domain constants/errors, and rate-limited `GET /api/coding/runner-status` backed by `RunnerStatusCache` (`CQ4`).
**AI decisions / fixes:**
- Extended `backend/src/config/env.ts` and `backend/.env.example` with `RUNNER_URL`, `RUNNER_SECRET`, `RUNNER_STATUS_TIMEOUT_MS` (`8000`), and `RUNNER_STATUS_CACHE_MS` (`30000`), failing fast in `NODE_ENV=production` if URL/secret are absent or `RUNNER_SECRET < 32` chars.
- Created `src/modules/coding/{coding.constants,coding.errors,runnerClient,coding.repository,coding.service,coding.controller,coding.routes}.ts` and mounted `/coding` in `src/routes/index.ts`.
- Implemented `GET /api/coding/runner-status` (`requireAuth`, `rateLimit("runner_status", 30)`) returning `{ state: "ready" | "starting", checkedAt, cached, serverNow }` using `RunnerStatusCache` (`id = 1`) 30s TTL and graceful fallback to `"starting"` without throwing when cold or unreachable.
- Updated `backend/tests/postman/postman_collection.json` and verified `pnpm typecheck` (`0` errors) plus `PROD_FAIL_FAST_OK` and `RUNNER_STATUS_CACHE_OK` assertions.
**Files:** `backend/src/config/env.ts`, `backend/.env.example`, `backend/src/routes/index.ts`, `backend/src/modules/coding/*`, `backend/tests/postman/postman_collection.json`, `CODING_QUESTIONS_SPEC.md`, `backend/CLAUDE.md`.
**Follow-ups:** Proceed to `CQ5` (coding-question authoring & section settings).

### 2026-12-13 — CQ2 & CQ3 (Local Build): Stateless `runner/` service, queue, executors & Postman (`CODING_QUESTIONS_SPEC.md`)

**Type:** feature
**What & why:** Implemented the standalone `runner/` TypeScript Express service (`CQ2` health/ready/Docker/Render scaffold and `CQ3` `POST /jobs`, `GET /jobs/:jobId`, queue manager, sandbox isolation helper, Python/Java/C++ executors, and D12 output comparison) per `CODING_QUESTIONS_SPEC.md` §7.1–§7.5 (Docker daemon & Render deploy checks remain pending until Docker Desktop / Render deploy).
**AI decisions / fixes:**
- Scaffolded `runner/` (`Dockerfile` with Node 22 + `python3` + `openjdk-17-jdk-headless` + `g++` + `util-linux` + `procps`, root `render.yaml`, strict `env.ts`, constant-time `X-Runner-Secret` middleware, Helmet + no CORS, Pino logger redacting secrets/code/stdin/tests, `GET /health` & lifetime-cached `GET /ready` toolchain probe).
- Implemented `JobQueueManager` (`RUNNER_MAX_CONCURRENT`, `RUNNER_MAX_QUEUE`, `503 RUNNER_BUSY`, `404 JOB_NOT_FOUND` after `JOB_TTL_MS`), D12 `outputsMatch` normalization (CRLF, trailing line spaces, trailing blank lines), sandbox UID slot / `prlimit` / timeout / stdout+stderr cap helpers, Python/Java/C++ executors, and `returnOutput: false` omission of test outputs on `submit` jobs.
- Updated `backend/tests/postman/postman_collection.json` with `8. Code Runner` (`GET /health`, `GET /ready`, `POST /jobs`, `GET /jobs/:runnerJobId`).
- Verified `runner` `pnpm typecheck` (`0` errors), `pnpm build` (`0` errors), D12 `outputsMatch` unit checks, `RUNNER_BUSY`/`JOB_NOT_FOUND` queue checks, and local `dist/server.js` HTTP smoke (`401`, `404`, `422`, `202` + `completed` without `stdout`/`expectedOutput`, no secrets/code logged); Docker build & live Render §7.4 deploy checks marked pending.
**Files:** `render.yaml`, `runner/**`, `backend/tests/postman/postman_collection.json`, `CODING_QUESTIONS_SPEC.md`, `backend/CLAUDE.md`.
**Follow-ups:** Build Docker image and deploy `runner/` to Render once Docker Desktop / Render access is used; proceed to `CQ4` (Main backend runner client & `GET /api/coding/runner-status`).

### 2026-12-13 — CQ1: Prisma schema & migration (`CODING_QUESTIONS_SPEC.md`)

**Type:** feature
**What & why:** Added coding-question, test-case, section/timing configuration, code draft, async code job, and runner status cache models/enums to Postgres via committed Prisma migration per `CODING_QUESTIONS_SPEC.md` §4.1 (`CQ1`).
**AI decisions / fixes:**
- Added enums (`SectionMode`, `SectionOrder`, `TimingMode`, `CodeLanguage`, `CodeJobKind`, `CodeJobStatus`), new `Quiz` section/timing fields (defaulting existing quizzes to `sectionMode = 'free'` and `timingMode = 'single'`), new `Attempt` section/score fields (`firstSectionFinishedAt`, `mcqScore`, `mcqMaxScore`, `codingScore`, `codingMaxScore`), and new models `CodingQuestion`, `CodingTestCase`, `CodeDraft`, `CodeJob`, and `RunnerStatusCache`.
- Verified migration `20261213154733_coding_questions_schema` via `prisma migrate deploy` on both the current database (`8/8` existing `Quiz` rows defaulted cleanly) and a fresh empty Postgres database, plus `pnpm db:generate` and `pnpm typecheck` (`0` errors).
**Files:** `backend/prisma/schema.prisma`, `backend/prisma/migrations/20261213154733_coding_questions_schema/migration.sql`, `CODING_QUESTIONS_SPEC.md`, `backend/CLAUDE.md`.
**Follow-ups:** Scaffold the stateless `runner/` service (`CQ2`).

### 2026-12-13 — CQ0: Discovery, baseline & amendments (`CODING_QUESTIONS_SPEC.md`)

**Type:** docs
**What & why:** Completed Module `CQ0` discovery and baseline audit before starting coding questions, sections, editor, and Render runner implementation per `CODING_QUESTIONS_SPEC.md`.
**AI decisions / fixes:**
- Verified base codebase and recorded exact spec tracker states in `CODING_QUESTIONS_SPEC.md` §11 (`PROCTOR_ENFORCEMENT_SPEC.md` `15/15` DONE; `PROCTOR_SPEC.md` `11/12` with `PM11`/`P12` unit tests skipped; `QUIZ_SPEC.md` `4/14` tracker despite shipped `M4–M12` code; `BULK_IMPORT_SPEC.md` `5/7` tracker with `BM5–BM6` pending; `auth_fix.md` `12/14` with `AF7`/`AF13` pending).
- Recorded Node `v24.19.0`, pnpm `10.33.3`, backend `tsc --noEmit` (`0` errors), frontend `tsc --noEmit` (`0` errors), and frontend ESLint baseline (`19` problems: `13` errors, `6` warnings), plus all §11 implementation file locations.
- Applied amendments `A1–A7` across `workflows/ai/quiz_service.md`, `workflows/ai/PROCTOR_SPEC.md`, `workflows/ai/PROCTOR_ENFORCEMENT_SPEC.md`, `workflows/ai/BULK_IMPORT_SPEC.md`, and `backend/CLAUDE.md`.
**Files:** `CODING_QUESTIONS_SPEC.md`, `workflows/ai/quiz_service.md`, `workflows/ai/PROCTOR_SPEC.md`, `workflows/ai/PROCTOR_ENFORCEMENT_SPEC.md`, `workflows/ai/BULK_IMPORT_SPEC.md`, `backend/CLAUDE.md`.
**Follow-ups:** Await user confirmation of open decisions `P1–P17` (and base tracker proceed confirmation) before starting `CQ1`.

### 2026-12-05 — EN14: Docs sync & final audit (`PROCTOR_ENFORCEMENT_SPEC.md`)

**Type:** docs
**What & why:** Completed the final documentation sync and verification audit across the proctor enforcement workstream (`15 / 15` modules done) per `PROCTOR_ENFORCEMENT_SPEC.md` §11 & EN14.
**AI decisions / fixes:**
- Synced `backend/CLAUDE.md` §4 Directory map, §5 Data model (including `RefreshToken.sessionId`, `Quiz`, `Attempt`, `ProctorEvent`, `AttemptGrant`, and enforcement enums), and §6 API reference (quiz/attempt endpoints, `X-Exam-Tab` CORS header, and Next.js `/exam/*` & `/attempts/*` COOP/CSP/XFO/Referrer headers).
- Verified backend `tsc --noEmit` (`0`), frontend `tsc --noEmit` (`0`), Postman collection JSON validity, static §11 invariants (no literal `debugger;`, no `fetch(` outside `lib/api.ts`, no cross-tab messaging or WebSockets, no test files added, all `P1–P11` `CONFIRMED`), and targeted ESLint (`0` errors in all EN8–EN13 authored/edited files; only pre-existing `react-hooks/set-state-in-effect` errors on `result/page.tsx:41`, `results/page.tsx:99`, and `QuizTakingWorkspace.tsx:84`).
- Ticked all 10 `§11` Final Audit Checklist items and marked `EN14` (`15 / 15`) `DONE` in `PROCTOR_ENFORCEMENT_SPEC.md`.
**Files:** `backend/CLAUDE.md`, `workflows/ai/PROCTOR_ENFORCEMENT_SPEC.md`.
**Follow-ups:** All modules complete; ready for end-to-end manual QA.

### 2026-12-05 — EN13: Creator analytics additions (`PROCTOR_ENFORCEMENT_SPEC.md`)

**Type:** feature
**What & why:** Updated the creator quiz results analytics page to surface per-check enforcement flags, `vmVerdict`, formatted `deviceReport`, new proctor event labels, `terminated_from_other_device` status badges, and `"Mark as reviewed"` (`mark_reviewed`) review actions alongside dismiss-and-grant per `PROCTOR_ENFORCEMENT_SPEC.md` §7.4 & EN13.
**AI decisions / fixes:**
- Added `FLAG_BADGES` (`vmSuspected`, `multiScreenDetected`, `devtoolsDetected`, `terminatedFromOtherDevice`), per-check badge pills + `"Reviewed"` badge on flagged attempt rows, and formatted `deviceReport` + `vmVerdict` summary card in the attempt detail pane.
- Added `"Mark as reviewed"` button visible only for flagged, unreviewed attempts and wired 409 error handling (`mark_reviewed` / `dismiss_and_grant_attempt`).
- Verified `tsc --noEmit` (`0` errors) and targeted ESLint on `results/page.tsx` (`0` new errors; 1 pre-existing `react-hooks/set-state-in-effect` error on line 99 `void loadData()`).
**Files:** `frontend/app/dashboard/quizzes/[id]/results/page.tsx`, `workflows/ai/PROCTOR_ENFORCEMENT_SPEC.md`, `backend/CLAUDE.md`.
**Follow-ups:** Finalized in `EN14`.

### 2026-12-05 — EN12: Taking-page integration (`useEnforcement`, monitors, lockdown & polling) (`PROCTOR_ENFORCEMENT_SPEC.md`)

**Type:** feature
**What & why:** Integrated `useEnforcement` into `AttemptTakingClient` (shared by `/attempts/[attemptId]` and `/exam/[slug]`), connecting console lockdown + DevTools open-transition counting + disabled **Continue** overlay, mid-exam false→true screen monitoring, and `ATTEMPT_POLL_MS` server polling per `PROCTOR_ENFORCEMENT_SPEC.md` §6.6.
**AI decisions / fixes:**
- Created `frontend/lib/enforcement/useEnforcement.ts` handling standalone lockdown lifecycle, DevTools closed→open transition violations, `startScreenMonitor` transitions, and `ATTEMPT_POLL_MS` status polling (detecting `ATTEMPT_TAB_REPLACED`, `ATTEMPT_ON_ANOTHER_DEVICE`, `EXAM_TAB_REQUIRED`, and `terminated_from_other_device`).
- Extended `reporter.ts` and `useProctor.ts` (`reportEnforcementViolation`, `onAttemptConflict`) so new violations reuse the exact FIFO reporter/coalescing pipeline and `ProctorOverlay` disables **Continue** while DevTools remains open.
- Verified `tsc --noEmit` (`0` errors) and targeted ESLint (`0` errors across all EN12-authored/modified files; only pre-existing `QuizTakingWorkspace.tsx` line 84 error).
**Files:** `frontend/lib/enforcement/useEnforcement.ts`, `frontend/lib/proctor/{reporter,useProctor}.ts`, `frontend/components/proctor/ProctorOverlay.tsx`, `frontend/components/quiz/{QuizTakingWorkspace,AttemptTakingClient}.tsx`, `workflows/ai/PROCTOR_ENFORCEMENT_SPEC.md`, `backend/CLAUDE.md`.
**Follow-ups:** Proceed to `EN13` (creator analytics additions).

### 2026-12-05 — EN11: Global `ExamLockGuard` & single-device session screens (`PROCTOR_ENFORCEMENT_SPEC.md`)

**Type:** feature
**What & why:** Mounted `ExamLockGuard` globally inside `app/layout.tsx` polling `GET /api/attempts/active` every `EXAM_LOCK_POLL_MS` (plus mount & `visibilitychange` → visible) on all non-`/exam*`, non-`/auth*` routes, added single-device terminate dialogs/screens across `/q/[slug]` and `/exam/[slug]`, and updated the taker result page for `terminated_from_other_device` per `PROCTOR_ENFORCEMENT_SPEC.md` §6.4 & §7.4.
**AI decisions / fixes:**
- Built `ExamLockGuard.tsx` retaining lock state across transient poll failures (`SessionCheckFailed`/network/5xx), supporting synchronous pop-up relaunch via `openExamTab`, and redirecting via `router.replace("/attempts/<attemptId>/result")` once `active` transitions from non-null to `null` (with no cross-tab messaging).
- Added `terminated_from_other_device` alert copy on `frontend/app/attempts/[attemptId]/result/page.tsx` and confirm-dialog terminate recovery in `EnforcementStatusScreen.tsx`, `/q/[slug]`, and `/exam/[slug]`.
- Verified `tsc --noEmit` (`0` errors) and targeted ESLint (`0` errors across EN11 files).
**Files:** `frontend/components/enforcement/ExamLockGuard.tsx`, `frontend/app/layout.tsx`, `frontend/lib/quizApi.ts`, `frontend/app/attempts/[attemptId]/result/page.tsx`, `workflows/ai/PROCTOR_ENFORCEMENT_SPEC.md`, `backend/CLAUDE.md`.
**Follow-ups:** Proceed to `EN12` (taking-page integration & `useEnforcement`).

### 2026-12-05 — EN10: Launcher, shared taking workspace & `/exam/[slug]` new-tab exam (`PROCTOR_ENFORCEMENT_SPEC.md`)

**Type:** feature
**What & why:** Implemented the synchronous new-tab launcher on `/q/[slug]`, dedicated single-URL exam flow at `/exam/[slug]`, `SetupChecks` pre-start gate, `EnforcementStatusScreen` blocked/close views, `/attempts/[attemptId]` `EXAM_TAB_REQUIRED` guard, and shared `AttemptTakingClient` per `PROCTOR_ENFORCEMENT_SPEC.md` §6.3 & §7.4.
**AI decisions / fixes:**
- Created `frontend/lib/enforcement/launcher.ts` (`openExamTab` opening `/exam/<slug>` without `noopener` and setting `w.opener = null`), `EnforcementStatusScreen.tsx`, and `SetupChecks.tsx` (reusing bordered card + pill patterns and calling `requestScreenReport()` strictly from **Check my screens**).
- Extracted `AttemptTakingClient.tsx` for both `/attempts/[attemptId]` and `/exam/[slug]` (`EXAM_TAB_REQUIRED` guard when a `requireNewTab` attempt is opened directly under `/attempts/[id]`), kept same-tab flows intact for phones/tablets and `newTab`-off quizzes, hid `Navbar`/`Footer` on `/exam/[slug]`, and extended `middleware.ts` matcher to include `/exam/:path*`.
- Implemented `/exam/[slug]/page.tsx` (`consent` → `setup` → synchronous `requestAppFullscreen()` → `startAttempt` with `device` & `X-Exam-Tab` → inline `taking` → `finished` countdown `EXAM_CLOSE_DELAY_MS` → `window.close()` + `EXAM_CLOSE_FALLBACK_MS` fallback; zero `router.push`).
- Verified `tsc --noEmit` (`0` errors) and targeted ESLint (`0` errors, `0` warnings).
**Files:** `frontend/lib/enforcement/launcher.ts`, `frontend/components/enforcement/{EnforcementStatusScreen,SetupChecks}.tsx`, `frontend/components/quiz/AttemptTakingClient.tsx`, `frontend/app/{exam/[slug],attempts/[attemptId],q/[slug]}/page.tsx`, `frontend/components/{Navbar,Footer}.tsx`, `frontend/middleware.ts`, `workflows/ai/PROCTOR_ENFORCEMENT_SPEC.md`, `backend/CLAUDE.md`.
**Follow-ups:** Proceed to `EN11` (`ExamLockGuard` & single-device screens).

### 2026-12-05 — EN9: Frontend builder toggles, consent disclosure & entry notices (`PROCTOR_ENFORCEMENT_SPEC.md`)

**Type:** feature
**What & why:** Added the four desktop enforcement toggles in `QuizBuilder.tsx` (with auto-reset to `false` when proctoring is turned off), added §7.4 disclosure lines to `RulesScreen.tsx`, and wired the desktop-only Chrome/Edge notice + `"Open exam in a new tab"` start CTA per `PROCTOR_ENFORCEMENT_SPEC.md` §7.2–§7.4.
**AI decisions / fixes:**
- Extended `BuilderSettingsInput` (`quizValidation.ts`) and `QuizBuilder.tsx` create/patch payloads with `checkMultiScreen`, `checkVirtualMachine`, `requireNewTab`, and `consoleLockdown`, rendered only when `proctoringEnabled` is on and forced to `false` when disabled.
- Updated `RulesScreen.tsx` using `detectDeviceClass()` via `useSyncExternalStore` so desktop takers see enabled check disclosures, the Chrome/Edge single-screen notice (when `checks.multiScreen`), and `"Open exam in a new tab"` (when `checks.newTab`), while phones/tablets only see the generic single-device session line and keep existing Start/Resume copy.
- Verified `tsc --noEmit` (`0` errors) and targeted ESLint (`0` errors, `0` warnings).
**Files:** `frontend/lib/quizValidation.ts`, `frontend/components/quiz/QuizBuilder.tsx`, `frontend/components/proctor/RulesScreen.tsx`, `workflows/ai/PROCTOR_ENFORCEMENT_SPEC.md`, `backend/CLAUDE.md`.
**Follow-ups:** Proceed to `EN10` (launcher & `/exam/[slug]`).

### 2026-12-05 — EN8: Frontend enforcement core library (`PROCTOR_ENFORCEMENT_SPEC.md`)

**Type:** feature
**What & why:** Created the non-UI frontend enforcement core library (`lib/enforcement/*`), wired `X-Exam-Tab` into `lib/api.ts`, added security headers (`COOP`, `Referrer-Policy`, `X-Frame-Options`, `CSP frame-ancestors`) on `/exam/:path*` and `/attempts/:path*` in `next.config.ts`, added production-only inert `__REACT_DEVTOOLS_GLOBAL_HOOK__` initialization in `app/layout.tsx`, and extended `lib/types.ts` + `lib/quizApi.ts` per `PROCTOR_ENFORCEMENT_SPEC.md` §6.1–§6.3, §6.5, and §5.2.
**AI decisions / fixes:**
- Consolidated all enforcement timing, noise, regex, and header constants in `frontend/lib/enforcement/constants.ts`.
- Implemented non-throwing `detectDeviceClass`, `requestScreenReport`, `probeVm`, and false→true `startScreenMonitor` in `device.ts`; in-memory UUID helper in `examTab.ts`; `Function("debugger")` timing/getter probes & loop (zero literal `debugger;`) in `devtools.ts`; `LOCKDOWN_MAX_MESSAGES_PER_SEC`-capped synthetic flooder using captured `orig` console methods in `noise.ts`; and `startConsoleLockdown` (blocking `contextmenu`/`selectstart`/`dragstart` + `userSelect: none`, restoring `console` and styles on `stop()`) in `lockdown.ts`.
- Verified `tsc --noEmit` (`0` errors), targeted ESLint (`0` errors across all EN8 files; only pre-existing Google font link warnings in `layout.tsx`), and runtime/static checks (`ALL_EN8_ASSERTIONS_PASSED`).
**Files:** `frontend/lib/enforcement/{constants,examTab,device,devtools,noise,lockdown}.ts`, `frontend/lib/{api,types,quizApi}.ts`, `frontend/next.config.ts`, `frontend/app/layout.tsx`, `workflows/ai/PROCTOR_ENFORCEMENT_SPEC.md`, `backend/CLAUDE.md`.
**Follow-ups:** Proceed to `EN9` (Frontend: builder toggles, consent disclosure & entry notices) when user confirms continuing.

### 2026-12-05 — EN7: Creator enforcement flags, deviceReport & mark_reviewed (`PROCTOR_ENFORCEMENT_SPEC.md`)

**Type:** feature
**What & why:** Exposed derived enforcement `flags`, `vmVerdict`, `flagsReviewedAt`, owner-only `deviceReport` on creator analytics endpoints, and added `action: "mark_reviewed"` to `POST /api/quizzes/:id/attempts/:attemptId/proctor-review` per `PROCTOR_ENFORCEMENT_SPEC.md` §4.7 & §5.2.
**AI decisions / fixes:**
- Extracted `deriveAttemptFlags` in `quiz.analytics.repository.ts` computing `vm_suspected`, `multi_screen`, `devtools`, and `terminated_other_device` on read without storing derived flags.
- Added `flags`, `vmVerdict`, and `flagsReviewedAt` to `listQuizAttempts` and `getQuizAttemptDetail` in `quiz.analytics.service.ts`, exposing `deviceReport` strictly on creator attempt detail (never in list or taker payloads).
- Updated `quiz.analytics.controller.ts` to validate with `ExtendedProctorReviewBodySchema` (`dismiss_and_grant_attempt` | `mark_reviewed`), added transactional row-locked `markAttemptFlagsReviewed` (`409 PROCTOR_REVIEW_NOT_APPLICABLE` if unflagged, `409 PROCTOR_REVIEW_ALREADY_DONE` if already reviewed, `404` for non-owners), and kept `dismiss_and_grant_attempt` working for `terminated_from_other_device`.
- Updated `postman_collection.json` and verified `pnpm typecheck` (`0` errors) + live HTTP/Postgres assertions (`ALL_EN7_ASSERTIONS_PASSED`).
**Files:** `backend/src/modules/quiz/{quiz.analytics.controller,quiz.analytics.service,quiz.analytics.repository}.ts`, `backend/tests/postman/postman_collection.json`, `workflows/ai/PROCTOR_ENFORCEMENT_SPEC.md`, `backend/CLAUDE.md`.
**Follow-ups:** Proceed to `EN8` (Frontend: enforcement core library) when user confirms continuing.

### 2026-12-05 — EN6: Attempt guards, terminate, active-exam & event counting (`PROCTOR_ENFORCEMENT_SPEC.md`)

**Type:** feature
**What & why:** Enforced session binding and `X-Exam-Tab` tab-claim guards across active attempt endpoints, added `GET /api/attempts/active` and `POST /api/attempts/:attemptId/terminate`, enabled counting for `multi_screen_detected` and `devtools_detected`, and configured CORS `allowedHeaders` for `X-Exam-Tab` per `PROCTOR_ENFORCEMENT_SPEC.md` §4.3, §4.5, §4.6, §4.8, and §5.1–§5.3.
**AI decisions / fixes:**
- Added `allowedHeaders: ["Content-Type", "Authorization", "Idempotency-Key", EXAM_TAB_HEADER]` to `cors(...)` in `app.ts`.
- Added `"multi_screen_detected"` and `"devtools_detected"` to `PROCTOR_EVENT_TYPES` (`proctor.constants.ts`) and updated `isCountable` (`proctorRules.ts`) so each counts iff the attempt's matching enforcement flag (`checkMultiScreen` / `consoleLockdown`) is `true`, reusing `VIOLATION_COALESCE_MS` and `(maxViolations + 1)`th termination.
- Extracted `assertExamTab` and `assertActiveAttemptAccess` (`attempt.repository.ts`) and enforced them across `getAttempt` (when `in_progress`), `autosaveAnswer`, `submitAttempt`, `autoSubmitWithFinalAnswers`, and `recordProctorEvent`, while keeping finished result reads (`GET /api/attempts/:id/result` and post-finalize `GET /api/attempts/:id`) open to the owner and attaching `details: { terminationReason }` to `ATTEMPT_NOT_ACTIVE`.
- Registered `GET /api/attempts/active` (`60/min/user`, lazily finalizes expired attempts, precedes `/:attemptId`) and `POST /api/attempts/:attemptId/terminate` (`10/min/user`, cross-session only, `terminated_from_other_device`, `proctorFlagged = true`, scored from saved answers) across `attempt.{routes,controller,service,repository}.ts`.
- Updated `postman_collection.json` and verified `pnpm typecheck` (`0` errors) + live HTTP/Postgres assertions (`ALL_EN6_ASSERTIONS_PASSED`).
**Files:** `backend/src/app.ts`, `backend/src/modules/attempts/{proctor.constants,proctorRules,attempt.repository,attempt.service,attempt.controller,attempt.routes}.ts`, `backend/tests/postman/postman_collection.json`, `workflows/ai/PROCTOR_ENFORCEMENT_SPEC.md`, `backend/CLAUDE.md`.
**Follow-ups:** Proceed to `EN7` (Backend: creator flags, device report & review) when user confirms continuing.

### 2026-12-05 — EN5: Backend start/resume enforcement & device gates (`PROCTOR_ENFORCEMENT_SPEC.md`)

**Type:** feature
**What & why:** Enforced `device` payload validation, server-side device-class cross-checking (`mobile_tablet` vs `desktop`), multi-screen & VM start/resume gates, session binding (`Attempt.sessionId`), initial `X-Exam-Tab` claiming (`activeTabId`), and `TakerAttempt.enforcement` output per `PROCTOR_ENFORCEMENT_SPEC.md` §4.4, §4.5, and §5.3.
**AI decisions / fixes:**
- Added `AttemptOnAnotherDeviceError`, `TerminateNotApplicableError`, `ExamTabRequiredError`, `AttemptTabReplacedError`, `ScreenCheckUnavailableError`, `MultipleScreensError`, and `VirtualMachineDetectedError` (plus optional `{ terminationReason }` details on `AttemptNotActiveError`) in `quiz.errors.ts`.
- Extended `StartAttemptBodySchema` with optional strict `device: DeviceReportSchema` in `proctor.schema.ts`.
- Updated `attempt.controller.ts` to validate UUID `X-Exam-Tab` header and pass `sid`, `examTabId`, `userAgent`, and `secChUaMobile` into `attempt.service.ts` / `attempt.repository.ts` (`startOrResumeAttempt`).
- Enforced `device` presence/absence (`422`), `sid` requirement (`401`) on proctored attempts, P3 desktop vs `mobile_tablet` effective flags, pre-creation P4/P5 device gates (zero attempt creation/count consumed on block), same-session resume re-validation + `activeTabId` claiming, cross-session `ATTEMPT_ON_ANOTHER_DEVICE`, and `buildTakerAttempt` `enforcement` projection without leaking `deviceReport`, `vmVerdict`, or `activeTabId`.
- Updated `postman_collection.json` and verified `pnpm typecheck` (`0` errors) + live HTTP/Postgres assertions (`ALL_EN5_ASSERTIONS_PASSED`).
**Files:** `backend/src/modules/quiz/quiz.errors.ts`, `backend/src/modules/attempts/{proctor.schema,attempt.controller,attempt.service,attempt.repository}.ts`, `backend/tests/postman/postman_collection.json`, `workflows/ai/PROCTOR_ENFORCEMENT_SPEC.md`, `backend/CLAUDE.md`.
**Follow-ups:** Proceed to `EN6` (Backend: attempt guards, terminate, active-exam, events) when user confirms continuing.

### 2026-12-05 — EN4: Backend quiz enforcement toggles API (`PROCTOR_ENFORCEMENT_SPEC.md`)

**Type:** feature
**What & why:** Added the four quiz enforcement booleans (`checkMultiScreen`, `checkVirtualMachine`, `requireNewTab`, `consoleLockdown`) to quiz create/patch/get endpoints and added `TakerQuizInfo.checks` per `PROCTOR_ENFORCEMENT_SPEC.md` §5.2.
**AI decisions / fixes:**
- Added the four optional booleans to `SettingsBase` in `quiz.schema.ts` (`.strict()`).
- Updated `resolveProctorSettings` in `quiz.service.ts` to validate toggles against merged state (422 if any toggle is `true` while `proctoringEnabled` is off; auto-resets all four to `false` when disabling proctoring; partial PATCH preserves unspecified toggles and increments `revision` with 409 on stale revision).
- Updated `quiz.repository.ts` (`CreateQuizData`, `listForOwner`, `getUpdateState`) and `quiz.discovery.{repository,service}.ts` so `TakerQuizInfo.checks` returns `{ multiScreen, virtualMachine, newTab, consoleLockdown }` (all `false` when `!quiz.proctoringEnabled`).
- Updated `postman_collection.json` (`Enable Quiz Proctoring`, `Get Quiz Info by Slug`) and verified `pnpm typecheck` (`0` errors) + live HTTP/Postgres assertions (`ALL_EN4_ASSERTIONS_PASSED`).
**Files:** `backend/src/modules/quiz/{quiz.schema,quiz.repository,quiz.service,quiz.discovery.repository,quiz.discovery.service}.ts`, `backend/tests/postman/postman_collection.json`, `workflows/ai/PROCTOR_ENFORCEMENT_SPEC.md`, `backend/CLAUDE.md`.
**Follow-ups:** Proceed to `EN5` (Backend: start/resume enforcement) when user confirms continuing.

### 2026-12-05 — EN3: Backend pure enforcement rules, constants & schemas (`PROCTOR_ENFORCEMENT_SPEC.md`)

**Type:** feature
**What & why:** Implemented pure enforcement rules (`effectiveDeviceClass`, `evaluateScreens`, `classifyVm`), single-source constants/patterns, and strict Zod schemas for `device`, terminate body, and extended proctor review body per `PROCTOR_ENFORCEMENT_SPEC.md` §4.2 & §5.2.
**AI decisions / fixes:**
- Centralized all patterns, thresholds, header names, and rate limits in `backend/src/modules/attempts/enforcement.constants.ts`.
- Implemented `effectiveDeviceClass`, `evaluateScreens`, and `classifyVm` in `backend/src/modules/attempts/enforcement.rules.ts` per P3–P5 with zero Express or Prisma imports.
- Added `.strict()` schemas (`DeviceReportSchema`, `ScreensReportSchema`, `VmReportSchema`, `TerminateAttemptBodySchema`, `ExtendedProctorReviewBodySchema`) in `backend/src/modules/attempts/enforcement.schema.ts` with trimming and capping at `DEVICE_STRING_MAX` (`256`).
- Verified `pnpm typecheck` (`0` errors) and runtime assertions (`ALL_EN3_ASSERTIONS_PASSED`).
**Files:** `backend/src/modules/attempts/{enforcement.constants,enforcement.rules,enforcement.schema}.ts`, `workflows/ai/PROCTOR_ENFORCEMENT_SPEC.md`, `backend/CLAUDE.md`.
**Follow-ups:** Proceed to `EN4` (Backend: quiz enforcement toggles API) when user confirms continuing.

### 2026-12-05 — EN2: Auth login-session id (`sid`) (`PROCTOR_ENFORCEMENT_SPEC.md`)

**Type:** feature
**What & why:** Added login-session binding (`sid` JWT claim and `RefreshToken.sessionId` persistence/carry-over) per `PROCTOR_ENFORCEMENT_SPEC.md` §4.3 so proctored attempts can bind to a single login session in `EN5`/`EN6`.
**AI decisions / fixes:**
- Extended `Express.User` (`backend/src/types/http.d.ts`) and `AccessTokenPayload` (`auth.types.ts`) with optional `sid?: string`, and updated `jwtResolver` / `requireAuth` (`auth.middleware.ts`) to propagate `sid` onto `req.user` when present while allowing legacy pre-deploy JWTs without `sid` to continue working on non-attempt routes.
- Updated `auth.repository.ts` (`createRefreshToken`, `rotateRefreshToken`) to require `sessionId: string`, and extracted `issueSessionTokens` in `auth.service.ts` so `login`, `verifyCode`, and `googleOAuth` mint a fresh UUID `sid`, while `refreshTokens` carries `record.sessionId` across both normal rotation and 15 s grace re-issue (`resetPassword` revokes all rows).
- Updated `postman_collection.json` (`Login`, `Verify Code`, `Refresh Token`) and verified `pnpm typecheck` (`0` errors) plus live Postgres runtime checks (`ALL_EN2_ASSERTIONS_PASSED`).
**Files:** `backend/src/types/http.d.ts`, `backend/src/middleware/auth.middleware.ts`, `backend/src/modules/auth/{auth.types,auth.repository,auth.service}.ts`, `backend/tests/postman/postman_collection.json`, `workflows/ai/PROCTOR_ENFORCEMENT_SPEC.md`, `backend/CLAUDE.md`.
**Follow-ups:** Proceed to `EN3` (Backend pure rules, constants & schemas) when user confirms continuing.

### 2026-12-05 — EN1: Prisma schema & migration (`PROCTOR_ENFORCEMENT_SPEC.md`)

**Type:** feature
**What & why:** Added Prisma enums/fields and committed migration `20261205073847_proctor_enforcement_schema` per `PROCTOR_ENFORCEMENT_SPEC.md` §4.1 after user confirmed `continue` for `P1–P11` and proceeding atop base trackers.
**AI decisions / fixes:**
- Added `DeviceClass` (`desktop`, `mobile_tablet`) and `VmVerdict` (`clear`, `weak`, `unknown`), extended `ProctorEventType` (`multi_screen_detected`, `devtools_detected`) and `TerminationReason` (`terminated_from_other_device`), added `RefreshToken.sessionId`, `Quiz` enforcement toggles (`checkMultiScreen`, `checkVirtualMachine`, `requireNewTab`, `consoleLockdown`), and `Attempt` enforcement fields (`sessionId`, `deviceClass`, effective flags, `vmVerdict`, `deviceReport`, `activeTabId`, `flagsReviewedAt`) in `backend/prisma/schema.prisma`.
- Customized migration `20261205073847_proctor_enforcement_schema/migration.sql` so `RefreshToken.sessionId` is added nullable, backfilled with `id::text`, and then set `NOT NULL`, without referencing any newly added enum values in the same migration.
- Added temporary optional `sessionId?: string` fallback (`params.sessionId ?? randomUUID()`) in `auth.repository.ts` (`createRefreshToken`, `rotateRefreshToken`) so EN1 compiles cleanly prior to EN2 (`sid` plumbing).
- Verified `prisma migrate deploy` on both the current Postgres DB (`28/28` `RefreshToken` rows backfilled with `sessionId`) and a temporary empty DB, plus `pnpm db:generate` and `pnpm typecheck` (`0` errors).
**Files:** `backend/prisma/schema.prisma`, `backend/prisma/migrations/20261205073847_proctor_enforcement_schema/migration.sql`, `backend/src/modules/auth/auth.repository.ts`, `workflows/ai/PROCTOR_ENFORCEMENT_SPEC.md`, `backend/CLAUDE.md`.
**Follow-ups:** Proceed to `EN2` (Auth: login-session id `sid`) when user confirms continuing.

### 2026-12-05 — EN0: Discovery, baseline & amendments (`PROCTOR_ENFORCEMENT_SPEC.md`)

**Type:** fix
**What & why:** Executed module `EN0` discovery across backend auth/attempts/types and frontend layouts/proctoring/API layers, ran fresh typecheck and lint baselines, populated `PROCTOR_ENFORCEMENT_SPEC.md` §10, applied cross-spec amendments `A1–A7`, and surfaced incomplete base-tracker items plus open decisions `P1–P11` (and missing check-status-row UI pattern) before implementing `EN1+`.
**AI decisions / fixes:**
- Recorded baseline checks: `backend pnpm typecheck` (`0` errors), `frontend tsc --noEmit` (`0` errors), and `frontend pnpm run lint` (`22` pre-existing problems: `16` errors, `6` warnings).
- Mapped actual codebase facts: no route-group authenticated layout exists (`frontend/app/layout.tsx` is the sole `layout.tsx`, with page-level `<RequireAuth>` wrappers), no multi-step "check status row" UI pattern exists in the UI inventory, and base spec trackers are not yet all marked `DONE` (`quiz_service.md` `4/14`, `PROCTOR_SPEC.md` `11/12` with `P12` `OPEN`, `BULK_IMPORT_SPEC.md` `5/7`, `auth_fix.md` `12/14`).
- Applied amendments `A1–A7` across `PROCTOR_SPEC.md`, `quiz_service.md`, `auth_working.md`, `auth_fix.md`, and `backend/CLAUDE.md` with explicit pointers to `PROCTOR_ENFORCEMENT_SPEC.md`.
**Files:** `workflows/ai/PROCTOR_ENFORCEMENT_SPEC.md`, `workflows/ai/PROCTOR_SPEC.md`, `workflows/ai/quiz_service.md`, `workflows/ai/auth_working.md`, `workflows/ai/auth_fix.md`, `backend/CLAUDE.md`.
**Follow-ups:** Stop for user confirmation on base-tracker status (`PROCTOR_SPEC.md` `PM11`/`P12`, `quiz_service.md` `M4–M13`, `BULK_IMPORT_SPEC.md` `BM5–BM6`, `auth_fix.md` `AF7`/`AF13`), missing "check status row" UI design (§0.9), and `PROCTOR_ENFORCEMENT_SPEC.md` open decisions `P1–P11` before starting `EN1`.

### 2026-12-04 — AF12 & AF13 (Docs Sync): Housekeeping cron + auth docs synchronization (auth fixes)

**Type:** feature
**What & why:** Implemented the daily Postgres cleanup cron (`GET /api/internal/cleanup`), wired `vercel.json` schedule + `CRON_SECRET` production requirement, synchronized `auth_working.md` and `backend/CLAUDE.md` to match AF0–AF12, and completed automated verification checks across backend and frontend (`AF13` final preview `P7` hop count + manual browser checks still noted).
**AI decisions / fixes:**
- Created layered `src/modules/internal/internal.{repository,service,controller,routes}.ts` deleting `RefreshToken` (`expiresAt` or `revokedAt` `< 24h`, keeping recent rotation-grace tokens untouched), `IdempotencyKey` (`createdAt < 24h`), and `RateLimitBucket` (`windowStart < 24h`), mounted before `visitorMiddleware` in `src/routes/index.ts`.
- Protected `/api/internal/cleanup` with constant-time `Authorization: Bearer ${CRON_SECRET}` verification (`timingSafeEqual`), required `CRON_SECRET` in `NODE_ENV=production` inside `env.ts`, configured `0 3 * * *` cron in `backend/vercel.json`, and updated `.env.example` + `postman_collection.json`.
- Rewrote `workflows/ai/auth_working.md` and updated `backend/CLAUDE.md` (§4 directory map, §5 data model, §6 API reference, §7 env table) cleanly.
- Verified `verify_af12.ts` (`ALL_AF12_ASSERTIONS_PASSED`), backend `pnpm typecheck` (`0` errors), frontend `tsc --noEmit` (`0` errors), and targeted ESLint across all touched frontend auth files (`0` errors, `0` warnings).
**Files:** `backend/src/modules/internal/{internal.repository,internal.service,internal.controller,internal.routes}.ts`, `backend/src/{routes/index,config/env}.ts`, `backend/vercel.json`, `backend/.env.example`, `backend/tests/postman/postman_collection.json`, `workflows/ai/auth_working.md`, `workflows/ai/auth_fix.md`, `backend/CLAUDE.md`.
**Follow-ups:** Measure `P7` `trust proxy` hop count in a Vercel preview deploy with `LOG_PROXY_HEADERS=true` and run final multi-device manual checks (§11) to mark `AF7` & `AF13` 100% `DONE`.

### 2026-12-04 — AF11: Google OAuth hardening (auth fixes)

**Type:** feature
**What & why:** Hardened Google OAuth with an `HttpOnly` `oauth_state` CSRF round-trip, Google email verification checks, transactional conversion (`P8`) of unverified email accounts, frontend error banner redirects on all failures, and clean `/dashboard` redirects without `#token=` (§4.8).
**AI decisions / fixes:**
- Verified `passport-oauth2@1.8.0/lib/strategy.js` forwards string `options.state` directly into Google's authorization query before implementation.
- Updated `auth.routes.ts` (`/google`, `/google/callback`, `/google/failure`) and `auth.controller.ts` (`OAUTH_STATE_COOKIE` 600 s cookie, `safeEqualHex` state verification before Passport token exchange, redirect helper mapping `GoogleEmailUnverifiedError`, `ConflictError`, `GoogleAccountDeletedError`, and unexpected errors to `/auth?tab=login&error=<code>`, and redirecting cleanly to `${FRONTEND_URL}/dashboard`).
- Updated `GoogleStrategy` verify callback and `auth.types.ts` (`GoogleProfile.emailVerified`) plus `authService.googleOAuth` and `claimUnverifiedEmailAsGoogleTx` (`auth.repository.ts`) to require `emailVerified === true` and convert unverified email accounts in a single transaction clearing `passwordHash`, pending OTPs, and revoking all refresh tokens while setting `emailVerifiedAt`.
- Verified `pnpm typecheck`, `verify_af11.ts` (`ALL_AF11_ASSERTIONS_PASSED`), and updated `postman_collection.json`.
**Files:** `backend/src/modules/auth/{auth.types,auth.errors,auth.repository,auth.service,auth.controller,auth.routes}.ts`, `backend/tests/postman/postman_collection.json`, `workflows/ai/auth_fix.md`, `backend/CLAUDE.md`.
**Follow-ups:** Proceed to `AF12` (housekeeping cron).

### 2026-12-04 — AF10: JWT pinning, env validation, redirect hardening & env docs (auth fixes)

**Type:** feature
**What & why:** Hardened JWT signing/verification, enforced fail-fast production startup checks in `env.ts` and `mailer.ts`, tightened `?next=` redirect sanitization, and completed `.env.example` + `backend/CLAUDE.md` env documentation (§4.7).
**AI decisions / fixes:**
- Exported `JWT_ISSUER = "proctora"` and `JWT_AUDIENCE = "proctora-web"` in `auth.constants.ts` and pinned `algorithm: "HS256"` / `algorithms: ["HS256"]`, `issuer`, and `audience` in `signAccessToken` and `verifyAccessToken` (`auth.service.ts`).
- Refactored `src/config/env.ts` around exported `parseEnv` enforcing `>= 32`-char distinct `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` and required `SMTP_HOST` / `SMTP_USER` / `SMTP_PASS` / `EMAIL_FROM` when `NODE_ENV=production`; blocked mock email send inside `isProduction` in `mailer.ts`.
- Tightened `safeNextRedirect` in `frontend/lib/authFormUtils.ts` (rejecting `\`, ASCII control chars, `//`, `/\`, and non-`/` prefixes).
- Fixed `SMTP_PASS` typo and added `EMAIL_FROM`, `NEXT_PUBLIC_API_URL`, and `BACKEND_API_URL` across `.env.example` and `backend/CLAUDE.md` §7.
- Verified `pnpm typecheck` and `verify_af10.ts` (`ALL_AF10_ASSERTIONS_PASSED`).
**Files:** `backend/src/modules/auth/{auth.constants,auth.service}.ts`, `backend/src/config/env.ts`, `backend/src/core/mailer/mailer.ts`, `backend/.env.example`, `frontend/lib/authFormUtils.ts`, `workflows/ai/auth_fix.md`, `backend/CLAUDE.md`.
**Follow-ups:** Ensure production Vercel `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` are `>= 32` chars and distinct before deploying; proceed to `AF11` (Google OAuth hardening).

### 2026-12-04 — AF9: Frontend forgot/reset password UI & Google error banner mapping (auth fixes)

**Type:** feature
**What & why:** Implemented theme-matched Forgot Password (`F1`) and Reset Password (`F2`) flows inside `frontend/app/auth/page.tsx` (`/auth?tab=forgot`), extracted reusable `OtpInput` and `useResendCooldown`, added `forgotPassword`/`resetPassword` wrappers to `lib/quizApi.ts`, and mapped Google OAuth `?error=` and `?notice=password_reset` banners (`P2`, `P3`, `P9`).
**AI decisions / fixes:**
- Extracted pure helpers into `frontend/lib/authFormUtils.ts`: `validatePasswordD10` (`8..72` UTF-8 bytes), `formatCooldownMmSs`, `formatAuthApiError` (§7.4 mappings for `401`, `429 TOO_MANY_ATTEMPTS`, `429 RATE_LIMITED`, `422`, `503 SESSION_CHECK_FAILED`), `mapGoogleErrorCode`, and `safeNextRedirect`.
- Extracted `useResendCooldown` and `OtpInput` (`aria-label="Digit {i} of 6"`, auto-focus, auto-advance, paste, Backspace) in `frontend/app/auth/page.tsx` so `VerifyCodeScreen` keeps identical visual styling while `ForgotPasswordScreen` reuses the exact §10 card, inputs, `PasswordInput`, buttons, and `AuthStatusBanner` (`aria-live="polite"`).
- Wired login `"Forgot password?"` `<Link>` to `/auth?tab=forgot` carrying the typed email only in component state (never the URL), and replaced `?notice=password_reset` / `?error=` cleanly after latching the banner message.
- Verified `tsc --noEmit`, ESLint (`0` issues across `app/auth/page.tsx`, `lib/quizApi.ts`, `lib/authFormUtils.ts`), and `verify_af9.ts` (`ALL_AF9_ASSERTIONS_PASSED`).
**Files:** `frontend/lib/{authFormUtils,quizApi}.ts`, `frontend/app/auth/page.tsx`, `workflows/ai/auth_fix.md`, `backend/CLAUDE.md`.
**Follow-ups:** Proceed to `AF10` (JWT pinning, env secret/SMTP validation, redirect hardening & env docs).

### 2026-12-04 — AF8: Backend forgot/reset password API & email template (auth fixes)

**Type:** feature
**What & why:** Added 6-digit OTP password reset endpoints (`POST /api/auth/forgot-password` and `POST /api/auth/reset-password`) plus Proctora-branded reset and password-changed email templates (`P2`, `P3`).
**AI decisions / fixes:**
- Added `forgotPasswordSchema` and `resetPasswordSchema` (with `passwordSchema` 8–72 UTF-8 bytes and `confirmPassword` equality) in `auth.schema.ts`.
- Extracted shared `buildProctoraCardEmailHtml` and `sendWithLogo` in `src/core/mailer/mailer.ts` to implement `buildPasswordResetEmailHtml`, `sendPasswordResetEmail`, and best-effort `sendPasswordChangedEmail` matching §5.4 copy and the inline logo CID card.
- Added `updateResetCode`, `reserveResetCodeAttempt`, `invalidateResetCode` (preserving `resetCodeAttempts >= MAX_CODE_ATTEMPTS + 1` on lockout), `clearResetCodeSendFailure`, and single-transaction `completePasswordResetTx` (updating `passwordHash`, clearing both `resetCode*` and `loginCode*`, setting `emailVerifiedAt` if null, and revoking all active `RefreshToken` rows without `replacedByTokenId`) in `auth.repository.ts`.
- Implemented `authService.forgotPassword` (always returning `{ status: "code_sent" }`, respecting `120 s` cooldown, clearing state on SMTP error without failing) and `authService.resetPassword` (generic `401 "Invalid or expired code"`, `429 TOO_MANY_ATTEMPTS`, no tokens/cookies issued, best-effort confirmation email), wired with `P6` rate limits in `auth.routes.ts`.
- Verified `pnpm typecheck` (`0` errors) and Supertest + Postgres checks (`ALL_AF8_ASSERTIONS_PASSED`), plus updated `postman_collection.json`.
**Files:** `backend/src/core/mailer/mailer.ts`, `backend/src/modules/auth/{auth.schema,auth.repository,auth.service,auth.controller,auth.routes}.ts`, `backend/tests/postman/postman_collection.json`, `workflows/ai/auth_fix.md`, `backend/CLAUDE.md`.
**Follow-ups:** Proceed to `AF9` (frontend forgot/reset password UI + Google `?error=` banner mapping).

### 2026-12-04 — AF7 (Part 1): Auth rate limiting & 429 details alignment (auth fixes)

**Type:** feature
**What & why:** Implemented Postgres-backed IP and SHA-256-hashed email fixed-window rate limits per `P6` on auth endpoints, aligned `RateLimitedError` to emit `details.retryAfterSeconds` (`A4`), wired `429 RATE_LIMITED` UI messages across all auth forms, and added an opt-in `LOG_PROXY_HEADERS=true` diagnostic in `app.ts` to measure `P7` proxy hops before setting `trust proxy`.
**AI decisions / fixes:**
- Updated `RateLimitedError` in `src/modules/quiz/quiz.errors.ts` to `{ retryAfterSeconds }` (`A4`).
- Generalized `src/middleware/rateLimit.ts` with `rateLimitByKey`, `ipBucketKey`, and `hashEmailBucketKey` (`sha256(normalizedEmail)` so raw emails are never persisted in `RateLimitBucket`), keeping existing 1-min `rateLimit(...)` callers intact.
- Mounted `P6` IP + post-`validateBody` hashed-email limiters on `/signup`, `/login`, `/verify-code`, and `/resend-code` in `auth.routes.ts` (leaving `/refresh` intentionally unlimited).
- Updated `apiFetch` in `frontend/app/auth/page.tsx` to format `429 RATE_LIMITED` as `"Too many requests. Try again in {retryAfterSeconds} seconds."`
- Left `app.set("trust proxy", N)` unset pending Vercel preview header measurement (`LOG_PROXY_HEADERS=true` probe added in `src/app.ts`) per `P7`.
- Verified `pnpm typecheck`, `tsc --noEmit`, ESLint (`0` issues), and Supertest + Postgres rate-limit assertions (`ALL_AF7_RATE_LIMIT_ASSERTIONS_PASSED`), plus updated `postman_collection.json`.
**Files:** `backend/src/modules/quiz/quiz.errors.ts`, `backend/src/middleware/rateLimit.ts`, `backend/src/modules/auth/auth.routes.ts`, `backend/src/app.ts`, `frontend/app/auth/page.tsx`, `backend/tests/postman/postman_collection.json`, `workflows/ai/auth_fix.md`, `backend/CLAUDE.md`.
**Follow-ups:** Deploy preview with `LOG_PROXY_HEADERS=true` to record exact `trust proxy` hop count (`P7`); continue with `AF8–AF12`.

### 2026-12-04 — AF6: Email-verification enforcement & login UI hook (auth fixes)

**Type:** feature
**What & why:** Enforced `User.emailVerifiedAt` on login and re-signup so unverified email accounts cannot sign in before completing OTP verification and pending signups cannot permanently hijack unverified addresses.
**AI decisions / fixes:**
- Added `updateUnverifiedSignup` (transactionally updating password/profile and revoking active refresh tokens), `completeEmailVerification` (atomically clearing code state and setting `emailVerifiedAt`), and `clearLoginCodeSendFailure` in `auth.repository.ts`.
- Updated `authService.signup` to re-register existing unverified email rows inside `120 s` cooldown silently (`202`, identical shape) or re-send outside cooldown while deleting only rows created in the current call on SMTP failure; verified/deleted/Google accounts still return `409`.
- Updated `authService.login` after password verification to throw `EmailNotVerifiedError` (`403 EMAIL_NOT_VERIFIED` with `{ email, codeSent, retryAfterSeconds }`), auto-sending a fresh OTP when cooldown has elapsed without issuing any tokens/cookies.
- Updated `frontend/app/auth/page.tsx` (`apiFetch` preserving `code`/`details`, `VerifyCodeScreen` accepting `initialCooldownSeconds`, `LoginFormPanel` switching directly to `VerifyCodeScreen` on `EMAIL_NOT_VERIFIED`).
- Verified `pnpm typecheck`, `tsc --noEmit`, ESLint (`0` issues), and Supertest + Postgres checks (`ALL_AF6_ASSERTIONS_PASSED`), plus updated `postman_collection.json`.
**Files:** `backend/src/modules/auth/{auth.repository,auth.service}.ts`, `frontend/app/auth/page.tsx`, `backend/tests/postman/postman_collection.json`, `workflows/ai/auth_fix.md`, `backend/CLAUDE.md`.
**Follow-ups:** Proceed to `AF7` (rate limiting & `trust proxy`).

### 2026-12-04 — AF5: Backend OTP & credential security (auth fixes)

**Type:** feature
**What & why:** Hardened OTP generation/verification, login timing, email normalization, and password length enforcement across the auth module.
**AI decisions / fixes:**
- Created `src/modules/auth/auth.crypto.ts` (`generateCode` using `crypto.randomInt`, `hashCode` HMAC-SHA256 keyed by `JWT_REFRESH_SECRET` with `"email_verification"` / `"password_reset"` purpose prefixes, and `safeEqualHex` with `crypto.timingSafeEqual`).
- Added `CODE_EXPIRY_MS`, `CODE_RESEND_COOLDOWN_MS`, `MAX_CODE_ATTEMPTS`, `PASSWORD_MIN_LENGTH`, `PASSWORD_MAX_BYTES = 72`, and `BCRYPT_ROUNDS = 12` to `auth.constants.ts`.
- Added `TooManyAttemptsError` (`429 TOO_MANY_ATTEMPTS`) and `EmailNotVerifiedError` (`403 EMAIL_NOT_VERIFIED`) to `auth.errors.ts`.
- Added `normalizedEmailSchema` (`trim().toLowerCase()`) across all auth schemas (`signup`, `login`, `verifyCode`, `resendCode`) and `passwordSchema` (`8..72` UTF-8 bytes) to `signupSchema` in `auth.schema.ts`.
- Added race-safe atomic `reserveLoginCodeAttempt` and `invalidateLoginCode` (which clears `loginCode` / `loginCodeExpiresAt` without resetting `loginCodeAttempts` so concurrent guesses cannot bypass the 5-attempt lock-out), added `DUMMY_HASH` cost-12 bcrypt comparison in `login` returning identical generic `401` for unknown/deleted/wrong-password, removed unused `ip`/`userAgent` from `authService.signup`, and switched `resendCode` to `generateCode()` + `hashCode()`.
- Verified `pnpm typecheck` (`0` errors), zero `Math.random` in `src/modules/auth`, and Supertest + Postgres checks (`ALL_AF5_ASSERTIONS_PASSED`), plus updated `postman_collection.json`.
**Files:** `backend/src/modules/auth/{auth.constants,auth.crypto,auth.errors,auth.schema,auth.repository,auth.controller,auth.service}.ts`, `backend/tests/postman/postman_collection.json`, `workflows/ai/auth_fix.md`, `backend/CLAUDE.md`.
**Follow-ups:** Proceed to `AF6` (email-verification enforcement + login UI hook).

### 2026-12-04 — AF4: Cookie-only logout fix (auth fixes)

**Type:** fix
**What & why:** Removed `requireAuth` from `POST /api/auth/logout` and marked `authApi.logout()` as `auth: false` so users with expired/missing access tokens can always revoke their `refresh_token` and clear both `refresh_token` and `proctora_session` cookies cleanly.
**AI decisions / fixes:**
- Updated `backend/src/modules/auth/auth.routes.ts` to drop `requireAuth` on `/logout`.
- Replaced dynamic `import("./auth.repository.js")` inside `authService.logout` with `authRepo.hashToken`.
- Updated `frontend/lib/quizApi.ts` `authApi.logout()` to pass `auth: false, skipAuthRedirect: true`.
- Verified `pnpm typecheck`, `tsc --noEmit`, ESLint, and Supertest checks (`ALL_AF4_ASSERTIONS_PASSED`), plus updated `postman_collection.json`.
**Files:** `backend/src/modules/auth/{auth.routes,auth.service,auth.controller}.ts`, `frontend/lib/quizApi.ts`, `backend/tests/postman/postman_collection.json`, `workflows/ai/auth_fix.md`, `backend/CLAUDE.md`.
**Follow-ups:** Proceed to `AF5` (backend OTP & credential security).

### 2026-12-04 — AF3: Frontend refresh race fix & guards (auth fixes)

**Type:** feature
**What & why:** Hardened frontend refresh & session checks in `lib/api.ts`, `lib/auth.ts`, `RequireAuth.tsx`, `Navbar.tsx`, `app/auth/page.tsx`, `app/page.tsx`, and `app/dashboard/page.tsx` so transient failures, concurrent callers, cross-tab reloads, and `keepalive` flushes never trigger false logouts.
**AI decisions / fixes:**
- Exported `REFRESH_RETRY_DELAYS_MS = [300, 600, 1200]`, `REFRESH_LOCK_NAME = "proctora-refresh"`, and `SessionCheckFailed`.
- Updated `silentRefresh()` to serialize across tabs via `navigator.locks.request` (with safe fallback), share a single `refreshPromise` cleared in `.finally()`, clear session ONLY on `401`/`403`, and retry 3 times (`300/600/1200 ms`) before throwing `SessionCheckFailed`.
- Updated `performRequest()` to convert `SessionCheckFailed` into `ApiError(503, "SESSION_CHECK_FAILED")` without clearing/redirecting, and restricted `keepalive: true` requests to `getAccessToken()` only (no refresh, no 401 retry, no redirect).
- Updated `RequireAuth.tsx` and `DashboardPage` with `"error"` + Retry (`ErrorState`) UI, and guarded `Navbar.tsx`, `app/auth/page.tsx`, and `app/page.tsx` against `SessionCheckFailed`.
- Verified `tsc --noEmit` (`0` errors), ESLint (`0` issues across modified files), and runtime assertions in `verify_af3.ts`.
**Files:** `frontend/lib/{auth,api}.ts`, `frontend/components/ui/RequireAuth.tsx`, `frontend/components/Navbar.tsx`, `frontend/app/{page,auth/page,dashboard/page}.tsx`, `workflows/ai/auth_fix.md`, `backend/CLAUDE.md`.
**Follow-ups:** Proceed to `AF4` (cookie-only logout without `requireAuth`).

### 2026-12-04 — AF2: Backend refresh-rotation race fix (auth fixes)

**Type:** feature
**What & why:** Eliminated false logouts during concurrent or retried `/api/auth/refresh` requests by introducing a race-safe conditional token rotation with a `15 s` (`REFRESH_REUSE_GRACE_MS`) grace window for rotation-revoked tokens, while strictly rejecting logout-revoked and expired tokens and never clearing cookies on refresh failure.
**AI decisions / fixes:**
- Created `src/modules/auth/auth.constants.ts` (`REFRESH_REUSE_GRACE_MS = 15_000`).
- Replaced `findValidRefreshToken` with `findRefreshTokenByRaw` (returns revoked rows so grace checks can inspect `revokedAt` & `replacedByTokenId`) and rewrote `rotateRefreshToken` using atomic conditional `updateMany({ where: { id: oldTokenId, revokedAt: null } })` + linking `replacedByTokenId`.
- Updated `authService.refreshTokens` per `auth_fix.md` §4.1 so concurrent losers and <15s replays receive fresh tokens while logout-revoked rows (`replacedByTokenId == null`) and expired grace rows return 401 without clearing cookies.
- Verified `pnpm typecheck` (`0` errors) and Supertest + live Postgres checks (`ALL_AF2_ASSERTIONS_PASSED`: sequential <15s 200/200, >15s 401, logout-revoked <15s 401, `Promise.all` concurrent 200/200 with single `replacedByTokenId`, and zero `Set-Cookie` on 401), plus updated `postman_collection.json`.
**Files:** `backend/src/modules/auth/{auth.constants,auth.repository,auth.service}.ts`, `backend/tests/postman/postman_collection.json`, `workflows/ai/auth_fix.md`, `backend/CLAUDE.md`.
**Follow-ups:** Proceed to `AF3` (frontend refresh retry/Web Locks, `SessionCheckFailed`, `keepalive` guard, and caller error states).

### 2026-12-04 — AF1: Prisma schema & migration (auth fixes)

**Type:** feature
**What & why:** Added additive auth-fix columns (`RefreshToken.replacedByTokenId`, `User.emailVerifiedAt`, `loginCodeAttempts`, `resetCodeHash`, `resetCodeExpiresAt`, `resetCodeLastSentAt`, `resetCodeAttempts`), lowercase-normalized existing user emails after a case-collision abort guard, and backfilled `emailVerifiedAt` per `P4`.
**AI decisions / fixes:**
- Kept `RefreshToken.replacedByTokenId` as a plain nullable `String?` scalar (rather than a self-relation FK) so future `AF12` cleanup deletes cannot hit FK restrict errors.
- Committed `prisma/migrations/20261204163500_auth_fix_schema/migration.sql` running steps in order: (1) PL/pgSQL collision abort guard (`SELECT lower("email") ... HAVING count(*) > 1`), (2) `UPDATE "User" SET "email" = lower("email")`, (3) `ALTER TABLE` column additions, (4) `emailVerifiedAt = createdAt` for `oauthProvider = 'google'` (leaving existing email-provider users `NULL` so they verify once at next login).
- Verified migration against both an empty test DB (`proctora_af1_test`, plus verified collision abort using `Case@Collision.edu` / `case@collision.edu`, then dropped test DB) and local DB (`proctora`), regenerated Prisma Client (`7.10.0`), and confirmed `pnpm typecheck` exits `0`.
**Files:** `backend/prisma/schema.prisma`, `backend/prisma/migrations/20261204163500_auth_fix_schema/migration.sql`, `workflows/ai/auth_fix.md`, `backend/CLAUDE.md`.
**Follow-ups:** Deploy this additive migration to production Postgres before shipping `AF2+` backend code; next module is `AF2` (backend refresh-rotation race fix).

### 2026-12-04 — AF0: Auth fix discovery, baseline, theme inventory & amendments

**Type:** docs
**What & why:** Completed `AF0` of [`auth_fix.md`](../workflows/ai/auth_fix.md), discovering exact auth/frontend/rate-limit symbols, documenting the existing `app/auth/page.tsx` theme inventory in §10, recording baseline typecheck/lint, and applying spec amendments `A1–A5`.
**AI decisions / fixes:**
- Audited every caller of `getValidToken` / `silentRefresh`: `lib/api.ts`, `RequireAuth.tsx`, `Navbar.tsx`, `app/auth/page.tsx`, `app/page.tsx`, and `app/dashboard/page.tsx` (`app/page.tsx` and `app/dashboard/page.tsx` must also tolerate `SessionCheckFailed` in AF3).
- Recorded `rateLimit.ts` signature (`req.user!.id` hardcoded, 1-min fixed window) and `RateLimitedError` (`details.retryAfter` currently differs from A4 `details.retryAfterSeconds`, to be aligned in AF7).
- Recorded full React theme inventory from `frontend/app/auth/page.tsx` (all required controls — standalone `VerifyCodeScreen` card, `AuthStatusBanner`, `PasswordInput`, OTP boxes, primary/link buttons, cooldown text — already exist cleanly).
- Noted missing frontend test runner in `frontend/package.json` for `P10` confirmation.
**Files:** `workflows/ai/auth_fix.md`, `workflows/ai/auth_working.md`, `workflows/ai/quiz_service.md`, `workflows/ai/PROCTOR_SPEC.md`, `backend/CLAUDE.md`.
**Follow-ups:** User must confirm open decisions `P1–P11` (including test-runner choice for frontend tests) before `AF1`, `AF3`, `AF4`, `AF7`, or `AF10` starts.

### 2026-12-04 — BM4: Allowed emails/domains import + list manager (bulk import feature)

**Type:** feature
**What & why:** Added `"Import domains"` and `"Import emails"` dialogs (`ListImportDialog`) and the searchable, 50-per-page `AccessListManager` to Step 1 of `QuizBuilder` (create & edit), updating builder state only without separate API calls.
**AI decisions / fixes:**
- Preserved `settings.allowedEmailDomainsText` / `settings.allowedEmailsText` and inputs `#quiz-domains` / `#quiz-emails` as the single source of truth (`buildSettingsPayloadFrom`), keeping `validateSettings`, `jumpToIssue`, and edit-mode `PATCH` whole-array replacement + 409 `REVISION_CONFLICT` intact.
- `AccessListManager` displays entry counts, case-insensitive search, 50-per-page paging, `"pattern"` pills on wildcard entries, single-entry `×` removal, `"Clear all"` behind `ConfirmDialog`, and `"Import domains"` / `"Import emails"` triggers.
- `ListImportDialog` renders §5.2 summary counts, workbook/single-sheet routing info, scrollable new-entry preview with `"pattern"` pills, and blocks Confirm via `checkQuizPayloadSize` if exceeding the `2 MB` JSON limit.
- Verified `tsc --noEmit` and ESLint (`0` errors, `0` warnings).
**Files:** `frontend/components/quiz/import/{AccessListManager,ListImportDialog}.tsx`, `frontend/components/quiz/QuizBuilder.tsx`, `workflows/ai/BULK_IMPORT_SPEC.md`, `backend/CLAUDE.md`.
**Follow-ups:** Proceed to `BM5` (`"Import questions"` dialog + append-in-order + edit-mode batch add-questions wiring).

### 2026-12-04 — BM3: Shared import UI shell, format guide & templates (bulk import feature)

**Type:** feature
**What & why:** Created the reusable accessible modal shell (`ImportDialog`), collapsible `FormatGuide`, `ImportErrorView`, and browser Blob download helpers (`downloadFile.ts`) per `BULK_IMPORT_SPEC.md` §7.
**AI decisions / fixes:**
- `ImportDialog` implements `idle` → `parsing` (yields 1 `requestAnimationFrame` so `"Parsing…"` paints) → `preview`, focus-traps Tab/Shift+Tab, closes on `Esc`, restores opener focus, announces results via `aria-live="polite"`, and disables Confirm whenever errors or `validateConfirm` blockers exist.
- `FormatGuide` surfaces the exact §7.2 copy, example table from `TEMPLATE_DATA`, rules summary, and one-click BOM CSV + multi-sheet `proctora-import-template.xlsx` downloads.
- `ImportErrorView` displays `"N problems found. Nothing was imported."`, caps visible items at `IMPORT_MAX_ERRORS_SHOWN` (100), and exports all errors as `import-errors.csv` (`sheet,row,column,value,message`).
- Verified `tsc --noEmit` and ESLint (`0` errors, `0` warnings across all 4 components).
**Files:** `frontend/components/quiz/import/{ImportDialog,FormatGuide,ImportErrorView}.tsx`, `frontend/components/quiz/import/downloadFile.ts`, `workflows/ai/BULK_IMPORT_SPEC.md`, `backend/CLAUDE.md`.
**Follow-ups:** Proceed to `BM4` (allowed emails/domains import dialogs + 50-per-page list manager in `QuizBuilder`).

### 2026-12-04 — BM2: Pure browser import core library (bulk import feature)

**Type:** feature
**What & why:** Implemented the React-free client-side parsing, routing, validation, template generation, and payload-size library under `frontend/lib/import/`, reusing updated shared validators in `frontend/lib/quizValidation.ts`.
**AI decisions / fixes:**
- Installed `papaparse@^5.7.1` (`@types/papaparse`) and SheetJS CE `0.20.3` pinned directly to `https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz` (never npm `xlsx`).
- Extended `frontend/lib/quizValidation.ts` with `normalizeDomainEntry`, `isValidDomainEntry` (exact + P3 wildcard), and `isValidEmail` (Zod 4 `z.email()` semantics) so both manual builder entry (A2) and `listImport.ts` share the exact same validators; `questionImport.ts` reuses `validateQuestions` and `MULTI_MIN_CORRECT`/`MULTI_MAX_CORRECT`.
- Preserved real 1-based spreadsheet row numbers (`range.s.r + idx + 1`) and displayed text (`raw: false`) via dynamic `import("xlsx")`, enforced all §3.2 caps + `2mb` `SERVER_QUIZ_JSON_LIMIT_BYTES` payload checks, and generated all CSV/XLSX templates from a single `TEMPLATE_DATA` constant.
- Verified `tsc --noEmit`, targeted ESLint (`0` problems), and end-to-end assertions including `.xlsx`, `.xls`, `B3` row offsets, invalid UTF-8, delimiter guessing, wildcards, and full template round-trips.
**Files:** `frontend/package.json`, `frontend/lib/quizValidation.ts`, `frontend/lib/import/{types,constants,normalize,readFile,parseCsv,parseWorkbook,route,listImport,questionImport,templates,payloadSize,index}.ts`, `workflows/ai/BULK_IMPORT_SPEC.md`, `backend/CLAUDE.md`.
**Follow-ups:** Proceed to `BM3` (shared import modal shell, format guide, error table & CSV report export).

### 2026-12-04 — BM1: Backend wildcard domain support (bulk import feature)

**Type:** feature
**What & why:** Implemented wildcard email-domain pattern validation and eligibility matching (`*.base` matching any subdomain depth, never the base domain itself) across all quiz authoring, schema, and discovery paths per `BULK_IMPORT_SPEC.md` §8.
**AI decisions / fixes:**
- Added `normalizeDomainEntry`, `isValidDomainEntry` (ASCII hostname validation, base ≥ 2 labels, `*` allowed only as full first label), and `matchesDomainEntry` in `src/modules/quiz/access.ts`, wiring `isEligible` to call `matchesDomainEntry`.
- Added `AllowedEmailDomainSchema` normalization & refinement in `quiz.schema.ts`, `validateAllowedEmailDomains` in `quiz.service.ts`, and `validateQuizSettingsBody` in `quiz.controller.ts` so invalid domains/wildcards return HTTP `422 VALIDATION_ERROR`.
- Replaced inline Prisma `{ allowedEmailDomains: { has: domain } }` filtering in `quiz.discovery.repository.ts` (`listPublicQuizCandidates`) with `isEligible` filtering inside `QuizDiscoveryService.listPublicQuizzes` so every eligibility path shares the single matcher.
- Updated `tests/postman/postman_collection.json` with valid & 422 wildcard domain requests and verified `pnpm typecheck` passes (`0` errors) plus `tsx` assertions on all P3 cases.
**Files:** `backend/src/modules/quiz/{access,quiz.schema,quiz.service,quiz.controller,quiz.discovery.repository,quiz.discovery.service}.ts`, `backend/tests/postman/postman_collection.json`, `workflows/ai/BULK_IMPORT_SPEC.md`, `backend/CLAUDE.md`.
**Follow-ups:** Proceed to `BM2` (pure frontend import core library).

### 2026-12-04 — BM0: Discovery, baseline & amendments (bulk import feature)

**Type:** docs
**What & why:** Completed BM0 discovery and conformance checks for [`BULK_IMPORT_SPEC.md`](../workflows/ai/BULK_IMPORT_SPEC.md), verified base spec trackers, recorded codebase baseline and contracts in §11, and applied amendments A1–A5.
**AI decisions / fixes:**
- Verified `PROCTOR_SPEC.md` (`PM0–PM10` DONE; `PM11` NOT STARTED per user test-runner skip Q3) and `quiz_service.md` (`M0–M3` DONE; `M4–M12` code-complete and typechecking cleanly though still labeled `IN PROGRESS`; `M13` NOT STARTED).
- Recorded frontend/backend discovery in `BULK_IMPORT_SPEC.md` §11: plain TypeScript validators in `frontend/lib/quizValidation.ts` (no Zod in `frontend/package.json`), no frontend unit-test runner installed, `QuizBuilder.tsx` create/edit save flows, whole-array replacement on `PATCH /api/quizzes/:id`, `2mb` JSON limit on `/api/quizzes` and `/api/attempts`, missing server hostname validation on `allowedEmailDomains` (`z.array(z.string())`), and inline Prisma `{ allowedEmailDomains: { has: domain } }` filter in `quiz.discovery.repository.ts`.
- Recorded baselines: backend `pnpm typecheck` passes (0 errors), frontend `tsc --noEmit` passes (0 errors), frontend `pnpm run lint` fails with 21 pre-existing problems (15 errors, 6 warnings; 0 issues on `QuizBuilder.tsx` / `quizValidation.ts`).
- Applied A1–A5 across `workflows/ai/quiz_service.md` and `backend/CLAUDE.md`.
**Files:** `workflows/ai/BULK_IMPORT_SPEC.md`, `workflows/ai/quiz_service.md`, `backend/CLAUDE.md`.
**Follow-ups:** User must confirm open decisions `P1–P10` (and base tracker / frontend test-runner status) before BM1 or BM2 starts.

### 2026-12-02 — PM10: Creator analytics UI (proctoring feature)

**Type:** feature
**What & why:** Updated `/dashboard/quizzes/[id]/results` with proctoring warning counts, `"Terminated by proctoring"` badges, forensic event timeline showing `counted` and `detail` (modeled on `proctorui_v1`), and the `"Dismiss flag and grant another attempt"` action behind `ConfirmDialog` with 409/404 handling.
**AI decisions / fixes:**
- Updated `CreatorQuizResultsPage` attempt table to display `violationCount / maxViolations`, `"Terminated by proctoring"`, and `"Flag dismissed"` badges.
- Updated Attempt Detail modal to show proctor mode, warning counts, timeline nodes styled after `proctora_educator_integrity_review_override_center` (showing `Counted` vs `Not counted` and `ev.detail` monospace pill), and the review card rendering `"Dismiss flag and grant another attempt"` only when `proctorFlagged && !flagDismissedAt`, confirming via `ConfirmDialog` and displaying `flagDismissedAt` afterwards.
- Mapped `PROCTOR_REVIEW_ALREADY_DONE` / `PROCTOR_REVIEW_NOT_APPLICABLE` (409) and non-owner 404s to explicit inline alerts.
- Verified backend `pnpm typecheck` (0 errors), frontend `tsc --noEmit` (0 errors), and `npm run lint` (21 problems — 15 errors, 6 warnings, zero new issues over baseline).
**Files:** `frontend/app/dashboard/quizzes/[id]/results/page.tsx`, `workflows/ai/PROCTOR_SPEC.md`, `backend/CLAUDE.md`.
**Follow-ups:** `PM11` remains `NOT STARTED` (`P12` frontend unit-test runner intentionally skipped by user).

### 2026-12-02 — PM9: Taking-page integration (proctoring feature)

**Type:** feature
**What & why:** Created `ProctorBadge`, `ProctorOverlay`, and `TerminatedScreen` components aligned with `proctorui_v1` styling and `PROCTOR_SPEC.md` §6.4–§6.7 copy, integrated `useProctor` into the quiz-taking workspace and `/attempts/[attemptId]` route, and surfaced `terminationReason` on result and attempt-history pages.
**AI decisions / fixes:**
- `ProctorOverlay.tsx` adapts `proctora_in_exam_violation_warning_re_entry_gate` layout without webcam/Summon Proctor/Void items, keeps the live server countdown visible in its top header, shows `"Recording…"` until the server count arrives, and uses `100dvh` + `overscroll-none` + safe-area padding + `>=48px` `touch-manipulation` controls.
- `QuizTakingWorkspace.tsx` unmounts all question/option DOM in `gate` and `warning` states and renders non-informative blurred placeholders while preserving React quiz progress and autosave timers.
- `app/attempts/[attemptId]/page.tsx` gates legacy passive listeners strictly to non-proctored attempts (`attempt.proctor === null`), renders `TerminatedScreen` when `terminated`, and calls `proctor.releaseForFinish()` on submit/expiry prior to routing so listener removal precedes `exitAppFullscreen()`.
- Verified `tsc --noEmit` (0 errors) and `npm run lint` (0 new issues over 21-problem baseline).
**Files:** `frontend/components/proctor/ProctorBadge.tsx`, `frontend/components/proctor/ProctorOverlay.tsx`, `frontend/components/proctor/TerminatedScreen.tsx`, `frontend/components/quiz/QuizTakingWorkspace.tsx`, `frontend/app/attempts/[attemptId]/page.tsx`, `frontend/app/attempts/[attemptId]/result/page.tsx`, `frontend/app/dashboard/attempts/page.tsx`, `workflows/ai/PROCTOR_SPEC.md`, `backend/CLAUDE.md`.
**Follow-ups:** Proceed to PM10 (creator analytics proctoring timeline, termination badge, and flag dismissal + grant UI).

### 2026-12-02 — PM8: Builder settings UI & rules/acknowledgment screen (proctoring feature)

**Type:** feature
**What & why:** Added the live Proctoring toggle + `maxViolations` field (`1–10`, prefilled `3`) in `QuizBuilder`, created `RulesScreen.tsx` modeled on `proctorui_v1` with §6.7 copy and single acknowledgment checkbox, and wired `/q/[slug]/page.tsx` to request fullscreen synchronously before starting proctored attempts.
**AI decisions / fixes:**
- Extended `BuilderSettingsInput` and `validateSettings` in `quizValidation.ts`; when `proctoringEnabled` is off, `maxViolations` is omitted from payloads (`QuizBuilder.tsx`). Live settings save directly on edit without re-publishing.
- Created `frontend/components/proctor/RulesScreen.tsx` matching `proctorui_v1` layout/tokens while stripping webcam/WebSocket/extra-checkbox items and rendering §6.7 rules, strike limit, unsupported-device notice (`useSyncExternalStore` over `isFullscreenSupported()`), and `"I understand and agree."` checkbox.
- Updated `frontend/app/q/[slug]/page.tsx` to preserve bodyless `startAttempt` on non-proctored quizzes and run `requestAppFullscreen()` → `startAttempt(..., { fullscreenSupported, proctoringAcknowledged: true })` → `markProctorStartHandoff` on proctored quizzes.
- Verified `tsc --noEmit` (0 errors) and `npm run lint` (0 new issues over 21-problem baseline).
**Files:** `frontend/lib/quizValidation.ts`, `frontend/components/quiz/QuizBuilder.tsx`, `frontend/components/proctor/RulesScreen.tsx`, `frontend/app/q/[slug]/page.tsx`, `workflows/ai/PROCTOR_SPEC.md`, `backend/CLAUDE.md`.
**Follow-ups:** Proceed to PM9 (taking-page integration with `ProctorBadge`, `ProctorOverlay`, `TerminatedScreen`, and `terminationReason` display).

### 2026-12-02 — PM7: Frontend proctor core library (proctoring feature)

**Type:** feature
**What & why:** Added `keepalive` support to `frontend/lib/api.ts`, updated typed payloads and `quizCreatorApi` / `quizTakerApi` for all PM3–PM6 contracts, and implemented `frontend/lib/proctor/{fullscreen,keyGuard,wakeLock,reporter,useProctor}.ts`.
**AI decisions / fixes:**
- `fullscreen.ts`: detects standard + `webkit` fullscreen support, calls `requestFullscreen({ navigationUI: "hide" })` synchronously inside tap handlers, exits cleanly, and manages `sessionStorage` Start-tap handoff flags (with a 1500ms in-memory grace window for StrictMode double-mounts).
- `keyGuard.ts`: classifies `function`, `ctrl_meta`, `alt`, and `printscreen` keys per §4.3/P11, ignores repeats and bare modifiers, allows unmodified `Tab`/`Enter`/`Space`/arrows, re-requests fullscreen synchronously in Q18 cases, and deduplicates `PrintScreen` keydown/keyup.
- `reporter.ts`: single-in-flight FIFO queue using `quizTakerApi.recordEvent` (only `lib/api.ts` calls `fetch`), reuses `eventId` across `1s / 2s / 4s / 8s / 10s` retries, stops & notifies on 409 `ATTEMPT_NOT_ACTIVE`/`ATTEMPT_EXPIRED`, and flushes with `keepalive: true` on `hidden` / `pagehide`.
- `wakeLock.ts` & `useProctor.ts`: silent Wake Lock lifecycle + §6.4 state machine (`inert | gate | running | warning | terminated`), removing listeners before `exitAppFullscreen()`.
- Verified `tsc --noEmit` (0 errors) and `npm run lint` (0 new errors/warnings; baseline 21 problems unchanged, 0 issues in touched files).
**Files:** `frontend/lib/api.ts`, `frontend/lib/types.ts`, `frontend/lib/quizApi.ts`, `frontend/lib/proctor/fullscreen.ts`, `frontend/lib/proctor/keyGuard.ts`, `frontend/lib/proctor/wakeLock.ts`, `frontend/lib/proctor/reporter.ts`, `frontend/lib/proctor/useProctor.ts`, `workflows/ai/PROCTOR_SPEC.md`, `backend/CLAUDE.md`.
**Follow-ups:** Proceed to PM8 (QuizBuilder proctoring settings + RulesScreen on `/q/[slug]`).

### 2026-12-02 — PM6: Results, creator fields & review/grant API (proctoring feature)

**Type:** feature
**What & why:** Added `terminationReason` to taker results and attempt history, added proctoring counters/flags and `events` timeline (`counted`, `detail`) to creator list & detail analytics, implemented `POST /api/quizzes/:id/attempts/:attemptId/proctor-review` to dismiss flags and grant an extra attempt, and made `startAttempt` and `getQuizBySlug` grant-aware.
**AI decisions / fixes:**
- Added `ProctorReviewNotApplicableError` (409 `PROCTOR_REVIEW_NOT_APPLICABLE`) and `ProctorReviewAlreadyDoneError` (409 `PROCTOR_REVIEW_ALREADY_DONE`) in `quiz.errors.ts`.
- Updated `QuizAnalyticsRepository.dismissFlagAndGrantAttempt` to verify quiz ownership (`404` for non-owners), row-lock the attempt (`FOR UPDATE`, `404` if not in quiz), enforce `proctorFlagged = true` and `flagDismissedAt = null`, stamp `flagDismissedAt`, and upsert `AttemptGrant` (`extraAttempts + 1`) only when `quiz.maxAttempts !== null`.
- Wired `POST /api/quizzes/:id/attempts/:attemptId/proctor-review` under `quizWriteLimit` with `ProctorReviewBodySchema` (`422` validation); `QuizAnalyticsService.getQuizAttemptDetail` emits both `events` (§5.5) and `proctorEvents` (backward-compatible until PM10) with `detail` & `counted`.
- Updated `AttemptRepository.startOrResumeAttempt` and `QuizDiscoveryService.getQuizBySlug` (`maxAttempts`, `canStart`) to compute `allowedAttempts = maxAttempts + (AttemptGrant.extraAttempts ?? 0)`.
- Updated `tests/postman/postman_collection.json` and verified `pnpm typecheck` passes cleanly.
**Files:** `backend/src/modules/quiz/quiz.errors.ts`, `backend/src/modules/attempts/attempt.service.ts`, `backend/src/modules/attempts/attempt.controller.ts`, `backend/src/modules/attempts/attempt.repository.ts`, `backend/src/modules/quiz/quiz.discovery.repository.ts`, `backend/src/modules/quiz/quiz.discovery.service.ts`, `backend/src/modules/quiz/quiz.analytics.repository.ts`, `backend/src/modules/quiz/quiz.analytics.service.ts`, `backend/src/modules/quiz/quiz.analytics.controller.ts`, `backend/src/modules/quiz/quiz.routes.ts`, `backend/tests/postman/postman_collection.json`, `workflows/ai/PROCTOR_SPEC.md`, `backend/CLAUDE.md`.
**Follow-ups:** Proceed to PM7 (frontend proctor core library).

### 2026-12-02 — PM5: Violation reporting & termination API (proctoring feature)

**Type:** feature
**What & why:** Replaced `POST /api/attempts/:attemptId/events` with row-locked transactional processing supporting `eventId` idempotency, mode-specific counting and 2s coalescing (`proctorRules`), auto-submit termination on `(maxViolations + 1)`th violation, and the HTTP 200 response shape from §5.2.
**AI decisions / fixes:**
- Validated bodies with `ProctorEventsBodySchema` (`QuizValidationError` 422 on invalid/missing/extra `detail` or invalid UUIDs) and required `eventId` inside the transaction only when `attempt.proctorMode !== null` (`eventId` remains optional for non-proctored attempts).
- Acquired `SELECT id FROM "Attempt" ... FOR UPDATE` inside `prisma.$transaction`, checked lazy expiry and `status !== 'in_progress'` first (returning tagged outcomes so expiry commits aren't rolled back before throwing `409 ATTEMPT_EXPIRED` / `ATTEMPT_NOT_ACTIVE`), checked `ProctorEvent` `(attemptId, clientEventId)` uniqueness for `duplicate: true`, evaluated `classifyDetail` / `isCountable` / `shouldCount`, incremented `violationCount` and `lastCountedViolationAt`, inserted append-only `ProctorEvent`, and finalized via shared `finalizeAttemptInTx` (`WHERE status = 'in_progress'`, `terminationReason = 'proctor_violation_limit'`, `proctorFlagged = true`) when `shouldTerminate` holds.
- Updated `AttemptController.addProctorEvent` to return HTTP `200`, updated `tests/postman/postman_collection.json`, and verified `pnpm typecheck` passes cleanly.
**Files:** `backend/src/modules/attempts/attempt.controller.ts`, `backend/src/modules/attempts/attempt.service.ts`, `backend/src/modules/attempts/attempt.repository.ts`, `backend/tests/postman/postman_collection.json`, `workflows/ai/PROCTOR_SPEC.md`, `backend/CLAUDE.md`.
**Follow-ups:** Proceed to PM6 (result/history/creator payload fields, `proctor-review` route, and grant-aware attempt limits).

### 2026-12-02 — PM4: Attempt start & payload changes (proctoring feature)

**Type:** feature
**What & why:** Updated `POST /api/quizzes/:id/attempts` to validate `StartAttemptBodySchema` against `Quiz.proctoringEnabled`, capture `proctorMode` (`fullscreen` / `monitor_only`) and `maxViolations` on attempt creation (leaving resumed attempts unchanged), and added `TakerAttempt.proctor` to active attempt payloads.
**AI decisions / fixes:**
- Validated `req.body ?? {}` in `AttemptController.startAttempt` using `StartAttemptBodySchema` (`422 VALIDATION_ERROR` via `QuizValidationError`), keeping empty POST requests working for non-proctored quizzes.
- Enforced inside `AttemptRepository.startOrResumeAttempt` that proctored quizzes require `fullscreenSupported` and `proctoringAcknowledged: true` (`422`) while non-proctored quizzes forbid those fields (`422`), captured `proctorMode` & `maxViolations` only on `tx.attempt.create`, and returned existing resumed attempts without recomputing mode/counters.
- Added `proctor: { mode, violationCount, maxViolations } | null` to `AttemptService.buildTakerAttempt` with no events or flag fields exposed.
- Updated `tests/postman/postman_collection.json` (`Start or Resume Attempt (Proctored)`) and verified `pnpm typecheck` passes.
**Files:** `backend/src/modules/attempts/attempt.controller.ts`, `backend/src/modules/attempts/attempt.service.ts`, `backend/src/modules/attempts/attempt.repository.ts`, `backend/tests/postman/postman_collection.json`, `workflows/ai/PROCTOR_SPEC.md`, `backend/CLAUDE.md`.
**Follow-ups:** Proceed to PM5 (`POST /api/attempts/:attemptId/events` violation reporting, coalescing, idempotency, and termination).

### 2026-12-02 — PM3: Quiz proctoring settings API (proctoring feature)

**Type:** feature
**What & why:** Added `proctoringEnabled` and `maxViolations` to quiz authoring create/patch/list/get flows with merged-state 422 validation, and added `proctored` / `maxViolations` to `TakerQuizInfo`.
**AI decisions / fixes:**
- Added optional `proctoringEnabled` and `maxViolations` to `SettingsBase` in `quiz.schema.ts` and validated the merged state (stored settings + patch body) in `QuizService` via `resolveProctorSettings`, throwing `QuizValidationError` (422) if `maxViolations` is missing or outside `[MAX_VIOLATIONS_MIN, MAX_VIOLATIONS_MAX]` when enabled, or present when disabled, and clearing `maxViolations = null` whenever `proctoringEnabled` is set to `false`.
- Kept `proctoringEnabled` / `maxViolations` as live fields (outside `QuizVersion.snapshot`); `PATCH` checks optimistic concurrency via `assertRevision` and increments `revision`, matching access fields (`listedPublicly`, allow-lists) on `hasUnpublishedChanges`.
- Extended `QuizRepository.listForOwner` and `QuizDiscoveryRepository.findPublishedBySlug` / `QuizDiscoveryService.getQuizBySlug` (`proctored`, `maxViolations`).
- Updated `tests/postman/postman_collection.json` with proctoring update coverage and `pnpm typecheck` passes cleanly.
**Files:** `backend/src/modules/quiz/quiz.schema.ts`, `backend/src/modules/quiz/quiz.repository.ts`, `backend/src/modules/quiz/quiz.service.ts`, `backend/src/modules/quiz/quiz.discovery.repository.ts`, `backend/src/modules/quiz/quiz.discovery.service.ts`, `backend/tests/postman/postman_collection.json`, `workflows/ai/PROCTOR_SPEC.md`, `backend/CLAUDE.md`.
**Follow-ups:** Proceed to PM4 (attempt start & `TakerAttempt.proctor` payload changes).

### 2026-12-02 — PM2: Proctor rules, constants & schemas (proctoring feature)

**Type:** feature
**What & why:** Implemented pure proctoring rule helpers, shared proctoring constants, and strict Zod request validation schemas under `src/modules/attempts/`.
**AI decisions / fixes:**
- Defined `MAX_VIOLATIONS_MIN = 1`, `MAX_VIOLATIONS_MAX = 10`, `DEFAULT_MAX_VIOLATIONS = 3`, `VIOLATION_COALESCE_MS = 2000`, `PROCTOR_DETAIL_REGEX`, `PROCTOR_EVENT_TYPES`, and `PROCTOR_MODES` in `proctor.constants.ts`.
- Implemented pure functions in `proctorRules.ts` (`classifyDetail`, `isCountable`, `shouldCount`, `shouldTerminate`) with zero Express/Prisma imports, enforcing the §4.2 countability matrix across `fullscreen` and `fallback` modes and inclusive boundary behavior on `VIOLATION_COALESCE_MS`.
- Added strict Zod schemas (`ProctorEventsBodySchema`, `StartAttemptBodySchema`, `ProctorReviewBodySchema`, `MaxViolationsValueSchema`) in `proctor.schema.ts`.
- Verified `pnpm typecheck` passes with 0 errors.
**Files:** `backend/src/modules/attempts/proctor.constants.ts`, `backend/src/modules/attempts/proctorRules.ts`, `backend/src/modules/attempts/proctor.schema.ts`, `workflows/ai/PROCTOR_SPEC.md`, `backend/CLAUDE.md`.
**Follow-ups:** Proceed to PM3 (quiz proctoring settings API).

### 2026-12-02 — PM1: Prisma schema & migration (proctoring feature)

**Type:** feature
**What & why:** Added proctoring enums (`ProctorMode`, `TerminationReason`, extended `ProctorEventType`), fields on `Quiz`, `Attempt`, `ProctorEvent`, and the `AttemptGrant` table to `prisma/schema.prisma`, migrated the database, and regenerated the Prisma client.
**AI decisions / fixes:**
- Created `prisma/migrations/20261202192500_proctor_service/migration.sql` extending `ProctorEventType` via `ALTER TYPE ... ADD VALUE` without referencing the new values in the same migration, backfilling existing `ProctorEvent.clientEventId` rows with `gen_random_uuid()::text` before adding `NOT NULL` and `ProctorEvent_attemptId_clientEventId_key`, and adding `AttemptGrant` with `User` / `Quiz` relations.
- Updated `AttemptRepository.addProctorEvent` to pass `clientEventId: randomUUID()` so existing event logging compiles with the new schema until PM5.
- Verified `pnpm db:migrate:deploy`, `pnpm db:generate`, `prisma migrate status`, and `pnpm typecheck` all pass with 0 errors.
**Files:** `backend/prisma/schema.prisma`, `backend/prisma/migrations/20261202192500_proctor_service/migration.sql`, `backend/src/modules/attempts/attempt.repository.ts`, `workflows/ai/PROCTOR_SPEC.md`.
**Follow-ups:** Proceed to PM2 (pure proctor rules, constants, and Zod schemas).

### 2026-12-02 — PM0: Proctoring discovery, baseline & QUIZ_SPEC amendments (proctoring feature)

**Type:** docs
**What & why:** Executed PM0 of `workflows/ai/PROCTOR_SPEC.md`. Recorded baseline backend/frontend typecheck & lint results, applied amendments A1–A14 to `quiz_service.md`, updated M0–M3 DONE dates per P13 (`2026-12-01` / `2026-12-02`), and recorded confirmed decisions P1–P11, P13, P14 (`P12` remains OPEN/skipped).
**AI decisions / fixes:**
- Baseline recorded: backend `pnpm typecheck` passes (0 errors); frontend `tsc --noEmit` passes (0 errors); frontend `npm run lint` baseline has 21 problems (15 errors, 6 warnings) in existing M4–M12 code.
- Verified `PATCH /api/quizzes/:id` increments `revision`, so live access-field mutations flip `hasUnpublishedChanges` to `true`.
- Applied A1–A14 pointers to `workflows/ai/quiz_service.md` without altering M4–M12 statuses.
**Files:** `workflows/ai/PROCTOR_SPEC.md`, `workflows/ai/quiz_service.md`, `backend/CLAUDE.md`.
**Follow-ups:** Proceed to PM1 (Prisma schema & migration for proctoring).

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
