"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import DoodleBackground from "../ui/DoodleBackground";
import EnforcementStatusScreen from "./EnforcementStatusScreen";
import { EXAM_LOCK_POLL_MS } from "../../lib/enforcement/constants";
import { openExamTab } from "../../lib/enforcement/launcher";
import { getValidToken } from "../../lib/api";
import { quizTakerApi } from "../../lib/quizApi";
import type { ActiveExam } from "../../lib/types";

export default function ExamLockGuard({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();

  const isExemptRoute =
    Boolean(pathname?.startsWith("/exam")) || Boolean(pathname?.startsWith("/auth"));

  const [activeExam, setActiveExam] = useState<ActiveExam | null>(null);
  const [popupBlocked, setPopupBlocked] = useState(false);
  const lastActiveRef = useRef<ActiveExam | null>(null);

  const pollActiveExam = useCallback(async () => {
    if (isExemptRoute) return;
    try {
      const token = await getValidToken();
      if (!token) {
        // Logged out cleanly: clear local lock state without redirecting.
        lastActiveRef.current = null;
        setActiveExam(null);
        setPopupBlocked(false);
        return;
      }

      const res = await quizTakerApi.getActiveAttempt(true);
      if (res.active) {
        lastActiveRef.current = res.active;
        setActiveExam(res.active);
      } else {
        const previous = lastActiveRef.current;
        if (previous) {
          lastActiveRef.current = null;
          setActiveExam(null);
          setPopupBlocked(false);
          router.replace(`/attempts/${previous.attemptId}/result`);
        }
      }
    } catch {
      // §6.4: poll failures (network/5xx/503) never unblock and never redirect.
    }
  }, [isExemptRoute, router]);

  useEffect(() => {
    if (isExemptRoute) return;

    const initialTimer = window.setTimeout(() => {
      void pollActiveExam();
    }, 0);

    const intervalId = window.setInterval(() => {
      void pollActiveExam();
    }, EXAM_LOCK_POLL_MS);

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void pollActiveExam();
      }
    };
    const onFocus = () => {
      void pollActiveExam();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", onFocus);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onFocus);
    };
  }, [isExemptRoute, pollActiveExam]);

  useEffect(() => {
    if (isExemptRoute || !activeExam) return;
    const fastIntervalId = window.setInterval(() => {
      void pollActiveExam();
    }, 2000);
    return () => window.clearInterval(fastIntervalId);
  }, [activeExam, isExemptRoute, pollActiveExam]);

  const handleOpenExamAgain = () => {
    if (!activeExam) return;
    const opened = openExamTab(activeExam.quizSlug);
    if (!opened) {
      setPopupBlocked(true);
      return;
    }
    setPopupBlocked(false);
  };

  if (!isExemptRoute && activeExam) {
    return (
      <DoodleBackground className="min-h-screen pt-28 pb-16 px-4 sm:px-6">
        {popupBlocked ? (
          <EnforcementStatusScreen
            kind="POPUP_BLOCKED"
            quizSlug={activeExam.quizSlug}
            onRetry={handleOpenExamAgain}
          />
        ) : (
          <EnforcementStatusScreen
            kind="LAUNCHER_BLOCKED"
            quizSlug={activeExam.quizSlug}
            onOpenExamTab={handleOpenExamAgain}
          />
        )}
      </DoodleBackground>
    );
  }

  return <>{children}</>;
}
