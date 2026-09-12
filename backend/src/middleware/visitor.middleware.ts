import type { NextFunction, Request, Response } from "express";
import { env } from "../config/env.js";
import { buildVisitorCookieOptions } from "../core/utils/cookie.js";
import { visitorService } from "../modules/visitors/visitor.service.js";

/**
 * Resolve (or create) the anonymous visitor for every /api request and attach it to
 * `req.visitor`. Sets/refreshes the visitor_id cookie on every request to maintain
 * a sliding expiration window based on env-driven security attributes.
 * Contains no business logic itself.
 */
export async function visitorMiddleware(
    req: Request,
    res: Response,
    next: NextFunction,
): Promise<void> {
    try {
        const rawCookie = req.cookies?.[env.COOKIE_NAME] as unknown;
        const { visitor } = await visitorService.resolveVisitor(rawCookie);

        // Always set the cookie to slide the expiration window forward
        res.cookie(env.COOKIE_NAME, visitor.id, buildVisitorCookieOptions());

        req.visitor = visitor;
        next();
    } catch (err) {
        next(err);
    }
}
