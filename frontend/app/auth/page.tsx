"use client";
import { useState, useEffect, useRef, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { setAccessToken } from "../../lib/auth";
import { API_BASE, ApiError, apiRequest, getValidToken } from "../../lib/api";
import Image from "next/image";
import Link from "next/link";

// ─── API helper ──────────────────────────────────────────────────────────────

async function apiFetch(
  path: string,
  body: Record<string, string>,
): Promise<{ ok: boolean; data?: Record<string, unknown>; message?: string }> {
  try {
    const data = await apiRequest<Record<string, unknown>>(path, {
      method: "POST",
      body,
      auth: false,
    });
    return { ok: true, data };
  } catch (err) {
    if (err instanceof ApiError) {
      return { ok: false, message: err.message };
    }
    if (err instanceof Error && err.message) {
      return {
        ok: false,
        message:
          err.message === "Failed to fetch"
            ? "Cannot reach the backend server. Check NEXT_PUBLIC_API_URL and CORS_ORIGIN."
            : err.message,
      };
    }
    return { ok: false, message: "Something went wrong" };
  }
}

// ─── Password helpers ─────────────────────────────────────────────────────────

function getPasswordStrength(pass: string): { score: number; label: string } {
  if (!pass) return { score: 0, label: "" };
  let score = 0;
  if (pass.length >= 8) score++;
  if (/[A-Z]/.test(pass)) score++;
  if (/[0-9]/.test(pass)) score++;
  if (/[^A-Za-z0-9]/.test(pass)) score++;
  if (score <= 1) return { score, label: "Weak" };
  if (score === 2) return { score, label: "Fair" };
  if (score === 3) return { score, label: "Good" };
  return { score, label: "Strong" };
}

function getBarColor(index: number, score: number): string {
  if (index > score) return "bg-surface-container-high";
  if (score <= 1) return "bg-red-500";
  if (score === 2) return "bg-yellow-500";
  return "bg-[#10b981]";
}

// ─── Verify Code screen ───────────────────────────────────────────────────────

function VerifyCodeScreen({
  email,
  onSuccess,
}: {
  email: string;
  onSuccess: () => void;
}) {
  const [code, setCode] = useState(["", "", "", "", "", ""]);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

  // Countdown timer for resend cooldown
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = setTimeout(() => setResendCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [resendCooldown]);

  const handleDigit = (i: number, val: string) => {
    const digit = val.replace(/\D/g, "").slice(-1);
    const next = [...code];
    next[i] = digit;
    setCode(next);
    if (digit && i < 5) inputRefs.current[i + 1]?.focus();
  };

  const handleKeyDown = (
    i: number,
    e: React.KeyboardEvent<HTMLInputElement>,
  ) => {
    if (e.key === "Backspace" && !code[i] && i > 0) {
      inputRefs.current[i - 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData
      .getData("text")
      .replace(/\D/g, "")
      .slice(0, 6);
    if (!pasted) return;
    const next = [...code];
    pasted.split("").forEach((ch, i) => {
      next[i] = ch;
    });
    setCode(next);
    const focusIdx = Math.min(pasted.length, 5);
    inputRefs.current[focusIdx]?.focus();
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    const fullCode = code.join("");
    if (fullCode.length !== 6) {
      setError("Please enter the full 6-digit code.");
      return;
    }
    setError("");
    setIsLoading(true);
    const result = await apiFetch("/api/auth/verify-code", {
      email,
      code: fullCode,
    });
    setIsLoading(false);
    if (!result.ok) {
      setError(result.message ?? "Invalid code");
      return;
    }
    const data = result.data as { accessToken?: string };
    if (data?.accessToken) {
      setAccessToken(data.accessToken);
    }
    setSuccess("Email verified! Redirecting…");
    setTimeout(() => {
      onSuccess();
    }, 800);
  };

  const handleResend = async () => {
    if (resendCooldown > 0) return;
    setError("");
    const result = await apiFetch("/api/auth/resend-code", { email });
    if (!result.ok) {
      setError(result.message ?? "Could not resend code");
      return;
    }
    setResendCooldown(120);
    setSuccess("A new code has been sent to your email.");
  };

  return (
    <div className="min-h-screen bg-surface flex flex-col items-center justify-center px-4 pt-20">
      <div className="w-full max-w-md bg-surface-container-lowest rounded-2xl border-2 border-on-surface shadow-[6px_6px_0px_#1c1a24] p-8 space-y-6">
        {/* Icon */}
        <div className="flex justify-center">
          <div className="w-16 h-16 rounded-full bg-primary-container border-2 border-on-surface flex items-center justify-center shadow-[3px_3px_0px_#1c1a24]">
            <span className="material-symbols-outlined text-on-surface text-3xl">
              mark_email_read
            </span>
          </div>
        </div>

        <div className="text-center space-y-1">
          <h2 className="font-headline-md text-headline-md text-on-surface font-semibold">
            Check your inbox
          </h2>
          <p className="font-body-sm text-body-sm text-on-surface-variant">
            We sent a 6-digit code to{" "}
            <span className="text-secondary font-semibold">{email}</span>
          </p>
        </div>

        {/* Error / Success */}
        {(error || success) && (
          <div
            className={`rounded-xl px-4 py-3 font-label-md text-sm border-2 ${error
                ? "bg-red-50 border-red-400 text-red-700"
                : "bg-green-50 border-green-400 text-green-700"
              }`}
          >
            {error || success}
          </div>
        )}

        {/* 6-digit input */}
        <form onSubmit={handleVerify} className="space-y-5">
          <div className="flex gap-3 justify-center">
            {code.map((digit, i) => (
              <input
                key={i}
                ref={(el) => {
                  inputRefs.current[i] = el;
                }}
                type="text"
                inputMode="numeric"
                maxLength={1}
                value={digit}
                onChange={(e) => handleDigit(i, e.target.value)}
                onKeyDown={(e) => handleKeyDown(i, e)}
                onPaste={handlePaste}
                className="w-12 h-14 text-center text-headline-sm font-bold bg-surface border-2 border-on-surface rounded-xl focus:outline-none focus:border-[#5003C0] focus:ring-2 focus:ring-primary-container shadow-[2px_2px_0px_#1c1a24] transition-all"
              />
            ))}
          </div>

          <button
            type="submit"
            disabled={isLoading || code.join("").length !== 6}
            className="w-full py-3.5 px-6 rounded-full bg-[#5003C0] text-on-secondary font-label-lg font-bold border-2 border-on-surface shadow-[4px_4px_0px_#1c1a24] hover:shadow-[1px_1px_0px_#1c1a24] hover:translate-x-[2px] hover:translate-y-[2px] transition-all flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed disabled:translate-x-0 disabled:translate-y-0 disabled:shadow-[4px_4px_0px_#1c1a24]"
          >
            <span>{isLoading ? "Verifying…" : "Verify & Sign In"}</span>
            <span className="material-symbols-outlined text-body-md">
              verified
            </span>
          </button>
        </form>

        <div className="text-center">
          <p className="font-body-sm text-body-sm text-on-surface-variant">
            Didn&apos;t receive it?{" "}
            <button
              onClick={handleResend}
              disabled={resendCooldown > 0}
              className="text-secondary font-bold hover:underline disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {resendCooldown > 0
                ? `Resend in ${resendCooldown}s`
                : "Resend code"}
            </button>
          </p>
        </div>

        <div className="text-center">
          <Link
            href="/auth?tab=login"
            className="font-label-sm text-label-sm text-on-surface-variant hover:text-secondary transition-colors"
          >
            ← Back to login
          </Link>
        </div>
      </div>
    </div>
  );
}

// ─── Main Auth Page ───────────────────────────────────────────────────────────

function AuthContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  const rawNext = searchParams.get("next");
  const safeNext =
    rawNext && rawNext.startsWith("/") && !rawNext.startsWith("//")
      ? rawNext
      : "/dashboard";
  const [selectedTab, setSelectedTab] = useState<"login" | "signup" | null>(
    null,
  );

  const tab = selectedTab ?? (tabParam === "login" ? "login" : "signup");

  useEffect(() => {
    // If the user already has a valid session (in-memory token or valid refresh
    // cookie), skip the login form and go straight to the target route.
    getValidToken().then((token) => {
      if (token) router.replace(safeNext);
    });
  }, [router, safeNext]);

  // Shared UI state
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState("");
  const [formSuccess, setFormSuccess] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  // Clear banners when switching tabs
  const switchTab = (t: "login" | "signup") => {
    setFormError("");
    setFormSuccess("");
    setSelectedTab(t);
  };

  // Login state
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");

  // Signup state
  const [role, setRole] = useState<"educator" | "student">("educator");
  const [signupName, setSignupName] = useState("");
  const [signupEmail, setSignupEmail] = useState("");
  const [signupPassword, setSignupPassword] = useState("");
  const [signupConfirm, setSignupConfirm] = useState("");

  // Verify-code flow
  const [verifyEmail, setVerifyEmail] = useState<string | null>(null);

  const strength = getPasswordStrength(signupPassword);

  // ── Login handler ────────────────────────────────────────────────────────────
  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");
    setFormSuccess("");
    setIsLoading(true);

    const result = await apiFetch("/api/auth/login", {
      email: loginEmail,
      password: loginPassword,
    });

    setIsLoading(false);

    if (!result.ok) {
      setFormError(result.message ?? "Login failed. Please try again.");
      return;
    }

    const data = result.data as {
      accessToken?: string;
      user?: { username?: string };
    };
    if (data?.accessToken) {
      setAccessToken(data.accessToken);
    }
    setFormSuccess(`Welcome back! Redirecting…`);
    setTimeout(() => {
      router.replace(safeNext);
    }, 600);
  };

  // ── Signup handler ───────────────────────────────────────────────────────────
  const handleSignupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");
    setFormSuccess("");

    if (signupPassword !== signupConfirm) {
      setFormError("Passwords do not match.");
      return;
    }

    setIsLoading(true);

    const result = await apiFetch("/api/auth/signup", {
      email: signupEmail,
      password: signupPassword,
      confirmPassword: signupConfirm,
      username: signupName,
      occupation: role,
    });

    setIsLoading(false);

    if (!result.ok) {
      setFormError(result.message ?? "Signup failed. Please try again.");
      return;
    }

    // Backend returns { status: "verification_required", email }
    setVerifyEmail(signupEmail);
  };

  // Show verify-code screen after signup
  if (verifyEmail) {
    return (
      <VerifyCodeScreen
        email={verifyEmail}
        onSuccess={() => {
          router.replace(safeNext);
        }}
      />
    );
  }

  // ── JSX ──────────────────────────────────────────────────────────────────────
  return (
    <main className="w-full pt-20 bg-surface min-h-[calc(100vh-20rem)] flex flex-col">
      <div className="flex flex-col w-full">
        {/*  Primary Auth Layout Section  */}
        <section className="w-full py-10 lg:py-16 px-4 sm:px-6 lg:px-12 relative overflow-hidden">
          {/*  Ambient Subtle Watermark Geometry  */}
          <div className="absolute -right-24 -top-24 w-96 h-96 bg-primary-container/20 rounded-full blur-3xl pointer-events-none"></div>
          <div className="absolute -left-20 bottom-10 w-80 h-80 bg-secondary-container/10 rounded-full blur-3xl pointer-events-none"></div>
          <div className="max-w-295 mx-auto">
            {/*  Center Editorial Header  */}
            <div className="text-center max-w-2xl mx-auto mb-10 space-y-3">
              
              <h1 className="font-headline-2xl text-headline-2xl text-on-surface font-normal">
                Fair exams.{" "}
                <span className="italic font-normal text-secondary underline decoration-primary-container decoration-4 underline-offset-4">
                  Brighter futures.
                </span>
              </h1>
              <p className="font-body-lg text-body-lg text-on-surface-variant">
                Empowering educators and students with high-dignity proctoring.
                Zero invasive spyware, zero dystopia.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 rounded-2xl overflow-hidden border-2 border-on-surface shadow-[6px_6px_0px_#1c1a24]">
              {/*  Left Panel (5 Cols) — Brand/Assurance  */}
              <div className="lg:col-span-5 p-8 lg:p-10 bg-primary-container relative overflow-hidden flex flex-col gap-6">
                {/*  Decorative Background Ellipse  */}
                <div className="absolute -bottom-12 -right-12 w-48 h-48 bg-secondary/10 rounded-full blur-2xl pointer-events-none"></div>
                <div className="relative z-10 space-y-5">
                  {/*  Top Stamp Tag  */}
                  <div className="flex items-center justify-between">
                    <span className="font-label-sm text-label-sm uppercase tracking-widest font-extrabold px-2.5 py-1 bg-surface-container-lowest rounded-md border border-on-surface shadow-[2px_2px_0px_#1c1a24]">
                      Charter Approved
                    </span>
                    <span className="font-headline-sm text-headline-sm text-on-surface font-semibold">
                      Proctora
                    </span>
                  </div>
                  {/*  Mascot Illustration Card  */}
                  <div className="bg-surface-container-lowest rounded-2xl p-6 border-2 border-on-surface shadow-[4px_4px_0px_#1c1a24] text-center transform -rotate-1 hover:rotate-0 transition-transform duration-200">
                    <Image
                      className="w-52 h-44 mx-auto object-contain drop-shadow-sm mb-3"
                      alt="Proctora mascot"
                      width={208}
                      height={176}
                      src="https://lh3.googleusercontent.com/aida-public/AB6AXuAGV8UIBDZEdna_jbeUQVYhmFl2KF0j2ygn-YtXfPwwAV8p4ii2gFRu90V1YHLgLlwtJdYbiGlDgrAJwzFkSQBlLAXXfONMEFJg5fTlAi9T1Kx8wjaGm3dZVgCuJ8-nxHSoV9BOS0Efw2Rsg3tIKpIK7LmO3OLmkR00I5kLV0zDlv6hFEW7jV_5aR_YCOCasMY6aoXK0fu-7w-7qOJLNjm_Yx4ajX9gcXZra9lJJlPI52FaYLklnr_ovw"
                    />
                    <div className="inline-block px-3 py-1 rounded-full bg-secondary-fixed text-on-secondary-fixed font-label-sm text-label-sm font-bold border border-secondary">
                      &ldquo;Exam security without the surveillance
                      nightmare.&rdquo;
                    </div>
                  </div>
                  {/*  Value Highlights  */}
                  <div className="space-y-3.5 pt-2">
                    <div className="flex items-start gap-3 bg-surface-container-lowest/80 p-3 rounded-xl border border-on-surface/20">
                      <span className="material-symbols-outlined text-tertiary text-headline-sm flex-shrink-0">
                        shield_lock
                      </span>
                      <div>
                        <h4 className="font-label-md text-label-md text-on-surface">
                          99.98% AI Cheating Guard
                        </h4>
                        <p className="font-body-sm text-body-sm text-on-surface-variant">
                          Continuous behavioral verification without capturing
                          student biometric databases.
                        </p>
                      </div>
                    </div>
                    <div className="flex items-start gap-3 bg-surface-container-lowest/80 p-3 rounded-xl border border-on-surface/20">
                      <span className="material-symbols-outlined text-secondary text-headline-sm flex-shrink-0">
                        face
                      </span>
                      <div>
                        <h4 className="font-label-md text-label-md text-on-surface">
                          Zero Room Inspection Anxiety
                        </h4>
                        <p className="font-body-sm text-body-sm text-on-surface-variant">
                          Calibrated for natural focus, head movements, and
                          scratch-paper thinking.
                        </p>
                      </div>
                    </div>
                    <div className="flex items-start gap-3 bg-surface-container-lowest/80 p-3 rounded-xl border border-on-surface/20">
                      <span className="material-symbols-outlined text-primary text-headline-sm flex-shrink-0">
                        gavel
                      </span>
                      <div>
                        <h4 className="font-label-md text-label-md text-on-surface">
                          Built on Academic Ethics
                        </h4>
                        <p className="font-body-sm text-body-sm text-on-surface-variant">
                          GDPR aligned. No reselling of behavioral data. Full
                          audit trail for records and academic honour.
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
                {/*  Bottom Micro Testimonial  */}
                <div className="relative z-10 pt-6 mt-6 border-t border-on-surface/15 flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-secondary text-on-secondary flex items-center justify-center font-bold text-label-lg border border-on-surface shadow-[1px_1px_0px_#1c1a24]">
                    Ω
                  </div>

                </div>
              </div>

              {/*  Right Panel: Dual Auth Flow Form (7 Cols)  */}
              <div className="lg:col-span-7 p-6 sm:p-10 lg:p-12 bg-surface-container-lowest flex flex-col justify-between">
                <div>
                  {/*  Segmented Tab Switcher (Neobrutalist Pills)  */}
                  <div className="bg-surface-container p-1.5 rounded-full border-2 border-on-surface flex items-center gap-2 max-w-md mx-auto mb-8 shadow-[2px_2px_0px_#1c1a24]">
                    <button
                      className={`flex-1 py-2.5 px-4 rounded-full font-label-md text-label-md transition-all text-center ${tab === "login" ? "bg-[#5003C0] text-on-secondary shadow-[2px_2px_0px_#1c1a24]" : "text-on-surface-variant hover:text-on-surface"}`}
                      id="tab-btn-login"
                      onClick={() => switchTab("login")}
                      type="button"
                    >
                      Log In
                    </button>
                    <button
                      className={`flex-1 py-2.5 px-4 rounded-full font-label-md text-label-md transition-all text-center ${tab === "signup" ? "bg-[#5003C0] text-on-secondary shadow-[2px_2px_0px_#1c1a24]" : "text-on-surface-variant hover:text-on-surface"}`}
                      id="tab-btn-signup"
                      onClick={() => switchTab("signup")}
                      type="button"
                    >
                      Create Account
                    </button>
                  </div>

                  {/* Error / Success banner — shared across tabs */}
                  {(formError || formSuccess) && (
                    <div
                      className={`rounded-xl px-4 py-3 text-sm font-label-md border-2 mb-6 ${formError
                          ? "bg-red-50 border-red-400 text-red-700"
                          : "bg-green-50 border-green-400 text-green-700"
                        }`}
                    >
                      {formError || formSuccess}
                    </div>
                  )}

                  {/*  ===================== LOGIN FORM =====================  */}
                  <div
                    className={`space-y-6 ${tab === "login" ? "" : "hidden"}`}
                    id="panel-login"
                  >
                    <div className="text-center sm:text-left space-y-1 mb-2">
                      <h2 className="font-headline-md text-headline-md text-on-surface font-semibold">
                        Welcome back, Scholar
                      </h2>
                      <p className="font-body-sm text-body-sm text-on-surface-variant">
                        Sign in with your academic credentials or single sign-on
                        portal.
                      </p>
                    </div>
                    {/*  Google OAuth Button  */}
                    <Link
                      className="w-full flex items-center justify-center gap-3 py-3 px-4 rounded-xl bg-surface-container-lowest border-2 border-on-surface text-on-surface font-label-md text-label-md shadow-[3px_3px_0px_#1c1a24] hover:shadow-[1px_1px_0px_#1c1a24] hover:translate-x-[1px] hover:translate-y-[1px] transition-all"
                      href={`${API_BASE}/api/auth/google`}
                      prefetch={false}
                    >
                      <svg
                        className="w-5 h-5 flex-shrink-0"
                        viewBox="0 0 24 24"
                      >
                        <path
                          d="M12 5c1.6 0 3 .6 4.1 1.7l3.1-3.1C17.3 1.8 14.8 1 12 1 7.4 1 3.5 3.6 1.6 7.4l3.7 2.9C6.2 7.4 8.9 5 12 5z"
                          fill="#EA4335"
                        ></path>
                        <path
                          d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.7l3.7 2.9c2.2-2 3.7-5 3.7-8.8z"
                          fill="#4285F4"
                        ></path>
                        <path
                          d="M5.3 14.7c-.2-.7-.4-1.5-.4-2.4 0-.8.2-1.6.4-2.4L1.6 7c-.8 1.6-1.3 3.4-1.3 5.3 0 2 .5 3.8 1.3 5.4l3.7-3z"
                          fill="#FBBC05"
                        ></path>
                        <path
                          d="M12 23c3.2 0 6-1.1 8-3l-3.7-2.9c-1.1.7-2.5 1.2-4.3 1.2-3.1 0-5.8-2.1-6.7-5.1L1.6 16.1C3.5 19.9 7.4 23 12 23z"
                          fill="#34A853"
                        ></path>
                      </svg>
                      <span>Continue with Google</span>
                    </Link>
                    {/*  Divider  */}
                    <div className="relative flex items-center justify-center my-4">
                      <div className="w-full border-t-2 border-dashed border-outline-variant/60"></div>
                      <span className="absolute bg-surface-container-lowest px-4 font-label-sm text-label-sm uppercase tracking-wider text-on-surface-variant">
                        or login with email
                      </span>
                    </div>
                    {/*  Login Form  */}
                    <form className="space-y-4" onSubmit={handleLoginSubmit}>
                      <div>
                        <label
                          className="block font-label-md text-label-md text-on-surface mb-1.5"
                          htmlFor="login-email"
                        >
                          Institutional or Personal Email
                        </label>
                        <div className="relative">
                          <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant text-body-lg">
                            alternate_email
                          </span>
                          <input
                            className="w-full pl-11 pr-4 py-3 bg-surface border-2 border-on-surface rounded-xl font-body-md text-body-md text-on-surface placeholder:text-outline focus:outline-none focus:border-[#5003C0] focus:ring-2 focus:ring-primary-container shadow-[2px_2px_0px_#1c1a24] transition-all"
                            id="login-email"
                            placeholder="alex.vance@stanford.edu"
                            required
                            type="email"
                            value={loginEmail}
                            onChange={(e) => setLoginEmail(e.target.value)}
                          />
                        </div>
                      </div>
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <label
                            className="block font-label-md text-label-md text-on-surface"
                            htmlFor="login-password"
                          >
                            Password
                          </label>
                          <Link className="font-label-sm text-label-sm text-secondary hover:underline" href="/">
                            Forgot password?
                          </Link>
                        </div>
                        <div className="relative">
                          <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant text-body-lg">
                            key
                          </span>
                          <input
                            className="w-full pl-11 pr-11 py-3 bg-surface border-2 border-on-surface rounded-xl font-body-md text-body-md text-on-surface placeholder:text-outline focus:outline-none focus:border-[#5003C0] focus:ring-2 focus:ring-primary-container shadow-[2px_2px_0px_#1c1a24] transition-all"
                            id="login-password"
                            placeholder="••••••••••••"
                            required
                            type={showPassword ? "text" : "password"}
                            value={loginPassword}
                            onChange={(e) => setLoginPassword(e.target.value)}
                          />
                          <button
                            aria-label="Toggle password visibility"
                            className="absolute right-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-on-surface flex items-center justify-center p-1"
                            onClick={() => setShowPassword(!showPassword)}
                            type="button"
                          >
                            <span className="material-symbols-outlined text-body-md">
                              {showPassword ? "visibility_off" : "visibility"}
                            </span>
                          </button>
                        </div>
                      </div>
                      {/*  Login Submit CTA  */}
                      <button
                        className="w-full mt-2 py-3.5 px-6 rounded-full bg-[#5003C0] text-on-secondary font-label-lg text-label-lg font-bold border-2 border-on-surface shadow-[4px_4px_0px_#1c1a24] hover:shadow-[1px_1px_0px_#1c1a24] hover:translate-x-[2px] hover:translate-y-[2px] transition-all flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed disabled:translate-x-0 disabled:translate-y-0 disabled:shadow-[4px_4px_0px_#1c1a24]"
                        type="submit"
                        disabled={isLoading}
                      >
                        <span>
                          {isLoading
                            ? "Signing in…"
                            : "Log In to Proctora Session"}
                        </span>
                        <span className="material-symbols-outlined text-body-md">
                          arrow_forward
                        </span>
                      </button>
                    </form>
                    {/*  Switch Helper  */}
                    <div className="text-center pt-2">
                      <p className="font-body-sm text-body-sm text-on-surface-variant">
                        First time here?{" "}
                        <button
                          className="text-secondary font-bold hover:underline"
                          onClick={() => switchTab("signup")}
                          type="button"
                        >
                          Sign up free
                        </button>
                      </p>
                    </div>
                  </div>

                  {/*  ===================== SIGNUP FORM =====================  */}
                  <div
                    className={`space-y-6 ${tab === "signup" ? "" : "hidden"}`}
                    id="panel-signup"
                  >
                    <div className="text-center sm:text-left space-y-1 mb-2">
                      <h2 className="font-headline-md text-headline-md text-on-surface font-semibold">
                        Join the Honor Community
                      </h2>
                      <p className="font-body-sm text-body-sm text-on-surface-variant">
                        Create your free academic profile to monitor or take
                        integrity-tested assessments.
                      </p>
                    </div>
                    {/*  Google OAuth Button  */}
                    <Link
                      className="w-full flex items-center justify-center gap-3 py-3 px-4 rounded-xl bg-surface-container-lowest border-2 border-on-surface text-on-surface font-label-md text-label-md shadow-[3px_3px_0px_#1c1a24] hover:shadow-[1px_1px_0px_#1c1a24] hover:translate-x-[1px] hover:translate-y-[1px] transition-all"
                      href={`${API_BASE}/api/auth/google`}
                      prefetch={false}
                    >
                      <svg
                        className="w-5 h-5 flex-shrink-0"
                        viewBox="0 0 24 24"
                      >
                        <path
                          d="M12 5c1.6 0 3 .6 4.1 1.7l3.1-3.1C17.3 1.8 14.8 1 12 1 7.4 1 3.5 3.6 1.6 7.4l3.7 2.9C6.2 7.4 8.9 5 12 5z"
                          fill="#EA4335"
                        ></path>
                        <path
                          d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.7l3.7 2.9c2.2-2 3.7-5 3.7-8.8z"
                          fill="#4285F4"
                        ></path>
                        <path
                          d="M5.3 14.7c-.2-.7-.4-1.5-.4-2.4 0-.8.2-1.6.4-2.4L1.6 7c-.8 1.6-1.3 3.4-1.3 5.3 0 2 .5 3.8 1.3 5.4l3.7-3z"
                          fill="#FBBC05"
                        ></path>
                        <path
                          d="M12 23c3.2 0 6-1.1 8-3l-3.7-2.9c-1.1.7-2.5 1.2-4.3 1.2-3.1 0-5.8-2.1-6.7-5.1L1.6 16.1C3.5 19.9 7.4 23 12 23z"
                          fill="#34A853"
                        ></path>
                      </svg>
                      <span>Quick Sign Up with Google</span>
                    </Link>
                    {/*  Divider  */}
                    <div className="relative flex items-center justify-center my-3">
                      <div className="w-full border-t-2 border-dashed border-outline-variant/60"></div>
                      <span className="absolute bg-surface-container-lowest px-4 font-label-sm text-label-sm uppercase tracking-wider text-on-surface-variant">
                        or register with email
                      </span>
                    </div>
                    {/*  Role Selector Chips  */}
                    <div className="space-y-2">
                      <label className="block font-label-md text-label-md text-on-surface">
                        Select your academic role
                      </label>
                      <div
                        className="grid grid-cols-2 gap-3"
                        id="role-selector"
                      >
                        <button
                          className={`role-btn py-2.5 px-3 rounded-xl border-2 flex items-center justify-center gap-2 transition-all font-label-md text-label-md ${role === "educator" ? "border-on-surface bg-primary-container text-on-surface shadow-[2px_2px_0px_#1c1a24]" : "border-outline-variant bg-surface text-on-surface-variant hover:border-on-surface"}`}
                          onClick={() => setRole("educator")}
                          type="button"
                        >
                          <span className="material-symbols-outlined text-body-md">
                            school
                          </span>
                          <span>Educator / Faculty</span>
                        </button>
                        <button
                          className={`role-btn py-2.5 px-3 rounded-xl border-2 flex items-center justify-center gap-2 transition-all font-label-md text-label-md ${role === "student" ? "border-on-surface bg-primary-container text-on-surface shadow-[2px_2px_0px_#1c1a24]" : "border-outline-variant bg-surface text-on-surface-variant hover:border-on-surface"}`}
                          onClick={() => setRole("student")}
                          type="button"
                        >
                          <span className="material-symbols-outlined text-body-md">
                            local_library
                          </span>
                          <span>Candidate / Student</span>
                        </button>
                      </div>
                    </div>
                    {/*  Signup Form  */}
                    <form className="space-y-4" onSubmit={handleSignupSubmit}>
                      {/* Name */}
                      <div>
                        <label
                          className="block font-label-sm text-label-sm text-on-surface mb-1"
                          htmlFor="signup-name"
                        >
                          Name
                        </label>
                        <input
                          className="w-full px-3.5 py-2.5 bg-surface border-2 border-on-surface rounded-xl font-body-sm text-body-sm text-on-surface placeholder:text-outline focus:outline-none focus:border-[#5003C0] focus:ring-2 focus:ring-primary-container shadow-[2px_2px_0px_#1c1a24]"
                          id="signup-name"
                          placeholder="Eleanor Rigby"
                          required
                          type="text"
                          value={signupName}
                          onChange={(e) => setSignupName(e.target.value)}
                        />
                      </div>
                      {/* Email */}
                      <div>
                        <label
                          className="block font-label-sm text-label-sm text-on-surface mb-1"
                          htmlFor="signup-email"
                        >
                          Academic Email
                        </label>
                        <div className="relative">
                          <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant text-body-md">
                            mail
                          </span>
                          <input
                            className="w-full pl-10 pr-4 py-2.5 bg-surface border-2 border-on-surface rounded-xl font-body-sm text-body-sm text-on-surface placeholder:text-outline focus:outline-none focus:border-[#5003C0] focus:ring-2 focus:ring-primary-container shadow-[2px_2px_0px_#1c1a24]"
                            id="signup-email"
                            placeholder="e.rigby@institution.edu"
                            required
                            type="email"
                            value={signupEmail}
                            onChange={(e) => setSignupEmail(e.target.value)}
                          />
                        </div>
                      </div>
                      {/* Password */}
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label
                            className="block font-label-sm text-label-sm text-on-surface"
                            htmlFor="signup-password"
                          >
                            Password
                          </label>
                          <span className="font-body-sm text-label-sm text-on-surface-variant">
                            Min. 8 characters
                          </span>
                        </div>
                        <div className="relative">
                          <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant text-body-md">
                            lock
                          </span>
                          <input
                            className="w-full pl-10 pr-10 py-2.5 bg-surface border-2 border-on-surface rounded-xl font-body-sm text-body-sm text-on-surface placeholder:text-outline focus:outline-none focus:border-[#5003C0] focus:ring-2 focus:ring-primary-container shadow-[2px_2px_0px_#1c1a24]"
                            id="signup-password"
                            placeholder="Create a strong passphrase"
                            required
                            type={showPassword ? "text" : "password"}
                            value={signupPassword}
                            onChange={(e) => setSignupPassword(e.target.value)}
                          />
                          <button
                            aria-label="Toggle password visibility"
                            className="absolute right-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-on-surface flex items-center justify-center p-1"
                            onClick={() => setShowPassword(!showPassword)}
                            type="button"
                          >
                            <span className="material-symbols-outlined text-body-md">
                              {showPassword ? "visibility_off" : "visibility"}
                            </span>
                          </button>
                        </div>
                        {/*  Strength Meter  */}
                        {signupPassword.length > 0 && (
                          <div className="mt-2 flex items-center gap-1.5">
                            {[1, 2, 3, 4].map((i) => (
                              <div
                                key={i}
                                className={`h-1.5 flex-1 rounded-full transition-all ${getBarColor(i, strength.score)}`}
                              ></div>
                            ))}
                            <span className="font-label-sm text-label-sm text-on-surface font-semibold ml-1 w-12 text-right">
                              {strength.label}
                            </span>
                          </div>
                        )}
                      </div>
                      {/* Confirm Password */}
                      <div>
                        <label
                          className="block font-label-sm text-label-sm text-on-surface mb-1"
                          htmlFor="signup-confirm"
                        >
                          Confirm Password
                        </label>
                        <div className="relative">
                          <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant text-body-md">
                            lock_clock
                          </span>
                          <input
                            className="w-full pl-10 pr-4 py-2.5 bg-surface border-2 border-on-surface rounded-xl font-body-sm text-body-sm text-on-surface placeholder:text-outline focus:outline-none focus:border-[#5003C0] focus:ring-2 focus:ring-primary-container shadow-[2px_2px_0px_#1c1a24]"
                            id="signup-confirm"
                            placeholder="Repeat your passphrase"
                            required
                            type={showPassword ? "text" : "password"}
                            value={signupConfirm}
                            onChange={(e) => setSignupConfirm(e.target.value)}
                          />
                        </div>
                      </div>
                      {/*  Terms & Honor Code Acceptance  */}
                      <div className="pt-1">
                        <label className="flex items-start gap-2.5 cursor-pointer select-none">
                          <input
                            className="mt-1 w-4 h-4 rounded border-2 border-on-surface accent-[#5003C0] cursor-pointer flex-shrink-0"
                            required
                            type="checkbox"
                          />
                          <span className="font-body-sm text-body-sm text-on-surface-variant">
                            I accept the{" "}
                            <Link
                              className="text-secondary underline font-semibold"
                              href="/"
                            >
                              Proctora Academic Dignity Charter
                            </Link>
                            ,{" "}
                            <Link className="text-secondary underline" href="/">
                              Honor Code
                            </Link>
                            , and Student Rights Policy.
                          </span>
                        </label>
                      </div>
                      {/*  Signup CTA Button  */}
                      <button
                        className="w-full mt-2 py-3.5 px-6 rounded-full bg-[#5003C0] text-on-secondary font-label-lg text-label-lg font-bold border-2 border-on-surface shadow-[4px_4px_0px_#1c1a24] hover:shadow-[1px_1px_0px_#1c1a24] hover:translate-x-[2px] hover:translate-y-[2px] transition-all flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed disabled:translate-x-0 disabled:translate-y-0 disabled:shadow-[4px_4px_0px_#1c1a24]"
                        type="submit"
                        disabled={isLoading}
                      >
                        <span>
                          {isLoading
                            ? "Creating account…"
                            : "Create Free Academic Account"}
                        </span>
                        <span className="material-symbols-outlined text-body-md">
                          stars
                        </span>
                      </button>
                    </form>
                    {/*  Switch Helper  */}
                    <div className="text-center pt-2">
                      
                    </div>
                  </div>
                </div>
                {/*  Bottom Trust Seals & Security Micro-Footer  */}
                <div className="mt-8 pt-6 border-t border-outline-variant/40 flex flex-wrap items-center justify-between gap-3 text-on-surface-variant font-body-sm text-body-sm">

                  <div className="text-right italic font-body-sm text-body-sm">
                    Zero biometric hoarding.
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}

export default function AuthPage() {
  return (
    <Suspense fallback={<div className="min-h-screen pt-20 bg-surface" />}>
      <AuthContent />
    </Suspense>
  );
}
