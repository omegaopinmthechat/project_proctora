# `auth_working.md` — Complete Authentication Architecture & Code Reference

> **Purpose:** Exhaustive technical reference for Proctora's authentication system across **Express backend (`backend/`)**, **Next.js frontend (`frontend/`)**, **PostgreSQL / Prisma**, and **Vercel same-origin proxying**. Every file path, symbol name, schema, cookie rule, rate limit, and code flow documented here reflects the live shipped implementation after [`auth_fix.md`](auth_fix.md) (AF0–AF12).

---

## 1. High-Level Architecture & Auth Model

Proctora uses a **hybrid stateful-refresh + stateless-access JWT architecture**:

1. **Short-lived Access Token (JWT, stateless, in-memory only):**
   - Signed with pinned `algorithm: "HS256"`, `issuer: "proctora"` (`JWT_ISSUER`), and `audience: "proctora-web"` (`JWT_AUDIENCE`) using `env.JWT_ACCESS_SECRET` (default TTL `15m`). Verified with `algorithms: ["HS256"]` and matching issuer/audience.
   - Payload holds `{ sub: userId, email }` *(amended: gains `sid: string` login-session claim — see `PROCTOR_ENFORCEMENT_SPEC.md` §4.3)*.
   - Held **strictly in JavaScript module memory** (`frontend/lib/auth.ts`) — never persisted to `localStorage`, `sessionStorage`, or JS-readable cookies.

2. **Long-lived Refresh Token (opaque UUID v4, HttpOnly cookie + DB hash + rotation grace):**
   - Generated with `crypto.randomUUID()`, hashed with **SHA-256** (`hashToken`), and stored in Postgres (`RefreshToken` table, default TTL `7d`).
   - Sent to the browser as a host-only `HttpOnly` cookie named `refresh_token` (`path: "/api/auth"`).
   - **Race-safe conditional rotation:** `POST /api/auth/refresh` atomically revokes the presented token (`revokedAt = now()`) via conditional `updateMany({ where: { id, revokedAt: null } })` inside `rotateRefreshToken` and records `replacedByTokenId` pointing to the replacement token. *(Amended: `RefreshToken.sessionId` is created on login/verify/Google and carried through every rotation and grace re-issue — see `PROCTOR_ENFORCEMENT_SPEC.md` §4.3.)*
   - **15 s Rotation-Reuse Grace Window (`REFRESH_REUSE_GRACE_MS = 15_000`):** A token revoked **by rotation** (`replacedByTokenId != null`) within 15 seconds (or a concurrent race loser) is re-answered once per request with fresh tokens. Expired rows, missing tokens, deleted users, and logout/reset-revoked tokens (`replacedByTokenId == null`) always return `401` immediately. `/api/auth/refresh` **never** clears cookies on failure.

3. **Client-Side Single-Flight, Cross-Tab Serialized Refresh (`frontend/lib/api.ts`):**
   - `silentRefresh()` serializes cross-tab refreshes with the Web Locks API (`navigator.locks.request("proctora-refresh", ...)` with fallback when absent) and deduplicates intra-tab callers via a single shared `refreshPromise` cleared in `.finally()`.
   - Only `401` / `403` from `/api/auth/refresh` clears the in-memory session and redirects. Network errors, aborts, `429`, and `5xx` retry on `[300, 600, 1200]` ms and then throw `SessionCheckFailed` (mapped to `ApiError(503, "SESSION_CHECK_FAILED")` in `performRequest` without clearing/redirecting).
   - `keepalive: true` requests use `getAccessToken()` only and never trigger refresh or redirect.

4. **Edge Presence Cookie (`proctora_session`) & Same-Origin Rewrite:**
   - Host-only `HttpOnly` flag cookie `"1"` (`path: "/"`) set alongside `refresh_token` and cleared on `POST /api/auth/logout` (which requires **no** access token so dead sessions still revoke and clear cookies cleanly).
   - Production API calls use same-origin `/api/:path*` rewrites in `frontend/next.config.ts` (`BACKEND_API_URL`) so cookies remain first-party host-only cookies.

