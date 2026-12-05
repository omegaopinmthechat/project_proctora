"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { clearAccessToken, consumeTokenFromHash } from "../lib/auth";
import { ApiError, getValidToken } from "../lib/api";
import { authApi } from "../lib/quizApi";
import type { AuthUser } from "../lib/types";

export default function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const isAuthPage = pathname === "/auth";
  const isExamSurface = /^\/(attempts|exam)\/[^/]+$/.test(pathname ?? "");
  const [checkingSession, setCheckingSession] = useState(true);
  const hasCheckedOnceRef = useRef(false);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);

  useEffect(() => {
    let active = true;
    consumeTokenFromHash();

    getValidToken()
      .then(async (token) => {
        if (!active) return;
        if (!token) {
          setIsLoggedIn(false);
          setUser(null);
          return;
        }
        setIsLoggedIn(true);
        try {
          const res = await authApi.me(true);
          if (active && res?.user) {
            setUser(res.user);
          }
        } catch (err) {
          if (!active) return;
          if (err instanceof ApiError && err.code === "SESSION_CHECK_FAILED") {
            return;
          }
          setIsLoggedIn(false);
          setUser(null);
        }
      })
      .catch(() => {
        // Passive check: keep last known user/session state on SessionCheckFailed
      })
      .finally(() => {
        if (!active) return;
        if (!hasCheckedOnceRef.current) {
          hasCheckedOnceRef.current = true;
          setCheckingSession(false);
        }
      });

    return () => {
      active = false;
    };
  }, [pathname]);

  const handleLogout = async () => {
    try {
      await authApi.logout();
    } catch {
      // Ignore logout network failure; clear local session regardless
    }
    clearAccessToken();
    setIsLoggedIn(false);
    setUser(null);
    router.replace("/auth?tab=login");
  };

  const displayName = user?.username ?? user?.email ?? "Scholar";
  const initials = displayName
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const navLinkClass = (href: string) =>
    `font-label-md text-label-md px-3 py-1.5 rounded-full transition-colors ${
      pathname?.startsWith(href)
        ? "bg-primary-container text-on-background font-bold"
        : "text-white/90 hover:text-primary-container"
    }`;

  if (isExamSurface) {
    return null;
  }

  return (
    <header
      className={`fixed top-0 left-0 right-0 w-full z-50 bg-[#5003C0] shadow-[0_4px_0_#1c1a24] ${
        checkingSession ? "pointer-events-none select-none" : ""
      }`}
    >
      <div className="h-20 max-w-[1280px] mx-auto px-6 lg:px-12 flex items-center justify-between gap-4">
        <div className="flex items-center gap-6">
          <Link
            aria-disabled={checkingSession}
            href="/"
            className="flex items-center gap-3 bg-surface-container-lowest/10 px-3 py-1.5 rounded-full border-2 border-surface-container-lowest/20 hover:opacity-80 transition-opacity"
            tabIndex={checkingSession ? -1 : undefined}
          >
            <Image
              alt="Profile"
              className="w-8 h-8 rounded-full object-cover ring-2 ring-primary-container"
              width={32}
              height={32}
              src="/doodle.png"
            />
            <span className="font-headline-sm text-headline-sm text-on-secondary font-semibold tracking-tight">
              Proctora
            </span>
          </Link>

          {!checkingSession && !isAuthPage && isLoggedIn && (
            <nav aria-label="Primary" className="hidden md:flex items-center gap-2">
              <Link href="/dashboard/quizzes" className={navLinkClass("/dashboard/quizzes")}>
                My Quizzes
              </Link>
              <Link href="/quizzes" className={navLinkClass("/quizzes")}>
                Browse Quizzes
              </Link>
              <Link href="/dashboard/attempts" className={navLinkClass("/dashboard/attempts")}>
                My Attempts
              </Link>
            </nav>
          )}
        </div>

        <div className="flex items-center gap-4">
          {checkingSession ? (
            <div aria-hidden="true" className="flex items-center gap-3 animate-pulse">
              <div className="hidden sm:block h-9 w-24 rounded-full bg-white/15" />
              <div className="h-10 w-32 rounded-full bg-primary-container/50 border-2 border-on-background/30" />
            </div>
          ) : isAuthPage ? (
            <Link
              className="font-label-lg text-label-lg bg-primary-container text-on-background px-6 py-2.5 rounded-full border-2 border-on-background shadow-[3px_3px_0px_#1c1a24] hover:shadow-[1px_1px_0px_#1c1a24] hover:translate-x-[2px] hover:translate-y-[2px] transition-all"
              href="/"
            >
              Main Landing Page
            </Link>
          ) : isLoggedIn ? (
            <div className="flex items-center gap-3 pl-2">
              <Link
                href="/dashboard"
                className="flex items-center gap-2 hover:opacity-85 transition-opacity"
              >
                {user?.pictureUrl ? (
                  <Image
                    src={user.pictureUrl}
                    alt={displayName}
                    width={32}
                    height={32}
                    className="w-8 h-8 rounded-full object-cover border-2 border-white/30"
                  />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-primary-container text-on-surface font-bold text-label-md flex items-center justify-center">
                    {initials}
                  </div>
                )}
                <span className="hidden lg:inline-block font-label-md text-label-md text-white/90">
                  @{displayName.split(" ")[0].toLowerCase()}
                </span>
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="ml-1 flex items-center gap-1 font-label-sm text-label-sm text-white/75 hover:text-white transition-colors cursor-pointer"
                title="Logout"
              >
                <span className="material-symbols-outlined text-[18px]">logout</span>
              </button>
            </div>
          ) : (
            <>
              <Link
                className="font-label-lg text-label-lg text-on-secondary hover:text-primary-container px-4 py-2 transition-colors"
                href="/auth?tab=login"
              >
                Log In
              </Link>
              <Link
                className="font-label-lg text-label-lg bg-primary-container text-on-background px-6 py-2.5 rounded-full border-2 border-on-background shadow-[3px_3px_0px_#1c1a24] hover:shadow-[1px_1px_0px_#1c1a24] hover:translate-x-[2px] hover:translate-y-[2px] transition-all"
                href="/auth?tab=signup"
              >
                Sign Up Free
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
