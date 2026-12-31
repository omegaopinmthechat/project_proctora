"use client";

import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Power,
  Server,
  ShieldAlert,
  X,
} from "lucide-react";
import type { ServiceRecord } from "../lib/adminApi";

interface ServiceControlPanelProps {
  services: ServiceRecord[];
  reasons: Record<string, string>;
  updatingKey: string | null;
  onReasonChange: (key: string, value: string) => void;
  onToggleService: (service: ServiceRecord, reasonOverride?: string) => Promise<void>;
}

function fmtTimestamp(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function ServiceControlPanel({
  services,
  reasons,
  updatingKey,
  onReasonChange,
  onToggleService,
}: ServiceControlPanelProps) {
  const [pendingConfirm, setPendingConfirm] = useState<ServiceRecord | null>(null);
  const [modalReason, setModalReason] = useState("");

  const downCount = services.filter((s) => s.isDown).length;
  const upCount = services.length - downCount;

  const openConfirmModal = (svc: ServiceRecord) => {
    setModalReason(reasons[svc.key] ?? svc.reason ?? "");
    setPendingConfirm(svc);
  };

  const confirmToggle = async () => {
    if (!pendingConfirm) return;
    const target = pendingConfirm;
    if (target.isDown === false) {
      onReasonChange(target.key, modalReason);
    }
    setPendingConfirm(null);
    await onToggleService(target, target.isDown ? undefined : modalReason);
  };

  return (
    <div className="space-y-6">
      {/* Top Health Overview Banner */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500">Operational Services</p>
            <p className="mt-1 text-2xl font-semibold text-slate-900 tabular-nums">
              {upCount} <span className="text-sm font-normal text-slate-400">/ {services.length}</span>
            </p>
          </div>
          <div className="w-10 h-10 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500">Maintenance / Down</p>
            <p
              className={`mt-1 text-2xl font-semibold tabular-nums ${
                downCount > 0 ? "text-rose-600" : "text-slate-900"
              }`}
            >
              {downCount}
            </p>
          </div>
          <div
            className={`w-10 h-10 rounded-lg border flex items-center justify-center ${
              downCount > 0
                ? "bg-rose-50 border-rose-200 text-rose-600"
                : "bg-slate-50 border-slate-200 text-slate-400"
            }`}
          >
            <AlertTriangle className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500">Enforcement Mode</p>
            <p className="mt-1 text-sm font-semibold text-slate-900">
              Immediate HTTP 503 Gate
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Blocks APIs &amp; renders maintenance UI
            </p>
          </div>
          <div className="w-10 h-10 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-600 flex items-center justify-center">
            <Server className="w-5 h-5" />
          </div>
        </div>
      </section>

      {/* Services List */}
      <section className="bg-white border border-slate-200 rounded-xl shadow-2xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Runtime Service Switches
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Taking a service down immediately rejects traffic with{" "}
              <code className="px-1 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px]">
                503 SERVICE_DOWN
              </code>
              .
            </p>
          </div>
          <span className="text-xs text-slate-400 tabular-nums">
            {services.length} registered {services.length === 1 ? "service" : "services"}
          </span>
        </div>

        {services.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No services returned from backend registry.
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {services.map((svc) => {
              const busy = updatingKey === svc.key;
              return (
                <div
                  key={svc.key}
                  className={`p-5 transition-colors ${
                    svc.isDown ? "bg-rose-50/40" : "bg-white hover:bg-slate-50/60"
                  }`}
                >
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                    <div className="space-y-2 flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border ${
                            svc.isDown
                              ? "bg-rose-50 text-rose-700 border-rose-200"
                              : "bg-emerald-50 text-emerald-700 border-emerald-200"
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              svc.isDown ? "bg-rose-500" : "bg-emerald-500 animate-pulse"
                            }`}
                          />
                          {svc.isDown ? "Maintenance (Down)" : "Operational"}
                        </span>

                        <h3 className="text-base font-semibold text-slate-900">
                          {svc.name}
                        </h3>

                        <code className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-[11px] font-mono text-slate-600">
                          {svc.key}
                        </code>
                      </div>

                      <p className="text-sm text-slate-600">{svc.description}</p>

                      <div className="pt-1 flex flex-col sm:flex-row sm:items-center gap-2.5">
                        <input
                          type="text"
                          value={reasons[svc.key] ?? ""}
                          onChange={(e) => onReasonChange(svc.key, e.target.value)}
                          placeholder="Optional maintenance message displayed to users when offline…"
                          className="flex-1 px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-indigo-600 focus:ring-3 focus:ring-indigo-600/10"
                        />
                        {svc.updatedByEmail && (
                          <span className="text-[11px] text-slate-400 shrink-0 tabular-nums">
                            Updated by {svc.updatedByEmail} · {fmtTimestamp(svc.updatedAt)}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 lg:pt-0.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => openConfirmModal(svc)}
                        className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium border shadow-2xs transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                          svc.isDown
                            ? "bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-700"
                            : "bg-white hover:bg-rose-50 text-rose-700 border-rose-300"
                        }`}
                      >
                        <Power className="w-3.5 h-3.5" />
                        <span>
                          {busy
                            ? "Updating…"
                            : svc.isDown
                              ? "Bring Service Online"
                              : "Take Service Offline"}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Safety Confirmation Modal */}
      {pendingConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="service-confirm-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[2px]"
        >
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                    pendingConfirm.isDown
                      ? "bg-emerald-50 text-emerald-600"
                      : "bg-rose-50 text-rose-600"
                  }`}
                >
                  <ShieldAlert className="w-4 h-4" />
                </div>
                <h3 id="service-confirm-title" className="text-sm font-semibold text-slate-900">
                  {pendingConfirm.isDown
                    ? `Restore ${pendingConfirm.name}?`
                    : `Take ${pendingConfirm.name} offline?`}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPendingConfirm(null)}
                aria-label="Cancel"
                className="p-1 rounded-md text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-sm text-slate-600">
              {pendingConfirm.isDown ? (
                <p>
                  This will immediately clear maintenance mode for{" "}
                  <strong className="text-slate-900">{pendingConfirm.name}</strong> (
                  <code className="font-mono text-xs">{pendingConfirm.key}</code>) and resume
                  normal request handling.
                </p>
              ) : (
                <>
                  <p>
                    Taking <strong className="text-slate-900">{pendingConfirm.name}</strong> offline
                    will immediately return{" "}
                    <code className="px-1 py-0.5 rounded bg-slate-100 text-xs font-mono">
                      503 SERVICE_DOWN
                    </code>{" "}
                    to active users and show the maintenance gate screen.
                  </p>
                  <div>
                    <label
                      htmlFor="modal-maintenance-reason"
                      className="block text-xs font-medium text-slate-700 mb-1.5"
                    >
                      Public Maintenance Reason (optional)
                    </label>
                    <input
                      id="modal-maintenance-reason"
                      type="text"
                      value={modalReason}
                      onChange={(e) => setModalReason(e.target.value)}
                      placeholder="e.g., Scheduled database maintenance until 22:30 UTC"
                      className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-indigo-600 focus:ring-3 focus:ring-indigo-600/10"
                    />
                  </div>
                </>
              )}
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setPendingConfirm(null)}
                className="px-3.5 py-2 rounded-lg bg-white border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void confirmToggle()}
                className={`px-4 py-2 rounded-lg text-xs font-medium text-white shadow-2xs cursor-pointer ${
                  pendingConfirm.isDown
                    ? "bg-emerald-600 hover:bg-emerald-700"
                    : "bg-rose-600 hover:bg-rose-700"
                }`}
              >
                {pendingConfirm.isDown ? "Confirm Restore" : "Confirm Take Offline"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
