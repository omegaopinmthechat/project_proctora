import type { Request, RequestHandler } from "express";
import { UnauthorizedError } from "../core/errors/index.js";
import { verifyAccessToken } from "../modules/auth/auth.service.js";

/**
 * Resolves the authenticated user for a request. The real implementation
 * extracts the Bearer token from the Authorization header, verifies the JWT,
 * and returns { id } from the sub claim. Returning `null` means "not
 * authenticated". The resolved id is the ONLY trusted source of a user id.
 */
export type UserResolver = (
  req: Request,
) => Promise<{ id: string; sid?: string } | null> | { id: string; sid?: string } | null;

/**
 * Default resolver: reads the Authorization header, verifies the access JWT,
 * and returns { id: payload.sub, sid } or null. Wired at module load time so auth
 * is active as soon as the module is imported.
 */
const jwtResolver: UserResolver = (req: Request) => {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) return null;

  const token = authHeader.slice(7); // strip "Bearer "
  const payload = verifyAccessToken(token);
  if (!payload) return null;

  return typeof payload.sid === "string" && payload.sid.length > 0
    ? { id: payload.sub, sid: payload.sid }
    : { id: payload.sub };
};

// Active resolver — starts with the real JWT resolver (auth is now live).
let userResolver: UserResolver = jwtResolver;

/**
 * Override the resolver (used in tests to inject a fake user without a JWT).
 *   configureAuth((req) => ({ id: "test-user-id" }));
 */
export function configureAuth(resolver: UserResolver): void {
  userResolver = resolver;
}

/** Restore the default JWT resolver (called after each test that overrides it). */
export function resetAuth(): void {
  userResolver = jwtResolver;
}

/**
 * Guard requiring an authenticated user. Populates `req.user` from the
 * server-side resolver only — never from req.body or the visitor cookie.
 * Throws 401 when the resolver returns null.
 */
export const requireAuth: RequestHandler = async (req, _res, next) => {
  try {
    const user = await userResolver(req);
    if (!user) {
      throw new UnauthorizedError("Valid access token required");
    }
    req.user = user.sid !== undefined ? { id: user.id, sid: user.sid } : { id: user.id };
    next();
  } catch (err) {
    next(err);
  }
};

