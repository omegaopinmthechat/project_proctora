/**
 * auth.routes.ts — declares all /api/auth/* paths.
 *
 * Passport is initialised here (not in app.ts) because it is only needed for
 * the Google OAuth flow. Calling passport.initialize() in the route file keeps
 * the middleware chain clean and avoids importing passport everywhere.
 */

import { randomBytes } from "node:crypto";
import { Router } from "express";
import passport from "passport";
import { Strategy as GoogleStrategy } from "passport-google-oauth20";
import type { RequestHandler } from "express";
import { env } from "../../config/env.js";
import { validateBody } from "../../middleware/validate.js";
import { requireAuth } from "../../middleware/auth.middleware.js";
import {
  hashEmailBucketKey,
  ipBucketKey,
  rateLimitByKey,
} from "../../middleware/rateLimit.js";
import { safeEqualHex } from "./auth.crypto.js";
import {
  forgotPasswordSchema,
  loginSchema,
  resendCodeSchema,
  resetPasswordSchema,
  signupSchema,
  verifyCodeSchema,
} from "./auth.schema.js";
import * as authController from "./auth.controller.js";
import type { GoogleProfile } from "./auth.types.js";


// ── Passport / Google OAuth setup ──────────────────────────────────────────

/**
 * Configure the Google OAuth 2.0 strategy (without passReqToCallback).
 * The verify callback stores the normalised Google profile as the Passport
 * "user" object. The auth controller retrieves it from req.user (temporarily
 * during the OAuth flow only; it is overwritten by our real user id after
 * token issuance).
 */
passport.use(
  new GoogleStrategy(
    {
      clientID: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
      callbackURL: env.GOOGLE_CALLBACK_URL,
    },
    (
      _accessToken: string,
      _refreshToken: string,
      profile: import("passport-google-oauth20").Profile,
      done: any,
    ) => {
      const primaryEmail = profile.emails?.[0] as
        | { value?: string; verified?: boolean }
        | undefined;
      const email = primaryEmail?.value;
      if (!email) {
        return done(new Error("No email returned from Google"), undefined);
      }

      const rawJson = (profile as { _json?: { email_verified?: unknown } })._json;
      const emailVerified =
        rawJson?.email_verified === true || primaryEmail?.verified === true;

      // Store the normalised profile as the Passport user for this flow.
      const googleProfile: GoogleProfile = {
        googleId: profile.id,
        email,
        emailVerified,
        displayName: profile.displayName ?? email,
        pictureUrl: profile.photos?.[0]?.value ?? null,
      };

      done(null, googleProfile);
    },
  ),
);

// Passport session serialisation is not used — JWTs are stateless.
passport.serializeUser((user, done) => done(null, user));
passport.deserializeUser((obj, done) => done(null, obj as Express.User));

// ── Rate limiters (auth_fix.md P6) ─────────────────────────────────────────

const authIpLimit = (route: string, limit: number, windowSeconds: number): RequestHandler =>
  rateLimitByKey({
    limit,
    windowSeconds,
    bucketKey: (req) => ipBucketKey(req, route),
  });

const authEmailLimit = (route: string, limit: number, windowSeconds: number): RequestHandler =>
  rateLimitByKey({
    limit,
    windowSeconds,
    bucketKey: (req) => {
      const email = (req.body as { email?: unknown } | undefined)?.email;
      return typeof email === "string" ? hashEmailBucketKey(email, route) : null;
    },
  });

// ── Router ─────────────────────────────────────────────────────────────────

export const authRouter: Router = Router();

// Initialize Passport on every request through this router only.
authRouter.use(passport.initialize());

/**
 * POST /api/auth/signup
 * Creates a new email/password account (or re-registers an unverified one).
 */
authRouter.post(
  "/signup",
  authIpLimit("signup", 20, 3600),
  validateBody(signupSchema),
  authController.signup,
);

/**
 * POST /api/auth/login
 * Authenticates an email/password user. Returns user + access token (200).
 * Refresh token is set as an HttpOnly cookie.
 */
authRouter.post(
  "/login",
  authIpLimit("login", 300, 900),
  validateBody(loginSchema),
  authEmailLimit("login", 8, 900),
  authController.login,
);

