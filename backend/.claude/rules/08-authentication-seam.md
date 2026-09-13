# 08 — Authentication Seam

**Status:** Enforced (JWT auth implemented) · **Applies to:** `src/middleware/auth.middleware.ts`, `src/modules/visitors/visitor.controller.ts`, `src/modules/auth/*`

## Rule

- **Authentication is wired via JWT.** The system uses stateless JWT access tokens (short-lived) and HttpOnly refresh tokens.
- Authenticated routes MUST be gated behind the **pluggable `requireAuth` seam** in
  [`src/middleware/auth.middleware.ts`](../../src/middleware/auth.middleware.ts). The seam uses the `jwtResolver` by default which extracts the Bearer token, verifies it, and returns the payload's `sub` as the user ID.
- The authenticated user id MUST be produced **only** by the resolver
  (`configureAuth(resolver)`) and exposed as `req.user.id`. Controllers read
  `req.user!.id` — they MUST NOT read a user id from the request body, query, params,
  or the `visitor_id` cookie. See [09-security.md](09-security.md) rule #2.
- The `configureAuth` and `resetAuth` functions are retained for testing, allowing tests to override the resolver and bypass JWT verification when needed.

## Why

- Forcing the user id to come from the server-side resolver (never the client) is the
  single most important defense against privilege escalation in this system.
- Maintaining the seam abstraction allows tests to remain fast and decoupled from JWT signing logic.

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
