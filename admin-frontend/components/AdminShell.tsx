"use client";

import { useState } from "react";
import {
  Activity,
  LogOut,
  Menu,
  RefreshCw,
  Server,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import type { AdminRecord } from "../lib/adminApi";

export type AdminTab = "ai_usage" | "services" | "admins";

interface AdminShellProps {
  currentAdmin: AdminRecord;
  activeTab: AdminTab;
  onTabChange: (tab: AdminTab) => void;
  refreshing: boolean;
  lastSyncedAt: string | null;
  onRefresh: () => void;
  onLogout: () => void;
  downServicesCount: number;
  totalServicesCount: number;
  adminsCount: number;
  totalAiTokens: number | null;
  children: React.ReactNode;
}

const SECTION_META: Record<AdminTab, { title: string; subtitle: string }> = {
  ai_usage: {
    title: "Google AI Telemetry",
    subtitle: "Account-level Gemini token consumption, live quota caps, and turn ledger",
  },
  services: {
    title: "Service Control",
    subtitle: "Manage runtime circuit breakers and member-facing maintenance states",
  },
  admins: {
    title: "Access Control",
    subtitle: "Provision operator accounts and monitor OTP onboarding status",
  },
};

function getInitials(email: string): string {
  const local = email.split("@")[0] ?? "AD";
  const parts = local.split(/[._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return local.slice(0, 2).toUpperCase();
}

export default function AdminShell({
  currentAdmin,
  activeTab,
  onTabChange,
  refreshing,
  lastSyncedAt,
  onRefresh,
  onLogout,
  downServicesCount,
  totalServicesCount,
  adminsCount,
  totalAiTokens,
  children,
}: AdminShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navItems: Array<{
    id: AdminTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: React.ReactNode;
  }> = [
    {
      id: "ai_usage",
      label: "Google AI Usage",
      icon: Activity,
      badge:
        totalAiTokens !== null ? (
          <span className="text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
            {totalAiTokens >= 1_000_000
              ? `${(totalAiTokens / 1_000_000).toFixed(1)}M`
              : totalAiTokens >= 1_000
                ? `${(totalAiTokens / 1_000).toFixed(1)}k`
                : totalAiTokens}
          </span>
        ) : null,
    },
    {
      id: "services",
      label: "Service Switches",
      icon: Server,
      badge:
        totalServicesCount > 0 ? (
          downServicesCount > 0 ? (
            <span className="text-[11px] font-medium tabular-nums px-1.5 py-0.5 rounded-full bg-rose-100 text-rose-700">
              {downServicesCount} down
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              All up
            </span>
          )
        ) : null,
    },
    {
      id: "admins",
      label: "Administrators",
      icon: Users,
      badge: (
        <span className="text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
          {adminsCount}
        </span>
      ),
    },
  ];

  const handleSelectTab = (tab: AdminTab) => {
    onTabChange(tab);
    setMobileMenuOpen(false);
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200">
      {/* Brand header */}
      <div className="h-16 px-5 border-b border-slate-200 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-900 tracking-tight truncate">
              Proctora
            </div>
            <div className="text-[11px] text-slate-500 leading-none mt-0.5">
              Operations Console
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 rounded-md text-slate-500 hover:bg-slate-100 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Nav links */}
      <div className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        <div className="px-2.5 pb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Console
        </div>
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectTab(item.id)}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                active
                  ? "bg-indigo-50 text-indigo-700"
                  : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    active ? "text-indigo-600" : "text-slate-400"
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </span>
              {item.badge}
            </button>
          );
        })}
      </div>

      {/* System summary card */}
      <div className="px-3 pb-3">
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs">
          <div className="flex items-center justify-between text-slate-500">
            <span>Platform Status</span>
            {downServicesCount > 0 ? (
              <span className="inline-flex items-center gap-1 font-medium text-rose-700">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                Degraded
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                Healthy
              </span>
            )}
          </div>
          <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
            {totalServicesCount - downServicesCount} of {totalServicesCount} services operational
          </p>
        </div>
      </div>

      {/* Current Operator Footer */}
      <div className="p-3 border-t border-slate-200 bg-slate-50/60 shrink-0">
        <div className="flex items-center gap-2.5 px-1.5 py-1">
          <div className="w-8 h-8 rounded-full bg-indigo-100 text-indigo-700 border border-indigo-200 flex items-center justify-center text-xs font-semibold shrink-0">
            {getInitials(currentAdmin.email)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-slate-900 truncate" title={currentAdmin.email}>
              {currentAdmin.email}
            </p>
            <p className="text-[11px] text-slate-500">Administrator</p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            title="Sign out"
            aria-label="Sign out"
            className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  const meta = SECTION_META[activeTab];

  return (
    <div className="min-h-screen bg-canvas flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] h-full z-10 shadow-xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 bg-white/90 backdrop-blur-md border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-semibold text-slate-900 tracking-tight truncate">
                {meta.title}
              </h1>
              <p className="hidden sm:block text-xs text-slate-500 truncate">
                {meta.subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {lastSyncedAt && (
              <span className="hidden md:inline-block text-[11px] font-mono text-slate-400 tabular-nums">
                Synced {lastSyncedAt}
              </span>
            )}
            <button
              type="button"
              disabled={refreshing}
              onClick={onRefresh}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-slate-300 hover:bg-slate-50 text-xs font-medium text-slate-700 shadow-2xs transition-colors cursor-pointer disabled:opacity-60"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-slate-500 ${refreshing ? "animate-spin" : ""}`}
              />
              <span>{refreshing ? "Syncing…" : "Refresh"}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 max-w-[1400px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
