# `auth_working.md` — Complete Authentication Architecture & Code Reference

> **Purpose:** Exhaustive technical reference for Proctora's authentication system across **Express backend (`backend/`)**, **Next.js frontend (`frontend/`)**, **PostgreSQL / Prisma**, and **Vercel same-origin proxying**. Every file path, symbol name, schema, cookie rule, and code flow documented here reflects the actual implementation.

---

## 1. High-Level Architecture & Auth Model

Proctora uses a **hybrid stateful-refresh + stateless-access JWT architecture**:

1. **Short-lived Access Token (JWT, stateless, in-memory only):**
   - Signed with HS256 using `env.JWT_ACCESS_SECRET` (default TTL `15m`).
   - Payload holds `{ sub: userId, email }`.
   - Sent by the frontend on authenticated API calls as `Authorization: Bearer <accessToken>`.
   - Held **strictly in JavaScript module memory** (`frontend/lib/auth.ts`) — **never** stored in `localStorage`, `sessionStorage`, or JS-readable cookies.

2. **Long-lived Refresh Token (opaque UUID v4, HttpOnly cookie + DB hash):**
   - Generated with `crypto.randomUUID()`, hashed with **SHA-256** (`hashToken`), and stored in Postgres (`RefreshToken` table, default TTL `7d`).
   - Sent to the browser as a host-only `HttpOnly` cookie named `refresh_token` scoped strictly to `path: "/api/auth"`.
   - **Single-use rotation:** Every `POST /api/auth/refresh` atomically marks the old token row `revokedAt = now()` and inserts a new hashed token inside a Prisma transaction (`rotateRefreshToken`).

3. **Edge Presence Cookie (`proctora_session`):**
   - Host-only `HttpOnly` flag cookie set to `"1"` on `path: "/"` alongside `refresh_token` on login, verification, Google OAuth callback, and token refresh, and cleared on logout.
   - Contains **no secrets or user IDs** — only used by `frontend/middleware.ts` to gate SSR/navigation requests when frontend and API share a hostname, while real cryptographic authorization always happens in Express (`requireAuth`).

4. **Same-Origin Production Proxy (`/api/*` Rewrite):**
   - Frontend (`proctorain.vercel.app`) proxies all `/api/:path*` requests through Next.js `rewrites()` (`frontend/next.config.ts`) to `backendOrigin` (`https://project-proctora.vercel.app`).
   - In production (`NODE_ENV === "production"`), `API_BASE` in `frontend/lib/api.ts` is `""` (relative `/api/...`), and backend `env.GOOGLE_CALLBACK_URL` defaults to `${frontendUrl}/api/auth/google/callback`.
   - Because all browser requests (including Google OAuth initiate + callback and `/api/auth/refresh`) hit the **frontend origin**, `refresh_token` and `proctora_session` remain **first-party host-only cookies** on the frontend origin and are never blocked as third-party cookies or rejected across sibling `*.vercel.app` subdomains.

5. **Two Supported Identity Providers (`OAuthProvider`):**
   - **`email` (Email + Password + 6-digit email verification code):** Signup hashes password with `bcryptjs` (cost 12), issues a 6-digit code hashed with SHA-256 (`10 min` expiry), sends an HTML email via Nodemailer (`cid:proctora-logo@proctora`), and exchanges the verified code for auth tokens. Subsequent sign-ins verify the bcrypt hash directly (`POST /api/auth/login`).
   - **`google` (Google OAuth 2.0 via Passport):** Stateless (`session: false`), upserts user profile (`username`, `pictureUrl`), sets auth cookies, and redirects to `${FRONTEND_URL}/dashboard#token=<accessToken>`.
   - **Provider Isolation:** Email accounts and Google accounts on the same email address cannot silently merge; cross-provider attempts fail with `409 ConflictError` directing the user to their original sign-in method.

---

## 2. File Inventory (Which File Does What)