5. **Two Supported Identity Providers (`OAuthProvider`):**
   - **`email` (Verified Email + Password + 6-Digit CSPRNG HMAC OTP):** Signup hashes password with `bcryptjs` (cost `12`), enforces `8..72` UTF-8 bytes (`passwordSchema`), normalizes emails (`trim().toLowerCase()`), requires verified `User.emailVerifiedAt` before issuing sessions (unverified logins throw `403 EMAIL_NOT_VERIFIED`), and enforces a **5-attempt race-safe cap** per code.
   - **`google` (Google OAuth 2.0 via Passport):** Stateless (`session: false`), enforces `oauth_state` CSRF cookie + constant-time query comparison, requires Google `email_verified === true`, converts unverified email-provider accounts transactionally (`claimUnverifiedEmailAsGoogleTx`), rejects verified email-provider conflicts (`google_conflict`) and deleted accounts (`google_deleted`), redirects all failures to `/auth?tab=login&error=<code>` (never raw JSON), and redirects on success cleanly to `/dashboard` with no `#token=` in the URL.

---

## 2. File Inventory (Which File Does What)

### 2.1 Backend Files (`backend/`)

| File | Responsibility |
|---|---|
| `prisma/schema.prisma` | Defines `OAuthProvider`, `User` (`emailVerifiedAt`, `loginCodeAttempts`, `resetCode*`), `RefreshToken` (`replacedByTokenId`), `IdempotencyKey`, and `RateLimitBucket`. |
| `src/config/env.ts` | Exports `parseEnv` & fail-fast `env`: validates `>= 32`-char distinct `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` and requires SMTP + `CRON_SECRET` when `NODE_ENV=production`. |
| `src/app.ts` | Global Express middleware (`helmet`, optional `LOG_PROXY_HEADERS` diagnostic for `P7`, `requestLogger`, `cors`, JSON parsers, `cookieParser`), `/api` mount, error handlers. |
| `src/routes/index.ts` | Mounts `/api/auth` and `/api/internal` **before** `visitorMiddleware`. |
| `src/middleware/rateLimit.ts` | Postgres fixed-window limiter: per-user `rateLimit(...)` plus arbitrary-window `rateLimitByKey(...)`, `ipBucketKey`, and SHA-256 `hashEmailBucketKey`. |
| `src/middleware/auth.middleware.ts` | Implements `requireAuth`, `jwtResolver`, and `configureAuth` / `resetAuth`. |
| `src/modules/quiz/quiz.errors.ts` | `RateLimitedError` (`429 RATE_LIMITED` with `details: { retryAfterSeconds }` & `Retry-After` header). |
| `src/modules/auth/auth.constants.ts` | Timing, attempt, password, bcrypt, and JWT constants (`REFRESH_REUSE_GRACE_MS = 15_000`, `CODE_EXPIRY_MS = 600_000`, `CODE_RESEND_COOLDOWN_MS = 120_000`, `MAX_CODE_ATTEMPTS = 5`, `PASSWORD_MIN_LENGTH = 8`, `PASSWORD_MAX_BYTES = 72`, `BCRYPT_ROUNDS = 12`, `JWT_ISSUER`, `JWT_AUDIENCE`). |
| `src/modules/auth/auth.crypto.ts` | Pure OTP helpers: `generateCode` (`crypto.randomInt`), `hashCode` (`HMAC-SHA256` keyed by `JWT_REFRESH_SECRET` with purpose prefix), `safeEqualHex` (`crypto.timingSafeEqual`). |
| `src/modules/auth/auth.errors.ts` | `TooManyAttemptsError` (`429`), `EmailNotVerifiedError` (`403`), `GoogleEmailUnverifiedError`, `GoogleAccountDeletedError`. |
| `src/modules/auth/auth.routes.ts` | Initializes Passport `GoogleStrategy`, mounts `/api/auth/*` routes with `P6` IP & post-`validateBody` hashed-email rate limiters, and verifies `oauth_state` CSRF cookie on `/google/callback`. |
| `src/modules/auth/auth.schema.ts` | Strict Zod `.strict()` schemas (`normalizedEmailSchema`, `passwordSchema`, `signupSchema`, `loginSchema`, `verifyCodeSchema`, `resendCodeSchema`, `forgotPasswordSchema`, `resetPasswordSchema`). |
| `src/modules/auth/auth.types.ts` | Shared TypeScript interfaces (`AuthTokens`, `AuthUser`, `AccessTokenPayload`, `RefreshTokenPayload`, `GoogleProfile` with `emailVerified`). |
| `src/modules/auth/auth.controller.ts` | Cookie helpers (`refresh_token`, `proctora_session`, `oauth_state`), error-redirect mapping for OAuth callbacks, HTTP handlers (refresh never clears cookies on failure; logout works cookie-only). |
| `src/modules/auth/auth.service.ts` | Core business logic: dummy-bcrypt constant-time login + `emailVerifiedAt` gating, unverified re-registration, race-safe verification & password reset flows, grace-window refresh rotation, pinned `HS256` JWT sign/verify, OAuth handling. |
| `src/modules/auth/auth.repository.ts` | Prisma queries (`rotateRefreshToken`, `findRefreshTokenByRaw`, `reserveLoginCodeAttempt`, `invalidateLoginCode`, `completeEmailVerification`, `updateUnverifiedSignup`, `reserveResetCodeAttempt`, `invalidateResetCode`, `completePasswordResetTx`, `claimUnverifiedEmailAsGoogleTx`, etc.). |
| `src/core/mailer/mailer.ts` | Shared HTML email card builder (`buildVerificationEmailHtml`, `buildPasswordResetEmailHtml`, `sendPasswordResetEmail`, best-effort `sendPasswordChangedEmail`); mock-send blocked in production. |
| `src/modules/internal/internal.{routes,controller,service,repository}.ts` | `GET /api/internal/cleanup` daily housekeeping cron protected by constant-time `Authorization: Bearer ${CRON_SECRET}`. |
| `vercel.json` | Configures daily Vercel Cron at `0 3 * * *` -> `/api/internal/cleanup`. |

