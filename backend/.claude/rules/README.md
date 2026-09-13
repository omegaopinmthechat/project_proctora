# Project Rules — Proctora Backend

This directory is the **authoritative ruleset** for the Proctora backend. Every rule
here is derived from the original product spec and the decisions locked with the
project owner. Treat these as binding constraints, not suggestions.

> **Read this before writing or reviewing any code in this repository.**
> If a change would violate a rule, either don't make it or get the rule changed
> first (and update the rule file in the same PR).

## How to use these rules

- Each file states **one area** of concern with normative requirements (MUST /
  MUST NOT / SHOULD), the rationale, how it is implemented today, and concrete
  do/don't examples.
- Keywords follow [RFC 2119](https://www.rfc-editor.org/rfc/rfc2119): **MUST** =
  hard requirement; **MUST NOT** = prohibited; **SHOULD** = strong default, deviate
  only with a documented reason.
- When you add a feature or fix, you MUST update [`../../CLAUDE.md`](../../CLAUDE.md)
  (see [16-documentation.md](16-documentation.md)) — that is itself a rule.

## Index

| # | Rule | Summary |
|---|------|---------|
| 01 | [Scope & boundaries](01-scope-and-boundaries.md) | Backend only. No frontend code, ever. |
| 02 | [TypeScript & module system](02-typescript.md) | Strict TS, ESM `.js` specifiers, no `any`. |
| 03 | [Layered architecture](03-architecture.md) | routes → controller → service → repository → schema. |
| 04 | [Prisma & data layer](04-prisma-and-data.md) | Prisma 7.10, one client, migrations committed. |
| 05 | [Visitor identity](05-visitor-identity.md) | `visitor_id` is anonymous, never auth. |
| 06 | [Cookies](06-cookies.md) | Env-driven, HttpOnly, Secure, SameSite. |
| 07 | [Consent](07-consent.md) | DB authoritative, most-recent-wins, audit log. |
| 08 | [Authentication seam](08-authentication-seam.md) | Deferred; inert pluggable `requireAuth`. |
| 09 | [Security](09-security.md) | Never trust client user ids; never leak internals. |
| 10 | [Error handling](10-error-handling.md) | `AppError` hierarchy + one central handler. |
| 11 | [Logging](11-logging.md) | pino; never log secrets, cookies, or PII. |
| 12 | [Validation](12-validation.md) | zod at the edge; strict schemas. |
| 13 | [Environment config](13-environment-config.md) | Validated env; fail fast; no ad-hoc `process.env`. |
| 14 | [Testing](14-testing.md) | Jest + Supertest; mock repositories; 16 scenarios. |
| 15 | [API conventions](15-api-conventions.md) | `/api` base, response envelope, status codes. |
| 16 | [Documentation](16-documentation.md) | Keep `CLAUDE.md` current on every change. |

## The five non-negotiable security rules (see [09-security.md](09-security.md))

1. `visitor_id` is ONLY an anonymous browser identifier — never an auth token,
   session token, JWT, or proof of account ownership.
2. The client MUST NEVER supply a `userId` the server trusts. Authenticated user ids
   come only from the server-side auth mechanism.
3. `visitor_id` is never used as authentication.
4. Never log passwords, JWTs, refresh/session tokens, secrets, raw cookie values, or
   personal information.
5. Never expose Prisma stack traces, database internals, secrets, or implementation
   details in production responses.
