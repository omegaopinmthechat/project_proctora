"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { API_BASE, apiRequest, getValidToken } from "../../lib/api";
import { setAccessToken } from "../../lib/auth";
import { authApi } from "../../lib/quizApi";
import { SessionSkeleton } from "../../components/ui/StateViews";
import {
  formatAuthApiError,
  formatCooldownMmSs,
  mapGoogleErrorCode,
  RESET_RESEND_COOLDOWN_SECONDS,
  safeNextRedirect,
  validatePasswordD10,
} from "../../lib/authFormUtils";

type AuthTab = "login" | "signup";
type AuthView = AuthTab | "forgot";
type AcademicRole = "educator" | "student";

const AUTH_TABS: ReadonlyArray<{ id: AuthTab; label: string }> = [
  { id: "login", label: "Log In" },
  { id: "signup", label: "Create Account" },
];

const SIGNUP_ROLES: ReadonlyArray<{
  id: AcademicRole;
  icon: string;
  label: string;
}> = [
  { id: "educator", icon: "school", label: "Educator / Faculty" },
  { id: "student", icon: "local_library", label: "Candidate / Student" },
];

const MASCOT_IMAGE_SRC = "/doodle.png";

async function apiFetch(
  path: string,
  body: Record<string, string>,
): Promise<{
  ok: boolean;
  data?: Record<string, unknown>;
  message?: string;
  code?: string;
  details?: unknown;
}> {
  try {
    const data = await apiRequest<Record<string, unknown>>(path, {
      method: "POST",
      body,
      auth: false,
    });
    return { ok: true, data };
  } catch (err) {
    const formatted = formatAuthApiError(err);
    return {
      ok: false,
      message: formatted.message,
      code: formatted.code,
      details: formatted.details,
    };
  }
}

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

function AuthStatusBanner({
  error,
  success,
  className = "",
}: {
  error: string;
  success: string;
  className?: string;
}) {
  if (!error && !success) return null;

  return (
    <div
      aria-live="polite"
      className={`rounded-xl px-4 py-3 text-sm font-label-md border-2 ${
        error
          ? "bg-red-50 border-red-400 text-red-700"
          : "bg-green-50 border-green-400 text-green-700"
      } ${className}`.trim()}
      role={error ? "alert" : "status"}
    >
      {error || success}
    </div>
  );
}

function GoogleAuthButton({
  label,
  onClick,
}: {
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      className="w-full flex items-center justify-center gap-3 py-3 px-4 rounded-xl bg-surface-container-lowest border-2 border-on-surface text-on-surface font-label-md text-label-md shadow-[3px_3px_0px_#1c1a24] hover:shadow-[1px_1px_0px_#1c1a24] hover:translate-x-[1px] hover:translate-y-[1px] transition-all cursor-pointer"
      onClick={onClick}
      type="button"
    >
      <svg className="w-5 h-5 flex-shrink-0" viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M12 5c1.6 0 3 .6 4.1 1.7l3.1-3.1C17.3 1.8 14.8 1 12 1 7.4 1 3.5 3.6 1.6 7.4l3.7 2.9C6.2 7.4 8.9 5 12 5z"
          fill="#EA4335"
        />
        <path
          d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.7l3.7 2.9c2.2-2 3.7-5 3.7-8.8z"
          fill="#4285F4"
        />
        <path
          d="M5.3 14.7c-.2-.7-.4-1.5-.4-2.4 0-.8.2-1.6.4-2.4L1.6 7c-.8 1.6-1.3 3.4-1.3 5.3 0 2 .5 3.8 1.3 5.4l3.7-3z"
          fill="#FBBC05"
        />
        <path
          d="M12 23c3.2 0 6-1.1 8-3l-3.7-2.9c-1.1.7-2.5 1.2-4.3 1.2-3.1 0-5.8-2.1-6.7-5.1L1.6 16.1C3.5 19.9 7.4 23 12 23z"
          fill="#34A853"
        />
      </svg>
      <span>{label}</span>
    </button>
  );
}

function OrDivider({ text, spacingClass = "my-4" }: { text: string; spacingClass?: string }) {
  return (
    <div className={`relative flex items-center justify-center ${spacingClass}`}>
      <div className="w-full border-t-2 border-dashed border-outline-variant/60" />
      <span className="absolute bg-surface-container-lowest px-4 font-label-sm text-label-sm uppercase tracking-wider text-on-surface-variant">
        {text}
      </span>
    </div>
  );
}

function PasswordInput({
  id,
  value,
  onChange,
  placeholder,
  icon,
  minLength,
  className,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  icon: string;
  minLength?: number;
  className: string;
}) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="relative">
      <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant text-body-md">
        {icon}
      </span>
      <input
        className={className}
        id={id}
        minLength={minLength}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        required
        type={visible ? "text" : "password"}
        value={value}
      />
      <button
        aria-label="Toggle password visibility"
        className="absolute right-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-on-surface flex items-center justify-center p-1"
        onClick={() => setVisible((prev) => !prev)}
        type="button"
      >
        <span className="material-symbols-outlined text-body-md">
          {visible ? "visibility_off" : "visibility"}
        </span>
      </button>
    </div>
  );
}

