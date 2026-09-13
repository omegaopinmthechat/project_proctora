"use client";

import { usePathname } from "next/navigation";

export default function Navbar() {
  const pathname = usePathname();
  const isAuthPage = pathname === "/auth";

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
