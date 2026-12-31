"use client";

import { Clock, Mail, ShieldCheck, UserPlus } from "lucide-react";
import type { AdminRecord } from "../lib/adminApi";

interface AdminTeamPanelProps {
  admins: AdminRecord[];
  currentAdminEmail: string;
  newAdminEmail: string;
  addingAdmin: boolean;
  onNewAdminEmailChange: (value: string) => void;
  onAddAdmin: (e: React.FormEvent) => void;
}

function fmtDate(iso: string | null): string {
  if (!iso) return "Never";
  return new Date(iso).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getInitials(email: string): string {
  const local = email.split("@")[0] ?? "AD";
  const parts = local.split(/[._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return local.slice(0, 2).toUpperCase();
}

export default function AdminTeamPanel({
  admins,
  currentAdminEmail,
  newAdminEmail,
  addingAdmin,
  onNewAdminEmailChange,
  onAddAdmin,
}: AdminTeamPanelProps) {
  const activeCount = admins.filter((a) => !a.mustResetPassword).length;
  const pendingCount = admins.length - activeCount;

  return (
    <div className="space-y-6">
      {/* Provision Operator Card */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="max-w-xl">
            <h2 className="text-sm font-semibold text-slate-900">
              Grant Administrator Access
            </h2>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              Only existing signed-in administrators can invite new operators. Added emails remain in{" "}
              <span className="font-medium text-slate-700">OTP Onboarding Pending</span> until they
              complete their first email-OTP password setup.
            </p>
          </div>

          <form
            onSubmit={onAddAdmin}
            className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 lg:min-w-[420px]"
          >
            <div className="relative flex-1">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="email"
                required
                value={newAdminEmail}
                onChange={(e) => onNewAdminEmailChange(e.target.value)}
                placeholder="teammate@company.com"
                className="w-full pl-9 pr-3.5 py-2 rounded-lg bg-white border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-600 focus:ring-3 focus:ring-indigo-600/10"
              />
            </div>
            <button
              type="submit"
              disabled={addingAdmin}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium shadow-2xs transition-colors cursor-pointer disabled:opacity-60 shrink-0"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>{addingAdmin ? "Provisioning…" : "Add Administrator"}</span>
            </button>
          </form>
        </div>
      </section>

      {/* Directory Table */}
      <section className="bg-white border border-slate-200 rounded-xl shadow-2xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Authorized Administrators
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {activeCount} active · {pendingCount} awaiting initial OTP verification
            </p>
          </div>
          <span className="text-xs font-mono text-slate-400 tabular-nums">
            Total: {admins.length}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-5">Administrator</th>
                <th className="py-3 px-4">Credential Status</th>
                <th className="py-3 px-4">Last Sign-In</th>
                <th className="py-3 px-5 text-right">Provisioned</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {admins.map((admin) => {
                const isSelf = admin.email === currentAdminEmail;
                return (
                  <tr key={admin.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 px-5">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center text-xs font-semibold shrink-0">
                          {getInitials(admin.email)}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-slate-900 truncate">
                              {admin.email}
                            </span>
                            {isSelf && (
                              <span className="px-1.5 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-[10px] font-semibold text-indigo-700">
                                You
                              </span>
                            )}
                          </div>
                          <span className="font-mono text-[11px] text-slate-400">
                            {admin.id.slice(0, 8)}
                          </span>
                        </div>
                      </div>
                    </td>

                    <td className="py-3.5 px-4">
                      {admin.mustResetPassword ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-xs font-medium">
                          <Clock className="w-3 h-3" />
                          OTP Setup Pending
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium">
                          <ShieldCheck className="w-3 h-3" />
                          Active
                        </span>
                      )}
                    </td>

                    <td className="py-3.5 px-4 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {fmtDate(admin.lastLoggedInAt)}
                    </td>

                    <td className="py-3.5 px-5 text-right text-xs text-slate-500 tabular-nums whitespace-nowrap">
                      {fmtDate(admin.createdAt)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
