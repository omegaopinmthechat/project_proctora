import { randomUUID } from "node:crypto";
import { env } from "../../config/env.js";
import { NotFoundError, UnauthorizedError } from "../../core/errors/AppError.js";
import { logger } from "../../core/logger/logger.js";
import { AiServiceClient } from "./ai.client.js";
import { AI_DEFAULT_TITLE_MAX_CHARS } from "./ai.constants.js";
import {
  AiBusyError,
  AiMessageTooLongError,
  AiQuotaExceededError,
  AiUnavailableError,
} from "./ai.errors.js";
import { AiRepository, getUtcDayBounds } from "./ai.repository.js";
import type { ChatBodyInput } from "./ai.schema.js";

const DEFAULT_MODEL_LABEL = "gemini-3.5-flash-lite";

const TEXT_ACTION_LABELS: Record<string, string> = {
  create_quiz: "Create a quiz",
  list_quizzes: "My quizzes",
  untimed: "Untimed",
  extras_info: "Set difficulty/shuffle",
  extras_proctor: "Proctoring options",
  save_draft: "Save as draft",
};

function formatTitleFromTurn(body: ChatBodyInput): string {
  if (body.message) {
    const clean = body.message.replace(/\s+/g, " ").trim();
    if (clean.length <= AI_DEFAULT_TITLE_MAX_CHARS) return clean;
    return `${clean.slice(0, AI_DEFAULT_TITLE_MAX_CHARS - 3)}...`;
  }
  const val = body.action?.value ?? "";
  if (body.action?.kind === "text") {
    if (val.startsWith("publish:")) return "Publish quiz";
    if (TEXT_ACTION_LABELS[val]) return TEXT_ACTION_LABELS[val];
  }
  return "Quiz Assistant";
}

function formatUserMessageContent(body: ChatBodyInput): string {
  if (body.message) return body.message;
  if (body.action) {
    if (body.action.kind === "confirm") {
      return body.action.value ? `[confirm:${body.action.value}]` : "Confirmed";
    }
    if (body.action.kind === "cancel") return "Cancel";
    if (body.action.kind === "select") return "Selected quiz";
    const val = body.action.value ?? "";
    if (val.startsWith("publish:")) return "Publish quiz";
    return TEXT_ACTION_LABELS[val] ?? "Selected option";
  }
  return "";
}

export class AiService {
  private readonly repository = new AiRepository();
  private readonly client = new AiServiceClient();

  async getUsageSummary(userId: string) {
    const { windowStart, resetsAt } = getUtcDayBounds();
    const used = await this.repository.getUserUsedTokensInWindow(userId, windowStart);
    const quota = env.AI_USER_TOKEN_QUOTA;
    const remaining = Math.max(0, quota - used);
    const approxQuestionsLeft = Math.floor(
      remaining / env.AI_TOKENS_PER_QUESTION_ESTIMATE,
    );

    return {
      quota,
      used,
      remaining,
      resetsAt: resetsAt.toISOString(),
      approxQuestionsLeft,
    };
  }

  async listConversations(userId: string, page: number, pageSize: number) {
    const { items, total } = await this.repository.listConversations(
      userId,
      page,
      pageSize,
    );
    return {
      items: items.map((c) => ({
        id: c.id,
        title: c.title,
        lastMessageAt: c.lastMessageAt.toISOString(),
      })),
      total,
    };
  }

  async getConversation(userId: string, conversationId: string) {
    const convo = await this.repository.getConversationWithMessages(
      conversationId,
      userId,
    );
    if (!convo) {
      throw new NotFoundError("Conversation not found");
    }
    return {
      id: convo.id,
      title: convo.title,
      messages: convo.messages.map((m) => ({
        role: m.role,
        content: m.content,
        ui: m.ui,
        createdAt: m.createdAt.toISOString(),
      })),
    };
  }

  async deleteConversation(userId: string, conversationId: string) {
    const deleted = await this.repository.deleteConversationForOwner(
      conversationId,
      userId,
    );
    if (!deleted) {
      throw new NotFoundError("Conversation not found");
    }
    return { deleted: true };
  }