### 2.1 Backend Files (`backend/`)

| File | Responsibility |
|---|---|
| `prisma/schema.prisma` | Defines `OAuthProvider`, `User`, and `RefreshToken` models. |
| `src/config/env.ts` | Validates auth/JWT/OAuth/cookie/SMTP env vars with Zod and resolves `FRONTEND_URL` & `GOOGLE_CALLBACK_URL`. |
| `src/app.ts` | Global Express middleware (`helmet`, `requestLogger`, credentialed `cors`, JSON body parser, `cookieParser`), `/api` mount, error handlers. |
| `src/routes/index.ts` | Mounts `/api/auth` **before** `visitorMiddleware` (auth routes do not depend on `visitor_id`). |
| `src/middleware/auth.middleware.ts` | Implements `requireAuth`, `jwtResolver`, and test seam helpers `configureAuth` / `resetAuth`. |
| `src/modules/auth/auth.routes.ts` | Initializes Passport `GoogleStrategy` + declares all `/api/auth/*` endpoints and body validation middleware. |
| `src/modules/auth/auth.schema.ts` | Strict Zod `.strict()` schemas (`signupSchema`, `loginSchema`, `verifyCodeSchema`, `resendCodeSchema`). |
| `src/modules/auth/auth.types.ts` | TypeScript interfaces (`AuthTokens`, `AuthUser`, `AccessTokenPayload`, `RefreshTokenPayload`, `GoogleProfile`). |
| `src/modules/auth/auth.controller.ts` | HTTP handlers, host-only cookie helpers (`refresh_token`, `proctora_session`), OAuth `#token=` redirect, `req.user!.id` lookup. |
| `src/modules/auth/auth.service.ts` | Core auth logic: bcrypt, JWT signing/verification, UUID refresh issuance/rotation, User-Agent parsing, 6-digit code lifecycle, Google upsert, conflict checks. |
| `src/modules/auth/auth.repository.ts` | Prisma DB access and SHA-256 token hashing (`hashToken`, `createEmailUser`, `upsertGoogleUser`, `rotateRefreshToken`, `recordLogin`, etc.). |
| `src/core/mailer/mailer.ts` | Nodemailer SMTP transport + HTML email builder `buildVerificationEmailHtml` (`cid:proctora-logo@proctora`). |
| `src/core/mailer/logoData.ts` | Base64 PNG (`PROCTORA_LOGO_BASE64`, 236×120) compiled into `dist/` for inline email CID attachment. |
| `src/types/http.d.ts` | Express `Request` type augmentation (`req.user?: { id: string }`). |

### 2.2 Frontend Files (`frontend/`)

| File | Responsibility |
|---|---|
| `next.config.ts` | Rewrites `/api/:path*` to `backendOrigin/api/:path*` so API calls and cookies are same-origin on Vercel/production. |
| `middleware.ts` | Edge guard (`O11`) checking `proctora_session` cookie on protected routes when frontend & API share host. |
| `lib/auth.ts` | Holds `inMemoryAccessToken`, `consumeTokenFromHash()` for Google OAuth redirects, and `isTokenExpiredOrMissing()` (30s expiry skew). |
| `lib/api.ts` | Single `fetch` wrapper (`credentials: "include"`), single-flight `silentRefresh()` / `getValidToken()`, automatic 401 refresh-retry, and login redirect. |
| `lib/quizApi.ts` | Typed `authApi` (`me`, `login`, `signup`, `verifyCode`, `resendCode`, `logout`). |
| `components/ui/RequireAuth.tsx` | Client route guard: consumes `#token=`, calls `getValidToken()`, redirects to `/auth?tab=login&next=...` if unauthenticated. |
| `components/Navbar.tsx` | Reads session via `consumeTokenFromHash()` + `getValidToken()` + `authApi.me(true)`, displays avatar/menu, implements `handleLogout`. |
| `app/auth/page.tsx` | Dual Login / Sign Up UI + `VerifyCodeScreen` (6-digit OTP input with paste/auto-advance & 120s resend cooldown) + Google OAuth redirect trigger. |

