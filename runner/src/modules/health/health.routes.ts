import { Router } from "express";
import { getHealthHandler, getReadyHandler } from "./health.controller.js";

export const healthRouter: Router = Router();

healthRouter.get("/health", getHealthHandler);
healthRouter.get("/ready", getReadyHandler);