  async chat(
    userId: string,
    authorizationHeader: string,
    body: ChatBodyInput,
    signal?: AbortSignal,
  ) {
    if (body.message !== undefined && body.message.length > env.AI_MAX_MESSAGE_CHARS) {
      throw new AiMessageTooLongError(env.AI_MAX_MESSAGE_CHARS);
    }

    let conversationId = body.conversationId;
    let existingConvo = conversationId
      ? await this.repository.findConversationForOwner(conversationId, userId)
      : null;

    if (conversationId && !existingConvo) {
      throw new NotFoundError("Conversation not found");
    }

    // Idempotent replay before rate limit / quota consumption.
    if (conversationId) {
      const replay = await this.repository.findAssistantReplay(
        conversationId,
        body.turnId,
      );
      if (replay) {
        const usageAfter = await this.getUsageSummary(userId);
        return {
          conversationId,
          turnId: body.turnId,
          reply: replay.content,
          ui: Array.isArray(replay.ui) ? replay.ui : [],
          usage: {
            remainingTokens: usageAfter.remaining,
            quota: usageAfter.quota,
            resetsAt: usageAfter.resetsAt,
            approxQuestionsLeft: usageAfter.approxQuestionsLeft,
          },
        };
      }
    }

    if (env.AI_RATE_LIMIT_ENABLED) {
      await this.repository.enforceUserHourlyRateLimit(
        userId,
        env.AI_MESSAGES_PER_HOUR,
      );
    }

    const { windowStart, resetsAt } = getUtcDayBounds();
    const usedBefore = await this.repository.getUserUsedTokensInWindow(
      userId,
      windowStart,
    );
    const remainingBefore = Math.max(0, env.AI_USER_TOKEN_QUOTA - usedBefore);
    if (env.AI_RATE_LIMIT_ENABLED && remainingBefore < env.AI_TURN_TOKEN_CAP) {
      throw new AiQuotaExceededError(resetsAt.toISOString());
    }

    if (env.AI_RATE_LIMIT_ENABLED) {
      await this.repository.checkProjectCaps(
        env.AI_PROJECT_MINUTE_REQUEST_CAP,
        env.AI_PROJECT_DAILY_REQUEST_CAP,
      );
    }

    if (!existingConvo) {
      conversationId = randomUUID();
      existingConvo = await this.repository.createConversation(
        conversationId,
        userId,
        formatTitleFromTurn(body),
      );
    }
    const resolvedId = existingConvo.id;
    const expectedVersion = existingConvo.version;
    const priorState =
      existingConvo.state &&
      typeof existingConvo.state === "object" &&
      !Array.isArray(existingConvo.state) &&
      Object.keys(existingConvo.state as Record<string, unknown>).length > 0
        ? (existingConvo.state as Record<string, unknown>)
        : null;

    await this.repository.acquireConversationLock(resolvedId);
    try {
      const pyResp = await this.client.runTurn(
        {
          conversationId: resolvedId,
          turnId: body.turnId,
          state: priorState,
          message: body.message ?? null,
          action: body.action ?? null,
          limits: {
            maxMessageChars: env.AI_MAX_MESSAGE_CHARS,
            maxQuestionsPerTurn: 10,
            maxLlmCalls: 4,
            turnTokenCap: env.AI_TURN_TOKEN_CAP,
          },
          serverNow: new Date().toISOString(),
        },
        authorizationHeader,
        signal,
      );

      if (pyResp.usage.llmCalls > 0) {
        await this.repository
          .incrementProjectCounters(pyResp.usage.llmCalls)
          .catch((err) => {
            logger.warn(
              { errName: err instanceof Error ? err.name : "unknown" },
              "ai: failed updating project counters",
            );
          });
      }

      const resolvedModel = pyResp.usage.model?.trim() || DEFAULT_MODEL_LABEL;

      if (pyResp.status === "error" || pyResp.error) {
        await this.repository
          .recordUsageEventOnly({
            userId,
            conversationId: resolvedId,
            turnId: body.turnId,
            inputTokens: pyResp.usage.inputTokens,
            outputTokens: pyResp.usage.outputTokens,
            thinkingTokens: pyResp.usage.thinkingTokens,
            totalTokens: pyResp.usage.totalTokens,
            llmCalls: pyResp.usage.llmCalls,
            model: resolvedModel,
          })
          .catch(() => {});

        const errCode = pyResp.error?.code ?? "MODEL_ERROR";
        if (errCode === "AUTH_EXPIRED") {
          throw new UnauthorizedError("Session expired. Please retry.");
        }
        if (errCode === "MODEL_RATE_LIMITED") {
          throw new AiBusyError();
        }
        throw new AiUnavailableError(pyResp.error?.message);
      }

      const nextState = pyResp.state ?? {};
      const stateBytes = Buffer.byteLength(JSON.stringify(nextState), "utf8");
      if (stateBytes > env.AI_MAX_STATE_BYTES) {
        await this.repository
          .recordUsageEventOnly({
            userId,
            conversationId: resolvedId,
            turnId: body.turnId,
            inputTokens: pyResp.usage.inputTokens,
            outputTokens: pyResp.usage.outputTokens,
            thinkingTokens: pyResp.usage.thinkingTokens,
            totalTokens: pyResp.usage.totalTokens,
            llmCalls: pyResp.usage.llmCalls,
            model: resolvedModel,
          })
          .catch(() => {});
        throw new AiUnavailableError("Conversation state exceeded size cap.");
      }

      await this.repository.commitTurnSuccess({
        userId,
        conversationId: resolvedId,
        expectedVersion,
        turnId: body.turnId,
        userContent: formatUserMessageContent(body),
        assistantContent: pyResp.reply,
        assistantUi: pyResp.ui,
        nextState,
        usage: {
          inputTokens: pyResp.usage.inputTokens,
          outputTokens: pyResp.usage.outputTokens,
          thinkingTokens: pyResp.usage.thinkingTokens,
          totalTokens: pyResp.usage.totalTokens,
          llmCalls: pyResp.usage.llmCalls,
          model: resolvedModel,
        },
      });

      const usedAfter = usedBefore + pyResp.usage.totalTokens;
      const remainingAfter = Math.max(0, env.AI_USER_TOKEN_QUOTA - usedAfter);
      const approxQuestionsLeft = Math.floor(
        remainingAfter / env.AI_TOKENS_PER_QUESTION_ESTIMATE,
      );

      return {
        conversationId: resolvedId,
        turnId: body.turnId,
        reply: pyResp.reply,
        ui: pyResp.ui,
        usage: {
          remainingTokens: remainingAfter,
          quota: env.AI_USER_TOKEN_QUOTA,
          resetsAt: resetsAt.toISOString(),
          approxQuestionsLeft,
        },
      };
    } finally {
      await this.repository.releaseConversationLock(resolvedId).catch(() => {});
    }
  }
}