### 2.2 Frontend Files (`frontend/`)

| File | Responsibility |
|---|---|
| `next.config.ts` | Rewrites `/api/:path*` to `BACKEND_API_URL` / `NEXT_PUBLIC_API_URL`. |
| `middleware.ts` | Edge `proctora_session` guard on `/dashboard/:path*`, `/quizzes/:path*`, `/q/:path*`, `/attempts/:path*`. |
| `lib/auth.ts` | Holds `inMemoryAccessToken`, `REFRESH_RETRY_DELAYS_MS`, `REFRESH_LOCK_NAME`, tolerant `consumeTokenFromHash()`, `isTokenExpiredOrMissing()`. |
| `lib/api.ts` | Single `fetch` wrapper, Web-Lock-serialized `silentRefresh()` with `[300, 600, 1200]` ms retries + `SessionCheckFailed` -> `503 SESSION_CHECK_FAILED`, `keepalive` token-only path. |
| `lib/quizApi.ts` | Typed `authApi` (`me`, `login`, `signup`, `verifyCode`, `resendCode`, `forgotPassword`, `resetPassword`, `logout` with `auth: false, skipAuthRedirect: true`). |
| `lib/authFormUtils.ts` | Pure D10 validation (`validatePasswordD10`), `formatAuthApiError` (§7.4), `mapGoogleErrorCode`, `safeNextRedirect`, `formatCooldownMmSs`. |
| `components/ui/RequireAuth.tsx` | Client guard with loading, authenticated, and `"error"` (`ErrorState` + Retry) states — never redirects on `SessionCheckFailed`. |
| `components/Navbar.tsx` | Passive session check ignoring `SessionCheckFailed`, and cookie-safe `handleLogout`. |
| `app/auth/page.tsx` | Unified auth page: Login, Create Account, `VerifyCodeScreen` (with `initialCooldownSeconds` & `OtpInput`), and `/auth?tab=forgot` (`ForgotPasswordScreen` F1 -> F2 + notice/error banners). |

---

## 3. Core Flows Summary

