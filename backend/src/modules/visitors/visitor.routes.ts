import { Router } from "express";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { visitorController } from "./visitor.controller.js";

// Mounted at /api/visitors. The visitor is resolved by visitorMiddleware upstream.
export const visitorRouter: Router = Router();

visitorRouter.get("/me", visitorController.me);

// Association requires a server-authenticated user. The requireAuth seam is inert by
// default (→ 401) until real authentication is wired via configureAuth().
visitorRouter.post("/associate", requireAuth, visitorController.associate);
