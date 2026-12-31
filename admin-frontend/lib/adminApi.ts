const API_BASE =
  process.env.NODE_ENV === "production"
    ? ""
    : (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/+$/, "");

const TOKEN_STORAGE_KEY = "proctora_admin_access_token";

export class AdminApiError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "AdminApiError";
    this.status = status;
    this.code = code;
  }
}

export function getAdminToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.sessionStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setAdminToken(token: string | null): void {
  if (typeof window === "undefined") return;
  if (token) {
    window.sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    window.sessionStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

async function adminRequest<T>(
  path: string,
  options: {
    method?: "GET" | "POST" | "PATCH";
    body?: unknown;
    auth?: boolean;
  } = {},
): Promise<T> {
  const { method = "GET", body, auth = true } = options;
  const headers: Record<string, string> = {};
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (auth) {
    const token = getAdminToken();
    if (!token) {
      throw new AdminApiError(401, "UNAUTHORIZED", "Admin sign-in required");
    }
    headers["Authorization"] = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });

  let parsed: { data?: T; error?: { code?: string; message?: string }; message?: string } = {};
  try {
    parsed = await res.json();
  } catch {
    // non-json fallback
  }

  if (!res.ok) {
    if (res.status === 401 && auth) {
      setAdminToken(null);
    }
    throw new AdminApiError(
      res.status,
      parsed.error?.code ?? "REQUEST_FAILED",
      parsed.error?.message ?? parsed.message ?? `Request failed (${res.status})`,
    );
  }

  return parsed.data as T;
}

export interface AdminRecord {
  id: string;
  email: string;
  mustResetPassword: boolean;
  createdByAdminId?: string | null;
  lastLoggedInAt: string | null;
  createdAt: string;
}

export interface ServiceRecord {
  key: string;
  name: string;
  description: string;
  isDown: boolean;
  reason: string | null;
  updatedByEmail: string | null;
  updatedAt: string;
}

export type AiUsageWindow = "today" | "7d" | "30d" | "all";

export interface AiUsageAccountRow {
  userId: string;
  email: string;
  username: string | null;
  authProvider: string | null;
  turns: number;
  llmCalls: number;
  inputTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  totalTokens: number;
  usedTodayTokens: number;
  todayLlmCalls: number;
  dailyQuotaTokens: number;
  quotaPercent: number;
  conversationCount: number;
  models: string[];
  lastUsedAt: string | null;
}

export interface AiUsageModelBreakdown {
  model: string;
  turns: number;
  llmCalls: number;
  inputTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  totalTokens: number;
}

export interface AiUsageDailyPoint {
  date: string;
  activeAccounts: number;
  turns: number;
  llmCalls: number;
  inputTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  totalTokens: number;
}

export interface AiUsageEventRow {
  id: string;
  userId: string;
  email: string;
  username: string | null;
  conversationId: string | null;
  conversationTitle: string | null;
  turnId: string;
  model: string;
  llmCalls: number;
  inputTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  totalTokens: number;
  createdAt: string;
}

export interface AiUsageAnalytics {
  window: AiUsageWindow;
  windowStart: string | null;
  resetsAt: string;
  limits: {
    rateLimitEnabled: boolean;
    userDailyTokenQuota: number;
    userHourlyMessageCap: number;
    turnTokenCap: number;
    projectMinuteRequestCap: number;
    projectDailyRequestCap: number;
  };
  projectLive: {
    currentMinuteRequests: number;
    todayUtcRequests: number;
  };
  summary: {
    turns: number;
    llmCalls: number;
    inputTokens: number;
    outputTokens: number;
    thinkingTokens: number;
    totalTokens: number;
    activeAccounts: number;
    activeConversations: number;
  };
  byModel: AiUsageModelBreakdown[];
  dailySeries: AiUsageDailyPoint[];
  accounts: AiUsageAccountRow[];
  events: AiUsageEventRow[];
  eventsMeta: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

export type AdminLoginResponse =
  | {
      status: "password_reset_required";
      email: string;
      message: string;
    }
  | {
      status: "authenticated";
      accessToken: string;
      admin: AdminRecord;
    };

export const adminApi = {
  login(email: string, password?: string) {
    return adminRequest<AdminLoginResponse>("/api/admin/auth/login", {
      method: "POST",
      body: password ? { email, password } : { email },
      auth: false,
    });
  },
  requestReset(email: string) {
    return adminRequest<{ status: string; email: string }>("/api/admin/auth/request-reset", {
      method: "POST",
      body: { email },
      auth: false,
    });
  },
  resetPassword(body: {
    email: string;
    code: string;
    newPassword: string;
    confirmPassword: string;
  }) {
    return adminRequest<{ status: string; email: string; message: string }>(
      "/api/admin/auth/reset-password",
      {
        method: "POST",
        body,
        auth: false,
      },
    );
  },
  me() {
    return adminRequest<{ admin: AdminRecord }>("/api/admin/auth/me");
  },
  listServices() {
    return adminRequest<ServiceRecord[]>("/api/admin/services");
  },
  updateServiceStatus(key: string, isDown: boolean, reason?: string | null) {
    return adminRequest<ServiceRecord>(`/api/admin/services/${encodeURIComponent(key)}`, {
      method: "PATCH",
      body: { isDown, reason: reason ?? null },
    });
  },
  listAdmins() {
    return adminRequest<AdminRecord[]>("/api/admin/admins");
  },
  addAdmin(email: string) {
    return adminRequest<AdminRecord>("/api/admin/admins", {
      method: "POST",
      body: { email },
    });
  },
  getAiUsage(
    params: {
      window?: AiUsageWindow;
      userId?: string;
      model?: string;
      search?: string;
      page?: number;
      pageSize?: number;
    } = {},
  ) {
    const qs = new URLSearchParams();
    if (params.window) qs.set("window", params.window);
    if (params.userId) qs.set("userId", params.userId);
    if (params.model) qs.set("model", params.model);
    if (params.search?.trim()) qs.set("search", params.search.trim());
    if (params.page) qs.set("page", String(params.page));
    if (params.pageSize) qs.set("pageSize", String(params.pageSize));
    const queryStr = qs.toString();
    return adminRequest<AiUsageAnalytics>(
      `/api/admin/ai-usage${queryStr ? `?${queryStr}` : ""}`,
    );
  },
};
