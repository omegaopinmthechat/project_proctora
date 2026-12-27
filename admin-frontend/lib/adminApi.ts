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
};
