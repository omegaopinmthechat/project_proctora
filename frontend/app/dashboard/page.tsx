"use client";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { clearAccessToken, consumeTokenFromHash } from "../../lib/auth";
import { ApiError, SessionCheckFailed, getValidToken } from "../../lib/api";
import { authApi, notificationApi, quizTakerApi } from "../../lib/quizApi";
import { parseQuizJoinInput } from "../../lib/joinQuiz";
import type { AuthUser } from "../../lib/types";
import { ErrorState, SessionSkeleton } from "../../components/ui/StateViews";
import ServiceGate from "../../components/ui/ServiceGate";

export default function DashboardPage() {
  return (
    <ServiceGate service="dashboard">
      <DashboardPageContent />
    </ServiceGate>
  );
}

function DashboardPageContent() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [sessionError, setSessionError] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [notifyStatus, setNotifyStatus] = useState<"idle" | "loading" | "success" | "already" | "error">("idle");
  const [joinInput, setJoinInput] = useState("");
  const [joinLoading, setJoinLoading] = useState(false);
  const [joinError, setJoinError] = useState("");

  const handleNotifyMe = async () => {
    setNotifyStatus("loading");
    try {
      const data = await notificationApi.subscribe();
      if (data.status === "already_subscribed") {
        setNotifyStatus("already");
      } else {
        setNotifyStatus("success");
      }
    } catch {
      setNotifyStatus("error");
    }
  };

  useEffect(() => {
    let active = true;
    consumeTokenFromHash();

    (async () => {
      let accessToken: string | null = null;
      try {
        accessToken = await getValidToken();
      } catch (err) {
        if (!active) return;
        if (err instanceof SessionCheckFailed) {
          setSessionError(true);
          setLoading(false);
          return;
        }
        router.replace("/auth?tab=login");
        return;
      }

      if (!active) return;
      if (!accessToken) {
        router.replace("/auth?tab=login");
        return;
      }

      try {
        const res = await authApi.me();
        if (!active) return;
        if (res?.user) {
          setUser(res.user);
        } else {
          clearAccessToken();
          router.replace("/auth?tab=login");
        }
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiError && err.code === "SESSION_CHECK_FAILED") {
          setSessionError(true);
          return;
        }
        clearAccessToken();
        router.replace("/auth?tab=login");
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [router, retryCount]);

  const handleLogout = async () => {
    try {
      await authApi.logout();
    } catch {
      // ignore
    }
    clearAccessToken();
    router.replace("/auth?tab=login");
  };

  const parsedJoin = parseQuizJoinInput(joinInput);

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (joinLoading) return;

    const parsed = parseQuizJoinInput(joinInput);
    if (parsed.kind === "empty" || parsed.kind === "invalid") {
      setJoinError(parsed.error);
      return;
    }

    setJoinLoading(true);
    setJoinError("");
    try {
      await quizTakerApi.getBySlug(parsed.slug);
      router.push(`/q/${encodeURIComponent(parsed.slug)}`);
    } catch (err) {
      setJoinError(
        err instanceof ApiError
          ? err.message
          : "Couldn't open that quiz. Check the link or code and try again.",
      );
      setJoinLoading(false);
    }
  };

  if (sessionError) {
    return (
      <div className="min-h-screen bg-surface pt-24 px-4 flex items-center justify-center">
        <div className="max-w-md w-full">
          <ErrorState
            message="Couldn't verify your session. Check your connection and retry."
            onRetry={() => {
              setSessionError(false);
              setLoading(true);
              setRetryCount((c) => c + 1);
            }}
          />
        </div>
      </div>
    );
  }

  if (loading) {
    return <SessionSkeleton label="Verifying session…" variant="dashboard" />;
  }

  const isEducator = user?.occupation === "educator" || user?.oauthProvider === "google";
  const displayName = user?.username ?? user?.email ?? "Scholar";
  const initials = displayName
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="min-h-screen bg-surface">
      {/* ── Main Content ───────────────────────────────────────────── */}
      <main className="relative pt-16 bg-surface min-h-screen">
        <div className="min-h-[calc(100vh-4rem)] flex flex-col items-center justify-center px-6 py-16 text-center max-w-2xl mx-auto">

          {/* Animated SVG Mascot */}
          <div className="w-full max-w-110 h-85 flex items-center justify-center mb-8">
            <DashboardMascot />
          </div>

          <h1 className="font-headline-xl text-headline-xl text-on-surface leading-tight tracking-tight mb-3">
            Welcome, {displayName.split(" ")[0]}!
          </h1>
          <p className="font-body-lg text-body-lg text-on-surface-variant max-w-xl mb-8 leading-relaxed">
            We&apos;re currently building your{" "}
            {isEducator ? "educator" : "student"} dashboard. Our AI exam tools
            and proctoring suite are still being assembled — nothing is set in
            stone yet!
          </p>

          {/* Smart Join Quiz Box (auto-recognizes full link or quiz code) */}
          <form
            onSubmit={handleJoinSubmit}
            className="w-full max-w-xl mb-8 p-5 rounded-2xl border-2 border-on-surface bg-surface-container-lowest shadow-[4px_4px_0px_#1c1a24] text-left"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <label
                htmlFor="dashboard-join-quiz"
                className="font-label-md text-label-md font-bold text-on-surface flex items-center gap-1.5"
              >
                <span className="material-symbols-outlined text-[18px] text-secondary">
                  qr_code_scanner
                </span>
                Join a Quiz
              </label>

              {parsedJoin.kind === "link" && (
                <span className="px-2.5 py-0.5 rounded-full bg-secondary-fixed text-on-secondary-fixed border border-on-surface font-label-sm text-label-sm">
                  Link detected · {parsedJoin.slug}
                </span>
              )}
              {parsedJoin.kind === "code" && (
                <span className="px-2.5 py-0.5 rounded-full bg-primary-container text-on-background border border-on-surface font-label-sm text-label-sm">
                  Code detected · {parsedJoin.slug}
                </span>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                id="dashboard-join-quiz"
                type="text"
                value={joinInput}
                onChange={(e) => {
                  setJoinInput(e.target.value);
                  if (joinError) setJoinError("");
                }}
                placeholder="Paste full quiz link (…/q/code) or enter code"
                autoComplete="off"
                spellCheck={false}
                className="flex-1 px-4 py-2.5 rounded-xl bg-surface-container-low border-2 border-on-surface text-on-surface font-body-md text-body-md placeholder:text-on-surface-variant/70 focus:outline-none focus:ring-2 focus:ring-secondary"
              />
              <button
                type="submit"
                disabled={joinLoading}
                className="px-6 py-2.5 rounded-xl bg-primary-container text-on-background border-2 border-on-surface shadow-[3px_3px_0px_#1c1a24] hover:shadow-[1px_1px_0px_#1c1a24] hover:translate-x-[1px] hover:translate-y-[1px] transition-all font-label-md text-label-md font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                <span className="material-symbols-outlined text-[18px]">
                  {joinLoading ? "hourglass_top" : "arrow_forward"}
                </span>
                {joinLoading ? "Opening..." : "Open Quiz"}
              </button>
            </div>

            {joinError ? (
              <p className="mt-2 font-body-sm text-body-sm text-error">{joinError}</p>
            ) : (
              <p className="mt-2 font-body-sm text-body-sm text-on-surface-variant">
                One box automatically recognizes both a full share URL and a standalone quiz code.
              </p>
            )}
          </form>

          {/* CTA row */}
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/dashboard/quizzes"
              className="bg-secondary-container text-on-secondary-container font-label-md text-label-md px-6 py-3 rounded-full border-2 border-on-surface shadow-[3px_3px_0px_#1c1a24] hover:shadow-[1px_1px_0px_#1c1a24] hover:translate-x-[1px] hover:translate-y-[1px] transition-all flex items-center gap-2 font-bold"
            >
              <span className="material-symbols-outlined text-[18px]">edit_document</span>
              My Quizzes
            </Link>
            <Link
              href="/quizzes"
              className="bg-surface-container-lowest text-on-surface font-label-md text-label-md px-6 py-3 rounded-full border-2 border-on-surface shadow-[3px_3px_0px_#1c1a24] hover:shadow-[1px_1px_0px_#1c1a24] hover:translate-x-[1px] hover:translate-y-[1px] transition-all flex items-center gap-2 font-bold"
            >
              <span className="material-symbols-outlined text-[18px]">explore</span>
              Browse Quizzes
            </Link>
            <Link
              href="/dashboard/attempts"
              className="bg-surface-container-lowest text-on-surface font-label-md text-label-md px-6 py-3 rounded-full border-2 border-on-surface shadow-[3px_3px_0px_#1c1a24] hover:shadow-[1px_1px_0px_#1c1a24] hover:translate-x-[1px] hover:translate-y-[1px] transition-all flex items-center gap-2 font-bold"
            >
              <span className="material-symbols-outlined text-[18px]">history</span>
              My Attempts
            </Link>
            <button 
              onClick={handleNotifyMe}
              disabled={notifyStatus !== "idle" && notifyStatus !== "error"}
              className={`${
                notifyStatus === "success" || notifyStatus === "already" 
                  ? "bg-green-400" 
                  : notifyStatus === "error" 
                  ? "bg-red-400" 
                  : "bg-primary-container"
              } text-on-surface font-label-md text-label-md px-6 py-3 rounded-full border-2 border-on-surface shadow-[3px_3px_0px_#1c1a24] hover:shadow-[1px_1px_0px_#1c1a24] hover:translate-x-[1px] hover:translate-y-[1px] transition-all flex items-center gap-2 font-bold cursor-pointer disabled:opacity-80 disabled:cursor-not-allowed`}
            >
              <span className="material-symbols-outlined text-[18px]">
                {notifyStatus === "loading" ? "sync" : notifyStatus === "success" || notifyStatus === "already" ? "check_circle" : "notifications"}
              </span>
              {notifyStatus === "loading" ? "Subscribing..." 
                : notifyStatus === "success" ? "Subscribed!" 
                : notifyStatus === "already" ? "Already subscribed" 
                : notifyStatus === "error" ? "Error, try again" 
                : "Notify me when ready"}
            </button>
            <Link
              href="/"
              className="font-label-md text-label-md px-6 py-3 rounded-full border-2 border-on-surface bg-surface text-on-surface shadow-[3px_3px_0px_#1c1a24] hover:shadow-[1px_1px_0px_#1c1a24] hover:translate-x-[1px] hover:translate-y-[1px] transition-all flex items-center gap-2"
            >
              <span className="material-symbols-outlined text-[18px]">arrow_back</span>
              Back to Home
            </Link>
          </div>

          {/* User info card */}
          <div className="mt-12 p-5 rounded-2xl border-2 border-on-surface bg-surface-container-lowest shadow-[4px_4px_0px_#1c1a24] w-full max-w-sm text-left space-y-3">
            <p className="font-label-sm text-label-sm uppercase tracking-wider text-on-surface-variant">
              Your Account
            </p>
            <div className="flex items-center gap-3">
              {user?.pictureUrl ? (
                <Image
                  src={user.pictureUrl}
                  alt={displayName}
                  width={40}
                  height={40}
                  className="w-10 h-10 rounded-full object-cover border-2 border-on-surface"
                />
              ) : (
                <div className="w-10 h-10 rounded-full bg-primary-container border-2 border-on-surface flex items-center justify-center font-bold text-label-lg text-on-surface">
                  {initials}
                </div>
              )}
              <div>
                <p className="font-label-md text-label-md text-on-surface">{displayName}</p>
                <p className="font-body-sm text-body-sm text-on-surface-variant">{user?.email}</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <div className="p-2.5 rounded-xl bg-surface-container border border-on-surface/20">
                <p className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">Role</p>
                <p className="font-label-md text-label-md text-on-surface capitalize">
                  {user?.occupation ?? (user?.oauthProvider === "google" ? "Google User" : "—")}
                </p>
              </div>
              <div className="p-2.5 rounded-xl bg-surface-container border border-on-surface/20">
                <p className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">Auth</p>
                <p className="font-label-md text-label-md text-on-surface capitalize">
                  {user?.oauthProvider === "google" ? "Google" : "Email"}
                </p>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

// ── Animated SVG Mascot (from the design file) ────────────────────────────────
function DashboardMascot() {
  return (
    <svg
      height="100%"
      width="100%"
      viewBox="0 0 500 420"
      xmlns="http://www.w3.org/2000/svg"
      style={{ background: "transparent", overflow: "visible" }}
    >
      <defs>
        <style>{`
          @keyframes floaty { 0%, 100% { transform: translateY(0px) rotate(0deg); } 50% { transform: translateY(-8px) rotate(1deg); } }
          @keyframes pencilWiggle { 0%, 100% { transform: rotate(0deg); } 25% { transform: rotate(-12deg); } 75% { transform: rotate(8deg); } }
          @keyframes steamPulse { 0% { opacity: 0.2; transform: translateY(0) scale(0.9); } 50% { opacity: 0.8; transform: translateY(-10px) scale(1.1); } 100% { opacity: 0.2; transform: translateY(-20px) scale(0.9); } }
          @keyframes blink { 0%, 90%, 100% { transform: scaleY(1); } 95% { transform: scaleY(0.1); } }
          @keyframes sparkle { 0%, 100% { transform: scale(0.8) rotate(0deg); opacity: 0.3; } 50% { transform: scale(1.2) rotate(45deg); opacity: 1; } }
          @keyframes gearSpin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }
          @keyframes paperSlide { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-4px); } }
          .char-body { animation: floaty 4s ease-in-out infinite; transform-origin: center bottom; }
          .arm-drawing { animation: pencilWiggle 1.8s ease-in-out infinite; transform-origin: 220px 240px; }
          .steam-1 { animation: steamPulse 2.8s ease-in-out infinite; transform-origin: center; }
          .steam-2 { animation: steamPulse 3.2s ease-in-out infinite 0.9s; transform-origin: center; }
          .eye-blink { animation: blink 4s infinite; transform-origin: center; }
          .sparkle-star { animation: sparkle 2.2s infinite ease-in-out; transform-origin: center; }
          .gear-turn { animation: gearSpin 8s linear infinite; transform-origin: center; }
          .paper-card { animation: paperSlide 3.5s ease-in-out infinite; }
        `}</style>
        <filter id="softShadow" width="130%" height="130%" x="-10%" y="-10%">
          <feDropShadow dx="0" dy="6" stdDeviation="6" floodColor="#5003c0" floodOpacity="0.12" />
        </filter>
      </defs>
      {/* Gear */}
      <g className="gear-turn" style={{ transformOrigin: "410px 80px" }}>
        <circle cx="410" cy="80" r="28" fill="#FFF8D6" stroke="#1E1926" strokeDasharray="6,4" strokeWidth="2.5" />
        <circle cx="410" cy="80" r="10" fill="#FFD51E" stroke="#1E1926" strokeWidth="2.5" />
      </g>
      {/* Sparkles */}
      <g className="sparkle-star" style={{ transformOrigin: "90px 110px" }}>
        <path d="M90,95 L93,106 L104,110 L93,114 L90,125 L87,114 L76,110 L87,106 Z" fill="#FFD51E" stroke="#1E1926" strokeWidth="2" />
      </g>
      <g className="sparkle-star" style={{ transformOrigin: "430px 180px", animationDelay: "1.1s" }}>
        <path d="M430,170 L432,177 L439,180 L432,183 L430,190 L428,183 L421,180 L428,177 Z" fill="#FF467A" stroke="#1E1926" strokeWidth="1.8" />
      </g>
      <g className="sparkle-star" style={{ transformOrigin: "70px 220px", animationDelay: "0.6s" }}>
        <path d="M70,212 L72,217 L78,220 L72,223 L70,228 L68,223 L62,220 L68,217 Z" fill="#5003C0" stroke="#1E1926" strokeWidth="1.8" />
      </g>
      {/* Cloud */}
      <g opacity="0.85" transform="translate(40, 50)">
        <path d="M30 40 C20 40 10 48 10 58 C10 68 20 75 35 75 C42 75 70 75 80 75 C92 75 100 66 100 55 C100 45 92 37 82 37 C80 27 70 20 58 20 C46 20 36 28 30 40 Z" fill="#F5EEFF" stroke="#1E1926" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" />
        <circle cx="46" cy="50" r="2.5" fill="#1E1926" />
        <circle cx="64" cy="50" r="2.5" fill="#1E1926" />
        <path d="M50 56 Q55 60 60 56" fill="none" stroke="#1E1926" strokeLinecap="round" strokeWidth="2" />
      </g>
      {/* Ground shadow */}
      <ellipse cx="250" cy="380" rx="190" ry="24" fill="#EAE0FF" opacity="0.6" />
      <ellipse cx="250" cy="378" rx="140" ry="14" fill="#DDD0FF" opacity="0.7" />
      {/* Coffee cup */}
      <g transform="translate(90, 310)">
        <rect x="0" y="20" width="34" height="42" rx="6" fill="#FFFFFF" stroke="#1E1926" strokeWidth="2.5" />
        <path d="M34 28 C42 28 44 44 34 46" fill="none" stroke="#1E1926" strokeLinecap="round" strokeWidth="2.5" />
        <rect x="5" y="32" width="24" height="8" rx="3" fill="#FFD51E" />
        <path className="steam-1" d="M12 14 Q8 6 13 0" fill="none" stroke="#AB03A9" strokeLinecap="round" strokeWidth="2" />
        <path className="steam-2" d="M22 16 Q26 8 20 2" fill="none" stroke="#5003C0" strokeLinecap="round" strokeWidth="2" />
      </g>
      {/* Paper card */}
      <g className="paper-card" transform="translate(340, 290)">
        <rect x="10" y="10" width="70" height="85" rx="5" fill="#FFFCEB" stroke="#1E1926" strokeWidth="2" transform="rotate(12 45 52)" />
        <rect x="0" y="0" width="72" height="88" rx="5" fill="#FFFFFF" stroke="#1E1926" strokeWidth="2.5" transform="rotate(-6 36 44)" />
        <rect x="8" y="12" width="40" height="6" rx="2" fill="#5003C0" transform="rotate(-6 36 44)" />
        <line x1="8" y1="26" x2="48" y2="26" stroke="#999" strokeLinecap="round" strokeWidth="2" transform="rotate(-6 36 44)" />
        <line x1="8" y1="36" x2="56" y2="36" stroke="#999" strokeLinecap="round" strokeWidth="2" transform="rotate(-6 36 44)" />
        <path d="M12 50 L16 54 L26 44" fill="none" stroke="#22C55E" strokeLinecap="round" strokeWidth="2.5" transform="rotate(-6 36 44)" />
        <line x1="30" y1="50" x2="58" y2="50" stroke="#1E1926" strokeLinecap="round" strokeWidth="2" transform="rotate(-6 36 44)" />
        <circle cx="50" cy="70" r="10" fill="#FFD51E" stroke="#1E1926" strokeWidth="1.8" transform="rotate(-6 36 44)" />
        <text x="44" y="74" fontFamily="sans-serif" fontSize="9" fontWeight="900" fill="#1E1926" transform="rotate(-6 36 44)">AI</text>
      </g>
      {/* Main character body */}
      <g className="char-body">
        <ellipse cx="245" cy="366" rx="65" ry="12" fill="#3D0075" opacity="0.25" />
        <path d="M 180 340 C 150 330 140 280 145 230 C 150 170 180 130 240 128 C 305 126 345 170 345 235 C 345 295 330 335 295 348 C 260 360 210 355 180 340 Z" fill="#FAF8F5" stroke="#1E1926" strokeLinejoin="round" strokeWidth="3.5" />
        <path d="M 175 250 C 170 290 200 335 250 335 C 300 335 325 295 325 250 C 310 270 280 285 245 285 C 210 285 185 270 175 250 Z" fill="#EFEBDE" opacity="0.6" />
        {/* Hat */}
        <g transform="translate(195, 60)">
          <ellipse cx="45" cy="68" rx="28" ry="10" fill="#1E1926" />
          <polygon points="45,30 96,52 45,74 -6,52" fill="#2A1B4E" stroke="#1E1926" strokeWidth="3" />
          <circle cx="45" cy="52" r="5" fill="#FFD51E" stroke="#1E1926" strokeWidth="2" />
          <path d="M 45 52 Q 20 68 18 84" fill="none" stroke="#FFD51E" strokeLinecap="round" strokeWidth="2.5" />
          <polygon points="14,84 22,84 20,96 16,96" fill="#FFD51E" stroke="#1E1926" strokeWidth="1.5" />
        </g>
        {/* Eyes */}
        <g className="eye-blink" style={{ transformOrigin: "208px 200px" }}>
          <ellipse cx="208" cy="200" rx="26" ry="30" fill="#FFFFFF" stroke="#1E1926" strokeWidth="3.5" />
          <ellipse cx="214" cy="210" rx="15" ry="17" fill="#1E1926" />
          <circle cx="210" cy="204" r="5" fill="#FFFFFF" />
          <circle cx="221" cy="216" r="2.5" fill="#FFFFFF" />
        </g>
        <g className="eye-blink" style={{ transformOrigin: "268px 200px" }}>
          <ellipse cx="268" cy="200" rx="26" ry="30" fill="#FFFFFF" stroke="#1E1926" strokeWidth="3.5" />
          <ellipse cx="264" cy="210" rx="15" ry="17" fill="#1E1926" />
          <circle cx="260" cy="204" r="5" fill="#FFFFFF" />
          <circle cx="271" cy="216" r="2.5" fill="#FFFFFF" />
        </g>
        {/* Blush */}
        <ellipse cx="178" cy="236" rx="10" ry="6" fill="#FF467A" opacity="0.45" />
        <ellipse cx="298" cy="236" rx="10" ry="6" fill="#FF467A" opacity="0.45" />
        {/* Mouth */}
        <path d="M 232 238 Q 238 244 246 238" fill="none" stroke="#1E1926" strokeLinecap="round" strokeWidth="3" />
        <path d="M 240 240 Q 244 252 248 244" fill="#FF467A" stroke="#1E1926" strokeWidth="1.5" />
        {/* Feet */}
        <ellipse cx="190" cy="352" rx="20" ry="10" fill="#FAF8F5" stroke="#1E1926" strokeWidth="3" transform="rotate(-5 190 352)" />
        <ellipse cx="295" cy="352" rx="20" ry="10" fill="#FAF8F5" stroke="#1E1926" strokeWidth="3" transform="rotate(5 295 352)" />
        {/* Left arm */}
        <path d="M 160 255 C 150 280 170 305 195 305" fill="none" stroke="#1E1926" strokeLinecap="round" strokeWidth="3.5" />
        {/* Right arm + pencil */}
        <g className="arm-drawing">
          <path d="M 285 245 C 310 255 315 285 295 305" fill="none" stroke="#1E1926" strokeLinecap="round" strokeWidth="3.5" />
          <g transform="translate(285, 260) rotate(45)">
            <rect x="0" y="0" width="14" height="60" rx="2" fill="#FFD51E" stroke="#1E1926" strokeWidth="2.5" />
            <rect x="0" y="-12" width="14" height="12" rx="3" fill="#FF467A" stroke="#1E1926" strokeWidth="2.5" />
            <rect x="0" y="-3" width="14" height="4" fill="#CBD5E1" stroke="#1E1926" strokeWidth="1.5" />
            <polygon points="0,60 14,60 7,74" fill="#FEE2E2" stroke="#1E1926" strokeWidth="2" />
            <polygon points="4,68 10,68 7,74" fill="#1E1926" />
          </g>
          <circle cx="295" cy="285" r="9" fill="#FAF8F5" stroke="#1E1926" strokeWidth="2.5" />
        </g>
        {/* Work in Progress badge */}
        <g filter="url(#softShadow)" transform="translate(230, 95)">
          <rect x="0" y="0" width="175" height="36" rx="18" fill="#5003C0" stroke="#FFD51E" strokeWidth="2" />
          <circle cx="18" cy="18" r="5" fill="#FFD51E">
            <animate attributeName="opacity" dur="1.5s" repeatCount="indefinite" values="1;0.4;1" />
          </circle>
          <text x="32" y="22" fill="#FFFFFF" fontFamily="sans-serif" fontSize="11.5" fontWeight="700" letterSpacing="0.2">WORK IN PROGRESS</text>
          <polygon points="30,36 38,44 44,36" fill="#5003C0" />
        </g>
      </g>
    </svg>
  );
}
