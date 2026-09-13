# 04 — Prisma & Data Layer

**Status:** Enforced · **Applies to:** `prisma/**`, `src/config/database.ts`, `src/modules/**/*.repository.ts`

## Rule

- **Prisma 7.10** is the ORM. Do not downgrade or introduce a second data-access
  library.
- There is **exactly one** `PrismaClient`, exported from
  [`src/config/database.ts`](../../src/config/database.ts). All repositories import
  `prisma` from there. Never construct a new `PrismaClient` elsewhere.
- **Migrations MUST be committed.** `prisma/migrations/**` is part of the source of
  truth. Never gitignore it. Generate a migration for every schema change.
- The **generated client is NOT committed** (`src/generated/` is gitignored) and is
  recreated by `prisma generate` (also run on `postinstall` and `build`).
- Import model/enum types and the `Prisma` namespace from the generated path
  `../generated/prisma/client.js` — **not** from `@prisma/client`.
- Store consent categories as a **JSON `preferences` map**, validated by zod at the
  edge, so new categories need no migration (see [07-consent.md](07-consent.md)).
- Multi-write operations (consent decision + audit event; associate + reconcile) MUST
  run inside a repository-level `prisma.$transaction`.

## Prisma 7.10 specifics (easy to get wrong)

- Uses the **new `prisma-client` generator** (ESM): `output`, `runtime = "nodejs"`,
  `moduleFormat = "esm"`, `importFileExtension = "js"` — see
  [`prisma/schema.prisma`](../../prisma/schema.prisma).
- Queries run through the **`@prisma/adapter-pg` driver adapter** in JS; there is **no
  native query-engine binary** at runtime.
- The **datasource URL lives in [`prisma.config.ts`](../../prisma.config.ts)**, not in
  `schema.prisma`. v7 does **not** auto-load `.env`, hence `import "dotenv/config"` at
  the top of that file. A placeholder fallback keeps `prisma generate` working with no
  DB (generate never connects; `migrate`/`studio` require a real `DATABASE_URL`).
- Offline migration SQL is produced with `prisma migrate diff --from-empty
  --to-schema prisma/schema.prisma --script` (note: `--to-schema` takes a **path**).

## How it's implemented

- `database.ts` builds a `PrismaPg` adapter from `env.DATABASE_URL` and caches the
  client on `globalThis` in non-production (so `tsx watch` reloads don't leak pools).
- `disconnectPrisma()` is called from graceful shutdown in
  [`src/server.ts`](../../src/server.ts).
- Repositories map raw errors upward; the central handler translates Prisma `P2002`
  → 409 and `P2025` → 404 (see [10-error-handling.md](10-error-handling.md)).

## Commands

```bash
pnpm db:generate        # prisma generate
pnpm db:migrate         # prisma migrate dev   (needs a real DATABASE_URL)
pnpm db:migrate:deploy  # prisma migrate deploy (CI / production)
pnpm db:studio          # prisma studio
```

## Do / Don't

- ✅ Add a field → edit `schema.prisma` → `pnpm db:migrate` → commit the migration.
- ✅ Keep all `prisma.*` calls inside `*.repository.ts`.
- ❌ Don't `new PrismaClient()` in a module or test.
- ❌ Don't import from `@prisma/client` (use the generated path).
- ❌ Don't gitignore `prisma/migrations/`.
