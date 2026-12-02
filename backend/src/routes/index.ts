import { Router } from "express";
import { visitorMiddleware } from "../middleware/visitor.middleware.js";
import { consentRouter } from "../modules/consent/consent.routes.js";
import { visitorRouter } from "../modules/visitors/visitor.routes.js";
import { authRouter } from "../modules/auth/auth.routes.js";
import { notificationRouter } from "../modules/notifications/notification.routes.js";
import { quizRouter } from "../modules/quiz/quiz.routes.js";
import { attemptRouter } from "../modules/attempts/attempt.routes.js";

/**
 * The /api aggregator.
 *
 * Auth routes are mounted FIRST and do NOT pass through visitorMiddleware —
 * auth endpoints establish user identity and don't need a visitor cookie.
 *
 * All other /api routes pass through visitorMiddleware, which guarantees
 * `req.visitor` is present downstream.
 */
export const apiRouter: Router = Router();

// Auth — no visitorMiddleware (auth endpoints create / verify identity).
apiRouter.use("/auth", authRouter);

// All other routes: resolve the anonymous visitor first.
apiRouter.use(visitorMiddleware);
apiRouter.use("/consent", consentRouter);
apiRouter.use("/visitors", visitorRouter);
apiRouter.use("/notifications", notificationRouter);
apiRouter.use("/quizzes", quizRouter);
apiRouter.use("/attempts", attemptRouter);

