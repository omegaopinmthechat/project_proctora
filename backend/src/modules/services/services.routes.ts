import { Router } from "express";
import { getPublicServicesSummary } from "./services.service.js";

export const servicesRouter = Router();

servicesRouter.get("/status", async (_req, res) => {
  const result = await getPublicServicesSummary();
  res.json({ data: result });
});