- **Signup & Re-registration:** Normalized email, `8..72` UTF-8 byte password, CSPRNG 6-digit OTP stored via `hashCode("email_verification", userId, code)`. Existing unverified email accounts are cleanly overwritten & their refresh tokens revoked (`updateUnverifiedSignup`), respecting the `120 s` resend cooldown; SMTP failure only deletes a row created in that same call.
- **Verification & Attempt Cap:** `verifyCode` checks state/expiry, atomically increments `loginCodeAttempts` **before** `safeEqualHex` compare; attempts `> 5` invalidate `loginCode` & throw `429 TOO_MANY_ATTEMPTS` without resetting `loginCodeAttempts` (preventing parallel race bypass). Success sets `emailVerifiedAt`.
- **Login:** Always runs `bcrypt.compare` against `user?.passwordHash ?? DUMMY_HASH` so unknown/deleted accounts match real password timing (`401 "Invalid email or password"`). Unverified email users with the right password get `403 EMAIL_NOT_VERIFIED` with `{ email, codeSent, retryAfterSeconds }`, auto-sending a fresh OTP when outside cooldown, routing the UI directly into `VerifyCodeScreen`.
- **Forgot / Reset Password:** `POST /api/auth/forgot-password` always returns `{ data: { status: "code_sent" } }` (ignoring non-email/deleted/unknown/cooldown-active accounts and clearing state silently on SMTP error). `POST /api/auth/reset-password` enforces 5-attempt cap + `safeEqualHex` (`"password_reset"` purpose), updates password inside one transaction that clears both `resetCode*` & `loginCode*`, sets `emailVerifiedAt` if empty, revokes **all** active `RefreshToken` rows (non-replayable), sends a best-effort confirmation email, and returns `{ data: { status: "password_reset" } }` with no tokens or cookies.
- **Google OAuth:** `GET /google` issues `oauth_state` (`HttpOnly`, `SameSite=Lax`, `Path=/api/auth`, `Max-Age=600`) and passes `state` to Google. `/google/callback` verifies state via `safeEqualHex`, clears `oauth_state`, requires `emailVerified === true`, claims unverified email accounts transactionally, sets auth cookies, and redirects to `${FRONTEND_URL}/dashboard` (or `/auth?tab=login&error=<code>`).
- **Rate Limits (`RateLimitBucket`):** IP limits (`ip:<req.ip>:<route>`) & hashed email limits (`email:<sha256(email)>:<route>`, applied after `validateBody`); `/api/auth/refresh` is intentionally unthrottled.

---

## 4. API Endpoints Reference (`/api/auth` & `/api/internal`)

| Method & Path | Rate Limit / Guard | Request Body | Success / Key Errors | Cookies |
|---|---|---|---|---|
| `POST /api/auth/signup` | IP `20/h`, `validateBody(signupSchema)` | `{ email, password, confirmPassword, username, occupation }` | `202` `{ status: "verification_required", email }`, `409` | — |
| `POST /api/auth/login` | IP `300/15m`, `validateBody`, Email `8/15m` | `{ email, password }` | `200` `{ user, accessToken }`, `401`, `403 EMAIL_NOT_VERIFIED`, `409` | Sets `refresh_token`, `proctora_session` |
| `POST /api/auth/verify-code` | IP `300/15m`, `validateBody(verifyCodeSchema)` | `{ email, code }` | `200` `{ user, accessToken }`, `401`, `429 TOO_MANY_ATTEMPTS` | Sets `refresh_token`, `proctora_session` |
| `POST /api/auth/resend-code` | `validateBody`, Email `5/h` | `{ email }` | `200` `{ status: "code_sent" }`, `400` cooldown, `429 RATE_LIMITED` | — |
| `POST /api/auth/forgot-password` | IP `60/h`, `validateBody`, Email `3/h` | `{ email }` | Always `200` `{ status: "code_sent" }` (or `429 RATE_LIMITED`) | — |
| `POST /api/auth/reset-password` | IP `100/h`, `validateBody`, Email `10/h` | `{ email, code, newPassword, confirmPassword }` | `200` `{ status: "password_reset" }`, `401`, `429 TOO_MANY_ATTEMPTS` | — |
| `GET /api/auth/google` | Passport `google` (`session: false`, `state`) | — | `302` to Google OAuth consent | Sets `oauth_state` |
| `GET /api/auth/google/callback` | CSRF `oauth_state` check + Passport | Google query | `302` `${FRONTEND_URL}/dashboard` or `/auth?tab=login&error=<code>` | Clears `oauth_state`; sets `refresh_token`, `proctora_session` |
| `GET /api/auth/google/failure` | — | — | `302` `${FRONTEND_URL}/auth?tab=login&error=google_failed` | — |
| `POST /api/auth/refresh` | `refresh_token` cookie (**no rate limit**) | — | `200` `{ user, accessToken }`, `401` (never clears cookies) | Rotates `refresh_token`, sets `proctora_session` |
| `POST /api/auth/logout` | **none** (cookie-only) | — | `200` `{ ok: true }` | Revokes token; clears `refresh_token` & `proctora_session` |
| `GET /api/auth/me` | `requireAuth` | — | `200` `{ user }`, `401` | — |
| `GET /api/internal/cleanup` | **Before `visitorMiddleware`**; Bearer `CRON_SECRET` | — | `200` `{ deleted: { refreshTokens, idempotencyKeys, rateLimitBuckets } }`, `401` | — |
