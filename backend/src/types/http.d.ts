import type {} from "express";
import type {} from "passport";
import type { AnonymousVisitor } from "../generated/prisma/client.js";

// Declaration merging so controllers/services get typed access to the values that
// middleware attaches to the request — without ever resorting to `(req as any)`.
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    /**
     * Passport declares Express.User as an empty interface so it can be
     * extended via declaration merging. We add `id` here so that
     * req.user.id is typed throughout the codebase.
     */
    interface User {
      id: string;
      sid?: string;
    }

    interface Request {
      /**
       * The resolved anonymous visitor for this request. Guaranteed present on
       * every route mounted behind `visitorMiddleware` (all of `/api` except
       * `/api/auth`).
       */
      visitor: AnonymousVisitor;

      /**
       * The authenticated user, set ONLY by `requireAuth` once the JWT resolver
       * verifies the Bearer token. It is NEVER populated from the request body or
       * the visitor cookie — the id always comes from the server-side JWT payload.
       */
      user?: Express.User;

      /**
       * The authenticated administrator, set ONLY by `requireAdminAuth` for the
       * standalone admin portal (/api/admin/*). Never shares tokens with `user`.
       */
      admin?: {
        id: string;
        email: string;
      };
    }
  }
}
