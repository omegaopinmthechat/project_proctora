import type { RequestHandler } from "express";
import { UnauthorizedError } from "../../core/errors/index.js";
import * as adminRepo from "./admin.repository.js";
import { verifyAdminToken } from "./admin.service.js";

/**
 * Authenticates admin-only API routes using a dedicated Admin Bearer JWT.
 * Regular user JWTs are strictly rejected by issuer/audience/type + Admin table check.
 */
export const requireAdminAuth: RequestHandler = async (req, _res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith("Bearer ")) {
      throw new UnauthorizedError("Admin authentication required");
    }

    const token = authHeader.slice(7).trim();
    const payload = verifyAdminToken(token);
    if (!payload) {
      throw new UnauthorizedError("Invalid or expired admin token");
    }

    const admin = await adminRepo.findAdminById(payload.sub);
    if (!admin) {
      throw new UnauthorizedError("Admin account not found");
    }

    req.admin = { id: admin.id, email: admin.email };
    next();
  } catch (err) {
    next(err);
  }
};
