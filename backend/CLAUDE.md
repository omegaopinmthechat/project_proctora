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
└─ tests/                         ← Jest + Supertest (planned; see rule 14)
```

## 5. Data model

Postgres via the pg driver adapter. Consent is a **separate, hybrid** model (device +
account) with an **append-only audit log**; categories are validated JSON so new ones
need no migration. See [`04-prisma-and-data.md`](.claude/rules/04-prisma-and-data.md)
and [`07-consent.md`](.claude/rules/07-consent.md).

- **`User`** — minimal placeholder (replace/merge with the real users table): `id`
  (uuid PK), `email?` `@unique`, timestamps. Relations: `visitors[]`, `consentRecord?`,
  `consentEvents[]`.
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
