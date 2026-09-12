import { randomUUID } from "node:crypto";
import type { AnonymousVisitor } from "../../generated/prisma/client.js";
import { logger } from "../../core/logger/logger.js";
import { redactId } from "../../core/utils/redact.js";
import { isValidVisitorId } from "../../core/utils/visitorId.js";
import { visitorRepository } from "./visitor.repository.js";

export interface ResolvedVisitor {
    visitor: AnonymousVisitor;
    /** True when a new id was minted (so the caller should set/refresh the cookie). */
    isNew: boolean;
}

export const visitorService = {
    /**
     * Resolve the visitor for a request from the raw cookie value:
     *  - valid UUID + found  → refresh lastSeenAt, return it (returning visitor)
     *  - valid UUID + unknown → mint a fresh server-generated id (new visitor)
     *  - malformed or missing → mint a fresh server-generated id (new visitor)
     *
     * A cookie value is NEVER trusted as authentication; it is only an anonymous id.
     */
    async resolveVisitor(rawCookie: unknown): Promise<ResolvedVisitor> {
        if (isValidVisitorId(rawCookie)) {
            const existing = await visitorRepository.findById(rawCookie);
            if (existing) {
                const visitor = await visitorRepository.touchLastSeen(existing.id);
                return { visitor, isNew: false };
            }
            logger.debug(
                { visitorId: redactId(rawCookie) },
                "visitor_id cookie not found; issuing a new visitor",
            );
        } else if (rawCookie !== undefined) {
            // Present but malformed — reject the format and issue a fresh id.
            logger.debug("Malformed visitor_id cookie; issuing a new visitor");
        }

        const visitor = await visitorRepository.create(randomUUID());
        logger.info(
            { visitorId: redactId(visitor.id) },
            "New anonymous visitor created",
        );
        return { visitor, isNew: true };
    },

    /** Public view of the current visitor. */
    getCurrent(visitor: AnonymousVisitor): {
        visitorId: string;
        associated: boolean;
    } {
        return { visitorId: visitor.id, associated: visitor.userId !== null };
    },
};
