"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000";

interface AuthUser {
  id: string;
  username: string;
  email: string;
  pictureUrl: string | null;
  occupation: string | null;
  oauthProvider: string;
  createdAt: string;
  lastLoggedInAt: string | null;
}

export default function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const isAuthPage = pathname === "/auth";
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);

  useEffect(() => {
    const accessToken = localStorage.getItem("accessToken");
    setIsLoggedIn(!!accessToken);
    
    if (accessToken) {
      fetch(`${API}/api/auth/me`, {
        headers: { Authorization: `Bearer ${accessToken}` },
        credentials: "include",
      })
        .then((r) => r.json())
        .then((json) => {
          if (json?.data?.user) {
            setUser(json.data.user);
          }
        })
        .catch(() => {});
    }
  }, [pathname]);

  const handleLogout = async () => {
    const accessToken = localStorage.getItem("accessToken");
    await fetch(`${API}/api/auth/logout`, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken ?? ""}` },
      credentials: "include",
    });
    localStorage.removeItem("accessToken");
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

  return (
    <header className="fixed top-0 left-0 right-0 w-full z-50 bg-[#5003C0] shadow-[0_4px_0_#1c1a24]">
      <div className="h-20 max-w-[1280px] mx-auto px-6 lg:px-12 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <a
            href="/"
            className="flex items-center gap-3 bg-surface-container-lowest/10 px-3 py-1.5 rounded-full border-2 border-surface-container-lowest/20 hover:opacity-80 transition-opacity"
          >
            <img
              alt="Profile"
              className="w-8 h-8 rounded-full object-cover ring-2 ring-primary-container"
              src="/doodle.png"
            />
            <span className="font-headline-sm text-headline-sm text-on-secondary font-semibold tracking-tight">
              Proctora
            </span>
          </a>
        </div>
        <div className="flex items-center gap-4">
          {isAuthPage ? (
            <a
              className="font-label-lg text-label-lg bg-primary-container text-on-background px-6 py-2.5 rounded-full border-2 border-on-background shadow-[3px_3px_0px_#1c1a24] hover:shadow-[1px_1px_0px_#1c1a24] hover:translate-x-[2px] hover:translate-y-[2px] transition-all"
              href="/"
            >
              Main Landing Page
            </a>
          ) : isLoggedIn ? (
            <div className="flex items-center gap-2 cursor-pointer pl-2">
              {user?.pictureUrl ? (
                <img
                  src={user.pictureUrl}
                  alt={displayName}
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
              <button
                onClick={handleLogout}
                className="ml-1 flex items-center gap-1 font-label-sm text-label-sm text-white/70 hover:text-white transition-colors"
                title="Logout"
              >
                <span className="material-symbols-outlined text-[18px]">logout</span>
              </button>
            </div>
          ) : (
            <>
              <a
                className="font-label-lg text-label-lg text-on-secondary hover:text-primary-container px-4 py-2 transition-colors"
                href="/auth?tab=login"
              >
                Log In
              </a>
              <a
                className="font-label-lg text-label-lg bg-primary-container text-on-background px-6 py-2.5 rounded-full border-2 border-on-background shadow-[3px_3px_0px_#1c1a24] hover:shadow-[1px_1px_0px_#1c1a24] hover:translate-x-[2px] hover:translate-y-[2px] transition-all"
                href="/auth?tab=signup"
              >
                Sign Up Free
              </a>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