---

## 3. Database Schema & Types

### 3.1 Prisma Models (`backend/prisma/schema.prisma`)

```prisma
enum OAuthProvider {
  email  // email + password signup
  google // Google OAuth 2.0
}

model User {
  id                String        @id @default(uuid())
  username          String        @default(dbgenerated("gen_random_uuid()::text"))
  email             String        @unique
  passwordHash      String?       // bcrypt hash for email provider; null for Google
  pictureUrl        String?
  occupation        String?       // "educator" | "student" from signup
  oauthProvider     OAuthProvider @default(email)
  deleted           Boolean       @default(false)
  deletedAt         DateTime?
  createdAt         DateTime      @default(now())
  updatedAt         DateTime      @updatedAt
  lastLoggedInAt    DateTime?
  firstLoginIp      String?       // set once on very first login
  firstLoginBrowser String?       // Chrome | Edge | Firefox | Safari | Opera | IE
  firstLoginDevice  String?       // iPhone | iPad | Android Mobile | Mobile | Mac | Windows PC | Linux PC

  loginCode           String?     // SHA-256 hash of 6-digit verification code
  loginCodeExpiresAt  DateTime?
  loginCodeLastSentAt DateTime?   // NOT cleared on verify so 2-min cooldown still holds

  refreshTokens RefreshToken[]
  ...
}

model RefreshToken {
  id        String    @id @default(uuid())
  tokenHash String    @unique     // SHA-256 of opaque UUID v4 raw token
  userId    String
  expiresAt DateTime
  createdAt DateTime  @default(now())
  revokedAt DateTime?

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId])
}
```

### 3.2 Client-Safe Output & JWT Payloads (`backend/src/modules/auth/auth.types.ts` & `auth.service.ts`)

```ts
export interface AccessTokenPayload {
  sub: string; // User.id
  email: string;
  iat?: number;
  exp?: number;
}
```

`toAuthUser(user)` maps `User` to `AuthUser`, explicitly stripping `passwordHash`, `loginCode`, `deleted`, and device telemetry:
```ts
function toAuthUser(user: User): AuthUser {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    pictureUrl: user.pictureUrl,
    occupation: user.occupation,
    oauthProvider: user.oauthProvider,
    createdAt: user.createdAt,
    lastLoggedInAt: user.lastLoggedInAt,
  };
}
```

---

## 4. Environment & Cookie Rules

### 4.1 Auth Environment Variables (`backend/src/config/env.ts`)

| Variable | Default / Validation | Role |
|---|---|---|
| `JWT_ACCESS_SECRET` | Required string (`min(1)`) | Signs/verifies access JWTs |
| `JWT_REFRESH_SECRET` | Required string (`min(1)`) | Validated at startup (raw refresh tokens are UUIDs hashed with SHA-256 in DB) |
| `JWT_ACCESS_EXPIRES_IN` | `"15m"` | `s`/`m`/`h`/`d` access JWT expiry |
| `JWT_REFRESH_EXPIRES_IN` | `"7d"` | Parsed by `parseDurationMs` for DB `RefreshToken.expiresAt` |
| `REFRESH_COOKIE_MAX_AGE` | `604800` (7 days, seconds) | `maxAge` for `refresh_token` and `proctora_session` cookies |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Required strings | Google OAuth 2.0 credentials |
| `FRONTEND_URL` | `parsed.data.FRONTEND_URL ?? first concrete CORS_ORIGIN ?? "http://localhost:3000"` | Post-OAuth redirect target & default OAuth callback base |
| `GOOGLE_CALLBACK_URL` | `parsed.data.GOOGLE_CALLBACK_URL ?? "${frontendUrl}/api/auth/google/callback"` | Registered in Passport `GoogleStrategy`; points to frontend proxy origin so callback Set-Cookie lands on frontend domain |
| `COOKIE_SECURE` / `COOKIE_SAME_SITE` | `"false"` / `"lax"` | `secure = env.COOKIE_SECURE \|\| sameSite === "none" \|\| isProduction` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` | Optional SMTP; `noreply@proctora.com` | If `SMTP_HOST` is missing, `sendVerificationEmail` logs the OTP code as a mock send and returns without throwing |

### 4.2 Auth Cookies (`backend/src/modules/auth/auth.controller.ts`)

```ts
const REFRESH_COOKIE = "refresh_token";
const SESSION_COOKIE = "proctora_session";