function PasswordStrengthMeter({ password }: { password: string }) {
  if (!password) return null;
  const strength = getPasswordStrength(password);

  return (
    <div className="mt-2 flex items-center gap-1.5">
      {[1, 2, 3, 4].map((index) => (
        <div
          key={index}
          className={`h-1.5 flex-1 rounded-full transition-all ${getBarColor(index, strength.score)}`}
        />
      ))}
      <span className="font-label-sm text-label-sm text-on-surface font-semibold ml-1 w-12 text-right">
        {strength.label}
      </span>
    </div>
  );
}

function AuthPromoPanel() {
  return (
    <div className="hidden md:flex lg:col-span-5 bg-primary-container p-8 sm:p-10 flex-col justify-between relative border-b-2 lg:border-b-0 lg:border-r-2 border-on-surface">
      <div
        className="absolute inset-0 opacity-10 pointer-events-none"
        style={{
          backgroundImage: "radial-gradient(#1c1a24 1px, transparent 1px)",
          backgroundSize: "16px 16px",
        }}
      />
      <div className="relative z-10 space-y-6 my-auto">
        <div className="space-y-3">
          <h1 className="font-headline-xl text-headline-xl text-on-surface font-normal leading-tight">
            Fair exams.{" "}
            <span className="italic font-normal text-secondary underline decoration-surface-container-lowest decoration-4 underline-offset-4A">
              Brighter futures.
            </span>
          </h1>
          <p className="font-body-md text-body-md text-on-surface/85">
            Proctored Quiz Service. AI makes the quiz.
          </p>
        </div>

        <div className="flex justify-center pt-2">
          <Image
            alt="Proctora mascot wearing a graduation cap and holding a checkmark tablet"
            className="w-64 h-64 mx-auto object-contain"
            width={256}
            height={256}
            src={MASCOT_IMAGE_SRC}
            priority
          />
        </div>
      </div>
    </div>
  );
}

function LoginFormPanel({
  onGoogleAuth,
  onSwitchToSignup,
  onAuthenticated,
  onVerificationRequired,
  onStartForgotPassword,
  forgotHref,
  externalError = "",
  externalSuccess = "",
  onClearExternalBanners,
}: {
  onGoogleAuth: () => void;
  onSwitchToSignup: () => void;
  onAuthenticated: () => void;
  onVerificationRequired: (email: string, initialCooldownSeconds?: number) => void;
  onStartForgotPassword: (email: string) => void;
  forgotHref: string;
  externalError?: string;
  externalSuccess?: string;
  onClearExternalBanners?: () => void;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberDevice, setRememberDevice] = useState(true);
  const [formError, setFormError] = useState("");
  const [formSuccess, setFormSuccess] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    onClearExternalBanners?.();
    setFormError("");
    setFormSuccess("");
    setIsLoading(true);

    const result = await apiFetch("/api/auth/login", { email, password });
    setIsLoading(false);

    if (!result.ok) {
      if (result.code === "EMAIL_NOT_VERIFIED") {
        const details = (result.details ?? {}) as {
          email?: string;
          codeSent?: boolean;
          retryAfterSeconds?: number;
        };
        const cooldown =
          details.codeSent === false
            ? Math.max(0, Number(details.retryAfterSeconds ?? 120))
            : 120;
        onVerificationRequired(
          details.email ?? email.trim().toLowerCase(),
          cooldown,
        );
        return;
      }
      setFormError(result.message ?? "Login failed. Please try again.");
      return;
    }

    const data = result.data as { accessToken?: string };
    if (data?.accessToken) {
      setAccessToken(data.accessToken);
    }
    setFormSuccess("Welcome back! Redirecting…");
    setTimeout(onAuthenticated, 600);
  };

  return (
    <div className="space-y-6" id="panel-login">
      <AuthStatusBanner
        error={formError || externalError}
        success={formSuccess || externalSuccess}
      />

      <div className="text-center sm:text-left space-y-1 mb-2">
        <h2 className="font-headline-md text-headline-md text-on-surface font-semibold">
          Welcome back, Scholar
        </h2>
        <p className="font-body-sm text-body-sm text-on-surface-variant">
          Sign in with your academic credentials or single sign-on portal.
        </p>
      </div>

      <GoogleAuthButton
        label="Continue with Google Academic"
        onClick={onGoogleAuth}
      />

      <OrDivider text="or login with email" />

      <form className="space-y-4" onSubmit={handleSubmit}>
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
              onChange={(e) => setEmail(e.target.value)}
              placeholder="alex.vance@stanford.edu"
              required
              type="email"
              value={email}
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
            <Link
              className="font-label-sm text-label-sm text-secondary hover:underline"
              href={forgotHref}
              onClick={() => onStartForgotPassword(email)}
            >
              Forgot password?
            </Link>
          </div>
          <PasswordInput
            className="w-full pl-11 pr-11 py-3 bg-surface border-2 border-on-surface rounded-xl font-body-md text-body-md text-on-surface placeholder:text-outline focus:outline-none focus:border-[#5003C0] focus:ring-2 focus:ring-primary-container shadow-[2px_2px_0px_#1c1a24] transition-all"
            icon="key"
            id="login-password"
            onChange={setPassword}
            placeholder="••••••••••••"
            value={password}
          />
        </div>

        <div className="flex items-center justify-between pt-1">
          <label className="flex items-center gap-2.5 cursor-pointer select-none">
            <input
              checked={rememberDevice}
              className="w-5 h-5 rounded border-2 border-on-surface accent-[#5003C0] cursor-pointer"
              onChange={(e) => setRememberDevice(e.target.checked)}
              type="checkbox"
            />
            <span className="font-body-sm text-body-sm text-on-surface">
              Remember this device for 30 days
            </span>
          </label>
          <span className="inline-flex items-center gap-1 font-label-sm text-label-sm text-on-surface-variant">
            <span className="material-symbols-outlined text-body-sm text-primary">
              lock
            </span>
            Secure
          </span>
        </div>

        <button
          className="w-full mt-2 py-3.5 px-6 rounded-full bg-[#5003C0] text-on-secondary font-label-lg text-label-lg font-bold border-2 border-on-surface shadow-[4px_4px_0px_#1c1a24] hover:shadow-[1px_1px_0px_#1c1a24] hover:translate-x-[2px] hover:translate-y-[2px] transition-all flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed disabled:translate-x-0 disabled:translate-y-0 disabled:shadow-[4px_4px_0px_#1c1a24]"
          disabled={isLoading}
          type="submit"
        >
          <span>{isLoading ? "Signing in…" : "Log In to Proctora Session"}</span>
          <span className="material-symbols-outlined text-body-md">
            arrow_forward
          </span>
        </button>
      </form>

      <div className="text-center pt-2">
        <p className="font-body-sm text-body-sm text-on-surface-variant">
          First time taking an exam or creating tests?{" "}
          <button
            className="text-secondary font-bold hover:underline"
            onClick={onSwitchToSignup}
            type="button"
          >
            Sign up free
          </button>
        </p>
      </div>
    </div>
  );
}

