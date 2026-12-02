import type { CookieOptions } from "express";
import { env, isProduction } from "../../config/env.js";

/**
 * Cookie attributes for the anonymous `visitor_id` cookie, derived from env.
 *
 * Rationale:
 * - httpOnly: the id is managed entirely server-side; JS never needs to read it,
 *   and HttpOnly blocks theft via XSS.
 * - secure: HTTPS-only. Forced on in production, and whenever SameSite=None (a
 *   browser requirement); otherwise driven by COOKIE_SECURE for local http dev.
 * - sameSite: env-driven. Use "none" (with secure) for a cross-site frontend.
 * - path "/": the cookie applies to the whole API surface.
 * - maxAge: env-driven lifetime; Express expects milliseconds.
 * - domain: omitted so the browser stores it on the frontend host receiving the
 *   response from the same-origin /api rewrite.
 */
export function buildVisitorCookieOptions(): CookieOptions {
    const sameSite = env.COOKIE_SAME_SITE;
    const secure = env.COOKIE_SECURE || sameSite === "none" || isProduction;

    return {
        httpOnly: true,
        secure,
        sameSite,
        path: "/",
        maxAge: env.VISITOR_COOKIE_MAX_AGE * 1000,
        // Host-only cookies are required for the frontend's same-origin /api
        // rewrite. Vercel's frontend and backend hosts cannot share a Domain.
    };
}

/** Options used to clear the visitor cookie (must match attributes to delete it). */
export function buildClearVisitorCookieOptions(): CookieOptions {
    const { maxAge: _maxAge, ...rest } = buildVisitorCookieOptions();
    return rest;
}
