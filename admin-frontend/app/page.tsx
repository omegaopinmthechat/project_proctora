"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, X } from "lucide-react";
import AdminAiUsagePanel from "../components/AdminAiUsagePanel";
import AdminAuthScreen from "../components/AdminAuthScreen";
import AdminShell, { type AdminTab } from "../components/AdminShell";
import AdminTeamPanel from "../components/AdminTeamPanel";
import ServiceControlPanel from "../components/ServiceControlPanel";
import {
  AdminApiError,
  type AdminRecord,
  type AiUsageAccountRow,
  type AiUsageAnalytics,
  type AiUsageWindow,
  type ServiceRecord,
  adminApi,
  getAdminToken,
  setAdminToken,
} from "../lib/adminApi";

type AuthView = "login" | "reset";

export default function AdminPortalPage() {
  const [checkingSession, setCheckingSession] = useState(true);
  const [currentAdmin, setCurrentAdmin] = useState<AdminRecord | null>(null);
  const [authView, setAuthView] = useState<AuthView>("login");

  // Login & OTP state
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [authNotice, setAuthNotice] = useState("");
  const [authError, setAuthError] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  // Admin dashboard state
  const [services, setServices] = useState<ServiceRecord[]>([]);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [updatingKey, setUpdatingKey] = useState<string | null>(null);

  const [admins, setAdmins] = useState<AdminRecord[]>([]);
  const [newAdminEmail, setNewAdminEmail] = useState("");
  const [addingAdmin, setAddingAdmin] = useState(false);

  const [panelError, setPanelError] = useState("");
  const [panelSuccess, setPanelSuccess] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  // Navigation & Google AI Usage state
  const [activeTab, setActiveTab] = useState<AdminTab>("ai_usage");
  const [aiAnalytics, setAiAnalytics] = useState<AiUsageAnalytics | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState("");
  const [aiWindow, setAiWindow] = useState<AiUsageWindow>("7d");
  const [aiSearchDraft, setAiSearchDraft] = useState("");
  const [aiSearchQuery, setAiSearchQuery] = useState("");
  const [aiSelectedUserId, setAiSelectedUserId] = useState<string | null>(null);
  const [aiSelectedModel, setAiSelectedModel] = useState("");
  const [aiPage, setAiPage] = useState(1);

  // Auto-dismiss success notifications after 5s
  useEffect(() => {
    if (!panelSuccess) return;
    const timer = window.setTimeout(() => setPanelSuccess(""), 5000);
    return () => window.clearTimeout(timer);
  }, [panelSuccess]);

  const loadAiUsage = useCallback(
    async (opts?: {
      window?: AiUsageWindow;
      search?: string;
      userId?: string | null;
      model?: string;
      page?: number;
    }) => {
      setAiLoading(true);
      setAiError("");
      try {
        const data = await adminApi.getAiUsage({
          window: opts?.window ?? aiWindow,
          search: opts?.search !== undefined ? opts.search : aiSearchQuery,
          userId:
            (opts?.userId !== undefined ? opts.userId : aiSelectedUserId) ?? undefined,
          model: (opts?.model !== undefined ? opts.model : aiSelectedModel) || undefined,
          page: opts?.page ?? aiPage,
          pageSize: 25,
        });
        setAiAnalytics(data);
      } catch (err) {
        if (err instanceof AdminApiError && err.status === 401) {
          setCurrentAdmin(null);
          setAdminToken(null);
          return;
        }
        setAiError(
          err instanceof Error ? err.message : "Failed to load Google AI usage telemetry.",
        );
      } finally {
        setAiLoading(false);
      }
    },
    [aiPage, aiSearchQuery, aiSelectedModel, aiSelectedUserId, aiWindow],
  );

  const loadDashboard = useCallback(async () => {
    setRefreshing(true);
    setPanelError("");
    try {
      const [svcList, adminList] = await Promise.all([
        adminApi.listServices(),
        adminApi.listAdmins(),
        loadAiUsage(),
      ]);
      setServices(svcList);
      setReasons((prev) => {
        const next: Record<string, string> = { ...prev };
        for (const s of svcList) {
          if (next[s.key] === undefined) {
            next[s.key] = s.reason ?? "";
          }
        }
        return next;
      });
      setAdmins(adminList);
      setLastSyncedAt(
        new Date().toLocaleTimeString(undefined, {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        }),
      );
    } catch (err) {
      if (err instanceof AdminApiError && err.status === 401) {
        setCurrentAdmin(null);
        setAdminToken(null);
        return;
      }
      setPanelError(
        err instanceof Error ? err.message : "Failed to load admin console data.",
      );
    } finally {
      setRefreshing(false);
    }
  }, [loadAiUsage]);

  useEffect(() => {
    let active = true;
    const token = getAdminToken();
    if (!token) {
      Promise.resolve().then(() => {
        if (active) setCheckingSession(false);
      });
      return () => {
        active = false;
      };
    }

    adminApi
      .me()
      .then(async (res) => {
        if (!active) return;
        setCurrentAdmin(res.admin);
        await loadDashboard();
      })
      .catch(() => {
        if (!active) return;
        setAdminToken(null);
        setCurrentAdmin(null);
      })
      .finally(() => {
        if (active) setCheckingSession(false);
      });

    return () => {
      active = false;
    };
  }, [loadDashboard]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authBusy) return;
    setAuthError("");
    setAuthNotice("");
    setAuthBusy(true);
    try {
      const res = await adminApi.login(email.trim(), password || undefined);
      if (res.status === "password_reset_required") {
        setEmail(res.email);
        setPassword("");
        setOtpCode("");
        setNewPassword("");
        setConfirmPassword("");
        setAuthNotice(res.message);
        setAuthView("reset");
        return;
      }

      setAdminToken(res.accessToken);
      setCurrentAdmin(res.admin);
      setPassword("");
      await loadDashboard();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Sign-in failed.");
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSendResetOtp = async () => {
    if (authBusy || !email.trim()) {
      setAuthError("Enter your administrator email first.");
      return;
    }
    setAuthError("");
    setAuthNotice("");
    setAuthBusy(true);
    try {
      await adminApi.requestReset(email.trim());
      setAuthView("reset");
      setAuthNotice("A 6-digit verification code was sent to your admin email.");
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Failed to send OTP.");
    } finally {
      setAuthBusy(false);
    }
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authBusy) return;
    setAuthError("");
    setAuthNotice("");
    setAuthBusy(true);
    try {
      const res = await adminApi.resetPassword({
        email: email.trim(),
        code: otpCode.trim(),
        newPassword,
        confirmPassword,
      });
      setOtpCode("");
      setNewPassword("");
      setConfirmPassword("");
      setPassword("");
      setAuthView("login");
      setAuthNotice(res.message);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Failed to reset password.");
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = () => {
    setAdminToken(null);
    setCurrentAdmin(null);
    setServices([]);
    setAdmins([]);
    setPanelError("");
    setPanelSuccess("");
    setAuthNotice("Signed out of Proctora Admin Console.");
  };

  const handleToggleService = async (
    service: ServiceRecord,
    reasonOverride?: string,
  ) => {
    if (updatingKey) return;
    setUpdatingKey(service.key);
    setPanelError("");
    setPanelSuccess("");
    try {
      const nextDown = !service.isDown;
      const rawReason =
        reasonOverride !== undefined ? reasonOverride : reasons[service.key] ?? "";
      const reasonVal = rawReason.trim() || null;
      const updated = await adminApi.updateServiceStatus(
        service.key,
        nextDown,
        nextDown ? reasonVal : null,
      );
      setServices((prev) => prev.map((s) => (s.key === updated.key ? updated : s)));
      if (!nextDown) {
        setReasons((prev) => ({ ...prev, [updated.key]: "" }));
      } else if (reasonOverride !== undefined) {
        setReasons((prev) => ({ ...prev, [updated.key]: reasonOverride }));
      }
      setPanelSuccess(
        `${updated.name} is now ${updated.isDown ? "DOWN (maintenance mode)" : "OPERATIONAL"}.`,
      );
    } catch (err) {
      setPanelError(
        err instanceof Error ? err.message : "Could not update service status.",
      );
    } finally {
      setUpdatingKey(null);
    }
  };

  const handleAddAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (addingAdmin || !newAdminEmail.trim()) return;
    setAddingAdmin(true);
    setPanelError("");
    setPanelSuccess("");
    try {
      const created = await adminApi.addAdmin(newAdminEmail.trim());
      setAdmins((prev) => [...prev, created]);
      setNewAdminEmail("");
      setPanelSuccess(
        `Added ${created.email}. On first sign-in, they will verify via email OTP to set a password.`,
      );
    } catch (err) {
      setPanelError(
        err instanceof Error ? err.message : "Failed to add administrator.",
      );
    } finally {
      setAddingAdmin(false);
    }
  };

  if (checkingSession) {
    return (
      <div className="min-h-screen bg-canvas flex items-center justify-center p-6">
        <div className="flex items-center gap-3 px-5 py-3.5 rounded-xl bg-white border border-slate-200 shadow-sm text-sm font-medium text-slate-700">
          <span className="w-4 h-4 rounded-full border-2 border-slate-300 border-t-indigo-600 animate-spin" />
          <span>Verifying administrator session…</span>
        </div>
      </div>
    );
  }

  if (!currentAdmin) {
    return (
      <AdminAuthScreen
        authView={authView}
        email={email}
        password={password}
        otpCode={otpCode}
        newPassword={newPassword}
        confirmPassword={confirmPassword}
        authBusy={authBusy}
        authNotice={authNotice}
        authError={authError}
        onEmailChange={setEmail}
        onPasswordChange={setPassword}
        onOtpCodeChange={setOtpCode}
        onNewPasswordChange={setNewPassword}
        onConfirmPasswordChange={setConfirmPassword}
        onLoginSubmit={(e) => void handleLoginSubmit(e)}
        onResetSubmit={(e) => void handleResetSubmit(e)}
        onSendResetOtp={() => void handleSendResetOtp()}
        onSwitchView={(view) => {
          setAuthView(view);
          setAuthError("");
        }}
      />
    );
  }

  const downServicesCount = services.filter((s) => s.isDown).length;

  return (
    <AdminShell
      currentAdmin={currentAdmin}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      refreshing={refreshing}
      lastSyncedAt={lastSyncedAt}
      onRefresh={() => void loadDashboard()}
      onLogout={handleLogout}
      downServicesCount={downServicesCount}
      totalServicesCount={services.length}
      adminsCount={admins.length}
      totalAiTokens={aiAnalytics?.summary.totalTokens ?? null}
    >
      {/* Inline Dismissible Alerts */}
      {(panelError || panelSuccess) && (
        <div className="mb-6 space-y-2.5">
          {panelError && (
            <div
              role="alert"
              className="flex items-start justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-900"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{panelError}</span>
              </div>
              <button
                type="button"
                onClick={() => setPanelError("")}
                aria-label="Dismiss error"
                className="text-rose-500 hover:text-rose-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {panelSuccess && (
            <div
              role="status"
              className="flex items-start justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900"
            >
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>{panelSuccess}</span>
              </div>
              <button
                type="button"
                onClick={() => setPanelSuccess("")}
                aria-label="Dismiss notification"
                className="text-emerald-600 hover:text-emerald-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      )}

      {activeTab === "ai_usage" && (
        <AdminAiUsagePanel
          analytics={aiAnalytics}
          loading={aiLoading}
          error={aiError}
          window={aiWindow}
          searchDraft={aiSearchDraft}
          selectedUserId={aiSelectedUserId}
          selectedModel={aiSelectedModel}
          page={aiPage}
          onWindowChange={(w) => {
            setAiWindow(w);
            setAiPage(1);
            void loadAiUsage({ window: w, page: 1 });
          }}
          onSearchDraftChange={setAiSearchDraft}
          onApplySearch={(overrideQuery) => {
            const cleaned = (overrideQuery !== undefined ? overrideQuery : aiSearchDraft).trim();
            setAiSearchQuery(cleaned);
            setAiPage(1);
            void loadAiUsage({ search: cleaned, page: 1 });
          }}
          onSelectUser={(acc: AiUsageAccountRow | null) => {
            const uid = acc?.userId ?? null;
            setAiSelectedUserId(uid);
            setAiPage(1);
            void loadAiUsage({ userId: uid, page: 1 });
          }}
          onSelectModel={(model) => {
            setAiSelectedModel(model);
            setAiPage(1);
            void loadAiUsage({ model, page: 1 });
          }}
          onPageChange={(nextPage) => {
            setAiPage(nextPage);
            void loadAiUsage({ page: nextPage });
          }}
        />
      )}

      {activeTab === "services" && (
        <ServiceControlPanel
          services={services}
          reasons={reasons}
          updatingKey={updatingKey}
          onReasonChange={(key, value) =>
            setReasons((prev) => ({ ...prev, [key]: value }))
          }
          onToggleService={handleToggleService}
        />
      )}

      {activeTab === "admins" && (
        <AdminTeamPanel
          admins={admins}
          currentAdminEmail={currentAdmin.email}
          newAdminEmail={newAdminEmail}
          addingAdmin={addingAdmin}
          onNewAdminEmailChange={setNewAdminEmail}
          onAddAdmin={(e) => void handleAddAdmin(e)}
        />
      )}
    </AdminShell>
  );
}
