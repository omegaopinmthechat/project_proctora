import { Router } from "express";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { notificationController } from "./notification.controller.js";

export const notificationRouter: Router = Router();

notificationRouter.post("/subscribe", requireAuth, notificationController.subscribe);
