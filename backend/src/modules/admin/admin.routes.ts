import { Router } from "express";
import { rateLimitByKey, hashEmailBucketKey, ipBucketKey } from "../../middleware/rateLimit.js";
import { validateBody } from "../../middleware/validate.js";
import {
  addAdminHandler,
  adminAiUsageHandler,
  adminListServicesHandler,
  adminLoginHandler,
  adminMeHandler,
  adminRequestResetHandler,
  adminResetPasswordHandler,
  adminUpdateServiceStatusHandler,
  listAdminsHandler,
} from "./admin.controller.js";
import { requireAdminAuth } from "./admin.middleware.js";
import {
  AddAdminSchema,
  AdminLoginSchema,
  AdminRequestResetSchema,
  AdminResetPasswordSchema,
  UpdateServiceStatusSchema,
} from "./admin.schema.js";

export const adminRouter = Router();

const authEmailRateLimit = rateLimitByKey({
  limit: 12,
  windowSeconds: 900,
  bucketKey: (req) => {
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    return email ? hashEmailBucketKey(email, "admin_auth") : ipBucketKey(req, "admin_auth");
  },
});

const authIpRateLimit = rateLimitByKey({
  limit: 60,
  windowSeconds: 900,
  bucketKey: (req) => ipBucketKey(req, "admin_auth_ip"),
});

// Public Email+Password / OTP routes (strictly no Google OAuth)
adminRouter.post(
  "/auth/login",
  authIpRateLimit,
  authEmailRateLimit,
  validateBody(AdminLoginSchema),
  adminLoginHandler,
);
adminRouter.post(
  "/auth/request-reset",
  authIpRateLimit,
  authEmailRateLimit,
  validateBody(AdminRequestResetSchema),
  adminRequestResetHandler,
);
adminRouter.post(
  "/auth/reset-password",
  authIpRateLimit,
  authEmailRateLimit,
  validateBody(AdminResetPasswordSchema),
  adminResetPasswordHandler,
);

// Protected Admin-only routes
adminRouter.use(requireAdminAuth);

adminRouter.get("/auth/me", adminMeHandler);
adminRouter.get("/admins", listAdminsHandler);
adminRouter.post("/admins", validateBody(AddAdminSchema), addAdminHandler);
adminRouter.get("/services", adminListServicesHandler);
adminRouter.patch(
  "/services/:key",
  validateBody(UpdateServiceStatusSchema),
  adminUpdateServiceStatusHandler,
);
adminRouter.get("/ai-usage", adminAiUsageHandler);
