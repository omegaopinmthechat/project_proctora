# 15 — API Conventions

**Status:** Enforced · **Applies to:** `src/routes/**`, `src/modules/**/*.routes.ts`, `src/modules/**/*.controller.ts`

## Rule

- All application endpoints live under the **`/api`** base, mounted in
  [`src/app.ts`](../../src/app.ts) via the aggregator
  [`src/routes/index.ts`](../../src/routes/index.ts). `GET /` is a health check only.
- The `/api` aggregator applies `visitorMiddleware` **before** the module routers, so
  every `/api/*` handler has a typed `req.visitor`.
- **Response envelopes** are consistent:
  - success → **`{ "data": … }`**
  - error → **`{ "error": { "code", "message", "details?" } }`** (produced only by the
    central error handler — see [10-error-handling.md](10-error-handling.md)).
- **Status codes:** `200` for successful reads/updates, `201` only when a resource is
  created and returned as such, `400` validation, `401` auth required/failed, `404`
  not found, `409` conflict (e.g. cross-user association), `500` unexpected.
- Controllers stay **thin** (see [03-architecture.md](03-architecture.md)): read
  validated input + `req.visitor`/`req.user`, call one service method, send the
  envelope. No business logic, no Prisma, no error formatting.
- Route files declare paths and attach middleware only (`validateBody`, `requireAuth`).

## Current endpoints

| Method | Path | Auth | Body | Success (`data`) |
|---|---|---|---|---|
| `GET` | `/` | none | — | health payload |
| `GET` | `/api/consent` | none | — | effective consent (`PENDING` if none) |
| `POST` | `/api/consent` | none | full `{necessary?,analytics,marketing}` | saved consent |
| `PATCH` | `/api/consent` | none | partial (≥1 optional category) | merged consent |
| `GET` | `/api/visitors/me` | none | — | `{ visitorId, associated, consent }` |
| `POST` | `/api/visitors/associate` | **requireAuth** | — (user id from server auth) | `{ associated: true, consent }` |
| `POST` | `/api/auth/signup` | none | `{email, password, confirmPassword}` | 202 `{ status: "verification_required", email }` |
| `POST` | `/api/auth/login` | none | `{email, password}` | `{ user, accessToken }` |
| `POST` | `/api/auth/verify-code` | none | `{email, code}` | `{ user, accessToken }` |
| `POST` | `/api/auth/resend-code` | none | `{email}` | `{ status: "code_sent" }` |
| `GET` | `/api/auth/google` | none | — | redirects to Google |
| `GET` | `/api/auth/google/callback` | none | — | `{ user, accessToken }` |
| `POST` | `/api/auth/refresh` | none | — (reads refresh cookie) | `{ user, accessToken }` |
| `POST` | `/api/auth/logout` | **requireAuth** | — | `{ ok: true }` |
| `GET` | `/api/auth/me` | **requireAuth** | — | `{ user }` |

> When you add, change, or remove an endpoint, update this table **and** the API
> section of [`CLAUDE.md`](../../CLAUDE.md) in the same change (see
> [16-documentation.md](16-documentation.md)).

## Why

- A single base path + envelope + status-code convention makes the API predictable for
  the frontend that will consume it (see [01-scope-and-boundaries.md](01-scope-and-boundaries.md)).
- Applying the visitor middleware at the aggregator guarantees `req.visitor` exists for
  every `/api` handler, so controllers never null-check it.

## CORS / credentials

- CORS is `cors({ origin, credentials: true })`, where `origin` is `true` when
  `CORS_ORIGIN === "*"` else the exact origin. Credentials are required so the browser
  sends the `visitor_id` cookie cross-origin (see [06-cookies.md](06-cookies.md)).

## Do

```ts
// controller
export const get: RequestHandler = async (req, res) => {
  const consent = await consentService.getConsent(req.visitor);
  res.json({ data: consent });
};
```

## Don't

- ❌ Return a bare array/object without the `{ data }` envelope.
- ❌ Format an error response in a controller (throw; let the handler map it).
- ❌ Mount an endpoint outside `/api` (except the health check).
- ❌ Ship an endpoint change without updating this table and `CLAUDE.md`.
