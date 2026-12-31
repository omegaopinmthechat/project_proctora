"use client";

import { useState } from "react";
import {
  Activity,
  BarChart3,
  Check,
  ChevronLeft,
  ChevronRight,
  Coins,
  Copy,
  Cpu,
  Download,
  Gauge,
  Search,
  Table as TableIcon,
  Users,
  X,
} from "lucide-react";
import type {
  AiUsageAccountRow,
  AiUsageAnalytics,
  AiUsageEventRow,
  AiUsageWindow,
} from "../lib/adminApi";

const WINDOW_OPTIONS: Array<{ value: AiUsageWindow; label: string }> = [
  { value: "today", label: "Today (UTC)" },
  { value: "7d", label: "7 Days" },
  { value: "30d", label: "30 Days" },
  { value: "all", label: "All Time" },
];

function fmtNum(n: number | undefined | null): string {
  return (n ?? 0).toLocaleString();
}

function fmtCompact(n: number | undefined | null): string {
  const val = n ?? 0;
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(2)}M`;
  if (val >= 10_000) return `${(val / 1_000).toFixed(1)}k`;
  return val.toLocaleString();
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

function fmtShortDay(isoDate: string): string {
  // isoDate is YYYY-MM-DD
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  return `${parts[1]}/${parts[2]}`;
}

function getInitials(email: string): string {
  const local = email.split("@")[0] ?? "U";
  return local.slice(0, 2).toUpperCase();
}

function csvEscape(val: string | number | null | undefined): string {
  const s = val == null ? "" : String(val);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function downloadLedgerCsv(events: AiUsageEventRow[], windowLabel: string): void {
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
  onApplySearch: (overrideQuery?: string) => void;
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
  const [dailyViewMode, setDailyViewMode] = useState<"chart" | "table">("chart");
  const [hoveredDayIdx, setHoveredDayIdx] = useState<number | null>(null);
  const [inspectedEvent, setInspectedEvent] = useState<AiUsageEventRow | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const selectedAccount =
    analytics?.accounts.find((a) => a.userId === selectedUserId) ?? null;

  const copyText = (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    void navigator.clipboard?.writeText(id);
    setCopiedId(id);
    window.setTimeout(() => {
      setCopiedId((prev) => (prev === id ? null : prev));
    }, 1500);
  };

  // Daily series sorted chronologically for chart, reversed (newest first) for table
  const chronologicalDays = analytics ? [...analytics.dailySeries].reverse() : [];
  const maxDailyTokens = Math.max(
    1,
    ...(chronologicalDays.map((d) => d.totalTokens) ?? [1]),
  );
  const activeDay =
    hoveredDayIdx !== null && chronologicalDays[hoveredDayIdx]
      ? chronologicalDays[hoveredDayIdx]
      : chronologicalDays[chronologicalDays.length - 1] ?? null;

  // Token mix percentages
  const summaryTotal = Math.max(1, analytics?.summary.totalTokens ?? 0);
  const inputPct = Math.round(((analytics?.summary.inputTokens ?? 0) / summaryTotal) * 100);
  const outputPct = Math.round(((analytics?.summary.outputTokens ?? 0) / summaryTotal) * 100);
  const thinkPct = Math.max(0, 100 - inputPct - outputPct);

  const rpdPct = analytics
    ? Math.min(
        100,
        Math.round(
          (analytics.projectLive.todayUtcRequests /
            Math.max(1, analytics.limits.projectDailyRequestCap)) *
            100,
        ),
      )
    : 0;

  const rpmPct = analytics
    ? Math.min(
        100,
        Math.round(
          (analytics.projectLive.currentMinuteRequests /
            Math.max(1, analytics.limits.projectMinuteRequestCap)) *
            100,
        ),
      )
    : 0;

  const totalModelTokens = Math.max(
    1,
    ...(analytics?.byModel.map((m) => m.totalTokens) ?? [1]),
  );

  return (
    <div className="space-y-6">
      {/* Toolbar: Window Selector, Search, Model Filter, Export */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs space-y-3">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          {/* Segmented Time Window */}
          <div
            role="group"
            aria-label="Time window"
            className="inline-flex flex-wrap items-center p-1 rounded-lg bg-slate-100 border border-slate-200 self-start"
          >
            {WINDOW_OPTIONS.map((opt) => {
              const active = activeWindow === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onWindowChange(opt.value)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-all cursor-pointer ${
                    active
                      ? "bg-white text-slate-900 shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {/* Search + Model Select + Export */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onApplySearch();
            }}
            className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1 xl:max-w-3xl xl:justify-end"
          >
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchDraft}
                onChange={(e) => onSearchDraftChange(e.target.value)}
                placeholder="Search by email, @username, or user UUID…"
                className="w-full pl-8 pr-8 py-1.5 rounded-lg bg-white border border-slate-300 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-600 focus:ring-3 focus:ring-indigo-600/10"
              />
              {searchDraft && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => {
                    onSearchDraftChange("");
                    onApplySearch("");
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <button
              type="submit"
              disabled={loading}
              className="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium transition-colors cursor-pointer disabled:opacity-60 shrink-0"
            >
              Filter
            </button>

            <select
              aria-label="Filter by Gemini model"
              value={selectedModel}
              onChange={(e) => onSelectModel(e.target.value)}
              className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-xs text-slate-700 focus:outline-none focus:border-indigo-600 cursor-pointer"
            >
              <option value="">All Gemini models</option>
              {(analytics?.byModel ?? []).map((m) => (
                <option key={m.model} value={m.model}>
                  {m.model} ({fmtCompact(m.totalTokens)})
                </option>
              ))}
            </select>

            {analytics && analytics.events.length > 0 && (
              <button
                type="button"
                onClick={() => downloadLedgerCsv(analytics.events, activeWindow)}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-xs font-medium text-slate-700 transition-colors cursor-pointer shrink-0"
              >
                <Download className="w-3.5 h-3.5 text-slate-500" />
                <span>Export CSV</span>
              </button>
            )}
          </form>
        </div>

        {(selectedUserId || selectedModel) && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
            <span className="text-[11px] font-medium text-slate-400 uppercase tracking-wider">
              Active filters:
            </span>
            {selectedUserId && (
              <button
                type="button"
                onClick={() => onSelectUser(null)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-indigo-50 border border-indigo-200 text-xs text-indigo-800 hover:bg-indigo-100 cursor-pointer"
              >
                <span>
                  Account: <strong>{selectedAccount?.email ?? selectedUserId.slice(0, 8)}</strong>
                </span>
                <X className="w-3 h-3" />
              </button>
            )}
            {selectedModel && (
              <button
                type="button"
                onClick={() => onSelectModel("")}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-indigo-50 border border-indigo-200 text-xs text-indigo-800 hover:bg-indigo-100 cursor-pointer"
              >
                <span>
                  Model: <strong className="font-mono">{selectedModel}</strong>
                </span>
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        )}
      </section>

      {error && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs font-medium"
        >
          {error}
        </div>
      )}

      {loading && !analytics ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 animate-pulse">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-36 rounded-xl bg-white border border-slate-200"
            />
          ))}
        </div>
      ) : analytics ? (
        <>
          {/* KPI Summary Row */}
          <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {/* KPI 1: Total Tokens */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">Total Tokens</span>
                <div className="w-7 h-7 rounded-md bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <Coins className="w-3.5 h-3.5" />
                </div>
              </div>
              <div>
                <p className="text-2xl font-semibold text-slate-900 tracking-tight tabular-nums">
                  {fmtNum(analytics.summary.totalTokens)}
                </p>
                {/* Token composition bar */}
                <div className="mt-2.5 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden flex">
                  <div
                    className="bg-indigo-600 h-full"
                    style={{ width: `${inputPct}%` }}
                    title={`Input: ${fmtNum(analytics.summary.inputTokens)}`}
                  />
                  <div
                    className="bg-emerald-500 h-full"
                    style={{ width: `${outputPct}%` }}
                    title={`Output: ${fmtNum(analytics.summary.outputTokens)}`}
                  />
                  <div
                    className="bg-amber-400 h-full"
                    style={{ width: `${thinkPct}%` }}
                    title={`Thinking: ${fmtNum(analytics.summary.thinkingTokens)}`}
                  />
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 tabular-nums">
                  <span className="inline-flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-indigo-600" />
                    In {fmtCompact(analytics.summary.inputTokens)}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    Out {fmtCompact(analytics.summary.outputTokens)}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                    Think {fmtCompact(analytics.summary.thinkingTokens)}
                  </span>
                </div>
              </div>
            </div>

            {/* KPI 2: API Calls */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">Google API Calls</span>
                <div className="w-7 h-7 rounded-md bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <Activity className="w-3.5 h-3.5" />
                </div>
              </div>
              <div>
                <p className="text-2xl font-semibold text-slate-900 tracking-tight tabular-nums">
                  {fmtNum(analytics.summary.llmCalls)}
                </p>
                <p className="mt-2 text-xs text-slate-500 tabular-nums">
                  <span className="font-medium text-slate-700">
                    {fmtNum(analytics.summary.turns)}
                  </span>{" "}
                  turns across{" "}
                  <span className="font-medium text-slate-700">
                    {fmtNum(analytics.summary.activeConversations)}
                  </span>{" "}
                  conversations
                </p>
              </div>
            </div>

            {/* KPI 3: Active Accounts */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">Accounts Using AI</span>
                <div className="w-7 h-7 rounded-md bg-sky-50 text-sky-600 flex items-center justify-center">
                  <Users className="w-3.5 h-3.5" />
                </div>
              </div>
              <div>
                <p className="text-2xl font-semibold text-slate-900 tracking-tight tabular-nums">
                  {fmtNum(analytics.summary.activeAccounts)}
                </p>
                <p className="mt-2 text-xs text-slate-500 tabular-nums">
                  Avg{" "}
                  <span className="font-medium text-slate-700">
                    {analytics.summary.activeAccounts > 0
                      ? fmtCompact(
                          Math.round(
                            analytics.summary.totalTokens / analytics.summary.activeAccounts,
                          ),
                        )
                      : "0"}
                  </span>{" "}
                  tokens / account · Quota{" "}
                  <span className="font-medium text-slate-700">
                    {fmtCompact(analytics.limits.userDailyTokenQuota)}
                  </span>
                  /day
                </p>
              </div>
            </div>

            {/* KPI 4: Live Project Quotas */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">Live Project Quotas</span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                    analytics.limits.rateLimitEnabled
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : "bg-amber-50 text-amber-800 border-amber-200"
                  }`}
                >
                  {analytics.limits.rateLimitEnabled ? "Enforced" : "Monitoring"}
                </span>
              </div>

              <div className="space-y-2.5">
                <div>
                  <div className="flex items-center justify-between text-[11px] tabular-nums mb-1">
                    <span className="text-slate-600 font-medium">Today UTC (RPD)</span>
                    <span className="font-mono text-slate-800">
                      {fmtNum(analytics.projectLive.todayUtcRequests)} /{" "}
                      {fmtNum(analytics.limits.projectDailyRequestCap)}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        rpdPct >= 85 ? "bg-rose-500" : "bg-indigo-600"
                      }`}
                      style={{ width: `${Math.max(2, rpdPct)}%` }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-[11px] tabular-nums mb-1">
                    <span className="text-slate-600 font-medium">Current Min (RPM)</span>
                    <span className="font-mono text-slate-800">
                      {fmtNum(analytics.projectLive.currentMinuteRequests)} /{" "}
                      {fmtNum(analytics.limits.projectMinuteRequestCap)}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        rpmPct >= 85 ? "bg-rose-500" : "bg-emerald-500"
                      }`}
                      style={{ width: `${Math.max(2, rpmPct)}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Consumption Chart + Model Distribution */}
          {(chronologicalDays.length > 0 || analytics.byModel.length > 0) && (
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Daily UTC Consumption */}
              {chronologicalDays.length > 0 && (
                <div
                  className={`${
                    analytics.byModel.length > 0 ? "lg:col-span-7" : "lg:col-span-12"
                  } bg-white border border-slate-200 rounded-xl p-5 shadow-2xs flex flex-col justify-between gap-4`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-sm font-semibold text-slate-900">
                        Daily UTC Consumption
                      </h2>
                      <p className="text-xs text-slate-500">
                        Token volume stacked by Input, Output, and Thinking
                      </p>
                    </div>

                    <div className="inline-flex p-0.5 rounded-lg bg-slate-100 border border-slate-200">
                      <button
                        type="button"
                        onClick={() => setDailyViewMode("chart")}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer ${
                          dailyViewMode === "chart"
                            ? "bg-white text-slate-900 shadow-2xs"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        <BarChart3 className="w-3 h-3" />
                        <span>Chart</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDailyViewMode("table")}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer ${
                          dailyViewMode === "table"
                            ? "bg-white text-slate-900 shadow-2xs"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        <TableIcon className="w-3 h-3" />
                        <span>Table</span>
                      </button>
                    </div>
                  </div>

                  {dailyViewMode === "chart" ? (
                    <>
                      {/* Interactive Hover Summary Strip */}
                      {activeDay && (
                        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs tabular-nums">
                          <div className="flex items-center gap-2.5">
                            <span className="font-mono font-semibold text-slate-900">
                              {activeDay.date}
                            </span>
                            <span className="text-slate-300">·</span>
                            <span className="font-semibold text-slate-900">
                              {fmtNum(activeDay.totalTokens)} tok
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
                            <span>In {fmtCompact(activeDay.inputTokens)}</span>
                            <span>Out {fmtCompact(activeDay.outputTokens)}</span>
                            <span>Think {fmtCompact(activeDay.thinkingTokens)}</span>
                            <span className="text-slate-300">|</span>
                            <span>{fmtNum(activeDay.llmCalls)} calls</span>
                            <span>{fmtNum(activeDay.activeAccounts)} acct</span>
                          </div>
                        </div>
                      )}

                      {/* Bar Chart Area */}
                      <div className="pt-2">
                        <div className="h-48 flex items-end gap-1.5 sm:gap-2 border-b border-slate-200 pb-2 px-1">
                          {chronologicalDays.map((day, idx) => {
                            const totalH = Math.max(
                              6,
                              Math.round((day.totalTokens / maxDailyTokens) * 100),
                            );
                            const sumParts = Math.max(
                              1,
                              day.inputTokens + day.outputTokens + day.thinkingTokens,
                            );
                            const inH = Math.round((day.inputTokens / sumParts) * 100);
                            const outH = Math.round((day.outputTokens / sumParts) * 100);
                            const thinkH = Math.max(0, 100 - inH - outH);
                            const isActive =
                              hoveredDayIdx === idx ||
                              (hoveredDayIdx === null && idx === chronologicalDays.length - 1);

                            return (
                              <div
                                key={day.date}
                                onMouseEnter={() => setHoveredDayIdx(idx)}
                                onMouseLeave={() => setHoveredDayIdx(null)}
                                className="flex-1 min-w-[14px] h-full flex flex-col justify-end items-center group cursor-pointer"
                              >
                                <div
                                  className={`w-full max-w-[34px] rounded-t-md overflow-hidden flex flex-col-reverse transition-all ${
                                    isActive
                                      ? "ring-2 ring-indigo-600/30 opacity-100"
                                      : "opacity-80 group-hover:opacity-100"
                                  }`}
                                  style={{ height: `${totalH}%` }}
                                >
                                  <div
                                    className="w-full bg-indigo-600"
                                    style={{ height: `${inH}%` }}
                                  />
                                  <div
                                    className="w-full bg-emerald-500"
                                    style={{ height: `${outH}%` }}
                                  />
                                  <div
                                    className="w-full bg-amber-400"
                                    style={{ height: `${thinkH}%` }}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                        <div className="mt-1.5 flex items-center justify-between text-[10px] font-mono text-slate-400 px-1">
                          <span>{fmtShortDay(chronologicalDays[0].date)}</span>
                          {chronologicalDays.length > 2 && (
                            <span>
                              {fmtShortDay(
                                chronologicalDays[Math.floor(chronologicalDays.length / 2)].date,
                              )}
                            </span>
                          )}
                          <span>
                            {fmtShortDay(chronologicalDays[chronologicalDays.length - 1].date)}
                          </span>
                        </div>
                      </div>
                    </>
                  ) : (
                    <div className="overflow-x-auto border border-slate-200 rounded-lg max-h-64">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                          <tr>
                            <th className="py-2 px-3">UTC Date</th>
                            <th className="py-2 px-3 text-right">Accts</th>
                            <th className="py-2 px-3 text-right">Calls</th>
                            <th className="py-2 px-3 text-right">Input</th>
                            <th className="py-2 px-3 text-right">Output</th>
                            <th className="py-2 px-3 text-right">Think</th>
                            <th className="py-2 px-3 text-right">Total</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 tabular-nums">
                          {analytics.dailySeries.map((day) => (
                            <tr key={day.date} className="hover:bg-slate-50">
                              <td className="py-2 px-3 font-mono font-medium text-slate-900">
                                {day.date}
                              </td>
                              <td className="py-2 px-3 text-right text-slate-600">
                                {fmtNum(day.activeAccounts)}
                              </td>
                              <td className="py-2 px-3 text-right text-slate-600">
                                {fmtNum(day.llmCalls)}
                              </td>
                              <td className="py-2 px-3 text-right text-slate-600">
                                {fmtNum(day.inputTokens)}
                              </td>
                              <td className="py-2 px-3 text-right text-slate-600">
                                {fmtNum(day.outputTokens)}
                              </td>
                              <td className="py-2 px-3 text-right text-slate-600">
                                {fmtNum(day.thinkingTokens)}
                              </td>
                              <td className="py-2 px-3 text-right font-semibold text-slate-900">
                                {fmtNum(day.totalTokens)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* Gemini Model Breakdown */}
              {analytics.byModel.length > 0 && (
                <div
                  className={`${
                    chronologicalDays.length > 0 ? "lg:col-span-5" : "lg:col-span-12"
                  } bg-white border border-slate-200 rounded-xl p-5 shadow-2xs flex flex-col gap-3`}
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-sm font-semibold text-slate-900">
                        Usage by Gemini Model
                      </h2>
                      <p className="text-xs text-slate-500">
                        Select a model to isolate its events
                      </p>
                    </div>
                    <Cpu className="w-4 h-4 text-slate-400" />
                  </div>

                  <div className="space-y-2.5">
                    {analytics.byModel.map((m) => {
                      const isChosen = selectedModel === m.model;
                      const sharePct = Math.max(
                        4,
                        Math.round((m.totalTokens / totalModelTokens) * 100),
                      );
                      return (
                        <button
                          key={m.model}
                          type="button"
                          onClick={() => onSelectModel(isChosen ? "" : m.model)}
                          className={`w-full text-left p-3 rounded-lg border transition-all cursor-pointer ${
                            isChosen
                              ? "bg-indigo-50/70 border-indigo-300 ring-2 ring-indigo-600/10"
                              : "bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/60"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <code className="text-xs font-mono font-semibold text-slate-900 truncate">
                              {m.model}
                            </code>
                            <span className="text-xs font-semibold text-slate-900 tabular-nums shrink-0">
                              {fmtNum(m.totalTokens)} tok
                            </span>
                          </div>
                          <div className="mt-2 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                isChosen ? "bg-indigo-600" : "bg-slate-700"
                              }`}
                              style={{ width: `${sharePct}%` }}
                            />
                          </div>
                          <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
                            <span>
                              {fmtNum(m.llmCalls)} calls · {fmtNum(m.turns)} turns
                            </span>
                            <span>
                              In {fmtCompact(m.inputTokens)} / Out{" "}
                              {fmtCompact(m.outputTokens)} / Think{" "}
                              {fmtCompact(m.thinkingTokens)}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* Per-Account Attribution Table */}
          <section className="bg-white border border-slate-200 rounded-xl shadow-2xs overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Account Attribution
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Click any account row to filter the turn-by-turn ledger below
                </p>
              </div>
              <span className="text-xs font-mono text-slate-500 tabular-nums">
                {analytics.accounts.length} account
                {analytics.accounts.length === 1 ? "" : "s"}
              </span>
            </div>

            {analytics.accounts.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                No Google AI usage recorded for this window or filter.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <th className="py-3 px-4">Account</th>
                      <th className="py-3 px-3">Models</th>
                      <th className="py-3 px-3 text-right">Calls / Turns</th>
                      <th className="py-3 px-3 text-right">Input</th>
                      <th className="py-3 px-3 text-right">Output</th>
                      <th className="py-3 px-3 text-right">Thinking</th>
                      <th className="py-3 px-3 text-right">Total Tokens</th>
                      <th className="py-3 px-3 min-w-[140px]">Today UTC Quota</th>
                      <th className="py-3 px-4 text-right">Last Active</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {analytics.accounts.map((acc) => {
                      const isSelected = selectedUserId === acc.userId;
                      return (
                        <tr
                          key={acc.userId}
                          onClick={() => onSelectUser(isSelected ? null : acc)}
                          className={`cursor-pointer transition-colors ${
                            isSelected
                              ? "bg-indigo-50/70"
                              : "bg-white hover:bg-slate-50/80"
                          }`}
                        >
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2.5">
                              <div
                                className={`w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-semibold border shrink-0 ${
                                  isSelected
                                    ? "bg-indigo-600 text-white border-indigo-600"
                                    : "bg-slate-100 text-slate-700 border-slate-200"
                                }`}
                              >
                                {getInitials(acc.email)}
                              </div>
                              <div className="min-w-0">
                                <div className="font-medium text-slate-900 truncate max-w-[220px]">
                                  {acc.email}
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                                  {acc.username && <span>@{acc.username}</span>}
                                  {acc.authProvider && (
                                    <span className="px-1.5 py-0 rounded bg-slate-100 text-slate-600 text-[10px] uppercase">
                                      {acc.authProvider}
                                    </span>
                                  )}
                                  <button
                                    type="button"
                                    onClick={(e) => copyText(acc.userId, e)}
                                    title="Copy full user UUID"
                                    className="inline-flex items-center gap-0.5 font-mono text-[10px] hover:text-indigo-600 cursor-pointer"
                                  >
                                    <span>{acc.userId.slice(0, 8)}</span>
                                    {copiedId === acc.userId ? (
                                      <Check className="w-2.5 h-2.5 text-emerald-600" />
                                    ) : (
                                      <Copy className="w-2.5 h-2.5" />
                                    )}
                                  </button>
                                </div>
                              </div>
                            </div>
                          </td>

                          <td className="py-3 px-3">
                            <div className="flex flex-wrap gap-1 max-w-[200px]">
                              {acc.models.map((m) => (
                                <code
                                  key={m}
                                  className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10px] font-mono text-slate-700"
                                >
                                  {m}
                                </code>
                              ))}
                            </div>
                          </td>

                          <td className="py-3 px-3 text-right tabular-nums whitespace-nowrap">
                            <span className="font-semibold text-slate-900">
                              {fmtNum(acc.llmCalls)}
                            </span>{" "}
                            <span className="text-slate-400">
                              / {fmtNum(acc.turns)}t · {acc.conversationCount}c
                            </span>
                          </td>

                          <td className="py-3 px-3 text-right tabular-nums text-slate-600">
                            {fmtNum(acc.inputTokens)}
                          </td>
                          <td className="py-3 px-3 text-right tabular-nums text-slate-600">
                            {fmtNum(acc.outputTokens)}
                          </td>
                          <td className="py-3 px-3 text-right tabular-nums text-slate-600">
                            {fmtNum(acc.thinkingTokens)}
                          </td>
                          <td className="py-3 px-3 text-right tabular-nums font-semibold text-slate-900">
                            {fmtNum(acc.totalTokens)}
                          </td>

                          <td className="py-3 px-3">
                            <div className="space-y-1">
                              <div className="flex justify-between text-[11px] tabular-nums">
                                <span className="text-slate-700 font-medium">
                                  {fmtCompact(acc.usedTodayTokens)}
                                </span>
                                <span className="text-slate-400">{acc.quotaPercent}%</span>
                              </div>
                              <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${
                                    acc.quotaPercent >= 90
                                      ? "bg-rose-500"
                                      : acc.quotaPercent >= 70
                                        ? "bg-amber-500"
                                        : "bg-indigo-600"
                                  }`}
                                  style={{ width: `${Math.min(100, acc.quotaPercent)}%` }}
                                />
                              </div>
                            </div>
                          </td>

                          <td className="py-3 px-4 text-right text-slate-500 whitespace-nowrap tabular-nums">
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

          {/* Turn-by-Turn Event Ledger */}
          <section className="bg-white border border-slate-200 rounded-xl shadow-2xs overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Turn-by-Turn Event Ledger
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Every recorded Gemini API turn ordered newest first · click any row to inspect IDs
                </p>
              </div>
              <span className="text-xs font-mono text-slate-500 tabular-nums">
                {fmtNum(analytics.eventsMeta.total)} event
                {analytics.eventsMeta.total === 1 ? "" : "s"}
              </span>
            </div>

            {analytics.events.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                No matching events found.
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        <th className="py-3 px-4">Timestamp</th>
                        <th className="py-3 px-3">Account</th>
                        <th className="py-3 px-3">Model</th>
                        <th className="py-3 px-3">Conversation</th>
                        <th className="py-3 px-3 text-right">Calls</th>
                        <th className="py-3 px-3 text-right">Input</th>
                        <th className="py-3 px-3 text-right">Output</th>
                        <th className="py-3 px-3 text-right">Thinking</th>
                        <th className="py-3 px-3 text-right">Total</th>
                        <th className="py-3 px-4 text-right">Turn ID</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 tabular-nums">
                      {analytics.events.map((ev) => (
                        <tr
                          key={ev.id}
                          onClick={() => setInspectedEvent(ev)}
                          className="bg-white hover:bg-slate-50/80 cursor-pointer transition-colors"
                        >
                          <td className="py-2.5 px-4 whitespace-nowrap text-slate-500">
                            {fmtDateTime(ev.createdAt)}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-medium text-slate-900">{ev.email}</div>
                            {ev.username && (
                              <div className="text-[11px] text-slate-400">@{ev.username}</div>
                            )}
                          </td>
                          <td className="py-2.5 px-3">
                            <code className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10px] font-mono text-slate-700">
                              {ev.model}
                            </code>
                          </td>
                          <td
                            className="py-2.5 px-3 max-w-[200px] truncate text-slate-700"
                            title={ev.conversationTitle ?? ev.conversationId ?? ""}
                          >
                            {ev.conversationTitle?.trim() ||
                              (ev.conversationId ? ev.conversationId.slice(0, 8) : "—")}
                          </td>
                          <td className="py-2.5 px-3 text-right font-medium text-slate-700">
                            {fmtNum(ev.llmCalls)}
                          </td>
                          <td className="py-2.5 px-3 text-right text-slate-600">
                            {fmtNum(ev.inputTokens)}
                          </td>
                          <td className="py-2.5 px-3 text-right text-slate-600">
                            {fmtNum(ev.outputTokens)}
                          </td>
                          <td className="py-2.5 px-3 text-right text-slate-600">
                            {fmtNum(ev.thinkingTokens)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-semibold text-slate-900">
                            {fmtNum(ev.totalTokens)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono text-[11px] text-slate-400">
                            {ev.turnId.slice(0, 8)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {analytics.eventsMeta.totalPages > 1 && (
                  <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs">
                    <span className="text-slate-500 tabular-nums">
                      Page <strong className="text-slate-900">{page}</strong> of{" "}
                      <strong className="text-slate-900">
                        {analytics.eventsMeta.totalPages}
                      </strong>
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={loading || page <= 1}
                        onClick={() => onPageChange(page - 1)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                        <span>Previous</span>
                      </button>
                      <button
                        type="button"
                        disabled={loading || page >= analytics.eventsMeta.totalPages}
                        onClick={() => onPageChange(page + 1)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <span>Next</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </section>
        </>
      ) : null}

      {/* Turn Event Inspector Slide-Over Drawer */}
      {inspectedEvent && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Turn event details"
          className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[1px]"
          onClick={() => setInspectedEvent(null)}
        >
          <div
            className="w-full max-w-md bg-white h-full border-l border-slate-200 shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Gauge className="w-4 h-4 text-indigo-600" />
                <h3 className="text-sm font-semibold text-slate-900">
                  Turn Telemetry Inspector
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInspectedEvent(null)}
                aria-label="Close inspector"
                className="p-1.5 rounded-md text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
              {/* Token grid */}
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <span className="text-[11px] text-slate-500">Total Tokens</span>
                  <p className="mt-1 text-lg font-semibold text-slate-900 tabular-nums">
                    {fmtNum(inspectedEvent.totalTokens)}
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <span className="text-[11px] text-slate-500">Google API Calls</span>
                  <p className="mt-1 text-lg font-semibold text-slate-900 tabular-nums">
                    {fmtNum(inspectedEvent.llmCalls)}
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-indigo-50/60 border border-indigo-100">
                  <span className="text-[11px] text-indigo-700">Input Tokens</span>
                  <p className="mt-1 text-base font-semibold text-indigo-950 tabular-nums">
                    {fmtNum(inspectedEvent.inputTokens)}
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-emerald-50/60 border border-emerald-100">
                  <span className="text-[11px] text-emerald-700">Output Tokens</span>
                  <p className="mt-1 text-base font-semibold text-emerald-950 tabular-nums">
                    {fmtNum(inspectedEvent.outputTokens)}
                  </p>
                </div>
                <div className="col-span-2 p-3 rounded-lg bg-amber-50/60 border border-amber-100 flex items-center justify-between">
                  <span className="text-[11px] text-amber-800">Thinking Tokens</span>
                  <span className="text-sm font-semibold text-amber-950 tabular-nums">
                    {fmtNum(inspectedEvent.thinkingTokens)}
                  </span>
                </div>
              </div>

              {/* Metadata rows */}
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-3.5 py-2.5 bg-white">
                  <span className="text-[11px] text-slate-400 block">Account</span>
                  <span className="font-medium text-slate-900">{inspectedEvent.email}</span>
                  {inspectedEvent.username && (
                    <span className="ml-1.5 text-slate-500">@{inspectedEvent.username}</span>
                  )}
                </div>

                <div className="px-3.5 py-2.5 bg-white">
                  <span className="text-[11px] text-slate-400 block">Gemini Model</span>
                  <code className="font-mono text-xs text-slate-800">
                    {inspectedEvent.model}
                  </code>
                </div>

                <div className="px-3.5 py-2.5 bg-white">
                  <span className="text-[11px] text-slate-400 block">Recorded At</span>
                  <span className="text-slate-700 tabular-nums">
                    {fmtDateTime(inspectedEvent.createdAt)}
                  </span>
                </div>

                <div className="px-3.5 py-2.5 bg-white">
                  <span className="text-[11px] text-slate-400 block">Conversation</span>
                  <span className="text-slate-800 block">
                    {inspectedEvent.conversationTitle?.trim() || "Untitled conversation"}
                  </span>
                </div>

                {[
                  { label: "Turn ID", value: inspectedEvent.turnId },
                  { label: "User ID", value: inspectedEvent.userId },
                  {
                    label: "Conversation ID",
                    value: inspectedEvent.conversationId ?? "",
                  },
                ]
                  .filter((item) => item.value)
                  .map((item) => (
                    <div
                      key={item.label}
                      className="px-3.5 py-2.5 bg-slate-50/60 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <span className="text-[11px] text-slate-400 block">{item.label}</span>
                        <code className="font-mono text-[11px] text-slate-700 break-all">
                          {item.value}
                        </code>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyText(item.value)}
                        className="p-1.5 rounded-md bg-white border border-slate-200 text-slate-500 hover:text-indigo-600 cursor-pointer shrink-0"
                        title={`Copy ${item.label}`}
                      >
                        {copiedId === item.value ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
