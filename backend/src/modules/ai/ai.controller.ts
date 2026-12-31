import type { RequestHandler } from "express";
import { UnauthorizedError } from "../../core/errors/AppError.js";
import { buildMeta } from "../../core/utils/pagination.js";
import {
  ListConversationsQuerySchema,
  type ChatBodyInput,
} from "./ai.schema.js";
import { AiService } from "./ai.service.js";

const service = new AiService();

export const postAiChatHandler: RequestHandler = async (req, res) => {
  const authHeader = req.headers.authorization;
  if (!authHeader) {
    throw new UnauthorizedError("Missing authorization header");
  }
  const ac = new AbortController();
  const onClose = () => {
    if (!res.writableFinished) {
      ac.abort();
    }
  };
  res.on("close", onClose);
  try {
    const result = await service.chat(
      req.user!.id,
      authHeader,
      req.body as ChatBodyInput,
      ac.signal,
    );
    if (!res.writableEnded && !ac.signal.aborted) {
      res.json({ data: result });
    }
  } finally {
    res.off("close", onClose);
  }
};

export const listAiConversationsHandler: RequestHandler = async (req, res) => {
  const { page, pageSize } = ListConversationsQuerySchema.parse(req.query);
  const { items, total } = await service.listConversations(
    req.user!.id,
    page,
    pageSize,
  );
  res.json({
    data: items,
    meta: buildMeta(page, pageSize, total),
  });
};

export const getAiConversationHandler: RequestHandler = async (req, res) => {
  const conversation = await service.getConversation(
    req.user!.id,
    req.params.id as string,
  );
  res.json({ data: conversation });
};

export const deleteAiConversationHandler: RequestHandler = async (req, res) => {
  const result = await service.deleteConversation(
    req.user!.id,
    req.params.id as string,
  );
  res.json({ data: result });
};

export const getAiUsageHandler: RequestHandler = async (req, res) => {
  const usage = await service.getUsageSummary(req.user!.id);
  res.json({ data: usage });
};
