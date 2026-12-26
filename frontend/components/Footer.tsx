"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export default function Footer() {
  const pathname = usePathname();
  const isExamSurface = /^\/(attempts|exam)\/[^/]+$/.test(pathname ?? "");
  const isAiChatPage = Boolean(pathname?.startsWith("/dashboard/ai"));

  if (isExamSurface || isAiChatPage) {
    return null;
  }

  return (
    <footer className="w-full bg-surface-container-low border-t-2 border-on-background/10 py-16 mt-auto">
      <div className="max-w-[1280px] mx-auto px-6 lg:px-12">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-8 pb-12 border-b border-outline-variant/40">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <span className="font-headline-md text-headline-md text-secondary font-bold tracking-tight">
                Proctora
              </span>
              <span className="font-label-sm text-label-sm uppercase px-2.5 py-0.5 rounded-full bg-primary-container text-on-background border border-on-background font-bold">
                AI Integrity Engine
              </span>
            </div>
            <p className="font-body-sm text-body-sm text-on-surface-variant max-w-md">
              Empowering, transparent, and empathetic academic evaluations
              designed to uphold scholarly dignity without dystopian friction.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-8">
            <Link
              className="font-label-md text-label-md text-on-surface-variant hover:text-secondary transition-colors"
              data-path="privacy-policy"
              href="/"
            >
              Integrity Charter
            </Link>
            <Link
              className="font-label-md text-label-md text-on-surface-variant hover:text-secondary transition-colors"
              data-path="terms"
              href="/"
            >
              Student Rights
            </Link>
          </div>
        </div>
        <div className="pt-8 flex flex-col md:flex-row items-center justify-between gap-4 text-on-surface-variant">
          <div className="font-body-sm text-body-sm">
            © 2026 CLM
          </div>
        </div>
      </div>
    </footer>
  );
}
