# 05 — Visitor Identity

**Status:** Enforced · **Applies to:** `src/modules/visitors/**`, `src/middleware/visitor.middleware.ts`, `src/core/utils/visitorId.ts`

## Rule

- The **`visitor_id` is an anonymous browser identifier and NOTHING more.** It MUST
  NEVER be treated as an authentication token, a session token, a JWT, or proof of
  account ownership. See [09-security.md](09-security.md) — this is rule #1.
- A visitor id MUST be a **cryptographically secure UUID v4**, generated server-side
  with `crypto.randomUUID()`. Never derive it from user input, request data, or a
  predictable counter.
- On every request, the visitor middleware MUST:
  1. Read the incoming `visitor_id` cookie (if any).
  2. **Validate** it as a UUID v4 (`isValidVisitorId`).
  3. If valid **and** the row exists → use it, and touch `lastSeenAt`.
  4. If valid but unknown, malformed, or missing → **mint a fresh** UUID v4 and create
     a new `AnonymousVisitor` row.
  5. Attach the resolved row to `req.visitor` (typed, non-optional).
- The **`AnonymousVisitor.id` column IS the cookie value.** There is no separate
  surrogate id. This lets a lookup be a single `findUnique({ where: { id } })` and
  makes duplicate creation impossible (PK uniqueness).
- The middleware MUST set the cookie on the response (see [06-cookies.md](06-cookies.md)).
  It currently sets it on **every** request to maintain a sliding expiration window —
  see the note below.

## Why

- Treating an anonymous id as auth is the classic privilege-escalation bug. The format
  check + DB existence check give integrity without ever implying identity.
- Server-side UUID v4 generation means a client cannot choose or guess another
  visitor's id.
- Using the cookie value as the primary key removes an entire class of "which column
  is authoritative" bugs and makes create idempotent under the PK constraint.

## How it's implemented

- [`src/core/utils/visitorId.ts`](../../src/core/utils/visitorId.ts):
  `isValidVisitorId(value): value is string` via `z.uuid()`.
- [`src/modules/visitors/visitor.service.ts`](../../src/modules/visitors/visitor.service.ts):
  `resolveVisitor(rawCookie)` returns `{ visitor, isNew }`; logs with `redactId`
  (never the full value).
- [`src/modules/visitors/visitor.repository.ts`](../../src/modules/visitors/visitor.repository.ts):
  `findById`, `create(id)`, `touchLastSeen(id)`.
- [`src/middleware/visitor.middleware.ts`](../../src/middleware/visitor.middleware.ts):
  resolves the visitor and (re)sets the cookie.

### Implementation note — sliding expiration (deviation from the original plan)

The middleware sets the `visitor_id` cookie on **every** request, not only when a new
visitor is minted. This intentionally refreshes `Max-Age` on each visit (a sliding
window), so active visitors don't expire. The consequence for tests: a returning
visitor still receives a `Set-Cookie`, so assert the **same value** is returned — do
not assert the absence of `Set-Cookie` (see [14-testing.md](14-testing.md)).

## Do

- Validate format, then check existence, then decide reuse-vs-mint.
- Log `redactId(visitor.id)`, never `visitor.id` raw.

## Don't

- Don't branch application logic on `visitor_id` as if it proved who the user is.
- Don't accept a client-provided visitor id without the UUID-v4 + existence checks.
- Don't generate ids with `Math.random`, timestamps, or sequential values.
