"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { consumeTokenFromHash } from "../../lib/auth";
import { SessionCheckFailed, getValidToken } from "../../lib/api";
import { ErrorState, LoadingState } from "./StateViews";

export default function RequireAuth({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [status, setStatus] = useState<"checking" | "ready" | "error">("checking");
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    let active = true;
    consumeTokenFromHash();

    getValidToken()
      .then((token) => {
        if (!active) return;
        if (!token) {
          const next = encodeURIComponent(pathname || "/dashboard");
          router.replace(`/auth?tab=login&next=${next}`);
          return;
        }
        setStatus("ready");
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof SessionCheckFailed) {
          setStatus("error");
          return;
        }
        const next = encodeURIComponent(pathname || "/dashboard");
        router.replace(`/auth?tab=login&next=${next}`);
      });

    return () => {
      active = false;
    };
  }, [pathname, router, retryCount]);

  if (status === "error") {
    return (
      <div className="min-h-screen bg-surface pt-24 px-4 flex items-center justify-center">
        <div className="max-w-md w-full">
          <ErrorState
            message="Couldn't verify your session. Check your connection and retry."
            onRetry={() => {
              setStatus("checking");
              setRetryCount((c) => c + 1);
            }}
          />
        </div>
      </div>
    );
  }

  if (status !== "ready") {
    return (
      <div className="min-h-screen bg-surface pt-24 flex items-center justify-center">
        <LoadingState label="Verifying session..." />
      </div>
    );
  }

  return <>{children}</>;
}
