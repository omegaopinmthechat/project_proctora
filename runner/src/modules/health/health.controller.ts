import type { RequestHandler } from "express";
import { HealthService } from "./health.service.js";

const service = new HealthService();

export const getHealthHandler: RequestHandler = (_req, res) => {
  res.json({ data: service.getHealth() });
};

export const getReadyHandler: RequestHandler = async (_req, res) => {
  const data = await service.getReady();
  res.json({ data });
};
