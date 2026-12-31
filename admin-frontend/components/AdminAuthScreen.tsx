"use client";

import { useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
} from "lucide-react";

interface AdminAuthScreenProps {
  authView: "login" | "reset";
  email: string;
  password: string;
  otpCode: string;
  newPassword: string;
  confirmPassword: string;
  authBusy: boolean;
  authNotice: string;
  authError: string;
  onEmailChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  onOtpCodeChange: (value: string) => void;
  onNewPasswordChange: (value: string) => void;
  onConfirmPasswordChange: (value: string) => void;
  onLoginSubmit: (e: React.FormEvent) => void;
  onResetSubmit: (e: React.FormEvent) => void;
  onSendResetOtp: () => void;
  onSwitchView: (view: "login" | "reset") => void;
}

export default function AdminAuthScreen({
  authView,
  email,
  password,
  otpCode,
  newPassword,
  confirmPassword,
  authBusy,
  authNotice,
  authError,
  onEmailChange,
  onPasswordChange,
  onOtpCodeChange,
  onNewPasswordChange,
  onConfirmPasswordChange,
  onLoginSubmit,
  onResetSubmit,
  onSendResetOtp,
  onSwitchView,
}: AdminAuthScreenProps) {
  const [showPassword, setShowPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);

  const passwordsMatch =
    newPassword.length > 0 && confirmPassword.length > 0 && newPassword === confirmPassword;
  const passwordLongEnough = newPassword.length >= 8;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between relative overflow-hidden">
      {/* Subtle engineering dot grid background */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-45"
        style={{
          backgroundImage:
            "radial-gradient(circle at 1px 1px, rgba(148, 163, 184, 0.35) 1px, transparent 0)",
          backgroundSize: "24px 24px",
        }}
      />

      {/* Top minimal bar */}
      <header className="relative z-10 h-16 border-b border-slate-200 bg-white/85 backdrop-blur-sm px-6 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center shadow-xs">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold tracking-tight text-slate-900">
              Proctora
            </span>
            <span className="text-slate-300">/</span>
            <span className="text-xs font-medium text-slate-500">Admin Console</span>
          </div>
        </div>

        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-100 border border-slate-200 text-[11px] font-medium text-slate-600">
          <Lock className="w-3 h-3 text-indigo-600" />
          <span>Admin Email + OTP Security</span>
        </span>
      </header>

      {/* Center Auth Card */}
      <main className="relative z-10 flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-[420px]">
          <div className="bg-white border border-slate-200 rounded-xl shadow-[0_8px_30px_rgba(15,23,42,0.06)] p-7 sm:p-8">
            <div className="mb-6">
              <div className="inline-flex items-center justify-center w-10 h-10 rounded-lg bg-indigo-50 border border-indigo-100 text-indigo-600 mb-4">
                {authView === "login" ? (
                  <ShieldCheck className="w-5 h-5" />
                ) : (
                  <KeyRound className="w-5 h-5" />
                )}
              </div>
              <h1 className="text-xl font-semibold tracking-tight text-slate-900">
                {authView === "login"
                  ? "Sign in to Admin Console"
                  : "Set password via Email OTP"}
              </h1>
              <p className="mt-1.5 text-sm text-slate-500 leading-relaxed">
                {authView === "login"
                  ? "Restricted to authorized Proctora operators. First-time administrators can leave the password field blank to request an onboarding OTP."
                  : `Enter the 6-digit verification code sent to ${email || "your email"} and choose a new password.`}
              </p>
            </div>

            {authNotice && (
              <div
                role="status"
                className="mb-5 flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900 leading-relaxed"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>{authNotice}</span>
              </div>
            )}

            {authError && (
              <div
                role="alert"
                className="mb-5 flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-900 leading-relaxed"
              >
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{authError}</span>
              </div>
            )}

            {authView === "login" ? (
              <form onSubmit={onLoginSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="admin-email"
                    className="block text-xs font-medium text-slate-700 mb-1.5"
                  >
                    Administrator Email
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="admin-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => onEmailChange(e.target.value)}
                      placeholder="operator@proctora.app"
                      className="w-full pl-9 pr-3.5 py-2.5 rounded-lg bg-white border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-600 focus:ring-3 focus:ring-indigo-600/10 transition-colors"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="admin-password"
                      className="block text-xs font-medium text-slate-700"
                    >
                      Password
                    </label>
                    <span className="text-[11px] text-slate-400">
                      Leave blank on 1st sign-in
                    </span>
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="admin-password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => onPasswordChange(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full pl-9 pr-10 py-2.5 rounded-lg bg-white border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-600 focus:ring-3 focus:ring-indigo-600/10 transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full py-2.5 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium shadow-xs transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {authBusy ? "Verifying credentials…" : "Continue"}
                </button>

                <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                  <span className="text-slate-400">Need to reset credentials?</span>
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={onSendResetOtp}
                    className="font-medium text-indigo-600 hover:text-indigo-700 cursor-pointer disabled:opacity-50"
                  >
                    Send OTP code
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={onResetSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="otp-code"
                    className="block text-xs font-medium text-slate-700 mb-1.5"
                  >
                    6-Digit Verification Code
                  </label>
                  <input
                    id="otp-code"
                    type="text"
                    required
                    inputMode="numeric"
                    maxLength={6}
                    value={otpCode}
                    onChange={(e) => onOtpCodeChange(e.target.value.replace(/\D/g, ""))}
                    placeholder="000000"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-slate-300 font-mono text-base tracking-[0.3em] text-center text-slate-900 placeholder:text-slate-300 focus:outline-none focus:border-indigo-600 focus:ring-3 focus:ring-indigo-600/10"
                  />
                </div>

                <div>
                  <label
                    htmlFor="new-password"
                    className="block text-xs font-medium text-slate-700 mb-1.5"
                  >
                    New Password
                  </label>
                  <div className="relative">
                    <input
                      id="new-password"
                      type={showNewPassword ? "text" : "password"}
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => onNewPasswordChange(e.target.value)}
                      placeholder="Minimum 8 characters"
                      className="w-full pl-3.5 pr-10 py-2.5 rounded-lg bg-white border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-600 focus:ring-3 focus:ring-indigo-600/10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword((v) => !v)}
                      aria-label={showNewPassword ? "Hide password" : "Show password"}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      {showNewPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="confirm-password"
                    className="block text-xs font-medium text-slate-700 mb-1.5"
                  >
                    Confirm New Password
                  </label>
                  <input
                    id="confirm-password"
                    type={showNewPassword ? "text" : "password"}
                    required
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => onConfirmPasswordChange(e.target.value)}
                    placeholder="Re-enter new password"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-600 focus:ring-3 focus:ring-indigo-600/10"
                  />
                  {newPassword.length > 0 && (
                    <div className="mt-1.5 flex items-center gap-3 text-[11px]">
                      <span className={passwordLongEnough ? "text-emerald-600" : "text-slate-400"}>
                        {passwordLongEnough ? "✓" : "•"} 8+ characters
                      </span>
                      {confirmPassword.length > 0 && (
                        <span className={passwordsMatch ? "text-emerald-600" : "text-rose-600"}>
                          {passwordsMatch ? "✓ Passwords match" : "Passwords do not match"}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full py-2.5 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium shadow-xs transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {authBusy ? "Updating password…" : "Save Password & Continue"}
                </button>

                <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                  <button
                    type="button"
                    onClick={() => onSwitchView("login")}
                    className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back to sign in</span>
                  </button>
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={onSendResetOtp}
                    className="font-medium text-indigo-600 hover:text-indigo-700 cursor-pointer disabled:opacity-50"
                  >
                    Resend code
                  </button>
                </div>
              </form>
            )}
          </div>

          <p className="mt-4 text-center text-[11px] text-slate-400">
            Session isolated from member workspaces · Bearer token stored per browser tab
          </p>
        </div>
      </main>

      <footer className="relative z-10 py-4 px-6 text-center text-xs text-slate-400">
        Proctora Internal Operations
      </footer>
    </div>
  );
}
