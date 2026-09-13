# 11 — Logging

**Status:** Enforced · **Applies to:** `src/core/logger/**`, all modules

## Rule

- Use the single **pino** logger from
  [`src/core/logger/logger.ts`](../../src/core/logger/logger.ts). Do not create a
  second logger and do not use `console.log`/`console.error` in application code.
- Request logging is done by **`pino-http`** (`requestLogger`) wired in `app.ts`.
- **Never log** (see [09-security.md](09-security.md) rule #4): passwords, JWTs,
  refresh/session tokens, session secrets, **raw cookie values**, or sensitive
  personal information (emails, etc.).
- When you must log an identifier, log a **redacted** form via
  [`redactId`](../../src/core/utils/redact.ts) — `(none)` for empty, `***` for ≤8
  chars, else first 8 chars + `…`. Never log a full `visitor_id` or `userId`.
- Choose levels deliberately: `error` for 5xx / unexpected failures (include the error
  object so the stack is captured), `warn` for expected 4xx and suspicious input,
  `info` for lifecycle events (server up, visitor created, consent set/updated,
  visitor associated), `debug` for development detail.
- The log **level** comes from `LOG_LEVEL` (read at import time); pretty-printing is
  enabled only when `NODE_ENV !== "production"`. In tests, `LOG_LEVEL=silent`.

## Why

- A single structured logger gives consistent, queryable logs. `console.*` bypasses
  levels, redaction, and structure.
- Logs are a common accidental leak channel for secrets and PII — redaction by default
  keeps the audit trail useful without becoming a liability.
- Capturing the error object (not just `err.message`) on 5xx preserves the stack for
  debugging, while the response to the client stays safe (see
  [10-error-handling.md](10-error-handling.md)).

## How it's implemented

- `logger.ts`: pino with `level: process.env.LOG_LEVEL || "info"`, `pino-pretty`
  transport when not production.
- `redactId` is used everywhere an id is logged (visitor resolve/create, consent
  set/update, association).
- The error handler logs 5xx with the error object at `error`, and <500 with a small
  context object at `warn` (no cookies/body/PII).

## Do

```ts
logger.info({ visitorId: redactId(visitor.id), isNew }, "visitor resolved");
logger.error({ err, code, path }, "unhandled error");   // 5xx: include err
```

## Don't

```ts
console.log("visitor", req.cookies);          // ❌ console + raw cookie
logger.info(`user ${email} logged in`);       // ❌ PII in log
logger.info({ visitorId: visitor.id });       // ❌ full id — use redactId()
logger.error(err.message);                    // ❌ drops the stack on 5xx
```
