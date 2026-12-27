import type { RequestHandler } from "express";
import { AppError } from "../../core/errors/AppError.js";
import type { ServiceKey } from "./services.constants.js";
import { getServiceStatusMap } from "./services.service.js";

/**
 * Blocks requests to endpoints backing a Proctora service when an admin has
 * marked that service down in `ServiceStatus`.
 */
export function requireServiceUp(serviceKey: ServiceKey): RequestHandler {
  return async (_req, _res, next) => {
    try {
      const map = await getServiceStatusMap();
      const entry = map[serviceKey];
      if (entry?.isDown) {
        throw new AppError(
          entry.reason?.trim() || `${entry.name} is temporarily down for maintenance.`,
          503,
          "SERVICE_DOWN",
          {
            service: serviceKey,
            name: entry.name,
            reason: entry.reason,
          },
        );
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}
