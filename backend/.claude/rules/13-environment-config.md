# 13 — Environment Config

**Status:** Enforced · **Applies to:** `src/config/env.ts`, `prisma.config.ts`, `.env.example`

## Rule

- All configuration comes from **validated environment variables** via
  [`src/config/env.ts`](../../src/config/env.ts). Application code MUST import `env`
  (and `isProduction` / `isTest`) from there and MUST NOT read `process.env.*`
  directly anywhere else.
- `env.ts` MUST **validate with zod and fail fast**: an invalid or missing required
  variable throws at startup rather than causing undefined behavior later.
  `DATABASE_URL` is **required**.
- **`env.ts` must be imported first**, before any module that reads `process.env` at
  import time (notably the logger, which reads `LOG_LEVEL`). `app.ts` and `server.ts`
  import `env` at the very top for this reason.
- Every variable MUST be documented in
  [`.env.example`](../../.env.example) with a description and a safe default/example
  (no real secrets). Adding a config knob = new zod field **and** a `.env.example`
  entry.
- **Prisma 7 does not auto-load `.env`.** The datasource URL lives in
  [`prisma.config.ts`](../../prisma.config.ts), which does `import "dotenv/config"`
  itself. Keep runtime config (`env.ts`) and Prisma CLI config (`prisma.config.ts`) in
  sync for `DATABASE_URL`.

## Current variables

| Variable | Required | Default | Notes |
|---|---|---|---|
| `NODE_ENV` | no | `development` | `development` \| `production` \| `test` |
| `PORT` | no | `5000` | server listen port |
| `LOG_LEVEL` | no | `info` | pino level; tests use `silent` |
| `DATABASE_URL` | **yes** | — | Postgres connection string |
| `COOKIE_NAME` | no | `visitor_id` | visitor cookie name |
| `COOKIE_DOMAIN` | no | — | set only for cross-subdomain cookies |
| `COOKIE_SECURE` | no | `false` | forced true in prod / `SameSite=None` |
| `COOKIE_SAME_SITE` | no | `lax` | `lax` \| `strict` \| `none` |
| `VISITOR_COOKIE_MAX_AGE` | no | `15552000` (180d) | seconds |
| `CORS_ORIGIN` | no | `*` | exact origin in prod; `*` disables credentials semantics |

## Why

- Centralized, validated config means the app either starts correctly or fails loudly
  with a clear message — no silent misconfiguration in production.
- The import-order rule is real: the logger fixes its level at import time, so `env`
  (which loads `dotenv`) must run first or `LOG_LEVEL` is ignored.
- Documenting in `.env.example` keeps onboarding and deployment honest.

## How it's implemented

- `env.ts` defines a zod schema (with a `booleanString` helper for `COOKIE_SECURE`),
  parses `process.env`, throws on failure, and exports `env`, `Env`, `isProduction`,
  `isTest`.
- `app.ts` / `server.ts` `import { env } from "./config/env.js"` before importing the
  logger or anything else that touches config.

## Do

- ✅ `import { env, isProduction } from "../config/env.js"` and read `env.PORT`.
- ✅ Add a var → schema field + `.env.example` line + (if Prisma-related) `prisma.config.ts`.

## Don't

- ❌ `process.env.COOKIE_SECURE` outside `env.ts`.
- ❌ Default a missing `DATABASE_URL` to a fake value at runtime (fail fast instead).
- ❌ Import the logger before `env`.
