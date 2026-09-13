# 06 — Cookies

**Status:** Enforced · **Applies to:** `src/core/utils/cookie.ts`, `src/middleware/visitor.middleware.ts`, `src/config/env.ts`

## Rule

- Cookie attributes MUST be **environment-driven**, never hard-coded. Build options
  through the shared helper in
  [`src/core/utils/cookie.ts`](../../src/core/utils/cookie.ts); do not pass literal
  option objects to `res.cookie` at call sites.
- The `visitor_id` cookie MUST be:
  - **`HttpOnly: true`** — always. Client JS never reads it (see
    [01-scope-and-boundaries.md](01-scope-and-boundaries.md)).
  - **`Secure`** — true in production, and forced true whenever `SameSite=None`.
    Controlled by `COOKIE_SECURE`; may be false only for local dev over HTTP.
  - **`SameSite`** — from `COOKIE_SAME_SITE` (`lax` default | `strict` | `none`).
    `none` requires `Secure` (browsers reject `SameSite=None` without it).
  - **`Path: "/"`**, **`Max-Age`** from `VISITOR_COOKIE_MAX_AGE` (seconds; default
    180 days), converted to milliseconds for Express `res.cookie`.
  - **`Domain`** set only when `COOKIE_DOMAIN` is provided.
- The cookie is **not signed**. Integrity comes from UUID-v4 validation + DB existence
  (see [05-visitor-identity.md](05-visitor-identity.md)); it is never authoritative.
  Signing is optional future hardening, not a current requirement.
- Clearing the cookie MUST use options that match how it was set
  (`buildClearVisitorCookieOptions()`), or the browser won't clear it.

## Why

- Env-driven options let the same code run correctly in local dev (HTTP, `Lax`) and
  production (HTTPS, possibly cross-site `None`+`Secure`) without code changes.
- `HttpOnly` blocks XSS cookie theft; `Secure` prevents plaintext leakage; correct
  `SameSite` balances CSRF protection against cross-site frontend needs.

## How it's implemented

- `buildVisitorCookieOptions()` computes
  `secure = COOKIE_SECURE || sameSite === "none" || isProduction`, sets `httpOnly`,
  `sameSite`, `path`, `maxAge * 1000`, and conditionally `domain`.
- `env.ts` validates `COOKIE_*` and `VISITOR_COOKIE_MAX_AGE` (see
  [13-environment-config.md](13-environment-config.md)).
- The visitor middleware calls `res.cookie(env.COOKIE_NAME, visitor.id, buildVisitorCookieOptions())`.

## Do

- ✅ Add a new cookie attribute by extending the builder + an env var + `.env.example`.

## Don't

- ❌ `res.cookie("visitor_id", id, { httpOnly: true, maxAge: 86400000 })` — hard-coded.
- ❌ `SameSite=None` without `Secure`.
- ❌ Logging the cookie value (log `redactId(id)` — see [11-logging.md](11-logging.md)).
