/**
 * auth.routes.ts — declares all /api/auth/* paths.
 *
 * Passport is initialised here (not in app.ts) because it is only needed for
 * the Google OAuth flow. Calling passport.initialize() in the route file keeps
 * the middleware chain clean and avoids importing passport everywhere.
 */

import { Router } from "express";
import passport from "passport";
import { Strategy as GoogleStrategy } from "passport-google-oauth20";
import type { RequestHandler } from "express";
import { env } from "../../config/env.js";
import { validateBody } from "../../middleware/validate.js";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { signupSchema, loginSchema, verifyCodeSchema, resendCodeSchema } from "./auth.schema.js";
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
      const email = profile.emails?.[0]?.value;
      if (!email) {
        return done(new Error("No email returned from Google"), undefined);
      }

      // Store the normalised profile as the Passport user for this flow.
      const googleProfile: GoogleProfile = {
        googleId: profile.id,
        email,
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

// ── Router ─────────────────────────────────────────────────────────────────

export const authRouter: Router = Router();

// Initialize Passport on every request through this router only.
authRouter.use(passport.initialize());

/**
 * POST /api/auth/signup
 * Creates a new email/password account. Returns user + access token (201).
 * Refresh token is set as an HttpOnly cookie.
 */
authRouter.post(
  "/signup",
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
  validateBody(loginSchema),
  authController.login,
);

/**
 * POST /api/auth/verify-code
 * Verifies the email confirmation code.
 */
authRouter.post(
  "/verify-code",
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
  authController.resendCode,
);

/**
 * GET /api/auth/google
 * Redirects the browser to Google's OAuth consent screen.
 * Requested scopes: profile (display name + picture) + email.
 */
authRouter.get(
  "/google",
  passport.authenticate("google", { scope: ["profile", "email"], session: false }),
);

/**
 * GET /api/auth/google/callback
 * Google redirects here after the user consents.
 * Passport calls the verify callback and places the GoogleProfile on req.user
 * (temporarily, only during this OAuth exchange). The controller reads it,
 * looks up / creates the user in the DB, then overwrites req.user with the
 * real { id } shape via requireAuth on subsequent requests.
 */
authRouter.get(
  "/google/callback",
  passport.authenticate("google", {
    session: false,
    failureRedirect: "/api/auth/google/failure",
  }),
  authController.googleCallback,
);

/**
 * GET /api/auth/google/failure
 * Redirect target when Google OAuth fails (user denied consent, etc.).
 */
authRouter.get("/google/failure", ((_req, res) => {
  res.status(401).json({
    error: { code: "OAUTH_FAILED", message: "Google authentication was cancelled or failed" },
  });
}) as RequestHandler);

/**
 * POST /api/auth/refresh
 * Reads the HttpOnly refresh cookie, rotates the token, returns new access token.
 * No auth guard — the refresh cookie IS the credential for this endpoint.
 */
authRouter.post("/refresh", authController.refresh);

/**
 * POST /api/auth/logout
 * Revokes the refresh token and clears the cookie.
 * Requires a valid access token via requireAuth.
 */
authRouter.post("/logout", requireAuth, authController.logout);

/**
 * GET /api/auth/me
 * Returns the authenticated user's profile.
 * Requires a valid access token via requireAuth.
 */
authRouter.get("/me", requireAuth, authController.me);
