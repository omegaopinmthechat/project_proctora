import type { AnonymousVisitor } from "../generated/prisma/client.js";

// Declaration merging so controllers/services get typed access to the values that
// middleware attaches to the request — without ever resorting to `(req as any)`.
declare global {
    // eslint-disable-next-line @typescript-eslint/no-namespace
    namespace Express {
        interface Request {
            /**
             * The resolved anonymous visitor for this request. Guaranteed present on
             * every route mounted behind `visitorMiddleware` (all of `/api`).
             */
            visitor: AnonymousVisitor;

            /**
             * The authenticated user, set ONLY by `requireAuth` once real auth is
             * wired. It is NEVER populated from the request body or the visitor
             * cookie — the id always comes from a server-side auth mechanism.
             */
            user?: { id: string };
        }
    }
}

export {};
