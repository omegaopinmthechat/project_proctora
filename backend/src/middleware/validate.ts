import type { RequestHandler } from "express";
import type { ZodType } from "zod";

/**
 * Validate `req.body` against a zod schema. On success the parsed (and thus
 * normalized/stripped) value replaces `req.body`. On failure the ZodError is passed
 * to the central error handler, which renders a 400 with field-level details.
 *
 * `.strict()` schemas here also reject unknown keys, so a client cannot smuggle
 * extra fields (e.g. a `userId`) into the body.
 */
export function validateBody(schema: ZodType): RequestHandler {
    return (req, _res, next) => {
        const result = schema.safeParse(req.body);
        if (!result.success) {
            return next(result.error);
        }
        req.body = result.data;
        next();
    };
}
