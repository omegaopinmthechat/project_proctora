# 10 — Error Handling

**Status:** Enforced · **Applies to:** `src/core/errors/**`, `src/middleware/errorHandler.ts`, `src/middleware/notFoundHandler.ts`

## Rule

- Use the single **`AppError` hierarchy** in
  [`src/core/errors`](../../src/core/errors) for all expected/operational errors:
  `BadRequestError` (400), `UnauthorizedError` (401), `ForbiddenError` (403),
  `NotFoundError` (404), `ConflictError` (409), `NotImplementedError` (501). Do not
  invent a parallel error system.
- There is exactly **one** error-translation point: the central
  [`errorHandler`](../../src/middleware/errorHandler.ts), registered **last** in
  `app.ts` (after routes and the 404 handler). Route/controller/service code MUST NOT
  format error responses itself — it **throws** (or rejects) and lets the handler map.
- **Do not write `try/catch` in controllers just to forward errors.** Express 5
  auto-forwards rejected promises from async handlers to the error middleware. Catch
  only when you will *handle* or *translate* the error into a domain `AppError`.
- The handler MUST map:
  - `AppError` → its `statusCode` / `code` / `message` (+ `details` when present).
  - `ZodError` → **400 `VALIDATION_ERROR`** with issues as `{ path, message }`.
  - `Prisma.PrismaClientKnownRequestError`: **P2002 → 409 `CONFLICT`**,
    **P2025 → 404 `NOT_FOUND`**, otherwise **400 `DATABASE_REQUEST_ERROR`**.
  - `Prisma.PrismaClientValidationError` → **400**.
  - anything else → **500 `INTERNAL_SERVER_ERROR`**.
- **Production safety:** never leak internals. `details` are included only when
  `statusCode < 500` **or** not production; a stack trace appears in `details` only
  when not production **and** it's a 5xx. See [09-security.md](09-security.md) rule #5.
- If `res.headersSent`, delegate to `next(err)` (don't try to write twice).

## Why

- One hierarchy + one handler means consistent status codes and a consistent response
  envelope across every endpoint, with production-safe redaction in exactly one place.
- Leaning on Express 5's promise forwarding keeps controllers thin (see
  [03-architecture.md](03-architecture.md)) and avoids boilerplate `try/catch`.
- Mapping Prisma error codes centrally means repositories can stay pure and let the
  handler decide the HTTP meaning.

## Response envelope

```jsonc
// error (details/stack conditionally included per the rules above)
{ "error": { "code": "CONFLICT", "message": "…", "details": [ … ] } }
```

Success responses use `{ "data": … }` (see [15-api-conventions.md](15-api-conventions.md)).

## Logging in the handler

- 5xx → log at **error** level **with the error object** (stack included).
- <500 → log at **warn** level with **context only** (`code`, `statusCode`, `method`,
  `path`) — never cookies, body, or PII (see [11-logging.md](11-logging.md)).

## Do

```ts
// service
if (visitor.userId && visitor.userId !== userId) throw new ConflictError("…");
// controller — no try/catch; a rejection auto-forwards to errorHandler
export const associate: RequestHandler = async (req, res) => {
  const consent = await consentService.associate(req.visitor, req.user!.id);
  res.json({ data: { associated: true, consent } });
};
```

## Don't

- ❌ `res.status(500).json({ error: err.message })` in a controller.
- ❌ `try/catch` that only calls `next(err)` (redundant in Express 5).
- ❌ Returning a Prisma error message or stack to the client in production.
- ❌ A second `AppError`-like base class or ad-hoc error shapes.