function buildAuthCookieOptions(path: string): CookieOptions {
  const sameSite = env.COOKIE_SAME_SITE;
  const secure = env.COOKIE_SECURE || sameSite === "none" || isProduction;
  return {
    httpOnly: true,
    secure,
    sameSite,
    maxAge: env.REFRESH_COOKIE_MAX_AGE * 1000,
    path,
  };
}
```

- **No `Domain` attribute (host-only):** `setSessionCookie` and `setRefreshCookie` intentionally omit `domain` so browsers store cookies directly on the host seen through Next.js `/api/*` rewrites (`.vercel.app` is on the Public Suffix List, so cross-subdomain cookies cannot be shared across Vercel apps).
- **`refresh_token`**: `path: "/api/auth"`, `httpOnly: true`. Only sent by the browser on `/api/auth/refresh` and `/api/auth/logout`.
- **`proctora_session`**: value `"1"`, `path: "/"`, `httpOnly: true`. Sent on normal page requests so `frontend/middleware.ts` can detect session presence when `isSameHost` is true.
- **Clearing:** `clearRefreshCookie` / `clearSessionCookie` pass the matching `path`, `httpOnly`, `secure`, and `sameSite` (minus `maxAge`) to `res.clearCookie(...)`.

---

## 5. Backend Request Validation, Routing & Guards

### 5.1 Zod Input Schemas (`backend/src/modules/auth/auth.schema.ts`)

All 4 request schemas call `.strict()` to reject unexpected/smuggled fields with `422 VALIDATION_ERROR`:
- `signupSchema`: `email`, `password` (8–128 chars), `confirmPassword` (`.refine` equality), `username` (1–100 chars), `occupation` (`"educator" | "student"`).
- `loginSchema`: `email`, `password` (`min(1)`).
- `verifyCodeSchema`: `email`, `code` (`length(6)`).
- `resendCodeSchema`: `email`.

### 5.2 Router & Passport Initialization (`backend/src/routes/index.ts` & `auth.routes.ts`)

1. `backend/src/routes/index.ts` mounts `apiRouter.use("/auth", authRouter)` **before** `apiRouter.use(visitorMiddleware)` so auth never touches `visitor_id`.
2. `authRouter.use(passport.initialize())` initializes Passport only on `/api/auth/*` (stateless `session: false` — Express sessions are never created).
3. `GoogleStrategy` maps `profile.emails[0].value`, `profile.id`, `profile.displayName`, and `profile.photos[0].value` to a temporary `GoogleProfile` stored on `req.user` strictly during `/google/callback`.

### 5.3 Route Guard (`backend/src/middleware/auth.middleware.ts`)

```ts
const jwtResolver: UserResolver = (req: Request) => {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) return null;

  const token = authHeader.slice(7);
  const payload = verifyAccessToken(token);
  if (!payload) return null;

  return { id: payload.sub };
};

export const requireAuth: RequestHandler = async (req, _res, next) => {
  try {
    const user = await userResolver(req);
    if (!user) throw new UnauthorizedError("Valid access token required");
    req.user = { id: user.id };
    next();
  } catch (err) {
    next(err);
  }
};
```

- `configureAuth(resolver)` / `resetAuth()` allow Jest tests to inject a mock user without signing real JWTs.
- Downstream services always take the identity exclusively from `req.user!.id`, never from request body/query.

---

## 6. Core Authentication Flows (End-to-End Code Logic)

### 6.1 Flow A — Email/Password Sign Up + 6-Digit Verification

1. **Frontend (`SignupFormPanel` in `frontend/app/auth/page.tsx`):**
   - Collects `role` (`"educator" | "student"`), `firstName`, `lastName`, `email`, `password` (min 8), `confirmPassword`, and `acceptedTerms`.
   - Calls `POST /api/auth/signup` via `apiRequest(..., { auth: false })`.
   - On success (`202`), sets `verifyEmail` and swaps the view to `<VerifyCodeScreen />` (6 individual digit `<input>` boxes with paste + Backspace navigation).
2. **Backend (`authController.signup` → `authService.signup`):**
   - Rejects existing emails via `409 ConflictError`: targeted message if `oauthProvider === "google"` vs `"email"`.
   - Hashes password with `bcrypt.hash(params.password, 12)` and creates user row (`oauthProvider: "email"`).
   - Generates random 6-digit string `Math.floor(100000 + Math.random() * 900000).toString()`, hashes it (`authRepo.hashToken(code)`), and saves `loginCode` + `loginCodeExpiresAt` (`+10 min`) + `loginCodeLastSentAt`.
   - Sends verification HTML email via `sendVerificationEmail(user.email, code)` (`backend/src/core/mailer/mailer.ts`, embedding `proctora-logo.png` inline via CID). **If SMTP throws during signup**, calls `authRepo.deleteUser(user.id)` so no unverified dangling user remains.
   - Returns HTTP `202` `{ data: { status: "verification_required", email } }` (**no tokens/cookies yet**).
3. **Code Verification (`POST /api/auth/verify-code`):**
   - `authService.verifyCode` verifies user exists, `!user.deleted`, `oauthProvider === "email"`, `loginCode` exists & unexpired, and `hashToken(code) === user.loginCode`.
   - Calls `clearLoginCode(user.id)` (keeps `loginCodeLastSentAt`), `recordLogin(...)`, signs `accessToken`, creates DB `RefreshToken`, and controller sets `refresh_token` + `proctora_session` cookies + returns `200` `{ data: { user, accessToken } }`.
   - Frontend calls `setAccessToken(data.accessToken)` and `router.replace(safeNext)`.
4. **Resend Code (`POST /api/auth/resend-code`):**
   - Returns `{ status: "code_sent" }` silently if account does not exist or is non-email (prevents enumeration).
   - Enforces a **2-minute cooldown** (`CODE_RESEND_COOLDOWN_MS = 120_000`) against `loginCodeLastSentAt`, throwing `400 BadRequestError` if too soon; if SMTP fails on resend, clears `loginCode` so the user is not locked out of retrying.

### 6.2 Flow B — Email/Password Login

1. **Frontend (`LoginFormPanel` in `app/auth/page.tsx`):** Posts `{ email, password }` to `POST /api/auth/login` (`auth: false`), calls `setAccessToken`, redirects to `safeNext` (validated relative path starting with `/` and not `//`).
2. **Backend (`authService.login`):**
   - Missing user, `user.deleted`, or missing `passwordHash` → `401 UnauthorizedError("Invalid email or password")` (or `"This account has been deleted"`).
   - `user.oauthProvider === "google"` → `409 ConflictError("This email is registered with Google OAuth. Please sign in with Google.")`.
   - `bcrypt.compare(password, user.passwordHash)` → mismatch throws `401`.
   - Records `lastLoggedInAt` + once-only first-login IP/browser/device (`parseUserAgent`), issues `accessToken` + DB-hashed `refreshToken`, sets both cookies, returns `200` `{ data: { user, accessToken } }`.

### 6.3 Flow C — Google OAuth 2.0

1. **Frontend (`AuthContent.handleGoogleAuth`):**
   - Performs full browser navigation (`window.location.assign(...)`) to `${API_BASE}/api/auth/google` (or `${window.location.origin}/api/auth/google` when `API_BASE === ""` in production).
   - Note: full page navigation avoids Next.js router/RSC fetch issues and hits the `/api/auth/google` rewrite in `next.config.ts`.
2. **Google Redirect + Callback (`auth.routes.ts` → `auth.controller.ts` → `authService.googleOAuth`):**
   - Passport redirects to Google (`scope: ["profile", "email"]`, `session: false`), and Google returns the authorization code to `env.GOOGLE_CALLBACK_URL` (`${frontendUrl}/api/auth/google/callback` in production).
   - `authService.googleOAuth`:
     - If user exists with `oauthProvider === "email"` → `409 ConflictError("This email is registered with email/password. Please sign in with email.")`.
     - If `user.deleted` → `401 UnauthorizedError`.
     - Otherwise `upsertGoogleUser` creates user or refreshes `username` and `pictureUrl`.
     - Records login telemetry, issues `accessToken` + `refreshToken`, sets `refresh_token` and `proctora_session` cookies **on the frontend origin response**.
     - Redirects browser to `${frontendUrl}/dashboard#token=${tokens.accessToken}`.
3. **Frontend Hash Consumption (`frontend/lib/auth.ts`):**
   - `consumeTokenFromHash()` (called inside `RequireAuth` and `Navbar` `useEffect`) reads `#token=...`, stores it in `inMemoryAccessToken`, and strips the hash with `window.history.replaceState(...)` so the token never remains in browser URL/history and is never sent to servers via Referer.

### 6.4 Flow D — Refresh Token Rotation & Automatic 401 Recovery (`lib/api.ts`)

```
Client request needs auth
  ├─ getValidToken()
  │    ├─ in-memory token present & exp > now + 30s  → use it
  │    └─ missing or expiring soon → silentRefresh()
  │
  ├─ silentRefresh() (single shared `refreshPromise` prevents parallel refresh races)
  │    └─ fetch(`${API_BASE}/api/auth/refresh`, { method: "POST", credentials: "include" })
  │         ├─ backend verifies SHA-256(cookie) exists, !revokedAt, !expired, user !deleted
  │         ├─ atomic transaction: revoke old RefreshToken, create new RefreshToken
  │         ├─ set new `refresh_token` + `proctora_session` cookies, return new `accessToken`
  │         └─ failure → clearAccessToken() → return null
  │
  └─ Request returns 401?
       └─ retry once with fresh `silentRefresh()` token; if still fails → redirectToLogin()
          (unless `skipAuthRedirect: true`, e.g., passive check in Navbar)
```

Because `inMemoryAccessToken` resets on every hard refresh or new tab, **`getValidToken()` calling `silentRefresh()` via the `HttpOnly` `refresh_token` cookie is what keeps sessions persistent across page reloads and link navigations** (e.g., opening `/q/<slug>` or refreshing `/dashboard`).

### 6.5 Flow E — Frontend Route Guards (`middleware.ts` & `RequireAuth.tsx`)

1. **Edge Guard (`frontend/middleware.ts`):**
   - Matches `["/dashboard/:path*", "/quizzes/:path*", "/q/:path*", "/attempts/:path*"]`.
   - Compares `new URL(NEXT_PUBLIC_API_URL).hostname === req.nextUrl.hostname`.
   - If same host and `proctora_session` cookie is missing, immediately redirects `307` to `/auth?tab=login&next=<originalUrl>`.
   - If hosts differ (e.g. `NEXT_PUBLIC_API_URL` still points to backend host while frontend runs through `/api/*` rewrite, or local dev `localhost:3000` vs `localhost:5000`), passes through (`NextResponse.next()`) and defers to `RequireAuth`.
2. **Client Guard (`frontend/components/ui/RequireAuth.tsx`):**
   - Runs `consumeTokenFromHash()` then `getValidToken()`.
   - Shows `"Verifying session..."` loading screen until verified; redirects to `/auth?tab=login&next=<pathname>` if `getValidToken()` returns `null`.
3. **Navbar (`frontend/components/Navbar.tsx`):**
   - Re-checks `getValidToken()` on `pathname` changes and fetches user info via `authApi.me(true)` (`skipAuthRedirect: true` so unauthenticated landing pages never trigger forced redirects).

### 6.6 Flow F — Logout

1. `Navbar.handleLogout()` calls `authApi.logout()` (`POST /api/auth/logout`, `requireAuth` gated), ignores network errors so client cleanup always runs, calls `clearAccessToken()`, clears React user state, and `router.replace("/auth?tab=login")`.
2. Backend `authController.logout` reads `req.cookies["refresh_token"]`, revokes `hashToken(rawRefreshToken)` in Postgres (`revokedAt = now()`), clears both `refresh_token` (`path: "/api/auth"`) and `proctora_session` (`path: "/"`), and returns `{ data: { ok: true } }`.

---

## 7. API Endpoints Reference (`/api/auth`)

| Method & Path | Guard / Middleware | Request Body | Response | Cookies Set / Cleared |
|---|---|---|---|---|
| `POST /api/auth/signup` | `validateBody(signupSchema)` | `{ email, password, confirmPassword, username, occupation }` | `202` `{ data: { status: "verification_required", email } }` | — |
| `POST /api/auth/verify-code` | `validateBody(verifyCodeSchema)` | `{ email, code }` | `200` `{ data: { user, accessToken } }` | Sets `refresh_token`, `proctora_session` |
| `POST /api/auth/resend-code` | `validateBody(resendCodeSchema)` | `{ email }` | `200` `{ data: { status: "code_sent" } }` | — |
| `POST /api/auth/login` | `validateBody(loginSchema)` | `{ email, password }` | `200` `{ data: { user, accessToken } }` | Sets `refresh_token`, `proctora_session` |
| `GET /api/auth/google` | Passport `google` (`session: false`) | — | `302` to Google OAuth | — |
| `GET /api/auth/google/callback` | Passport `google` (`session: false`) | Google OAuth query | `302` to `${FRONTEND_URL}/dashboard#token=<jwt>` | Sets `refresh_token`, `proctora_session` |
| `GET /api/auth/google/failure` | — | — | `401` `{ error: { code: "OAUTH_FAILED", ... } }` | — |
| `POST /api/auth/refresh` | `refresh_token` cookie | — | `200` `{ data: { user, accessToken } }` | Rotates `refresh_token`, sets `proctora_session` |
| `POST /api/auth/logout` | `requireAuth` | — | `200` `{ data: { ok: true } }` | Clears `refresh_token` & `proctora_session` |
| `GET /api/auth/me` | `requireAuth` | — | `200` `{ data: { user } }` | — |

---

## 8. Security Invariants Summary

- **No browser token persistence:** `accessToken` lives exclusively in `inMemoryAccessToken` (`frontend/lib/auth.ts`).
- **No raw refresh tokens or OTPs in DB:** Both `RefreshToken.tokenHash` and `User.loginCode` store SHA-256 hex digests (`auth.repository.ts`), never plaintext secrets.
- **No direct `fetch` outside `lib/api.ts`:** All API calls, credential inclusion, 401 refresh concurrency deduplication, and error unwrapping stay centralized.
- **Same-origin cookie security:** Production requests route through Next.js `/api/*` rewrites with host-only `HttpOnly`, `Secure` cookies (`refresh_token` scoped strictly to `/api/auth`).
- **Trust boundary:** Every protected backend route uses `requireAuth` → `req.user!.id` from the verified JWT `sub` claim, never client-supplied user IDs.
