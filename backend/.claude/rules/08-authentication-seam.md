# 08 — Authentication Seam

**Status:** Enforced (JWT auth live) · **Applies to:** `src/middleware/auth.middleware.ts`, all authenticated routes, `src/modules/auth/*`

## Rule

- **Authentication is wired via JWT.** The system uses stateless JWT access tokens
  (short-lived, Bearer header) and HttpOnly refresh tokens (long-lived, cookie).
- Authenticated routes MUST be gated behind `requireAuth` in
  [`src/middleware/auth.middleware.ts`](../../src/middleware/auth.middleware.ts).
- The active resolver is `jwtResolver` (default at module load). It reads the
  `Authorization: Bearer <token>` header, calls `verifyAccessToken`, and returns
  `{ id: payload.sub }` or `null`.
- The authenticated user id MUST be produced **only** by the resolver and exposed as
  `req.user.id`. Controllers read `req.user!.id`. They MUST NOT read a user id from
  the request body, query, params, or any cookie.
- `configureAuth(resolver)` and `resetAuth()` are retained for tests to inject a fake
  user without a real JWT.

## Why

Forcing the user id to come from the server-side resolver (never the client) is the
single most important defense against privilege escalation. The seam abstraction keeps
tests fast and decoupled from JWT signing.

## How it's implemented

```ts
// Default resolver — active at runtime
const jwtResolver: UserResolver = (req) => {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) return null;
  const payload = verifyAccessToken(authHeader.slice(7));
  if (!payload) return null;
  return { id: payload.sub };
};

let userResolver: UserResolver = jwtResolver;

export function configureAuth(resolver: UserResolver) { userResolver = resolver; }
export function resetAuth() { userResolver = jwtResolver; }  // restores real JWT resolver

export const requireAuth: RequestHandler = async (req, _res, next) => {
  try {
    const user = await userResolver(req);
    if (!user) throw new UnauthorizedError("Valid access token required");
    req.user = { id: user.id };
    next();
  } catch (err) { next(err); }
};
```

## Do

- ✅ Gate every authenticated route with `requireAuth`.
- ✅ Read the user id as `req.user!.id` inside guarded controllers.
- ✅ Use `configureAuth` / `resetAuth` in tests only.

## Don't

- ❌ Read `userId` from `req.body` / `req.query` / `req.params` / any cookie.
- ❌ Make `requireAuth` pass-through for convenience — no resolver result means 401.
- ❌ Store or log raw JWT tokens.
