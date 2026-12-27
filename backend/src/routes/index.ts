import { Router } from "express";
import { visitorMiddleware } from "../middleware/visitor.middleware.js";
import { consentRouter } from "../modules/consent/consent.routes.js";
import { visitorRouter } from "../modules/visitors/visitor.routes.js";
import { authRouter } from "../modules/auth/auth.routes.js";
import { adminRouter } from "../modules/admin/admin.routes.js";
import { internalRouter } from "../modules/internal/internal.routes.js";
import { servicesRouter } from "../modules/services/services.routes.js";
import { notificationRouter } from "../modules/notifications/notification.routes.js";
import { quizRouter } from "../modules/quiz/quiz.routes.js";
import { attemptRouter } from "../modules/attempts/attempt.routes.js";
import { codingRouter } from "../modules/coding/coding.routes.js";
import { aiRouter } from "../modules/ai/ai.routes.js";

/**
 * The /api aggregator.
 *
 * Auth and internal cron routes are mounted FIRST and do NOT pass through
 * visitorMiddleware.
 *
 * All other /api routes pass through visitorMiddleware, which guarantees
 * `req.visitor` is present downstream.
 */
export const apiRouter: Router = Router();

// Auth, admin, public service status & internal cron — no visitorMiddleware.
apiRouter.use("/auth", authRouter);
apiRouter.use("/admin", adminRouter);
apiRouter.use("/services", servicesRouter);
apiRouter.use("/internal", internalRouter);

// All other routes: resolve the anonymous visitor first.
apiRouter.use(visitorMiddleware);
apiRouter.use("/consent", consentRouter);
apiRouter.use("/visitors", visitorRouter);
apiRouter.use("/notifications", notificationRouter);
apiRouter.use("/coding", codingRouter);
apiRouter.use("/quizzes", quizRouter);
apiRouter.use("/attempts", attemptRouter);
apiRouter.use("/ai", aiRouter);

