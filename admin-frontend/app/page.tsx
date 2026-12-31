"use client";

import { useCallback, useEffect, useState } from "react";
import AdminAiUsagePanel from "../components/AdminAiUsagePanel";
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
type AdminTab = "services" | "ai_usage" | "admins";

export default function AdminPortalPage() {
  const [checkingSession, setCheckingSession] = useState(true);
  const [currentAdmin, setCurrentAdmin] = useState<AdminRecord | null>(null);
  const [authView, setAuthView] = useState<AuthView>("login");

  // Login state
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [authNotice, setAuthNotice] = useState<string>("");
  const [authError, setAuthError] = useState<string>("");

  // First-login / password reset OTP state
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
        setAiError(err instanceof Error ? err.message : "Failed to load Google AI usage telemetry.");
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
    } catch (err) {
      if (err instanceof AdminApiError && err.status === 401) {
        setCurrentAdmin(null);
        setAdminToken(null);
        return;
      }
      setPanelError(err instanceof Error ? err.message : "Failed to load admin console data.");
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

  const handleToggleService = async (service: ServiceRecord) => {
    if (updatingKey) return;
    setUpdatingKey(service.key);
    setPanelError("");
    setPanelSuccess("");
    try {
      const nextDown = !service.isDown;
      const reasonVal = (reasons[service.key] ?? "").trim() || null;
      const updated = await adminApi.updateServiceStatus(
        service.key,
        nextDown,
        nextDown ? reasonVal : null,
      );
      setServices((prev) => prev.map((s) => (s.key === updated.key ? updated : s)));
      if (!nextDown) {
        setReasons((prev) => ({ ...prev, [updated.key]: "" }));
      }
      setPanelSuccess(
        `${updated.name} is now ${updated.isDown ? "DOWN (maintenance mode)" : "OPERATIONAL"}.`,
      );
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : "Could not update service status.");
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
        `Added ${created.email}. On their first sign-in attempt, they will verify via email OTP to set a password.`,
      );
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : "Failed to add administrator.");
    } finally {
      setAddingAdmin(false);
    }
  };

  if (checkingSession) {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center p-6">
        <div className="px-6 py-4 rounded-2xl bg-surface-container-lowest border-2 border-on-surface shadow-[4px_4px_0px_#1c1a24] font-label-md">
          Verifying administrator session…
        </div>
      </div>
    );
  }

  if (!currentAdmin) {
    return (
      <div className="min-h-screen bg-surface flex flex-col">
        <header className="h-20 bg-[#5003C0] border-b-4 border-on-surface px-6 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-primary-container border-2 border-on-surface flex items-center justify-center">
              <span className="material-symbols-outlined text-[20px] text-on-surface">
                admin_panel_settings
              </span>
            </div>
            <div>
              <span className="font-headline-sm text-xl text-white font-semibold">
                Proctora Admin
              </span>
              <p className="text-xs text-white/80">Standalone Operations Console</p>
            </div>
          </div>
          <span className="px-3 py-1 rounded-full bg-primary-container text-on-primary-fixed border-2 border-on-surface font-label-sm text-xs font-bold">
            Email + OTP Auth Only
          </span>
        </header>

        <main className="flex-1 flex items-center justify-center px-4 py-12">
          <div className="w-full max-w-md bg-surface-container-lowest border-2 border-on-surface rounded-2xl p-6 sm:p-8 shadow-[6px_6px_0px_#1c1a24]">
            <h1 className="font-headline-md text-2xl sm:text-3xl text-on-surface mb-1">
              {authView === "login" ? "Administrator Sign In" : "Set Password via Email OTP"}
            </h1>
            <p className="font-body-sm text-sm text-on-surface-variant mb-6">
              {authView === "login"
                ? "Enter your admin email. First-time admins can leave password blank to receive a setup OTP."
                : `Enter the 6-digit code sent to ${email} and choose a strong password.`}
            </p>

            {authNotice && (
              <div className="mb-4 p-3 rounded-xl bg-primary-container/50 border-2 border-on-surface font-body-sm text-sm text-on-surface">
                {authNotice}
              </div>
            )}

            {authError && (
              <div className="mb-4 p-3 rounded-xl bg-error-container border-2 border-on-surface font-body-sm text-sm text-on-error-container">
                {authError}
              </div>
            )}

            {authView === "login" ? (
              <form onSubmit={(e) => void handleLoginSubmit(e)} className="space-y-4">
                <div>
                  <label className="block font-label-md text-sm mb-1.5" htmlFor="admin-email">
                    Admin Email
                  </label>
                  <input
                    id="admin-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="email@email.email"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-surface border-2 border-on-surface font-body-md focus:outline-none focus:ring-2 focus:ring-primary-container"
                  />
                </div>

                <div>
                  <label className="block font-label-md text-sm mb-1.5" htmlFor="admin-password">
                    Password <span className="text-on-surface-variant font-normal">(blank on 1st login)</span>
                  </label>
                  <input
                    id="admin-password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-surface border-2 border-on-surface font-body-md focus:outline-none focus:ring-2 focus:ring-primary-container"
                  />
                </div>

                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full py-3 rounded-full bg-secondary text-on-secondary border-2 border-on-surface font-label-lg font-bold shadow-[3px_3px_0px_#1c1a24] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[2px_2px_0px_#1c1a24] transition-all cursor-pointer disabled:opacity-60"
                >
                  {authBusy ? "Checking..." : "Sign In"}
                </button>

                <div className="pt-2 flex justify-center">
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={() => void handleSendResetOtp()}
                    className="font-label-sm text-xs text-secondary underline hover:opacity-80 cursor-pointer"
                  >
                    Forgot password? Reset with Email OTP
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={(e) => void handleResetSubmit(e)} className="space-y-4">
                <div>
                  <label className="block font-label-md text-sm mb-1.5" htmlFor="otp-code">
                    6-Digit Email OTP
                  </label>
                  <input
                    id="otp-code"
                    type="text"
                    required
                    inputMode="numeric"
                    maxLength={6}
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ""))}
                    placeholder="123456"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-surface border-2 border-on-surface font-body-md tracking-widest focus:outline-none focus:ring-2 focus:ring-primary-container"
                  />
                </div>

                <div>
                  <label className="block font-label-md text-sm mb-1.5" htmlFor="new-password">
                    New Password (min 8 chars)
                  </label>
                  <input
                    id="new-password"
                    type="password"
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Choose a strong password"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-surface border-2 border-on-surface font-body-md focus:outline-none focus:ring-2 focus:ring-primary-container"
                  />
                </div>

                <div>
                  <label className="block font-label-md text-sm mb-1.5" htmlFor="confirm-password">
                    Confirm Password
                  </label>
                  <input
                    id="confirm-password"
                    type="password"
                    required
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repeat new password"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-surface border-2 border-on-surface font-body-md focus:outline-none focus:ring-2 focus:ring-primary-container"
                  />
                </div>

                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full py-3 rounded-full bg-primary-container text-on-primary-fixed border-2 border-on-surface font-label-lg font-bold shadow-[3px_3px_0px_#1c1a24] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[2px_2px_0px_#1c1a24] transition-all cursor-pointer disabled:opacity-60"
                >
                  {authBusy ? "Saving..." : "Save Password & Continue"}
                </button>

                <div className="pt-2 flex items-center justify-between gap-2 text-xs">
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={() => void handleSendResetOtp()}
                    className="font-label-sm text-secondary underline cursor-pointer"
                  >
                    Resend OTP
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthView("login");
                      setAuthError("");
                    }}
                    className="font-label-sm text-on-surface-variant underline cursor-pointer"
                  >
                    Back to Sign In
                  </button>
                </div>
              </form>
            )}
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-surface flex flex-col">
      <header className="h-20 bg-[#5003C0] border-b-4 border-on-surface px-4 sm:px-8 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-primary-container border-2 border-on-surface flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px] text-on-surface">
              admin_panel_settings
            </span>
          </div>
          <div className="min-w-0">
            <span className="font-headline-sm text-lg sm:text-xl text-white font-semibold block truncate">
              Proctora Service Control
            </span>
            <p className="text-xs text-white/80 truncate">{currentAdmin.email}</p>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void loadDashboard()}
            className="px-3.5 py-2 rounded-full bg-white/15 text-white border border-white/30 hover:bg-primary-container hover:text-on-surface hover:border-on-surface font-label-sm text-xs flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <span className="material-symbols-outlined text-[16px]">refresh</span>
            <span className="hidden sm:inline">{refreshing ? "Refreshing..." : "Refresh"}</span>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="px-4 py-2 rounded-full bg-primary-container text-on-primary-fixed border-2 border-on-surface font-label-sm text-xs font-bold shadow-[2px_2px_0px_#1c1a24] cursor-pointer"
          >
            Sign Out
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-8 py-8 space-y-6">
        {/* Console Section Tabs */}
        <nav
          aria-label="Admin sections"
          className="flex flex-wrap items-center gap-2.5 border-b-2 border-on-surface/15 pb-4"
        >
          <button
            type="button"
            onClick={() => setActiveTab("ai_usage")}
            className={`px-4 py-2 rounded-full border-2 border-on-surface font-label-md text-sm font-bold inline-flex items-center gap-2 transition-all cursor-pointer ${
              activeTab === "ai_usage"
                ? "bg-primary-container text-on-primary-fixed shadow-[3px_3px_0px_#1c1a24]"
                : "bg-surface-container-lowest text-on-surface hover:bg-surface-container"
            }`}
          >
            <span className="material-symbols-outlined text-[18px]">monitoring</span>
            <span>Google AI Usage</span>
            {aiAnalytics && (
              <span className="px-2 py-0.5 rounded-full bg-surface text-on-surface border border-on-surface text-[11px] tabular-nums">
                {aiAnalytics.summary.totalTokens.toLocaleString()} tok
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("services")}
            className={`px-4 py-2 rounded-full border-2 border-on-surface font-label-md text-sm font-bold inline-flex items-center gap-2 transition-all cursor-pointer ${
              activeTab === "services"
                ? "bg-primary-container text-on-primary-fixed shadow-[3px_3px_0px_#1c1a24]"
                : "bg-surface-container-lowest text-on-surface hover:bg-surface-container"
            }`}
          >
            <span className="material-symbols-outlined text-[18px]">toggle_on</span>
            <span>Service Switches</span>
            <span className="px-2 py-0.5 rounded-full bg-surface text-on-surface border border-on-surface text-[11px] tabular-nums">
              {services.filter((s) => s.isDown).length} down
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("admins")}
            className={`px-4 py-2 rounded-full border-2 border-on-surface font-label-md text-sm font-bold inline-flex items-center gap-2 transition-all cursor-pointer ${
              activeTab === "admins"
                ? "bg-primary-container text-on-primary-fixed shadow-[3px_3px_0px_#1c1a24]"
                : "bg-surface-container-lowest text-on-surface hover:bg-surface-container"
            }`}
          >
            <span className="material-symbols-outlined text-[18px]">shield_person</span>
            <span>Administrators ({admins.length})</span>
          </button>
        </nav>

        {panelError && (
          <div
            role="alert"
            className="p-4 rounded-xl bg-error-container text-on-error-container border-2 border-on-surface shadow-[3px_3px_0px_#1c1a24] font-body-sm"
          >
            {panelError}
          </div>
        )}

        {panelSuccess && (
          <div className="p-4 rounded-xl bg-primary-container/60 text-on-primary-fixed border-2 border-on-surface shadow-[3px_3px_0px_#1c1a24] font-label-md text-sm">
            {panelSuccess}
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
            onApplySearch={() => {
              const cleaned = aiSearchDraft.trim();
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

        {/* Services Control Grid */}
        {activeTab === "services" && (
        <section className="space-y-4">
          <div>
            <h1 className="font-headline-lg text-2xl sm:text-3xl text-on-surface">
              Service Status Switches
            </h1>
            <p className="font-body-sm text-sm text-on-surface-variant">
              Taking a service down immediately blocks its backend APIs (`503 SERVICE_DOWN`) and displays the Proctora maintenance screen to members.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4">
            {services.map((svc) => {
              const busy = updatingKey === svc.key;
              return (
                <div
                  key={svc.key}
                  className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl p-5 shadow-[4px_4px_0px_#1c1a24] flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h2 className="font-headline-sm text-xl text-on-surface font-semibold">
                        {svc.name}
                      </h2>
                      <span
                        className={`px-2.5 py-0.5 rounded-full border border-on-surface font-label-sm text-xs font-bold ${
                          svc.isDown
                            ? "bg-error-container text-on-error-container"
                            : "bg-green-200 text-on-surface"
                        }`}
                      >
                        {svc.isDown ? "DOWN" : "OPERATIONAL"}
                      </span>
                      <code className="text-xs px-2 py-0.5 rounded bg-surface-container border border-on-surface/20">
                        {svc.key}
                      </code>
                    </div>
                    <p className="font-body-sm text-sm text-on-surface-variant">
                      {svc.description}
                    </p>
                    <div className="pt-1 flex flex-col sm:flex-row gap-2 sm:items-center">
                      <input
                        type="text"
                        value={reasons[svc.key] ?? ""}
                        onChange={(e) =>
                          setReasons((prev) => ({ ...prev, [svc.key]: e.target.value }))
                        }
                        placeholder="Optional maintenance note shown on service-down screen..."
                        className="flex-1 px-3 py-1.5 rounded-lg bg-surface border border-on-surface/40 font-body-sm text-xs focus:outline-none focus:border-on-surface"
                      />
                      {svc.updatedByEmail && (
                        <span className="text-[11px] text-on-surface-variant shrink-0">
                          Updated by {svc.updatedByEmail}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleToggleService(svc)}
                      className={`px-5 py-2.5 rounded-full border-2 border-on-surface font-label-md text-sm font-bold shadow-[3px_3px_0px_#1c1a24] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[2px_2px_0px_#1c1a24] transition-all cursor-pointer disabled:opacity-60 ${
                        svc.isDown
                          ? "bg-primary-container text-on-primary-fixed"
                          : "bg-secondary text-on-secondary"
                      }`}
                    >
                      {busy
                        ? "Updating..."
                        : svc.isDown
                          ? "Bring Service Up"
                          : "Take Service Down"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
        )}

        {/* Administrator Management */}
        {activeTab === "admins" && (
        <section className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl p-6 shadow-[4px_4px_0px_#1c1a24] space-y-5">
          <div>
            <h2 className="font-headline-md text-2xl text-on-surface">
              Administrators
            </h2>
            <p className="font-body-sm text-sm text-on-surface-variant">
              Only signed-in administrators can grant admin access. Added admins set their password via email OTP on their first login.
            </p>
          </div>

          <form onSubmit={(e) => void handleAddAdmin(e)} className="flex flex-col sm:flex-row gap-3">
            <input
              type="email"
              required
              value={newAdminEmail}
              onChange={(e) => setNewAdminEmail(e.target.value)}
              placeholder="new.admin@example.com"
              className="flex-1 px-4 py-2.5 rounded-xl bg-surface border-2 border-on-surface font-body-md focus:outline-none focus:ring-2 focus:ring-primary-container"
            />
            <button
              type="submit"
              disabled={addingAdmin}
              className="px-6 py-2.5 rounded-full bg-primary-container text-on-primary-fixed border-2 border-on-surface font-label-md font-bold shadow-[3px_3px_0px_#1c1a24] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[2px_2px_0px_#1c1a24] transition-all cursor-pointer disabled:opacity-60 shrink-0"
            >
              {addingAdmin ? "Adding..." : "+ Add Admin"}
            </button>
          </form>

          <div className="divide-y divide-on-surface/15 border border-on-surface/20 rounded-xl overflow-hidden">
            {admins.map((a) => (
              <div
                key={a.id}
                className="px-4 py-3 bg-surface flex flex-wrap items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="font-label-md text-sm text-on-surface truncate">
                    {a.email}
                    {a.email === currentAdmin.email && (
                      <span className="ml-2 text-xs text-secondary">(you)</span>
                    )}
                  </p>
                  <p className="text-xs text-on-surface-variant">
                    {a.lastLoggedInAt
                      ? `Last login: ${new Date(a.lastLoggedInAt).toLocaleString()}`
                      : "Has not signed in yet"}
                  </p>
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-full border border-on-surface font-label-sm text-xs ${
                    a.mustResetPassword
                      ? "bg-primary-container text-on-primary-fixed"
                      : "bg-secondary-fixed text-on-surface"
                  }`}
                >
                  {a.mustResetPassword ? "1st Login OTP Pending" : "Active"}
                </span>
              </div>
            ))}
          </div>
        </section>
        )}
      </main>
    </div>
  );
}
