# 14 — Testing

**Status:** Enforced · **Applies to:** `tests/**`, `*.test.ts`, `jest.config.mjs`

## Rule

- Tests use **Jest + Supertest** (locked decision). The transformer is **`@swc/jest`**
  (not `ts-jest`) because TypeScript 7 (`tsgo`) is incompatible with `ts-jest`/`ts-node`
  (see [02-typescript.md](02-typescript.md)). Type-checking stays with `pnpm typecheck`.
- HTTP tests run against the exported `app` from
  [`src/app.ts`](../../src/app.ts) via Supertest. They MUST NOT require a live database:
  **mock the two repository modules** (`visitor.repository`, `consent.repository`) with
  `jest.unstable_mockModule` so `database.ts` / the Prisma client never loads. This
  also avoids the ESM `import.meta.url` breakage under a CJS test runtime.
- **Pure logic** (`consent.reconcile.ts`, schemas, `visitorId.ts`, cookie options) MUST
  have unit tests with **no DB and no mocks**.
- Tests MUST set env **before** `env.ts` loads: a `setup-env` file sets
  `DATABASE_URL`, `NODE_ENV=test`, and `LOG_LEVEL=silent`.
- DB-constraint / integration tests are **gated behind `TEST_DATABASE_URL`** and
  skipped when it is absent (so `pnpm test` is green with no database).
- ESM Jest requires `cross-env NODE_OPTIONS=--experimental-vm-modules` (already in the
  `test` script).

## The 16 required scenarios

Every one of these MUST be covered:

1. First visit (no cookie) → visitor created + `Set-Cookie`.
2. Existing valid visitor cookie → reused (no new row).
3. Cookie creation attributes correct (HttpOnly, SameSite, Path, Max-Age).
4. Accept all → `ACCEPTED`, all optional `true`, event written.
5. Reject all → `REJECTED`, optional `false`, `necessary` still `true`.
6. Granular/partial → `PARTIAL`, only supplied categories change.
7. Returning visitor → consent persists across requests.
8. Login association → visitor linked to user; consent reconciled.
9. Multiple devices → each device row reconciles into the account record.
10. Consent conflict → **most-recent-wins** per category.
11. Invalid visitor id (malformed) → fresh visitor issued.
12. Unauthorized association → 401 (inert `requireAuth` seam).
13. Duplicate visitor id → PK/unique constraint handled (no duplicate row).
14. DB constraint error → mapped to safe status (P2002→409 / P2025→404).
15. Logout → cookie persists; account consent untouched.
16. Missing cookie → treated as first visit.

> **Note (deviation):** because the visitor middleware sets the cookie on **every**
> request (sliding expiration — see [05-visitor-identity.md](05-visitor-identity.md)),
> the "returning visitor" assertion checks that the **same** `visitor_id` value is set,
> **not** that `Set-Cookie` is absent.

## Why

- Mocking only the repositories keeps HTTP tests fast, deterministic, and DB-free while
  still exercising routing, middleware, validation, services, and the error handler.
- Pure-logic unit tests prove the trickiest rule (most-recent-wins) without any harness.
- Gating integration tests behind an env var means CI and local runs stay green without
  provisioning Postgres, while real DB behavior can still be checked on demand.

## Config sketch (`jest.config.mjs`)

```js
export default {
  testEnvironment: "node",
  extensionsToTreatAsEsm: [".ts"],
  transform: { "^.+\\.ts$": ["@swc/jest"] },
  moduleNameMapper: { "^(\\.{1,2}/.*)\\.js$": "$1" }, // ./foo.js → ./foo.ts
  setupFiles: ["<rootDir>/tests/setup-env.ts"],
  clearMocks: true,
};
```

## Do

- ✅ `const { visitorRepository } = await import("…/visitor.repository.js")` **after**
  `jest.unstable_mockModule("…/visitor.repository.js", () => ({ … }))`.
- ✅ Use `configureAuth` / `resetAuth` to simulate an authenticated user for scenario 8/12.

## Don't

- ❌ Hit a real database from a default `pnpm test` run.
- ❌ Switch to `ts-jest` (incompatible with TS 7 here).
- ❌ Read env in a test before `setup-env` has set it.
