import type { Request, Response } from "express";
import { consentService } from "./consent.service.js";
import type { FullConsentInput, PartialConsentInput } from "./consent.schema.js";

/**
 * Consent HTTP handlers — thin: read the (already-validated) input and the
 * middleware-resolved `req.visitor`, delegate to the service, shape the response.
 * Express 5 forwards any rejected promise to the error handler, so no try/catch.
 */
export const consentController = {
    async get(req: Request, res: Response): Promise<void> {
        const consent = await consentService.getConsent(req.visitor);
        res.json({ data: consent });
    },

    async set(req: Request, res: Response): Promise<void> {
        const consent = await consentService.setFullConsent(
            req.visitor,
            req.body as FullConsentInput,
        );
        res.json({ data: consent });
    },

    async patch(req: Request, res: Response): Promise<void> {
        const consent = await consentService.patchConsent(
            req.visitor,
            req.body as PartialConsentInput,
        );
        res.json({ data: consent });
    },
};
