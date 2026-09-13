# 12 — Validation

**Status:** Enforced · **Applies to:** `src/modules/**/*.schema.ts`, `src/middleware/validate.ts`, `src/config/env.ts`

## Rule

- **All external input is validated with zod at the edge**, before it reaches a
  controller or service. Untrusted input includes request bodies, query params, route
  params, and environment variables.
- Body validation uses the shared
  [`validateBody(schema)`](../../src/middleware/validate.ts) middleware. On success it
  **reassigns `req.body` to the parsed, typed data**; on failure it forwards the
  `ZodError` to the central handler (→ 400 `VALIDATION_ERROR`).
- Object schemas that accept client input MUST be **`.strict()`**, so unexpected keys
  are **rejected**, not ignored. This is a security control: it blocks smuggling of
  fields like `userId` into a consent body (see [09-security.md](09-security.md)).
- Derive TypeScript types from schemas (`z.infer`) — do not hand-maintain a parallel
  interface that can drift from the validator.
- Business invariants that aren't expressible as pure shape (e.g. "at least one of
  analytics/marketing present" for a PATCH) MUST be enforced with `.refine()`.
- **Express 5 note:** `req.query` is a read-only getter — never assign to it. Validate
  query params into a local variable. `req.body`/`req.params` are writable.

## Why

- Validating at the edge means controllers/services can trust their inputs and stay
  focused on logic — the type system and the validator agree.
- `.strict()` turns "ignore unknown fields" (a silent security hole) into an explicit
  rejection, which is exactly what defends against field smuggling.
- Deriving types from schemas keeps one source of truth for shape.

## How it's implemented

- `consent.schema.ts`:
  - `fullConsentSchema` — strict `{ necessary: z.literal(true).optional(), analytics:
    z.boolean(), marketing: z.boolean() }`.
  - `partialConsentSchema` — strict, all optional, `.refine(analytics !== undefined ||
    marketing !== undefined)`.
  - Exports `FullConsentInput` / `PartialConsentInput` via `z.infer`.
- `validate.ts` — `validateBody(schema): RequestHandler` (safeParse → `next(error)` or
  `req.body = result.data`).
- `env.ts` — the environment itself is a zod schema (see
  [13-environment-config.md](13-environment-config.md)).
- Visitor-id format checking is a zod `z.uuid()` in `visitorId.ts`.

## Do

```ts
router.post("/", validateBody(fullConsentSchema), consentController.set);
export type FullConsentInput = z.infer<typeof fullConsentSchema>;
```

## Don't

- ❌ Read `req.body.analytics` without validating the body first.
- ❌ Use a non-strict object schema for client input (unknown keys slip through).
- ❌ Assign to `req.query` (read-only in Express 5).
- ❌ Keep a separate `interface` that duplicates a schema's shape.
