import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../config/database.js";
import {
  AI_LOCK_TTL_MS,
  AI_PROJECT_RPD_KEY,
  AI_PROJECT_RPM_KEY,
} from "./ai.constants.js";
import { AiBusyError, AiRateLimitedError, AiTurnInProgressError } from "./ai.errors.js";
import type { UiBlock } from "./ai.schema.js";

const LOCK_WINDOW_START = new Date(0);

export interface UtcDayBounds {
  windowStart: Date;
  resetsAt: Date;
}

export function getUtcDayBounds(now = new Date()): UtcDayBounds {
  const windowStart = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0),
  );
  const resetsAt = new Date(windowStart.getTime() + 24 * 60 * 60 * 1000);
  return { windowStart, resetsAt };
}

function getFixedWindowStart(windowMs: number, nowMs = Date.now()): Date {
  return new Date(Math.floor(nowMs / windowMs) * windowMs);
}

export class AiRepository {
  async getUserUsedTokensInWindow(userId: string, windowStart: Date): Promise<number> {
    const agg = await prisma.aiUsageEvent.aggregate({
      where: {
        userId,
        createdAt: { gte: windowStart },
      },
      _sum: { totalTokens: true },
    });
    return agg._sum.totalTokens ?? 0;
  }

  async enforceUserHourlyRateLimit(userId: string, maxPerHour: number): Promise<void> {
    const windowMs = 60 * 60 * 1000;
    const nowMs = Date.now();
    const windowStartMs = Math.floor(nowMs / windowMs) * windowMs;
    const windowStart = new Date(windowStartMs);
    const bucketKey = `user:${userId}:ai_chat_hr`;

    const bucket = await prisma.rateLimitBucket.upsert({
      where: { bucketKey_windowStart: { bucketKey, windowStart } },
      update: { count: { increment: 1 } },
      create: { bucketKey, windowStart, count: 1 },
    });

    if (bucket.count > maxPerHour) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((windowStartMs + windowMs - nowMs) / 1000),
      );
      throw new AiRateLimitedError(retryAfterSeconds);
    }
  }

  async checkProjectCaps(minuteCap: number, dailyCap: number): Promise<void> {
    const minuteStart = getFixedWindowStart(60_000);
    const { windowStart: dayStart } = getUtcDayBounds();

    const [rpmBucket, rpdBucket] = await Promise.all([
      prisma.rateLimitBucket.findUnique({
        where: {
          bucketKey_windowStart: {
            bucketKey: AI_PROJECT_RPM_KEY,
            windowStart: minuteStart,
          },
        },
        select: { count: true },
      }),
      prisma.rateLimitBucket.findUnique({
        where: {
          bucketKey_windowStart: {
            bucketKey: AI_PROJECT_RPD_KEY,
            windowStart: dayStart,
          },
        },
        select: { count: true },
      }),
    ]);

    if ((rpmBucket?.count ?? 0) >= minuteCap || (rpdBucket?.count ?? 0) >= dailyCap) {
      throw new AiBusyError();
    }
  }

  async incrementProjectCounters(llmCalls: number): Promise<void> {
    if (llmCalls <= 0) return;
    const minuteStart = getFixedWindowStart(60_000);
    const { windowStart: dayStart } = getUtcDayBounds();

    await prisma.$transaction([
      prisma.rateLimitBucket.upsert({
        where: {
          bucketKey_windowStart: {
            bucketKey: AI_PROJECT_RPM_KEY,
            windowStart: minuteStart,
          },
        },
        update: { count: { increment: llmCalls } },
        create: { bucketKey: AI_PROJECT_RPM_KEY, windowStart: minuteStart, count: llmCalls },
      }),
      prisma.rateLimitBucket.upsert({
        where: {
          bucketKey_windowStart: {
            bucketKey: AI_PROJECT_RPD_KEY,
            windowStart: dayStart,
          },
        },
        update: { count: { increment: llmCalls } },
        create: { bucketKey: AI_PROJECT_RPD_KEY, windowStart: dayStart, count: llmCalls },
      }),
    ]);
  }

  async findConversationForOwner(id: string, userId: string) {
    return prisma.aiConversation.findFirst({
      where: { id, userId },
      select: {
        id: true,
        title: true,
        state: true,
        version: true,
        status: true,
      },
    });
  }

  async findAssistantReplay(conversationId: string, turnId: string) {
    return prisma.aiMessage.findUnique({
      where: {
        conversationId_turnId_role: {
          conversationId,
          turnId,
          role: "assistant",
        },
      },
      select: {
        content: true,
        ui: true,
      },
    });
  }

  async createConversation(id: string, userId: string, title: string) {
    return prisma.aiConversation.create({
      data: {
        id,
        userId,
        title,
        state: {},
        version: 0,
      },
      select: {
        id: true,
        title: true,
        state: true,
        version: true,
        status: true,
      },
    });
  }

  async acquireConversationLock(conversationId: string): Promise<void> {
    const bucketKey = `ai:lock:${conversationId}`;
    const lockSec = Math.floor(Date.now() / 1000);
    const tryCreate = async (): Promise<boolean> => {
      try {
        await prisma.rateLimitBucket.create({
          data: {
            bucketKey,
            windowStart: LOCK_WINDOW_START,
            count: lockSec,
          },
        });
        return true;
      } catch (error) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === "P2002"
        ) {
          return false;
        }
        throw error;
      }
    };

    const acquired = await tryCreate();
    if (acquired) return;

    // Clear stale abandoned lock older than AI_LOCK_TTL_MS before giving up with 409.
    const existing = await prisma.rateLimitBucket.findUnique({
      where: { bucketKey_windowStart: { bucketKey, windowStart: LOCK_WINDOW_START } },
      select: { count: true },
    });
    if (existing && lockSec - existing.count > Math.floor(AI_LOCK_TTL_MS / 1000)) {
      await prisma.rateLimitBucket.deleteMany({
        where: {
          bucketKey,
          windowStart: LOCK_WINDOW_START,
          count: existing.count,
        },
      });
      if (await tryCreate()) return;
    }

    throw new AiTurnInProgressError();
  }

  async releaseConversationLock(conversationId: string): Promise<void> {
    await prisma.rateLimitBucket.deleteMany({
      where: {
        bucketKey: `ai:lock:${conversationId}`,
        windowStart: LOCK_WINDOW_START,
      },
    });
  }

  async recordUsageEventOnly(input: {
    userId: string;
    conversationId: string | null;
    turnId: string;
    inputTokens: number;
    outputTokens: number;
    thinkingTokens: number;
    totalTokens: number;
    llmCalls: number;
    model: string;
  }): Promise<void> {
    if (input.totalTokens <= 0 && input.llmCalls <= 0) return;
    await prisma.aiUsageEvent.create({ data: input });
  }

  async commitTurnSuccess(input: {
    userId: string;
    conversationId: string;
    expectedVersion: number;
    turnId: string;
    userContent: string;
    assistantContent: string;
    assistantUi: UiBlock[];
    nextState: Record<string, unknown>;
    usage: {
      inputTokens: number;
      outputTokens: number;
      thinkingTokens: number;
      totalTokens: number;
      llmCalls: number;
      model: string;
    };
  }): Promise<void> {
    await prisma.$transaction(async (tx) => {
      const updated = await tx.aiConversation.updateMany({
        where: {
          id: input.conversationId,
          userId: input.userId,
          version: input.expectedVersion,
        },
        data: {
          state: input.nextState as Prisma.InputJsonValue,
          version: { increment: 1 },
          lastMessageAt: new Date(),
        },
      });

      if (updated.count !== 1) {
        throw new AiTurnInProgressError();
      }

      await tx.aiMessage.createMany({
        data: [
          {
            conversationId: input.conversationId,
            turnId: input.turnId,
            role: "user",
            content: input.userContent,
          },
          {
            conversationId: input.conversationId,
            turnId: input.turnId,
            role: "assistant",
            content: input.assistantContent,
            ui: input.assistantUi as unknown as Prisma.InputJsonValue,
          },
        ],
      });

      if (input.usage.totalTokens > 0 || input.usage.llmCalls > 0) {
        await tx.aiUsageEvent.create({
          data: {
            userId: input.userId,
            conversationId: input.conversationId,
            turnId: input.turnId,
            ...input.usage,
          },
        });
      }
    });
  }

  async listConversations(userId: string, page: number, pageSize: number) {
    const where = { userId };
    const [items, total] = await Promise.all([
      prisma.aiConversation.findMany({
        where,
        orderBy: { lastMessageAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          title: true,
          lastMessageAt: true,
        },
      }),
      prisma.aiConversation.count({ where }),
    ]);
    return { items, total };
  }

  async getConversationWithMessages(id: string, userId: string) {
    return prisma.aiConversation.findFirst({
      where: { id, userId },
      select: {
        id: true,
        title: true,
        messages: {
          orderBy: { createdAt: "asc" },
          select: {
            role: true,
            content: true,
            ui: true,
            createdAt: true,
          },
        },
      },
    });
  }

  async deleteConversationForOwner(id: string, userId: string): Promise<boolean> {
    const result = await prisma.aiConversation.deleteMany({
      where: { id, userId },
    });
    return result.count > 0;
  }
}
