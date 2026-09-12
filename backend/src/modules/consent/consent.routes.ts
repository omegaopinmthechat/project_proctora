import { Router } from "express";
import { validateBody } from "../../middleware/validate.js";
import { consentController } from "./consent.controller.js";
import { fullConsentSchema, partialConsentSchema } from "./consent.schema.js";

// Mounted at /api/consent. The visitor is resolved by visitorMiddleware upstream.
export const consentRouter: Router = Router();

consentRouter.get("/", consentController.get);
consentRouter.post("/", validateBody(fullConsentSchema), consentController.set);
consentRouter.patch(
    "/",
    validateBody(partialConsentSchema),
    consentController.patch,
);
