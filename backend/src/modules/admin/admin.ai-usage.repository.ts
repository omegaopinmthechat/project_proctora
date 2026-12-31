import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../config/database.js";
import { env } from "../../config/env.js";
import { AI_PROJECT_RPD_KEY, AI_PROJECT_RPM_KEY } from "../ai/ai.constants.js";
import { getUtcDayBounds } from "../ai/ai.repository.js";
import type { AdminAiUsageQueryInput } from "./admin.schema.js";

function resolveWindowStart(window: AdminAiUsageQueryInput["window"], dayStart: Date): Date | null {
  if (window === "today") return dayStart;
  if (window === "7d") return new Date(dayStart.getTime() - 6 * 24 * 60 * 60 * 1000);
  if (window === "30d") return new Date(dayStart.getTime() - 29 * 24 * 60 * 60 * 1000);
  return null;
}

export async function getAdminAiUsageAnalytics(query: AdminAiUsageQueryInput) {
  const now = new Date();
  const { windowStart: todayStart, resetsAt } = getUtcDayBounds(now);
  const windowStart = resolveWindowStart(query.window, todayStart);
  const minuteStart = new Date(Math.floor(now.getTime() / 60_000) * 60_000);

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
          windowStart: todayStart,
        },
      },
      select: { count: true },
    }),
  ]);

  let searchedUserIds: string[] | null = null;
  if (query.search) {
    const term = query.search.trim();
    if (term.length > 0) {
      const matchedUsers = await prisma.user.findMany({
        where: {
          OR: [
            { email: { contains: term, mode: "insensitive" } },
            { username: { contains: term, mode: "insensitive" } },
            { id: term },
          ],
        },
        select: { id: true },
      });
      searchedUserIds = matchedUsers.map((u) => u.id);
    }
  }

  const baseResponseMeta = {
    window: query.window,
    windowStart: windowStart ? windowStart.toISOString() : null,
    resetsAt: resetsAt.toISOString(),
    limits: {
      rateLimitEnabled: env.AI_RATE_LIMIT_ENABLED,
      userDailyTokenQuota: env.AI_USER_TOKEN_QUOTA,
      userHourlyMessageCap: env.AI_MESSAGES_PER_HOUR,
      turnTokenCap: env.AI_TURN_TOKEN_CAP,
      projectMinuteRequestCap: env.AI_PROJECT_MINUTE_REQUEST_CAP,
      projectDailyRequestCap: env.AI_PROJECT_DAILY_REQUEST_CAP,
    },
    projectLive: {
      currentMinuteRequests: rpmBucket?.count ?? 0,
      todayUtcRequests: rpdBucket?.count ?? 0,
    },
  };

  if (
    searchedUserIds !== null &&
    (searchedUserIds.length === 0 || (query.userId && !searchedUserIds.includes(query.userId)))
  ) {
    return {
      ...baseResponseMeta,
      summary: {
        turns: 0,
        llmCalls: 0,
        inputTokens: 0,
        outputTokens: 0,
        thinkingTokens: 0,
        totalTokens: 0,
        activeAccounts: 0,
        activeConversations: 0,
      },
      byModel: [],
      dailySeries: [],
      accounts: [],
      events: [],
      eventsMeta: {
        page: query.page,
        pageSize: query.pageSize,
        total: 0,
        totalPages: 0,
      },
    };
  }

  const where: Prisma.AiUsageEventWhereInput = {
    ...(windowStart ? { createdAt: { gte: windowStart } } : {}),
    ...(query.model ? { model: query.model } : {}),
    ...(query.userId
      ? { userId: query.userId }
      : searchedUserIds !== null
        ? { userId: { in: searchedUserIds } }
        : {}),
  };

  // Global/summary where respects search & window, optionally without model filter for model list?
  // Apply `where` uniformly so cards, account rows, daily series, and ledger match 1:1.
  const [
    totalsAgg,
    byModelRaw,
    byUserRaw,
    distinctConvosRaw,
    dailyRows,
    ledgerTotal,
    ledgerRows,
  ] = await Promise.all([
    prisma.aiUsageEvent.aggregate({
      where,
      _sum: {
        inputTokens: true,
        outputTokens: true,
        thinkingTokens: true,
        totalTokens: true,
        llmCalls: true,
      },
      _count: { _all: true },
    }),
    prisma.aiUsageEvent.groupBy({
      by: ["model"],
      where,
      _sum: {
        inputTokens: true,
        outputTokens: true,
        thinkingTokens: true,
        totalTokens: true,
        llmCalls: true,
      },
      _count: { _all: true },
      orderBy: { _sum: { totalTokens: "desc" } },
    }),
    prisma.aiUsageEvent.groupBy({
      by: ["userId"],
      where,
      _sum: {
        inputTokens: true,
        outputTokens: true,
        thinkingTokens: true,
        totalTokens: true,
        llmCalls: true,
      },
      _count: { _all: true },
      _max: { createdAt: true },
      orderBy: { _sum: { totalTokens: "desc" } },
    }),
    prisma.aiUsageEvent.groupBy({
      by: ["conversationId"],
      where: {
        ...where,
        conversationId: { not: null },
      },
    }),
    prisma.aiUsageEvent.findMany({
      where,
      orderBy: { createdAt: "asc" },
      select: {
        createdAt: true,
        userId: true,
        inputTokens: true,
        outputTokens: true,
        thinkingTokens: true,
        totalTokens: true,
        llmCalls: true,
      },
    }),
    prisma.aiUsageEvent.count({ where }),
    prisma.aiUsageEvent.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      select: {
        id: true,
        userId: true,
        conversationId: true,
        turnId: true,
        inputTokens: true,
        outputTokens: true,
        thinkingTokens: true,
        totalTokens: true,
        llmCalls: true,
        model: true,
        createdAt: true,
      },
    }),
  ]);

  const allUserIds = Array.from(
    new Set([
      ...byUserRaw.map((r) => r.userId),
      ...ledgerRows.map((r) => r.userId),
    ]),
  );
  const ledgerConvoIds = Array.from(
    new Set(
      ledgerRows
        .map((r) => r.conversationId)
        .filter((cid): cid is string => Boolean(cid)),
    ),
  );

  const [users, todayUserTotals, userModelsRaw, userConvoCountsRaw, convos] =
    await Promise.all([
      allUserIds.length > 0
        ? prisma.user.findMany({
            where: { id: { in: allUserIds } },
            select: {
              id: true,
              email: true,
              username: true,
              oauthProvider: true,
              createdAt: true,
            },
          })
        : Promise.resolve([]),
      byUserRaw.length > 0
        ? prisma.aiUsageEvent.groupBy({
            by: ["userId"],
            where: {
              userId: { in: byUserRaw.map((u) => u.userId) },
              createdAt: { gte: todayStart },
            },
            _sum: { totalTokens: true, llmCalls: true },
          })
        : Promise.resolve([]),
      byUserRaw.length > 0
        ? prisma.aiUsageEvent.groupBy({
            by: ["userId", "model"],
            where,
          })
        : Promise.resolve([]),
      byUserRaw.length > 0
        ? prisma.aiConversation.groupBy({
            by: ["userId"],
            where: { userId: { in: byUserRaw.map((u) => u.userId) } },
            _count: { _all: true },
          })
        : Promise.resolve([]),
      ledgerConvoIds.length > 0
        ? prisma.aiConversation.findMany({
            where: { id: { in: ledgerConvoIds } },
            select: { id: true, title: true },
          })
        : Promise.resolve([]),
    ]);

  const userMap = new Map(users.map((u) => [u.id, u]));
  const todayTokensMap = new Map(
    todayUserTotals.map((t) => [t.userId, t._sum.totalTokens ?? 0]),
  );
  const todayCallsMap = new Map(
    todayUserTotals.map((t) => [t.userId, t._sum.llmCalls ?? 0]),
  );
  const userConvoCountMap = new Map(
    userConvoCountsRaw.map((c) => [c.userId, c._count._all]),
  );
  const userModelsMap = new Map<string, string[]>();
  for (const row of userModelsRaw) {
    const existing = userModelsMap.get(row.userId) ?? [];
    if (!existing.includes(row.model)) {
      existing.push(row.model);
    }
    userModelsMap.set(row.userId, existing);
  }
  const convoTitleMap = new Map(convos.map((c) => [c.id, c.title]));

  // Daily UTC series
  const dailyMap = new Map<
    string,
    {
      date: string;
      users: Set<string>;
      turns: number;
      llmCalls: number;
      inputTokens: number;
      outputTokens: number;
      thinkingTokens: number;
      totalTokens: number;
    }
  >();
  for (const row of dailyRows) {
    const dateKey = row.createdAt.toISOString().slice(0, 10);
    let bucket = dailyMap.get(dateKey);
    if (!bucket) {
      bucket = {
        date: dateKey,
        users: new Set<string>(),
        turns: 0,
        llmCalls: 0,
        inputTokens: 0,
        outputTokens: 0,
        thinkingTokens: 0,
        totalTokens: 0,
      };
      dailyMap.set(dateKey, bucket);
    }
    bucket.users.add(row.userId);
    bucket.turns += 1;
    bucket.llmCalls += row.llmCalls;
    bucket.inputTokens += row.inputTokens;
    bucket.outputTokens += row.outputTokens;
    bucket.thinkingTokens += row.thinkingTokens;
    bucket.totalTokens += row.totalTokens;
  }

  const dailySeries = Array.from(dailyMap.values()).map((d) => ({
    date: d.date,
    activeAccounts: d.users.size,
    turns: d.turns,
    llmCalls: d.llmCalls,
    inputTokens: d.inputTokens,
    outputTokens: d.outputTokens,
    thinkingTokens: d.thinkingTokens,
    totalTokens: d.totalTokens,
  }));

  const accounts = byUserRaw.map((row) => {
    const user = userMap.get(row.userId);
    const usedTodayTokens = todayTokensMap.get(row.userId) ?? 0;
    const quotaPercent = Math.min(
      100,
      Math.round((usedTodayTokens / env.AI_USER_TOKEN_QUOTA) * 1000) / 10,
    );
    return {
      userId: row.userId,
      email: user?.email ?? "Deleted user",
      username: user?.username ?? null,
      authProvider: user ? (user.oauthProvider ?? "email") : null,
      turns: row._count._all,
      llmCalls: row._sum.llmCalls ?? 0,
      inputTokens: row._sum.inputTokens ?? 0,
      outputTokens: row._sum.outputTokens ?? 0,
      thinkingTokens: row._sum.thinkingTokens ?? 0,
      totalTokens: row._sum.totalTokens ?? 0,
      usedTodayTokens,
      todayLlmCalls: todayCallsMap.get(row.userId) ?? 0,
      dailyQuotaTokens: env.AI_USER_TOKEN_QUOTA,
      quotaPercent,
      conversationCount: userConvoCountMap.get(row.userId) ?? 0,
      models: userModelsMap.get(row.userId) ?? [],
      lastUsedAt: row._max.createdAt ? row._max.createdAt.toISOString() : null,
    };
  });

  const events = ledgerRows.map((row) => {
    const user = userMap.get(row.userId);
    return {
      id: row.id,
      userId: row.userId,
      email: user?.email ?? "Deleted user",
      username: user?.username ?? null,
      conversationId: row.conversationId,
      conversationTitle: row.conversationId
        ? convoTitleMap.get(row.conversationId) ?? null
        : null,
      turnId: row.turnId,
      model: row.model,
      llmCalls: row.llmCalls,
      inputTokens: row.inputTokens,
      outputTokens: row.outputTokens,
      thinkingTokens: row.thinkingTokens,
      totalTokens: row.totalTokens,
      createdAt: row.createdAt.toISOString(),
    };
  });

  return {
    ...baseResponseMeta,
    summary: {
      turns: totalsAgg._count._all,
      llmCalls: totalsAgg._sum.llmCalls ?? 0,
      inputTokens: totalsAgg._sum.inputTokens ?? 0,
      outputTokens: totalsAgg._sum.outputTokens ?? 0,
      thinkingTokens: totalsAgg._sum.thinkingTokens ?? 0,
      totalTokens: totalsAgg._sum.totalTokens ?? 0,
      activeAccounts: byUserRaw.length,
      activeConversations: distinctConvosRaw.length,
    },
    byModel: byModelRaw.map((m) => ({
      model: m.model,
      turns: m._count._all,
      llmCalls: m._sum.llmCalls ?? 0,
      inputTokens: m._sum.inputTokens ?? 0,
      outputTokens: m._sum.outputTokens ?? 0,
      thinkingTokens: m._sum.thinkingTokens ?? 0,
      totalTokens: m._sum.totalTokens ?? 0,
    })),
    dailySeries,
    accounts,
    events,
    eventsMeta: {
      page: query.page,
      pageSize: query.pageSize,
      total: ledgerTotal,
      totalPages: Math.ceil(ledgerTotal / query.pageSize),
    },
  };
}
