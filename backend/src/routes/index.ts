import { Router } from "express";
import { visitorMiddleware } from "../middleware/visitor.middleware.js";
import { consentRouter } from "../modules/consent/consent.routes.js";
import { visitorRouter } from "../modules/visitors/visitor.routes.js";

/**
 * The /api aggregator. Every API route first passes through visitorMiddleware, which
 * guarantees `req.visitor` is present downstream.
 */
export const apiRouter: Router = Router();

apiRouter.use(visitorMiddleware);
apiRouter.use("/consent", consentRouter);
apiRouter.use("/visitors", visitorRouter);
