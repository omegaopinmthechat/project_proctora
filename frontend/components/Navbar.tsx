"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Orbling } from "@/components/orbling";
import { clearAccessToken, consumeTokenFromHash } from "../lib/auth";
import { ApiError, getValidToken } from "../lib/api";
import {
  AI_CONVERSATIONS_CHANGED_EVENT,
  aiApi,
  type AiConversationSummary,
} from "../lib/aiApi";
import { authApi } from "../lib/quizApi";
import type { AuthUser } from "../lib/types";

type NavItem = {
  href: string;
  label: string;
  subtitle?: string;
  icon: string;
};

const PRIMARY_NAV_ITEMS: NavItem[] = [
  { href: "/dashboard/quizzes", label: "My Quizzes", icon: "quiz" },
  { href: "/quizzes", label: "Browse Quizzes", icon: "explore" },
  { href: "/dashboard/attempts", label: "My Attempts", icon: "history" },
  {
    href: "/dashboard/ai",
    label: "Quillix",
    subtitle: "AI Chatbot",
    icon: "auto_awesome",
  },
];

export default function Navbar({ children }: { children?: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const isAuthPage = pathname === "/auth";
  const isExamSurface = /^\/(attempts|exam)\/[^/]+$/.test(pathname ?? "");
  const [checkingSession, setCheckingSession] = useState(true);
  const hasCheckedOnceRef = useRef(false);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [recentChats, setRecentChats] = useState<AiConversationSummary[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  // "auto" starts open on PC (>= md) and closed on mobile (< md) with zero SSR mismatch.
  const [menuMode, setMenuMode] = useState<"auto" | "open" | "closed">("auto");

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

  useEffect(() => {
    const syncActiveChat = () => {
      if (typeof window === "undefined") return;
      if (!window.location.pathname.startsWith("/dashboard/ai")) {
        setActiveChatId(null);
        return;
      }
      const cid = new URLSearchParams(window.location.search).get("c");
      setActiveChatId(cid);
    };

    const loadRecentChats = () => {
      syncActiveChat();
      if (!isLoggedIn || isAuthPage || !pathname?.startsWith("/dashboard/ai")) return;
      aiApi
        .listConversations(1, 12, true)
        .then((res) => {
          setRecentChats(res.data ?? []);
        })
        .catch(() => {
          // Leave existing recents intact on transient network failure.
        });
    };

    const timer = window.setTimeout(loadRecentChats, 0);
    window.addEventListener(AI_CONVERSATIONS_CHANGED_EVENT, loadRecentChats);
    window.addEventListener("popstate", syncActiveChat);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(AI_CONVERSATIONS_CHANGED_EVENT, loadRecentChats);
      window.removeEventListener("popstate", syncActiveChat);
    };
  }, [isLoggedIn, isAuthPage, pathname]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && typeof window !== "undefined" && window.innerWidth < 768) {
        setMenuMode("closed");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const handleLogout = async () => {
    try {
      await authApi.logout();
    } catch {
      // Ignore logout network failure; clear local session regardless
    }
    clearAccessToken();
    setIsLoggedIn(false);
    setUser(null);
    setMenuMode("auto");
    router.replace("/auth?tab=login");
  };

  const handleToggleHamburger = () => {
    const isDesktop = typeof window !== "undefined" && window.innerWidth >= 768;
    setMenuMode((prev) => {
      const currentlyOpen = prev === "open" || (prev === "auto" && isDesktop);
      return currentlyOpen ? "closed" : "open";
    });
  };

  const closeOnMobile = () => {
    if (typeof window !== "undefined" && window.innerWidth < 768) {
      setMenuMode("closed");
    }
  };

  if (isExamSurface) {
    return <div className="flex-1 flex flex-col min-w-0">{children}</div>;
  }

  const showMemberMenu = !checkingSession && !isAuthPage && isLoggedIn;
  const mobileBackdropOpen = showMemberMenu && menuMode === "open";

  const sidebarTranslateClass =
    menuMode === "closed"
      ? "-translate-x-full"
      : menuMode === "open"
        ? "translate-x-0"
        : "-translate-x-full md:translate-x-0";

  const contentShiftClass =
    showMemberMenu && menuMode !== "closed" ? "md:pl-64" : "pl-0";

  const displayName = user?.username ?? user?.email ?? "Scholar";
  const initials = displayName
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const isNavItemActive = (href: string) =>
    href === "/dashboard" ? pathname === "/dashboard" : Boolean(pathname?.startsWith(href));

  const sidebarLinkClass = (href: string) => {
    const active = isNavItemActive(href);
    return `w-full px-3.5 py-2.5 rounded-xl font-label-md text-label-md flex items-center gap-3 transition-all border-2 ${
      active
        ? "bg-primary-container text-on-background border-on-surface shadow-[3px_3px_0px_#1c1a24] font-bold"
        : "text-on-surface border-transparent hover:bg-surface-container hover:border-on-surface/30"
    }`;
  };

  return (
    <>
      <header
        className={`fixed top-0 left-0 right-0 w-full z-50 bg-[#5003C0] shadow-[0_4px_0_#1c1a24] ${
          checkingSession ? "pointer-events-none select-none" : ""
        }`}
      >
        <div className="h-20 w-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {showMemberMenu && (
              <button
                type="button"
                onClick={handleToggleHamburger}
                aria-controls="proctora-left-sidebar"
                aria-label="Toggle navigation sidebar"
                title="Toggle sidebar"
                className="w-10 h-10 rounded-xl bg-surface-container-lowest/15 text-white border-2 border-surface-container-lowest/30 hover:bg-primary-container hover:text-on-background hover:border-on-background transition-all flex items-center justify-center cursor-pointer flex-shrink-0"
              >
                {menuMode === "open" ? (
                  <>
                    <span className="inline-flex md:hidden items-center justify-center">
                      <span className="material-symbols-outlined text-[22px] leading-none">
                        close
                      </span>
                    </span>
                    <span className="hidden md:inline-flex items-center justify-center">
                      <span className="material-symbols-outlined text-[22px] leading-none">
                        menu_open
                      </span>
                    </span>
                  </>
                ) : menuMode === "closed" ? (
                  <span className="material-symbols-outlined text-[22px] leading-none">menu</span>
                ) : (
                  <>
                    <span className="inline-flex md:hidden items-center justify-center">
                      <span className="material-symbols-outlined text-[22px] leading-none">
                        menu
                      </span>
                    </span>
                    <span className="hidden md:inline-flex items-center justify-center">
                      <span className="material-symbols-outlined text-[22px] leading-none">
                        menu_open
                      </span>
                    </span>
                  </>
                )}
              </button>
            )}

            <Link
              aria-disabled={checkingSession}
              href="/"
              onClick={closeOnMobile}
              className="flex items-center gap-2 sm:gap-3 bg-surface-container-lowest/10 px-2.5 sm:px-3 py-1.5 rounded-full border-2 border-surface-container-lowest/20 hover:opacity-80 transition-opacity flex-shrink-0"
              tabIndex={checkingSession ? -1 : undefined}
            >
              <Image
                alt="Profile"
                className="w-7 h-7 sm:w-8 sm:h-8 rounded-full object-cover ring-2 ring-primary-container"
                width={32}
                height={32}
                src="/doodle.png"
              />
              <span className="font-headline-sm text-base sm:text-headline-sm text-on-secondary font-semibold tracking-tight">
                Proctora
              </span>
            </Link>
          </div>

          <div className="flex items-center gap-2 sm:gap-4 flex-shrink-0">
            {checkingSession ? (
              <div aria-hidden="true" className="flex items-center gap-3 animate-pulse">
                <div className="hidden sm:block h-9 w-24 rounded-full bg-white/15" />
                <div className="h-10 w-24 sm:w-32 rounded-full bg-primary-container/50 border-2 border-on-background/30" />
              </div>
            ) : isAuthPage ? (
              <Link
                className="font-label-lg text-sm sm:text-label-lg bg-primary-container text-on-background px-4 sm:px-6 py-2 sm:py-2.5 rounded-full border-2 border-on-background shadow-[3px_3px_0px_#1c1a24] hover:shadow-[1px_1px_0px_#1c1a24] hover:translate-x-[2px] hover:translate-y-[2px] transition-all whitespace-nowrap"
                href="/"
              >
                Main Landing Page
              </Link>
            ) : isLoggedIn ? (
              <div className="flex items-center gap-2 sm:gap-3 pl-1 sm:pl-2">
                <Link
                  href="/dashboard"
                  onClick={closeOnMobile}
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
                  <span className="hidden sm:inline-block font-label-md text-label-md text-white/90">
                    @{displayName.split(" ")[0].toLowerCase()}
                  </span>
                </Link>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 sm:gap-3">
                <Link
                  className="font-label-lg text-sm sm:text-label-lg text-on-secondary hover:text-primary-container px-2.5 sm:px-4 py-2 transition-colors whitespace-nowrap"
                  href="/auth?tab=login"
                >
                  Log In
                </Link>
                <Link
                  className="font-label-lg text-sm sm:text-label-lg bg-primary-container text-on-background px-3.5 sm:px-6 py-2 sm:py-2.5 rounded-full border-2 border-on-background shadow-[3px_3px_0px_#1c1a24] hover:shadow-[1px_1px_0px_#1c1a24] hover:translate-x-[2px] hover:translate-y-[2px] transition-all whitespace-nowrap"
                  href="/auth?tab=signup"
                >
                  Sign Up Free
                </Link>
              </div>
            )}
          </div>
        </div>
      </header>

      {mobileBackdropOpen && (
        <div
          aria-hidden="true"
          onClick={() => setMenuMode("closed")}
          className="fixed inset-0 top-20 z-30 bg-on-surface/40 backdrop-blur-[1px] md:hidden"
        />
      )}

      {showMemberMenu && (
        <aside
          id="proctora-left-sidebar"
          aria-label="Sidebar Navigation"
          className={`fixed top-20 left-0 bottom-0 w-64 max-w-[82vw] z-40 bg-surface-container-lowest border-r-2 border-on-surface shadow-[4px_0_0_rgba(28,26,36,0.12)] flex flex-col justify-between transition-transform duration-200 ease-out ${sidebarTranslateClass}`}
        >
          <div className="flex-1 flex flex-col min-h-0">
            <div className="px-4 py-3 border-b border-outline-variant/60 flex items-center justify-between">
              <span className="font-label-sm text-label-sm uppercase tracking-wider text-on-surface-variant font-bold">
                Workspace
              </span>
              <button
                type="button"
                onClick={() => setMenuMode("closed")}
                aria-label="Close sidebar"
                title="Close sidebar"
                className="w-7 h-7 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container flex items-center justify-center cursor-pointer transition-colors"
              >
                <span className="material-symbols-outlined text-[18px]">chevron_left</span>
              </button>
            </div>

            <nav className="flex-1 overflow-y-auto px-3 py-4 flex flex-col gap-2">
              {PRIMARY_NAV_ITEMS.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={closeOnMobile}
                  className={sidebarLinkClass(item.href)}
                >
                  {item.href === "/dashboard/ai" ? (
                    <Orbling
                      kind="jelly"
                      mood={pathname?.startsWith("/dashboard/ai") ? "waiting" : "idle"}
                      size={22}
                      theme="light"
                    />
                  ) : (
                    <span className="material-symbols-outlined text-[20px]">{item.icon}</span>
                  )}
                  <div className="flex flex-col min-w-0">
                    <span className="truncate leading-tight">{item.label}</span>
                    {item.subtitle && (
                      <span className="text-[11px] font-normal text-on-surface-variant truncate leading-tight">
                        {item.subtitle}
                      </span>
                    )}
                  </div>
                </Link>
              ))}

              <Link
                href="/dashboard"
                onClick={closeOnMobile}
                className={sidebarLinkClass("/dashboard")}
              >
                <span className="material-symbols-outlined text-[20px]">dashboard</span>
                <span>Dashboard</span>
              </Link>

              {Boolean(pathname?.startsWith("/dashboard/ai")) && (
                <>
                  <div className="my-2 border-t border-outline-variant/60" />

                  <div className="flex flex-col gap-2 pt-1">
                    <Link
                      href="/dashboard/ai"
                      onClick={() => {
                        setActiveChatId(null);
                        closeOnMobile();
                      }}
                      className="w-full bg-secondary text-on-secondary border-2 border-on-surface rounded-full py-2 px-3 flex items-center justify-center gap-1.5 font-label-sm text-label-sm shadow-[2px_2px_0px_#1c1a24] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[1px_1px_0px_#1c1a24] transition-all"
                    >
                      <span className="material-symbols-outlined text-[17px]">add</span>
                      <span>New Chat</span>
                    </Link>

                    <div className="px-1.5 pt-1 flex items-center justify-between">
                      <span className="font-label-sm text-[11px] uppercase tracking-wider text-on-surface-variant font-bold">
                        Recent Conversations
                      </span>
                    </div>

                    {recentChats.length === 0 ? (
                      <div className="rounded-xl border-2 border-dashed border-outline-variant bg-surface-container-low/70 p-3 text-center">
                        <span className="material-symbols-outlined text-on-surface-variant text-[20px] block mb-0.5">
                          forum
                        </span>
                        <p className="font-body-sm text-[12px] text-on-surface-variant">
                          No conversations yet
                        </p>
                      </div>
                    ) : (
                      <div className="flex flex-col gap-1">
                        {recentChats.map((chat) => {
                          const isActive = activeChatId === chat.id;
                          const displayTitle =
                            chat.title
                              ?.replace(
                                /\s*\((?:confirm|cancel|select|text)[^)]*\)/gi,
                                "",
                              )
                              .replace(/\[(?:confirm|cancel|select|text):[^\]]*\]/gi, "")
                              .trim() || "Untitled quiz chat";
                          return (
                            <Link
                              key={chat.id}
                              href={`/dashboard/ai?c=${chat.id}`}
                              onClick={() => {
                                setActiveChatId(chat.id);
                                closeOnMobile();
                              }}
                              className={`w-full text-left px-3 py-2 rounded-xl flex items-center gap-2 transition-all border-2 ${
                                isActive
                                  ? "bg-primary-container text-on-primary-fixed border-on-surface shadow-[2px_2px_0px_#1c1a24] font-label-sm font-bold"
                                  : "bg-transparent text-on-surface border-transparent hover:bg-surface-container hover:border-on-surface/20 font-body-sm text-[13px]"
                              }`}
                              title={displayTitle}
                            >
                              <span className="truncate">{displayTitle}</span>
                            </Link>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </>
              )}
            </nav>
          </div>

          <div className="p-3 border-t border-outline-variant/60 bg-surface-container-low flex items-center justify-between gap-2">
            <Link
              href="/dashboard"
              onClick={closeOnMobile}
              className="flex items-center gap-2 min-w-0 hover:opacity-80 transition-opacity"
            >
              {user?.pictureUrl ? (
                <Image
                  src={user.pictureUrl}
                  alt={displayName}
                  width={32}
                  height={32}
                  className="w-8 h-8 rounded-full object-cover border border-on-surface flex-shrink-0"
                />
              ) : (
                <div className="w-8 h-8 rounded-full bg-primary-container border border-on-surface text-on-background font-bold text-label-sm flex items-center justify-center flex-shrink-0">
                  {initials}
                </div>
              )}
              <span className="font-label-sm text-label-sm text-on-surface truncate">
                @{displayName.split(" ")[0].toLowerCase()}
              </span>
            </Link>

            <button
              type="button"
              onClick={() => void handleLogout()}
              className="px-2.5 py-1.5 rounded-full border border-on-surface bg-surface-container-lowest hover:bg-error-container hover:text-on-error-container font-label-sm text-label-sm flex items-center gap-1 cursor-pointer flex-shrink-0 transition-colors"
              title="Logout"
            >
              <span className="material-symbols-outlined text-[16px]">logout</span>
              <span>Logout</span>
            </button>
          </div>
        </aside>
      )}

      <div
        className={`flex-1 flex flex-col min-w-0 transition-[padding] duration-200 ease-out ${contentShiftClass}`}
      >
        {children}
      </div>
    </>
  );
}