function SignupFormPanel({
  onGoogleAuth,
  onSwitchToLogin,
  onVerificationRequired,
}: {
  onGoogleAuth: () => void;
  onSwitchToLogin: () => void;
  onVerificationRequired: (email: string) => void;
}) {
  const [role, setRole] = useState<AcademicRole>("educator");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [formError, setFormError] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");

    const fullName = [firstName.trim(), lastName.trim()]
      .filter(Boolean)
      .join(" ");
    if (!fullName) {
      setFormError("First and last name are required.");
      return;
    }

    const passwordError = validatePasswordD10(password);
    if (passwordError) {
      setFormError(passwordError);
      return;
    }

    if (password !== confirmPassword) {
      setFormError("Passwords do not match.");
      return;
    }

    setIsLoading(true);
    const result = await apiFetch("/api/auth/signup", {
      email,
      password,
      confirmPassword,
      username: fullName,
      occupation: role,
    });
    setIsLoading(false);

    if (!result.ok) {
      setFormError(result.message ?? "Signup failed. Please try again.");
      return;
    }

    onVerificationRequired(email);
  };

  return (
    <div className="space-y-6" id="panel-signup">
      <AuthStatusBanner error={formError} success="" />

      <div className="text-center sm:text-left space-y-1 mb-2">
        <h2 className="font-headline-md text-headline-md text-on-surface font-semibold">
          Join the Honor Community
        </h2>
        <p className="font-body-sm text-body-sm text-on-surface-variant">
          Create your free academic profile to monitor or take integrity-tested
          assessments.
        </p>
      </div>

      <GoogleAuthButton
        label="Quick Sign Up with Google"
        onClick={onGoogleAuth}
      />

      <OrDivider spacingClass="my-3" text="or register with email" />

      <div className="space-y-2">
        <label className="block font-label-md text-label-md text-on-surface">
          Select your academic role
        </label>
        <div className="grid grid-cols-2 gap-3" id="role-selector">
          {SIGNUP_ROLES.map((item) => {
            const isSelected = role === item.id;
            return (
              <button
                key={item.id}
                className={`role-btn py-2.5 px-3 rounded-xl border-2 flex items-center justify-center gap-2 transition-all font-label-md text-label-md ${
                  isSelected
                    ? "border-on-surface bg-primary-container text-on-surface shadow-[2px_2px_0px_#1c1a24]"
                    : "border-outline-variant bg-surface text-on-surface-variant hover:border-on-surface"
                }`}
                onClick={() => setRole(item.id)}
                type="button"
              >
                <span className="material-symbols-outlined text-body-md">
                  {item.icon}
                </span>
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <form className="space-y-4" onSubmit={handleSubmit}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              className="block font-label-sm text-label-sm text-on-surface mb-1"
              htmlFor="signup-first-name"
            >
              First Name
            </label>
            <input
              className="w-full px-3.5 py-2.5 bg-surface border-2 border-on-surface rounded-xl font-body-sm text-body-sm text-on-surface placeholder:text-outline focus:outline-none focus:border-[#5003C0] focus:ring-2 focus:ring-primary-container shadow-[2px_2px_0px_#1c1a24]"
              id="signup-first-name"
              onChange={(e) => setFirstName(e.target.value)}
              placeholder="Eleanor"
              required
              type="text"
              value={firstName}
            />
          </div>
          <div>
            <label
              className="block font-label-sm text-label-sm text-on-surface mb-1"
              htmlFor="signup-last-name"
            >
              Last Name
            </label>
            <input
              className="w-full px-3.5 py-2.5 bg-surface border-2 border-on-surface rounded-xl font-body-sm text-body-sm text-on-surface placeholder:text-outline focus:outline-none focus:border-[#5003C0] focus:ring-2 focus:ring-primary-container shadow-[2px_2px_0px_#1c1a24]"
              id="signup-last-name"
              onChange={(e) => setLastName(e.target.value)}
              placeholder="Rigby"
              required
              type="text"
              value={lastName}
            />
          </div>
        </div>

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
              onChange={(e) => setEmail(e.target.value)}
              placeholder="e.rigby@institution.edu"
              required
              type="email"
              value={email}
            />
          </div>
        </div>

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
          <PasswordInput
            className="w-full pl-10 pr-10 py-2.5 bg-surface border-2 border-on-surface rounded-xl font-body-sm text-body-sm text-on-surface placeholder:text-outline focus:outline-none focus:border-[#5003C0] focus:ring-2 focus:ring-primary-container shadow-[2px_2px_0px_#1c1a24]"
            icon="lock"
            id="signup-password"
            minLength={8}
            onChange={setPassword}
            placeholder="Create a strong passphrase"
            value={password}
          />
          <PasswordStrengthMeter password={password} />
        </div>

        <div>
          <label
            className="block font-label-sm text-label-sm text-on-surface mb-1"
            htmlFor="signup-confirm"
          >
            Confirm Password
          </label>
          <PasswordInput
            className="w-full pl-10 pr-10 py-2.5 bg-surface border-2 border-on-surface rounded-xl font-body-sm text-body-sm text-on-surface placeholder:text-outline focus:outline-none focus:border-[#5003C0] focus:ring-2 focus:ring-primary-container shadow-[2px_2px_0px_#1c1a24]"
            icon="lock_clock"
            id="signup-confirm"
            minLength={8}
            onChange={setConfirmPassword}
            placeholder="Repeat your passphrase"
            value={confirmPassword}
          />
        </div>

        <div className="pt-1">
          <label className="flex items-start gap-2.5 cursor-pointer select-none">
            <input
              checked={acceptedTerms}
              className="mt-1 w-4 h-4 rounded border-2 border-on-surface accent-[#5003C0] cursor-pointer flex-shrink-0"
              onChange={(e) => setAcceptedTerms(e.target.checked)}
              required
              type="checkbox"
            />
            <span className="font-body-sm text-body-sm text-on-surface-variant">
              I accept the{" "}
              <Link className="text-secondary underline font-semibold" href="/">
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

        <button
          className="w-full mt-2 py-3.5 px-6 rounded-full bg-[#5003C0] text-on-secondary font-label-lg text-label-lg font-bold border-2 border-on-surface shadow-[4px_4px_0px_#1c1a24] hover:shadow-[1px_1px_0px_#1c1a24] hover:translate-x-[2px] hover:translate-y-[2px] transition-all flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed disabled:translate-x-0 disabled:translate-y-0 disabled:shadow-[4px_4px_0px_#1c1a24]"
          disabled={isLoading}
          type="submit"
        >
          <span>
            {isLoading ? "Creating account…" : "Create Free Academic Account"}
          </span>
          <span className="material-symbols-outlined text-body-md">stars</span>
        </button>
      </form>

      <div className="text-center pt-2">
        <p className="font-body-sm text-body-sm text-on-surface-variant">
          Already registered with an institution?{" "}
          <button
            className="text-secondary font-bold hover:underline"
            onClick={onSwitchToLogin}
            type="button"
          >
            Log in here
          </button>
        </p>
      </div>
    </div>
  );
}

function useResendCooldown(initialSeconds = 0) {
  const [secondsRemaining, setSecondsRemaining] = useState(initialSeconds);

  useEffect(() => {
    if (secondsRemaining <= 0) return;
    const timer = setTimeout(() => setSecondsRemaining((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [secondsRemaining]);

  return {
    secondsRemaining,
    startCooldown: (seconds: number) => setSecondsRemaining(seconds),
  };
}

function OtpInput({
  value,
  onChange,
  disabled = false,
  autoFocus = false,
  ariaLabelPrefix = "Digit",
}: {
  value: string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
  autoFocus?: boolean;
  ariaLabelPrefix?: string;
}) {
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => {
    if (autoFocus) {
      inputRefs.current[0]?.focus();
    }
  }, [autoFocus]);

  const handleDigit = (index: number, raw: string) => {
    const digit = raw.replace(/\D/g, "").slice(-1);
    const next = [...value];
    next[index] = digit;
    onChange(next);
    if (digit && index < 5) inputRefs.current[index + 1]?.focus();
  };

  const handleKeyDown = (
    index: number,
    e: React.KeyboardEvent<HTMLInputElement>,
  ) => {
    if (e.key === "Backspace" && !value[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData
      .getData("text")
      .replace(/\D/g, "")
      .slice(0, 6);
    if (!pasted) return;
    const next = [...value];
    pasted.split("").forEach((ch, index) => {
      next[index] = ch;
    });
    onChange(next);
    inputRefs.current[Math.min(pasted.length, 5)]?.focus();
  };

  return (
    <div className="flex gap-3 justify-center">
      {value.map((digit, index) => (
        <input
          key={index}
          ref={(el) => {
            inputRefs.current[index] = el;
          }}
          aria-label={`${ariaLabelPrefix} ${index + 1} of 6`}
          className="w-12 h-14 text-center text-headline-sm font-bold bg-surface border-2 border-on-surface rounded-xl focus:outline-none focus:border-[#5003C0] focus:ring-2 focus:ring-primary-container shadow-[2px_2px_0px_#1c1a24] transition-all disabled:opacity-60"
          disabled={disabled}
          inputMode="numeric"
          maxLength={1}
          onChange={(e) => handleDigit(index, e.target.value)}
          onKeyDown={(e) => handleKeyDown(index, e)}
          onPaste={handlePaste}
          type="text"
          value={digit}
        />
      ))}
    </div>
  );
}

function VerifyCodeScreen({
  email,
  initialCooldownSeconds = 0,
  loginHref = "/auth?tab=login",
  onSuccess,
}: {
  email: string;
  initialCooldownSeconds?: number;
  loginHref?: string;
  onSuccess: () => void;
}) {
  const [code, setCode] = useState(["", "", "", "", "", ""]);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const { secondsRemaining: resendCooldown, startCooldown } =
    useResendCooldown(initialCooldownSeconds);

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
    setTimeout(onSuccess, 800);
  };

  const handleResend = async () => {
    if (resendCooldown > 0) return;
    setError("");
    const result = await apiFetch("/api/auth/resend-code", { email });
    if (!result.ok) {
      setError(result.message ?? "Could not resend code");
      return;
    }
    startCooldown(120);
    setSuccess("A new code has been sent to your email.");
  };

  return (
    <div className="min-h-screen bg-surface flex flex-col items-center justify-center px-4 pt-20">
      <div className="w-full max-w-md bg-surface-container-lowest rounded-2xl border-2 border-on-surface shadow-[6px_6px_0px_#1c1a24] p-8 space-y-6">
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

        <AuthStatusBanner error={error} success={success} />

        <form className="space-y-5" onSubmit={handleVerify}>
          <OtpInput
            ariaLabelPrefix="Digit"
            autoFocus
            disabled={isLoading}
            onChange={setCode}
            value={code}
          />

          <button
            className="w-full py-3.5 px-6 rounded-full bg-[#5003C0] text-on-secondary font-label-lg font-bold border-2 border-on-surface shadow-[4px_4px_0px_#1c1a24] hover:shadow-[1px_1px_0px_#1c1a24] hover:translate-x-[2px] hover:translate-y-[2px] transition-all flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed disabled:translate-x-0 disabled:translate-y-0 disabled:shadow-[4px_4px_0px_#1c1a24]"
            disabled={isLoading || code.join("").length !== 6}
            type="submit"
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
              className="text-secondary font-bold hover:underline disabled:opacity-50 disabled:cursor-not-allowed"
              disabled={resendCooldown > 0}
              onClick={handleResend}
              type="button"
            >
              {resendCooldown > 0
                ? `Resend in ${resendCooldown}s`
                : "Resend code"}
            </button>
          </p>
        </div>

        <div className="text-center">
          <Link
            className="font-label-sm text-label-sm text-on-surface-variant hover:text-secondary transition-colors"
            href={loginHref}
          >
            ← Back to login
          </Link>
        </div>
      </div>
    </div>
  );
}

function ForgotPasswordScreen({
  initialEmail,
  loginHref,
  onResetSuccess,
}: {
  initialEmail: string;
  loginHref: string;
  onResetSuccess: () => void;
}) {
  const [step, setStep] = useState<"email" | "reset">("email");
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState(["", "", "", "", "", ""]);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const emailInputRef = useRef<HTMLInputElement | null>(null);
  const { secondsRemaining: resendCooldown, startCooldown } =
    useResendCooldown(0);

  useEffect(() => {
    if (step === "email") {
      emailInputRef.current?.focus();
    }
  }, [step]);

  const handleSendCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = email.trim().toLowerCase();
    if (!normalized) {
      setError("Please enter your email address.");
      return;
    }
    setError("");
    setSuccess("");
    setIsLoading(true);
    try {
      await authApi.forgotPassword({ email: normalized });
      setEmail(normalized);
      setCode(["", "", "", "", "", ""]);
      setNewPassword("");
      setConfirmPassword("");
      startCooldown(RESET_RESEND_COOLDOWN_SECONDS);
      setStep("reset");
    } catch (err) {
      setError(formatAuthApiError(err).message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccess("");
    const fullCode = code.join("");
    if (fullCode.length !== 6) {
      setError("Please enter the full 6-digit code.");
      return;
    }
    const passwordErr = validatePasswordD10(newPassword);
    if (passwordErr) {
      setError(passwordErr);
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setIsLoading(true);
    try {
      await authApi.resetPassword({
        email,
        code: fullCode,
        newPassword,
        confirmPassword,
      });
      onResetSuccess();
    } catch (err) {
      setError(formatAuthApiError(err, { resetContext: true }).message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleResend = async () => {
    if (resendCooldown > 0 || isLoading) return;
    setError("");
    setSuccess("");
    try {
      await authApi.forgotPassword({ email });
      startCooldown(RESET_RESEND_COOLDOWN_SECONDS);
      setSuccess("A new code has been sent to your email.");
    } catch (err) {
      setError(formatAuthApiError(err).message);
    }
  };

  const handleUseDifferentEmail = () => {
    setError("");
    setSuccess("");
    setCode(["", "", "", "", "", ""]);
    setNewPassword("");
    setConfirmPassword("");
    setStep("email");
  };

  return (
    <div className="min-h-screen bg-surface flex flex-col items-center justify-center px-4 pt-20">
      <div className="w-full max-w-md bg-surface-container-lowest rounded-2xl border-2 border-on-surface shadow-[6px_6px_0px_#1c1a24] p-8 space-y-6">
        <div className="flex justify-center">
          <div className="w-16 h-16 rounded-full bg-primary-container border-2 border-on-surface flex items-center justify-center shadow-[3px_3px_0px_#1c1a24]">
            <span className="material-symbols-outlined text-on-surface text-3xl">
              lock_reset
            </span>
          </div>
        </div>

        <div className="text-center space-y-1">
          <h2 className="font-headline-md text-headline-md text-on-surface font-semibold">
            {step === "email" ? "Forgot your password?" : "Reset your password"}
          </h2>
          <p className="font-body-sm text-body-sm text-on-surface-variant">
            {step === "email" ? (
              "Enter your email and we'll send you a 6-digit code to reset it."
            ) : (
              <>
                Enter the 6-digit code we sent to{" "}
                <span className="text-secondary font-semibold">{email}</span>{" "}
                and choose a new password.
              </>
            )}
          </p>
        </div>

        <AuthStatusBanner error={error} success={success} />

        {step === "email" ? (
          <>
            <form className="space-y-4" onSubmit={handleSendCode}>
              <div>
                <label
                  className="block font-label-md text-label-md text-on-surface mb-1.5"
                  htmlFor="forgot-email"
                >
                  Email
                </label>
                <div className="relative">
                  <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant text-body-md">
                    alternate_email
                  </span>
                  <input
                    ref={emailInputRef}
                    className="w-full pl-11 pr-4 py-3 bg-surface border-2 border-on-surface rounded-xl font-body-md text-body-md text-on-surface placeholder:text-outline focus:outline-none focus:border-[#5003C0] focus:ring-2 focus:ring-primary-container shadow-[2px_2px_0px_#1c1a24] transition-all"
                    id="forgot-email"
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="alex.vance@stanford.edu"
                    required
                    type="email"
                    value={email}
                  />
                </div>
              </div>

              <button
                className="w-full py-3.5 px-6 rounded-full bg-[#5003C0] text-on-secondary font-label-lg font-bold border-2 border-on-surface shadow-[4px_4px_0px_#1c1a24] hover:shadow-[1px_1px_0px_#1c1a24] hover:translate-x-[2px] hover:translate-y-[2px] transition-all flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed disabled:translate-x-0 disabled:translate-y-0 disabled:shadow-[4px_4px_0px_#1c1a24]"
                disabled={isLoading}
                type="submit"
              >
                <span>{isLoading ? "Sending code…" : "Send code"}</span>
              </button>
            </form>

            <div className="text-center">
              <Link
                className="font-label-sm text-label-sm text-on-surface-variant hover:text-secondary transition-colors"
                href={loginHref}
              >
                ← Back to sign in
              </Link>
            </div>
          </>
        ) : (
          <>
            <form className="space-y-5" onSubmit={handleReset}>
              <OtpInput
                ariaLabelPrefix="Digit"
                autoFocus
                disabled={isLoading}
                onChange={setCode}
                value={code}
              />

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label
                    className="block font-label-sm text-label-sm text-on-surface"
                    htmlFor="reset-new-password"
                  >
                    New password
                  </label>
                  <span className="font-body-sm text-label-sm text-on-surface-variant">
                    Min. 8 characters
                  </span>
                </div>
                <PasswordInput
                  className="w-full pl-10 pr-10 py-2.5 bg-surface border-2 border-on-surface rounded-xl font-body-sm text-body-sm text-on-surface placeholder:text-outline focus:outline-none focus:border-[#5003C0] focus:ring-2 focus:ring-primary-container shadow-[2px_2px_0px_#1c1a24]"
                  icon="lock"
                  id="reset-new-password"
                  minLength={8}
                  onChange={setNewPassword}
                  placeholder="Create a strong passphrase"
                  value={newPassword}
                />
                <PasswordStrengthMeter password={newPassword} />
              </div>

              <div>
                <label
                  className="block font-label-sm text-label-sm text-on-surface mb-1"
                  htmlFor="reset-confirm-password"
                >
                  Confirm password
                </label>
                <PasswordInput
                  className="w-full pl-10 pr-10 py-2.5 bg-surface border-2 border-on-surface rounded-xl font-body-sm text-body-sm text-on-surface placeholder:text-outline focus:outline-none focus:border-[#5003C0] focus:ring-2 focus:ring-primary-container shadow-[2px_2px_0px_#1c1a24]"
                  icon="lock_clock"
                  id="reset-confirm-password"
                  minLength={8}
                  onChange={setConfirmPassword}
                  placeholder="Repeat your passphrase"
                  value={confirmPassword}
                />
              </div>

              <button
                className="w-full py-3.5 px-6 rounded-full bg-[#5003C0] text-on-secondary font-label-lg font-bold border-2 border-on-surface shadow-[4px_4px_0px_#1c1a24] hover:shadow-[1px_1px_0px_#1c1a24] hover:translate-x-[2px] hover:translate-y-[2px] transition-all flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed disabled:translate-x-0 disabled:translate-y-0 disabled:shadow-[4px_4px_0px_#1c1a24]"
                disabled={isLoading || code.join("").length !== 6}
                type="submit"
              >
                <span>{isLoading ? "Resetting…" : "Reset password"}</span>
              </button>
            </form>

            <div className="text-center space-y-2">
              <p className="font-body-sm text-body-sm text-on-surface-variant">
                Didn&apos;t receive it?{" "}
                <button
                  className="text-secondary font-bold hover:underline disabled:opacity-50 disabled:cursor-not-allowed"
                  disabled={resendCooldown > 0 || isLoading}
                  onClick={handleResend}
                  type="button"
                >
                  {resendCooldown > 0
                    ? `Resend code (${formatCooldownMmSs(resendCooldown)})`
                    : "Resend code"}
                </button>
              </p>
              <div>
                <button
                  className="font-label-sm text-label-sm text-on-surface-variant hover:text-secondary transition-colors"
                  onClick={handleUseDifferentEmail}
                  type="button"
                >
                  Use a different email
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function AuthContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  const rawNext = searchParams.get("next");
  const safeNext = safeNextRedirect(rawNext);
  const noticeParam = searchParams.get("notice");
  const errorParam = searchParams.get("error");

  const [checkingSession, setCheckingSession] = useState(true);
  const [selectedTab, setSelectedTab] = useState<AuthTab | null>(null);
  const [forgotPrefillEmail, setForgotPrefillEmail] = useState("");
  const [loginBannerError, setLoginBannerError] = useState(() =>
    mapGoogleErrorCode(errorParam),
  );
  const [loginBannerSuccess, setLoginBannerSuccess] = useState(() =>
    noticeParam === "password_reset"
      ? "Your password has been updated. Please sign in."
      : "",
  );
  const [verifyState, setVerifyState] = useState<{
    email: string;
    initialCooldownSeconds?: number;
  } | null>(null);

  const view: AuthView =
    tabParam === "forgot"
      ? "forgot"
      : (selectedTab ?? (tabParam === "login" ? "login" : "signup"));

  useEffect(() => {
    if (!errorParam && noticeParam !== "password_reset") return;

    const nextParams = new URLSearchParams(searchParams.toString());
    nextParams.delete("notice");
    nextParams.delete("error");
    const qs = nextParams.toString();
    router.replace(qs ? `/auth?${qs}` : "/auth");
  }, [errorParam, noticeParam, router, searchParams]);

  useEffect(() => {
    let active = true;
    getValidToken()
      .then((token) => {
        if (!active) return;
        if (token) {
          router.replace(safeNext);
          return;
        }
        setCheckingSession(false);
      })
      .catch(() => {
        // Transient network error checking session: stay on auth form without redirecting
        if (active) setCheckingSession(false);
      });
    return () => {
      active = false;
    };
  }, [router, safeNext]);

  const handleGoogleAuth = () => {
    const base = API_BASE
      ? `${API_BASE}/api/auth/google`
      : `${window.location.origin}/api/auth/google`;
    const target =
      safeNext !== "/dashboard"
        ? `${base}?next=${encodeURIComponent(safeNext)}`
        : base;
    window.location.assign(target);
  };

  const nextQuerySuffix = rawNext
    ? `&next=${encodeURIComponent(rawNext)}`
    : "";
  const loginHref = `/auth?tab=login${nextQuerySuffix}`;
  const forgotHref = `/auth?tab=forgot${nextQuerySuffix}`;

  if (checkingSession) {
    return <SessionSkeleton label="Checking session…" variant="auth" />;
  }

  if (verifyState) {
    return (
      <VerifyCodeScreen
        email={verifyState.email}
        initialCooldownSeconds={verifyState.initialCooldownSeconds}
        loginHref={loginHref}
        onSuccess={() => {
          router.replace(safeNext);
        }}
      />
    );
  }

  if (view === "forgot") {
    return (
      <ForgotPasswordScreen
        initialEmail={forgotPrefillEmail}
        loginHref={loginHref}
        onResetSuccess={() => {
          setLoginBannerError("");
          setLoginBannerSuccess(
            "Your password has been updated. Please sign in.",
          );
          setSelectedTab("login");
          router.replace(`/auth?tab=login${nextQuerySuffix}&notice=password_reset`);
        }}
      />
    );
  }

  const tab: AuthTab = view;

  return (
    <main className="w-full pt-20 bg-surface min-h-[calc(100vh-20rem)]">
      <div className="flex flex-col w-full">
        <section className="w-full py-4 sm:py-8 lg:py-12 px-4 sm:px-6 lg:px-12 relative overflow-hidden">
          <div className="absolute -right-24 -top-24 w-96 h-96 bg-primary-container/20 rounded-full blur-3xl pointer-events-none" />
          <div className="absolute -left-20 bottom-10 w-80 h-80 bg-secondary-container/10 rounded-full blur-3xl pointer-events-none" />

          <div className="max-w-[1180px] mx-auto">
            <div className="grid grid-cols-1 lg:grid-cols-12 rounded-3xl overflow-hidden border-2 border-on-surface shadow-[6px_6px_0px_#1c1a24] bg-surface-container-lowest">
              <AuthPromoPanel />

              <div className="lg:col-span-7 p-6 sm:p-10 lg:p-12 bg-surface-container-lowest flex flex-col justify-between">
                <div>
                  <div className="bg-surface-container p-1.5 rounded-full border-2 border-on-surface flex items-center gap-2 max-w-md mx-auto mb-6 sm:mb-8 shadow-[2px_2px_0px_#1c1a24]">
                    {AUTH_TABS.map((item) => {
                      const isActive = tab === item.id;
                      return (
                        <button
                          key={item.id}
                          className={`flex-1 py-2.5 px-4 rounded-full font-label-md text-label-md transition-all text-center ${
                            isActive
                              ? "bg-[#5003C0] text-on-secondary shadow-[2px_2px_0px_#1c1a24]"
                              : "text-on-surface-variant hover:text-on-surface"
                          }`}
                          id={`tab-btn-${item.id}`}
                          onClick={() => setSelectedTab(item.id)}
                          type="button"
                        >
                          {item.label}
                        </button>
                      );
                    })}
                  </div>

                  {tab === "login" ? (
                    <LoginFormPanel
                      externalError={loginBannerError}
                      externalSuccess={loginBannerSuccess}
                      forgotHref={forgotHref}
                      onAuthenticated={() => router.replace(safeNext)}
                      onClearExternalBanners={() => {
                        setLoginBannerError("");
                        setLoginBannerSuccess("");
                      }}
                      onGoogleAuth={handleGoogleAuth}
                      onStartForgotPassword={(typedEmail) => {
                        setSelectedTab(null);
                        setForgotPrefillEmail(typedEmail);
                      }}
                      onSwitchToSignup={() => setSelectedTab("signup")}
                      onVerificationRequired={(email, initialCooldownSeconds) =>
                        setVerifyState({ email, initialCooldownSeconds })
                      }
                    />
                  ) : (
                    <SignupFormPanel
                      onGoogleAuth={handleGoogleAuth}
                      onSwitchToLogin={() => setSelectedTab("login")}
                      onVerificationRequired={(email) =>
                        setVerifyState({ email })
                      }
                    />
                  )}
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
