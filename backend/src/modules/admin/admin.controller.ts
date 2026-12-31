import type { RequestHandler } from "express";
import {
  listServicesForAdmin,
  setServiceDownStatus,
} from "../services/services.service.js";
import {
  AdminAiUsageQuerySchema,
  type AddAdminInput,
  type AdminLoginInput,
  type AdminRequestResetInput,
  type AdminResetPasswordInput,
  type UpdateServiceStatusInput,
} from "./admin.schema.js";
import * as adminService from "./admin.service.js";

export const adminLoginHandler: RequestHandler = async (req, res) => {
  const body = req.body as AdminLoginInput;
  const result = await adminService.loginAdmin(body.email, body.password);
  res.json({ data: result });
};

export const adminRequestResetHandler: RequestHandler = async (req, res) => {
  const body = req.body as AdminRequestResetInput;
  const result = await adminService.requestAdminReset(body.email);
  res.json({ data: result });
};

export const adminResetPasswordHandler: RequestHandler = async (req, res) => {
  const body = req.body as AdminResetPasswordInput;
  const result = await adminService.resetAdminPassword(
    body.email,
    body.code,
    body.newPassword,
  );
  res.json({ data: result });
};

export const adminMeHandler: RequestHandler = async (req, res) => {
  const admin = await adminService.getAdminProfile(req.admin!.id);
  res.json({ data: { admin } });
};

export const listAdminsHandler: RequestHandler = async (_req, res) => {
  const admins = await adminService.listAdmins();
  res.json({ data: admins });
};

export const addAdminHandler: RequestHandler = async (req, res) => {
  const body = req.body as AddAdminInput;
  const created = await adminService.addAdmin(req.admin!.id, body.email);
  res.status(201).json({ data: created });
};

export const adminListServicesHandler: RequestHandler = async (_req, res) => {
  const services = await listServicesForAdmin();
  res.json({ data: services });
};

export const adminUpdateServiceStatusHandler: RequestHandler = async (req, res) => {
  const body = req.body as UpdateServiceStatusInput;
  const updated = await setServiceDownStatus(
    req.params.key as string,
    body,
    req.admin!,
  );
  res.json({ data: updated });
};

export const adminAiUsageHandler: RequestHandler = async (req, res) => {
  const query = AdminAiUsageQuerySchema.parse(req.query);
  const analytics = await adminService.getAiUsageAnalytics(query);
  res.json({ data: analytics });
};
