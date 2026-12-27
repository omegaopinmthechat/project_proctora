import { Router, type RequestParamHandler } from "express";
import { z } from "zod";
import { BadRequestError } from "../../core/errors/AppError.js";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { requireServiceUp } from "../services/services.middleware.js";
import { validateBody } from "../../middleware/validate.js";
import {
  deleteAiConversationHandler,
  getAiConversationHandler,
  getAiUsageHandler,
  listAiConversationsHandler,
  postAiChatHandler,
} from "./ai.controller.js";
import { ChatBodySchema } from "./ai.schema.js";

export const aiRouter = Router();

const uuidSchema = z.string().uuid();
const validateUuidParam: RequestParamHandler = (_req, _res, next, val) => {
  if (!uuidSchema.safeParse(val).success) {
    return next(new BadRequestError("Invalid UUID parameter"));
  }
  next();
};

aiRouter.param("id", validateUuidParam);

aiRouter.use(requireAuth);
aiRouter.use(requireServiceUp("quillix"));

aiRouter.post("/chat", validateBody(ChatBodySchema), postAiChatHandler);
aiRouter.get("/conversations", listAiConversationsHandler);
aiRouter.get("/conversations/:id", getAiConversationHandler);
aiRouter.delete("/conversations/:id", deleteAiConversationHandler);
aiRouter.get("/usage", getAiUsageHandler);
