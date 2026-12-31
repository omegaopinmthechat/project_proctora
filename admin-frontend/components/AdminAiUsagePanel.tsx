"use client";

import type {
  AiUsageAccountRow,
  AiUsageAnalytics,
  AiUsageEventRow,
  AiUsageWindow,
} from "../lib/adminApi";

const WINDOW_OPTIONS: Array<{ value: AiUsageWindow; label: string }> = [
  { value: "today", label: "Today (UTC)" },
  { value: "7d", label: "Last 7 Days" },
  { value: "30d", label: "Last 30 Days" },
  { value: "all", label: "All Time" },
];

function fmtNum(n: number | undefined | null): string {
  return (n ?? 0).toLocaleString();
}

function fmtDateTime(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function csvEscape(val: string | number | null | undefined): string {
  const s = val == null ? "" : String(val);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function downloadLedgerCsv(
  events: AiUsageEventRow[],
  windowLabel: string,
): void {
  const headers = [
    "Timestamp (ISO)",
    "User ID",
    "Account Email",
    "Username",
    "Model",
    "Conversation ID",
    "Conversation Title",
    "Turn ID",
    "Google API Calls",
    "Input Tokens",
    "Output Tokens",
    "Thinking Tokens",
    "Total Tokens",
  ];
  const rows = events.map((e) => [
    e.createdAt,
    e.userId,
    e.email,
    e.username ?? "",
    e.model,
    e.conversationId ?? "",
    e.conversationTitle ?? "",
    e.turnId,
    e.llmCalls,
    e.inputTokens,
    e.outputTokens,
    e.thinkingTokens,
    e.totalTokens,
  ]);
  const csv = [
    headers.map(csvEscape).join(","),
    ...rows.map((r) => r.map(csvEscape).join(",")),
  ].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `proctora-google-ai-usage-${windowLabel}-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

interface AdminAiUsagePanelProps {
  analytics: AiUsageAnalytics | null;
  loading: boolean;
  error: string;
  window: AiUsageWindow;
  searchDraft: string;
  selectedUserId: string | null;
  selectedModel: string;
  page: number;
  onWindowChange: (w: AiUsageWindow) => void;
  onSearchDraftChange: (v: string) => void;
  onApplySearch: () => void;
  onSelectUser: (user: AiUsageAccountRow | null) => void;
  onSelectModel: (model: string) => void;
  onPageChange: (nextPage: number) => void;
}

export default function AdminAiUsagePanel({
  analytics,
  loading,
  error,
  window: activeWindow,
  searchDraft,
  selectedUserId,
  selectedModel,
  page,
  onWindowChange,
  onSearchDraftChange,
  onApplySearch,
  onSelectUser,
  onSelectModel,
  onPageChange,
}: AdminAiUsagePanelProps) {
  const selectedAccount = analytics?.accounts.find((a) => a.userId === selectedUserId) ?? null;
  const maxDailyTokens = Math.max(
    1,
    ...(analytics?.dailySeries.map((d) => d.totalTokens) ?? [1]),
  );

  return (
    <div className="space-y-6">
      {/* Header + Filter Controls */}
      <section className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl p-5 shadow-[4px_4px_0px_#1c1a24] space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="font-headline-lg text-2xl sm:text-3xl text-on-surface">
              Google AI (Gemini) Usage &amp; Account Ledger
            </h1>
            <p className="font-body-sm text-sm text-on-surface-variant">
              Exact input, output, thinking, and API call telemetry attributed to every Proctora account.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {WINDOW_OPTIONS.map((opt) => {
              const active = activeWindow === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onWindowChange(opt.value)}
                  className={`px-3.5 py-1.5 rounded-full border-2 border-on-surface font-label-sm text-xs font-bold transition-all cursor-pointer ${
                    active
                      ? "bg-primary-container text-on-primary-fixed shadow-[2px_2px_0px_#1c1a24]"
                      : "bg-surface text-on-surface hover:bg-surface-container"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            onApplySearch();
          }}
          className="flex flex-col md:flex-row items-stretch md:items-center gap-3 pt-2 border-t border-on-surface/15"
        >
          <div className="flex-1 flex gap-2">
            <input
              type="text"
              value={searchDraft}
              onChange={(e) => onSearchDraftChange(e.target.value)}
              placeholder="Filter by account email, @username, or user UUID..."
              className="flex-1 px-3.5 py-2 rounded-xl bg-surface border-2 border-on-surface font-body-sm text-sm focus:outline-none focus:ring-2 focus:ring-primary-container"
            />
            <button
              type="submit"
              disabled={loading}
              className="px-4 py-2 rounded-full bg-secondary text-on-secondary border-2 border-on-surface font-label-sm text-xs font-bold shadow-[2px_2px_0px_#1c1a24] cursor-pointer disabled:opacity-60"
            >
              Search
            </button>
          </div>

          <select
            aria-label="Filter by Gemini model"
            value={selectedModel}
            onChange={(e) => onSelectModel(e.target.value)}
            className="px-3.5 py-2 rounded-xl bg-surface border-2 border-on-surface font-label-sm text-xs text-on-surface focus:outline-none cursor-pointer"
          >
            <option value="">All Gemini Models</option>
            {(analytics?.byModel ?? []).map((m) => (
              <option key={m.model} value={m.model}>
                {m.model} ({fmtNum(m.totalTokens)} tok)
              </option>
            ))}
          </select>

          {analytics && analytics.events.length > 0 && (
            <button
              type="button"
              onClick={() => downloadLedgerCsv(analytics.events, activeWindow)}
              className="px-4 py-2 rounded-full bg-surface-container-lowest hover:bg-primary-container border-2 border-on-surface font-label-sm text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-[2px_2px_0px_#1c1a24] cursor-pointer transition-colors"
            >
              <span className="material-symbols-outlined text-[16px]">download</span>
              <span>Export Page CSV</span>
            </button>
          )}
        </form>

        {(selectedUserId || selectedModel) && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {selectedUserId && (
              <button
                type="button"
                onClick={() => onSelectUser(null)}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-secondary-fixed border border-on-surface font-label-sm text-xs text-on-surface cursor-pointer hover:bg-primary-container"
              >
                <span>
                  Account:{" "}
                  <strong>{selectedAccount?.email ?? selectedUserId.slice(0, 8)}</strong>
                </span>
                <span className="material-symbols-outlined text-[14px]">close</span>
              </button>
            )}
            {selectedModel && (
              <button
                type="button"
                onClick={() => onSelectModel("")}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-secondary-fixed border border-on-surface font-label-sm text-xs text-on-surface cursor-pointer hover:bg-primary-container"
              >
                <span>
                  Model: <strong>{selectedModel}</strong>
                </span>
                <span className="material-symbols-outlined text-[14px]">close</span>
              </button>
            )}
          </div>
        )}
      </section>

      {error && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-error-container text-on-error-container border-2 border-on-surface shadow-[3px_3px_0px_#1c1a24] font-body-sm"
        >
          {error}
        </div>
      )}

      {loading && !analytics ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 animate-pulse">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-32 rounded-2xl bg-surface-container border-2 border-on-surface/20"
            />
          ))}
        </div>
      ) : analytics ? (
        <>
          {/* Summary KPI Grid */}
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl p-4 shadow-[4px_4px_0px_#1c1a24] space-y-2">
              <div className="flex items-center justify-between text-on-surface-variant">
                <span className="font-label-sm text-xs uppercase tracking-wider font-bold">
                  Total Tokens
                </span>
                <span className="material-symbols-outlined text-[18px] text-secondary">
                  token
                </span>
              </div>
              <p className="font-headline-lg text-3xl font-bold text-on-surface tabular-nums">
                {fmtNum(analytics.summary.totalTokens)}
              </p>
              <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-on-surface-variant tabular-nums">
                <span>In: {fmtNum(analytics.summary.inputTokens)}</span>
                <span>Out: {fmtNum(analytics.summary.outputTokens)}</span>
                <span>Think: {fmtNum(analytics.summary.thinkingTokens)}</span>
              </div>
            </div>

            <div className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl p-4 shadow-[4px_4px_0px_#1c1a24] space-y-2">
              <div className="flex items-center justify-between text-on-surface-variant">
                <span className="font-label-sm text-xs uppercase tracking-wider font-bold">
                  Google API Calls
                </span>
                <span className="material-symbols-outlined text-[18px] text-secondary">
                  bolt
                </span>
              </div>
              <p className="font-headline-lg text-3xl font-bold text-on-surface tabular-nums">
                {fmtNum(analytics.summary.llmCalls)}
              </p>
              <p className="text-[11px] text-on-surface-variant tabular-nums">
                Across {fmtNum(analytics.summary.turns)} turns ·{" "}
                {fmtNum(analytics.summary.activeConversations)} chats
              </p>
            </div>

            <div className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl p-4 shadow-[4px_4px_0px_#1c1a24] space-y-2">
              <div className="flex items-center justify-between text-on-surface-variant">
                <span className="font-label-sm text-xs uppercase tracking-wider font-bold">
                  Accounts Using AI
                </span>
                <span className="material-symbols-outlined text-[18px] text-secondary">
                  group
                </span>
              </div>
              <p className="font-headline-lg text-3xl font-bold text-on-surface tabular-nums">
                {fmtNum(analytics.summary.activeAccounts)}
              </p>
              <p className="text-[11px] text-on-surface-variant">
                Distinct Proctora accounts in window
              </p>
            </div>

            <div className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl p-4 shadow-[4px_4px_0px_#1c1a24] space-y-2">
              <div className="flex items-center justify-between text-on-surface-variant">
                <span className="font-label-sm text-xs uppercase tracking-wider font-bold">
                  Live Project Caps
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full border border-on-surface text-[10px] font-bold ${
                    analytics.limits.rateLimitEnabled
                      ? "bg-green-200 text-on-surface"
                      : "bg-primary-container text-on-primary-fixed"
                  }`}
                >
                  {analytics.limits.rateLimitEnabled ? "Enforced" : "Off"}
                </span>
              </div>
              <p className="font-headline-md text-xl font-bold text-on-surface tabular-nums">
                {fmtNum(analytics.projectLive.todayUtcRequests)} /{" "}
                {fmtNum(analytics.limits.projectDailyRequestCap)} RPD
              </p>
              <p className="text-[11px] text-on-surface-variant tabular-nums">
                This min: {fmtNum(analytics.projectLive.currentMinuteRequests)} /{" "}
                {fmtNum(analytics.limits.projectMinuteRequestCap)} RPM · User quota:{" "}
                {fmtNum(analytics.limits.userDailyTokenQuota)}/day
              </p>
            </div>
          </section>

          {/* Model Breakdown */}
          {analytics.byModel.length > 0 && (
            <section className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl p-5 shadow-[4px_4px_0px_#1c1a24] space-y-3">
              <h2 className="font-headline-md text-xl text-on-surface">
                Usage by Gemini Model
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {analytics.byModel.map((m) => {
                  const isChosen = selectedModel === m.model;
                  return (
                    <button
                      key={m.model}
                      type="button"
                      onClick={() => onSelectModel(isChosen ? "" : m.model)}
                      className={`text-left p-4 rounded-xl border-2 border-on-surface transition-all cursor-pointer ${
                        isChosen
                          ? "bg-primary-container shadow-[2px_2px_0px_#1c1a24]"
                          : "bg-surface hover:bg-surface-container shadow-[2px_2px_0px_#1c1a24]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <code className="font-label-md text-xs font-bold text-on-surface truncate">
                          {m.model}
                        </code>
                        <span className="font-label-sm text-xs font-bold tabular-nums shrink-0">
                          {fmtNum(m.totalTokens)} tok
                        </span>
                      </div>
                      <p className="text-xs text-on-surface-variant tabular-nums">
                        {fmtNum(m.llmCalls)} API calls · {fmtNum(m.turns)} turns
                      </p>
                      <p className="text-[11px] text-on-surface-variant tabular-nums mt-1">
                        In {fmtNum(m.inputTokens)} · Out {fmtNum(m.outputTokens)} · Think{" "}
                        {fmtNum(m.thinkingTokens)}
                      </p>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Per-Account Breakdown */}
          <section className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl p-5 shadow-[4px_4px_0px_#1c1a24] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-headline-md text-xl text-on-surface">
                  Usage by Account
                </h2>
                <p className="font-body-sm text-xs text-on-surface-variant">
                  Click any account row to isolate its individual turns in the ledger below.
                </p>
              </div>
              <span className="font-label-sm text-xs text-on-surface-variant">
                {analytics.accounts.length} account{analytics.accounts.length === 1 ? "" : "s"}
              </span>
            </div>

            {analytics.accounts.length === 0 ? (
              <div className="p-6 rounded-xl border-2 border-dashed border-on-surface/25 text-center text-sm text-on-surface-variant">
                No Google AI usage recorded for this window/filter yet.
              </div>
            ) : (
              <div className="overflow-x-auto border-2 border-on-surface/20 rounded-xl">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="bg-surface-container border-b-2 border-on-surface/20 font-label-sm text-[11px] uppercase tracking-wider text-on-surface-variant">
                      <th className="py-2.5 px-3">Account</th>
                      <th className="py-2.5 px-3">Models</th>
                      <th className="py-2.5 px-3 text-right">API Calls / Turns</th>
                      <th className="py-2.5 px-3 text-right">Input</th>
                      <th className="py-2.5 px-3 text-right">Output</th>
                      <th className="py-2.5 px-3 text-right">Thinking</th>
                      <th className="py-2.5 px-3 text-right">Total Tokens</th>
                      <th className="py-2.5 px-3 min-w-[140px]">Today UTC Quota</th>
                      <th className="py-2.5 px-3">Last Active</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-on-surface/15">
                    {analytics.accounts.map((acc) => {
                      const isSelected = selectedUserId === acc.userId;
                      return (
                        <tr
                          key={acc.userId}
                          onClick={() => onSelectUser(isSelected ? null : acc)}
                          className={`cursor-pointer transition-colors ${
                            isSelected
                              ? "bg-primary-container/55"
                              : "bg-surface hover:bg-surface-container-low"
                          }`}
                        >
                          <td className="py-3 px-3">
                            <div className="font-label-md font-semibold text-on-surface">
                              {acc.email}
                            </div>
                            <div className="text-[11px] text-on-surface-variant flex flex-wrap items-center gap-1.5">
                              {acc.username && <span>@{acc.username}</span>}
                              {acc.authProvider && (
                                <span className="px-1.5 py-0.2 rounded bg-surface-container border border-on-surface/20 text-[10px] uppercase">
                                  {acc.authProvider}
                                </span>
                              )}
                              <span
                                className="font-mono text-[10px] opacity-75"
                                title={acc.userId}
                              >
                                {acc.userId.slice(0, 8)}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <div className="flex flex-wrap gap-1">
                              {acc.models.map((m) => (
                                <code
                                  key={m}
                                  className="px-1.5 py-0.5 rounded bg-surface-container border border-on-surface/20 text-[10px]"
                                >
                                  {m}
                                </code>
                              ))}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-right tabular-nums">
                            <span className="font-semibold text-on-surface">
                              {fmtNum(acc.llmCalls)}
                            </span>{" "}
                            <span className="text-on-surface-variant">
                              / {fmtNum(acc.turns)} turns ({acc.conversationCount} chats)
                            </span>
                          </td>
                          <td className="py-3 px-3 text-right tabular-nums">
                            {fmtNum(acc.inputTokens)}
                          </td>
                          <td className="py-3 px-3 text-right tabular-nums">
                            {fmtNum(acc.outputTokens)}
                          </td>
                          <td className="py-3 px-3 text-right tabular-nums">
                            {fmtNum(acc.thinkingTokens)}
                          </td>
                          <td className="py-3 px-3 text-right font-bold text-on-surface tabular-nums">
                            {fmtNum(acc.totalTokens)}
                          </td>
                          <td className="py-3 px-3">
                            <div className="space-y-1">
                              <div className="flex justify-between text-[11px] tabular-nums">
                                <span>{fmtNum(acc.usedTodayTokens)}</span>
                                <span className="text-on-surface-variant">
                                  {acc.quotaPercent}%
                                </span>
                              </div>
                              <div className="h-2 rounded-full bg-surface-container border border-on-surface/30 overflow-hidden">
                                <div
                                  className={`h-full ${
                                    acc.quotaPercent >= 90
                                      ? "bg-error"
                                      : "bg-secondary"
                                  }`}
                                  style={{ width: `${Math.min(100, acc.quotaPercent)}%` }}
                                />
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-3 text-xs text-on-surface-variant whitespace-nowrap">
                            {fmtDateTime(acc.lastUsedAt)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Daily UTC Breakdown */}
          {analytics.dailySeries.length > 0 && (
            <section className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl p-5 shadow-[4px_4px_0px_#1c1a24] space-y-3">
              <h2 className="font-headline-md text-xl text-on-surface">
                Daily UTC Consumption
              </h2>
              <div className="overflow-x-auto border-2 border-on-surface/20 rounded-xl">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="bg-surface-container border-b-2 border-on-surface/20 font-label-sm text-[11px] uppercase tracking-wider text-on-surface-variant">
                      <th className="py-2 px-3">UTC Date</th>
                      <th className="py-2 px-3 text-right">Accounts</th>
                      <th className="py-2 px-3 text-right">Turns</th>
                      <th className="py-2 px-3 text-right">API Calls</th>
                      <th className="py-2 px-3 text-right">Input</th>
                      <th className="py-2 px-3 text-right">Output</th>
                      <th className="py-2 px-3 text-right">Thinking</th>
                      <th className="py-2 px-3 text-right">Total Tokens</th>
                      <th className="py-2 px-3 min-w-[120px]">Share</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-on-surface/15 tabular-nums">
                    {analytics.dailySeries.map((day) => {
                      const pct = Math.max(
                        2,
                        Math.round((day.totalTokens / maxDailyTokens) * 100),
                      );
                      return (
                        <tr key={day.date} className="bg-surface">
                          <td className="py-2.5 px-3 font-mono font-semibold text-on-surface">
                            {day.date}
                          </td>
                          <td className="py-2.5 px-3 text-right">{fmtNum(day.activeAccounts)}</td>
                          <td className="py-2.5 px-3 text-right">{fmtNum(day.turns)}</td>
                          <td className="py-2.5 px-3 text-right">{fmtNum(day.llmCalls)}</td>
                          <td className="py-2.5 px-3 text-right">{fmtNum(day.inputTokens)}</td>
                          <td className="py-2.5 px-3 text-right">{fmtNum(day.outputTokens)}</td>
                          <td className="py-2.5 px-3 text-right">{fmtNum(day.thinkingTokens)}</td>
                          <td className="py-2.5 px-3 text-right font-bold">
                            {fmtNum(day.totalTokens)}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="h-2.5 rounded-full bg-surface-container border border-on-surface/25 overflow-hidden">
                              <div
                                className="h-full bg-primary-container"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Turn-by-Turn Event Ledger */}
          <section className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl p-5 shadow-[4px_4px_0px_#1c1a24] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-headline-md text-xl text-on-surface">
                  Exact Turn-by-Turn Event Ledger
                </h2>
                <p className="font-body-sm text-xs text-on-surface-variant">
                  Every recorded Gemini API turn (`AiUsageEvent`) ordered newest first.
                </p>
              </div>
              <span className="font-label-sm text-xs text-on-surface-variant tabular-nums">
                {fmtNum(analytics.eventsMeta.total)} event
                {analytics.eventsMeta.total === 1 ? "" : "s"}
              </span>
            </div>

            {analytics.events.length === 0 ? (
              <div className="p-6 rounded-xl border-2 border-dashed border-on-surface/25 text-center text-sm text-on-surface-variant">
                No matching events found.
              </div>
            ) : (
              <>
                <div className="overflow-x-auto border-2 border-on-surface/20 rounded-xl">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-surface-container border-b-2 border-on-surface/20 font-label-sm text-[11px] uppercase tracking-wider text-on-surface-variant">
                        <th className="py-2.5 px-3">Timestamp</th>
                        <th className="py-2.5 px-3">Account</th>
                        <th className="py-2.5 px-3">Model</th>
                        <th className="py-2.5 px-3">Conversation</th>
                        <th className="py-2.5 px-3 text-right">Calls</th>
                        <th className="py-2.5 px-3 text-right">Input</th>
                        <th className="py-2.5 px-3 text-right">Output</th>
                        <th className="py-2.5 px-3 text-right">Thinking</th>
                        <th className="py-2.5 px-3 text-right">Total</th>
                        <th className="py-2.5 px-3">Turn ID</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-on-surface/15 tabular-nums">
                      {analytics.events.map((ev) => (
                        <tr key={ev.id} className="bg-surface hover:bg-surface-container-low">
                          <td className="py-2.5 px-3 whitespace-nowrap text-on-surface-variant">
                            {fmtDateTime(ev.createdAt)}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-semibold text-on-surface">{ev.email}</div>
                            {ev.username && (
                              <div className="text-[11px] text-on-surface-variant">
                                @{ev.username}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3">
                            <code className="px-1.5 py-0.5 rounded bg-surface-container border border-on-surface/20 text-[10px]">
                              {ev.model}
                            </code>
                          </td>
                          <td className="py-2.5 px-3 max-w-[200px] truncate" title={ev.conversationTitle ?? ev.conversationId ?? ""}>
                            {ev.conversationTitle?.trim() || (ev.conversationId ? ev.conversationId.slice(0, 8) : "—")}
                          </td>
                          <td className="py-2.5 px-3 text-right font-semibold">{fmtNum(ev.llmCalls)}</td>
                          <td className="py-2.5 px-3 text-right">{fmtNum(ev.inputTokens)}</td>
                          <td className="py-2.5 px-3 text-right">{fmtNum(ev.outputTokens)}</td>
                          <td className="py-2.5 px-3 text-right">{fmtNum(ev.thinkingTokens)}</td>
                          <td className="py-2.5 px-3 text-right font-bold text-on-surface">
                            {fmtNum(ev.totalTokens)}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-[10px] text-on-surface-variant" title={ev.turnId}>
                            {ev.turnId.slice(0, 8)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {analytics.eventsMeta.totalPages > 1 && (
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-xs text-on-surface-variant tabular-nums">
                      Page {page} of {analytics.eventsMeta.totalPages}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={loading || page <= 1}
                        onClick={() => onPageChange(page - 1)}
                        className="px-3 py-1 rounded-full bg-surface border-2 border-on-surface font-label-sm text-xs font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        Previous
                      </button>
                      <button
                        type="button"
                        disabled={loading || page >= analytics.eventsMeta.totalPages}
                        onClick={() => onPageChange(page + 1)}
                        className="px-3 py-1 rounded-full bg-surface border-2 border-on-surface font-label-sm text-xs font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        Next
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}
