import type { Request, RequestHandler } from "express";
import { UnauthorizedError } from "../core/errors/index.js";

/**
 * Resolves the authenticated user for a request. A real implementation verifies a
 * JWT / session / etc. and returns the user id. Returning `null` means "not
 * authenticated". The resolved id is the ONLY trusted source of a user id — it must
 * never be read from the request body or the visitor cookie.
 */
export type UserResolver = (
    req: Request,
) => Promise<{ id: string } | null> | { id: string } | null;

// Inert by default: authentication is deliberately deferred, so no user is resolved
// and `requireAuth` responds 401 until real auth is wired via `configureAuth`.
let userResolver: UserResolver = () => null;

/**
 * Wire real authentication here (call once at startup). Example:
 *   configureAuth((req) => verifyJwt(req.headers.authorization)?.sub ?? null);
 */
export function configureAuth(resolver: UserResolver): void {
    userResolver = resolver;
}

/** Restore the inert default resolver (used by tests). */
export function resetAuth(): void {
    userResolver = () => null;
}

/**
 * Guard requiring an authenticated user. Populates `req.user` from the server-side
 * resolver only. While inert it always yields 401, which safely disables the
 * association endpoint in production without removing its (fully implemented) logic.
 */
export const requireAuth: RequestHandler = async (req, _res, next) => {
    try {
        const user = await userResolver(req);
        if (!user) {
            throw new UnauthorizedError(
                "Authentication is required but has not been configured",
            );
        }
        req.user = { id: user.id };
        next();
    } catch (err) {
        next(err);
    }
};
