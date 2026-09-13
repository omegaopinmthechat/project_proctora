# 09 — Security

**Status:** Enforced · **Applies to:** the entire repository

These are the **non-negotiable** security rules. They come verbatim from the product
owner. A change that violates any of them MUST NOT be merged.

## The five rules

1. **`visitor_id` is ONLY an anonymous browser identifier.** It MUST NEVER be treated
   as: an authentication token, a session token, a JWT, or proof of account
   ownership. (See [05-visitor-identity.md](05-visitor-identity.md).)
2. **The client MUST NEVER send `{ "userId": "7821" }` and have the server trust it.**
   The authenticated user id MUST come from the server-side auth mechanism
   (`req.user`, produced by the `requireAuth` seam — see
   [08-authentication-seam.md](08-authentication-seam.md)).
3. **Never use `visitor_id` as authentication.** Presence of the cookie proves nothing
   about identity.
4. **Never log** passwords, JWTs, refresh tokens, session secrets, unnecessary cookie
   values, or sensitive personal information. (See [11-logging.md](11-logging.md).)
5. **Never expose** Prisma stack traces, database internals, secrets, or
   implementation details in production responses. (See
   [10-error-handling.md](10-error-handling.md).)

## Why

This system sits next to authentication and stores compliance-relevant consent. The
dangerous failure modes are (a) an anonymous id being mistaken for identity → account
takeover, (b) a client asserting someone else's user id → impersonation, and (c)
leaking internals via errors/logs → recon for attackers and privacy violations. These
rules close all three.

## How it's implemented

- **No client-supplied identity:** `associate` reads `req.user!.id` only; consent
  schemas are `.strict()`, so a body carrying `userId` is rejected with 400 rather
  than silently ignored (defense in depth — see [12-validation.md](12-validation.md)).
- **Cross-user protection:** associating a visitor already owned by a *different* user
  throws `ConflictError` (409) — a visitor is never silently re-owned.
- **UUID-v4 + existence checks** gate visitor reuse; ids are minted with
  `crypto.randomUUID()`.
- **Safe errors:** the central handler maps known errors to safe codes and hides
  stack/details in production (see [10-error-handling.md](10-error-handling.md)).
- **Safe logs:** ids are passed through `redactId`; cookies/bodies/PII are never
  logged (see [11-logging.md](11-logging.md)).
- **Transport hardening:** `helmet` sets security headers; CORS is origin-scoped with
  `credentials: true` (not a wildcard with credentials).

## Do

- ✅ Derive identity server-side; validate and narrow all client input.
- ✅ Return 409 on cross-user association; 401 when auth isn't satisfied.
- ✅ Treat every field from the client as untrusted until validated.

## Don't

- ❌ Read a user id from the body/query/params/cookie.
- ❌ Trust `visitor_id` for anything but "which anonymous browser is this."
- ❌ Put raw DB/driver error text or stack traces in a production response.
- ❌ Log a secret, token, raw cookie, or PII "just for debugging."
