import type { Request, Response } from "express";
import { consentService } from "../consent/consent.service.js";
import { visitorService } from "./visitor.service.js";

export const visitorController = {
    /** GET /api/visitors/me — current visitor + its effective consent. */
    async me(req: Request, res: Response): Promise<void> {
        const current = visitorService.getCurrent(req.visitor);
        const consent = await consentService.getConsent(req.visitor);
        res.json({ data: { ...current, consent } });
    },

    /**
     * POST /api/visitors/associate — link this visitor to the authenticated user.
     * `req.user` is populated ONLY by requireAuth (server-side auth); the user id is
     * never read from the request body.
     */
    async associate(req: Request, res: Response): Promise<void> {
        const userId = req.user!.id;
        const consent = await consentService.associate(req.visitor, userId);
        res.json({ data: { associated: true, consent } });
    },
};
