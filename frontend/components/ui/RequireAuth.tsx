"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { consumeTokenFromHash } from "../../lib/auth";
import { getValidToken } from "../../lib/api";
import { LoadingState } from "./StateViews";

export default function RequireAuth({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    consumeTokenFromHash();

    getValidToken().then((token) => {
      if (!active) return;
      if (!token) {
        const next = encodeURIComponent(pathname || "/dashboard");
        router.replace(`/auth?tab=login&next=${next}`);
        return;
      }
      setReady(true);
    });

    return () => {
      active = false;
    };
  }, [pathname, router]);

  if (!ready) {
    return (
      <div className="min-h-screen bg-surface pt-24 flex items-center justify-center">
        <LoadingState label="Verifying session..." />
      </div>
    );
  }

  return <>{children}</>;
}