/**
 * POST /api/auth/verify-code
 * Verifies the email confirmation code.
 */
authRouter.post(
  "/verify-code",
  authIpLimit("verify_code", 300, 900),
  validateBody(verifyCodeSchema),
  authController.verifyCode,
);

/**
 * POST /api/auth/resend-code
 * Resends the email confirmation code.
 */
authRouter.post(
  "/resend-code",
  validateBody(resendCodeSchema),
  authEmailLimit("resend_code", 5, 3600),
  authController.resendCode,
);

/**
 * POST /api/auth/forgot-password
 * Always returns `{ data: { status: "code_sent" } }` without leaking email existence.
 */
authRouter.post(
  "/forgot-password",
  authIpLimit("forgot_password", 60, 3600),
  validateBody(forgotPasswordSchema),
  authEmailLimit("forgot_password", 3, 3600),
  authController.forgotPassword,
);

/**
 * POST /api/auth/reset-password
 * Verifies the 6-digit reset OTP, resets password, revokes all sessions, issues no tokens.
 */
authRouter.post(
  "/reset-password",
  authIpLimit("reset_password", 100, 3600),
  validateBody(resetPasswordSchema),
  authEmailLimit("reset_password", 10, 3600),
  authController.resetPassword,
);

/**
 * GET /api/auth/google
 * Redirects the browser to Google's OAuth consent screen.
 * Requested scopes: profile (display name + picture) + email.
 */
authRouter.get("/google", (req, res, next) => {
  const state = randomBytes(16).toString("hex");
  const safeNext = authController.sanitizeOAuthNextPath(req.query.next);
  authController.setOAuthStateCookie(res, state);
  authController.setOAuthNextCookie(res, safeNext);
  passport.authenticate("google", {
    scope: ["profile", "email"],
    session: false,
    state,
  })(req, res, next);
});

/**
 * GET /api/auth/google/callback
 * Verifies OAuth state CSRF cookie, exchanges code via Passport, sets cookies,
 * and redirects cleanly to the validated `oauth_next` path or `/dashboard` (or `/auth?tab=login&error=<code>`).
 */
authRouter.get(
  "/google/callback",
  (req, res, next) => {
    const cookieState = req.cookies?.[authController.OAUTH_STATE_COOKIE] as
      | string
      | undefined;
    const safeNext = authController.sanitizeOAuthNextPath(
      req.cookies?.[authController.OAUTH_NEXT_COOKIE],
    );
    const queryState = typeof req.query.state === "string" ? req.query.state : "";
    authController.clearOAuthStateCookie(res);
    authController.clearOAuthNextCookie(res);
    (res.locals as { oauthNext?: string }).oauthNext = safeNext;

    if (!cookieState || !queryState || !safeEqualHex(cookieState, queryState)) {
      return authController.googleErrorRedirect(res, "google_state", safeNext);
    }

    passport.authenticate(
      "google",
      { session: false },
      (err: unknown, user: Express.User | false) => {
        if (err || !user) {
          return authController.googleErrorRedirect(res, "google_failed", safeNext);
        }
        req.user = user;
        return next();
      },
    )(req, res, next);
  },
  authController.googleCallback,
);

/**
 * GET /api/auth/google/failure
 * Redirect target when Google OAuth fails — redirects to the frontend banner.
 */
authRouter.get("/google/failure", ((_req, res) => {
  authController.googleErrorRedirect(res, "google_failed");
}) as RequestHandler);

/**
 * POST /api/auth/refresh
 * Reads the HttpOnly refresh cookie, rotates the token, returns new access token.
 * No auth guard — the refresh cookie IS the credential for this endpoint.
 */
authRouter.post("/refresh", authController.refresh);

/**
 * POST /api/auth/logout
 * Revokes the refresh token (if present) and always clears both auth cookies.
 * No access-token guard — works even when the session is already dead (§4.2).
 */
authRouter.post("/logout", authController.logout);

/**
 * GET /api/auth/me
 * Returns the authenticated user's profile.
 * Requires a valid access token via requireAuth.
 */
authRouter.get("/me", requireAuth, authController.me);
