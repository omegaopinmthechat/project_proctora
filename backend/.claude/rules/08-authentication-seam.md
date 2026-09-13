# 08 — Authentication Seam

**Status:** Enforced (auth deferred) · **Applies to:** `src/middleware/auth.middleware.ts`, `src/modules/visitors/visitor.controller.ts`

## Rule

- **Authentication is deferred.** Do NOT build login, passwords, JWTs, sessions, or
  bcrypt in this codebase right now. The `User` model exists only as the
  association / account-consent target and is documented as "replace/merge with your
  real users table."
- Authenticated routes MUST be gated behind the **pluggable `requireAuth` seam** in
  [`src/middleware/auth.middleware.ts`](../../src/middleware/auth.middleware.ts). By
  default the seam is **inert**: the resolver returns `null` and `requireAuth` throws
  `UnauthorizedError` (401). This is correct behavior until real auth is wired.
- The authenticated user id MUST be produced **only** by the resolver
  (`configureAuth(resolver)`) and exposed as `req.user.id`. Controllers read
  `req.user!.id` — they MUST NOT read a user id from the request body, query, params,
  or the `visitor_id` cookie. See [09-security.md](09-security.md) rule #2.
- Wiring real auth later means calling `configureAuth(...)` **once** at startup with a
  resolver that validates the real credential (JWT/session/etc.) and returns
  `{ id } | null`. No route, controller, or service code should need to change.

## Why

- The product owner locked "auth deferred." Building a seam now means the association
  and account-consent logic is complete and testable today, and dropping in real auth
  later is a one-line configuration change, not a refactor.
- Forcing the user id to come from the server-side resolver (never the client) is the
  single most important defense against privilege escalation in this system.

## How it's implemented

```ts
export type UserResolver =
  (req: Request) => Promise<{ id: string } | null> | { id: string } | null;

let userResolver: UserResolver = () => null;          // inert by default
export function configureAuth(resolver: UserResolver) { userResolver = resolver; }
export function resetAuth() { userResolver = () => null; }   // used by tests

export const requireAuth: RequestHandler = async (req, _res, next) => {
  try {
    const user = await userResolver(req);
    if (!user) throw new UnauthorizedError();
    req.user = { id: user.id };
    next();
  } catch (err) { next(err); }
};
```

- `POST /api/visitors/associate` is the only route behind `requireAuth` today.
- Tests inject a fake user via `configureAuth` and clear it with `resetAuth`.

## Do

- ✅ Gate any future authenticated route with `requireAuth`.
- ✅ Read the user id as `req.user!.id` inside the guarded controller.
- ✅ Wire real auth by implementing a `UserResolver` and calling `configureAuth` at boot.

## Don't

- ❌ Add JWT/session/password logic to this repo while auth is deferred.
- ❌ Read `userId` from `req.body`/`req.query`/`req.params`/cookie.
- ❌ Make `requireAuth` "pass through" for convenience — inert means 401, not allow-all.
