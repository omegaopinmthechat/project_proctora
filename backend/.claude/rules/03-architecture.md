# 03 — Layered Architecture

**Status:** Enforced · **Applies to:** `src/modules/**`, `src/middleware/**`, `src/routes/**`

## Rule

Every feature is a **module** under `src/modules/<name>/` and MUST follow this
one-directional dependency flow:

```
route  →  controller  →  service  →  repository  →  Prisma
             (HTTP)      (business)    (DB only)
   ▲            ▲            ▲
 schema     (reads req)  pure logic files
(validation)             (e.g. *.reconcile.ts)
```

Layer responsibilities and hard constraints:

- **Routes** (`*.routes.ts`) — declare paths and attach middleware
  (validation, auth). **No business logic.** No `req`/`res` handling beyond wiring.
- **Controllers** (`*.controller.ts`) — HTTP only: read the already-validated input
  and `req.visitor` / `req.user`, call **one** service method, shape the response.
  Controllers MUST NOT contain business rules or touch Prisma.
- **Services** (`*.service.ts`) — all business logic and orchestration. Services MUST
  NOT import Prisma or `src/config/database.js` directly; they call repositories.
- **Repositories** (`*.repository.ts`) — the **only** place Prisma is imported.
  All queries, `upsert`s, and `$transaction`s live here. Repositories MUST NOT read
  `req`/`res` or throw HTTP-shaped errors.
- **Schemas** (`*.schema.ts`) — zod request validation (see
  [12-validation.md](12-validation.md)).
- **Pure logic** (e.g. `*.reconcile.ts`, `*.constants.ts`, `*.types.ts`) — framework-
  free, dependency-free functions and types. These MUST be unit-testable with no DB
  and no mocks.

## Why

- Keeping Prisma in repositories means the business logic can be unit-tested by
  mocking a **small** repository surface (see [14-testing.md](14-testing.md)), and the
  DB technology can change without touching services.
- Thin controllers keep HTTP concerns (status codes, envelopes) out of business
  logic, so the same logic is reusable and testable.
- Pure reconciliation logic (most-recent-wins) is the trickiest part; isolating it as
  a pure function makes it provable with plain unit tests.

## How it's implemented

- `src/modules/consent/` and `src/modules/visitors/` follow this layout exactly.
- Cross-module reuse is allowed **service → service** (e.g.
  `visitor.controller` → `consentService.getConsent`), never controller → repository
  of another module.
- Shared infra lives in `src/core/` (errors, logger, utils) and `src/config/`
  (env, database). There is exactly **one** of each — do not create a second logger,
  PrismaClient, or error system (see [04](04-prisma-and-data.md), [10](10-error-handling.md), [11](11-logging.md)).

## Do

- Put a new query in the repository, call it from the service, expose it via a thin
  controller, wire it in the route.

## Don't

- Don't call `prisma.*` from a controller or service.
- Don't put `if (status === …) res.status(409)` logic in a service — throw an
  `AppError` and let the controller/handler translate it.
- Don't duplicate infrastructure that already exists in `src/core` / `src/config`.
