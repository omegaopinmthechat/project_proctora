"use client";

import { useEffect, useState } from "react";
import { serviceStatusApi, type ServiceKey } from "../../lib/serviceStatus";
import ServiceDownView from "./ServiceDownView";

export default function ServiceGate({
  service,
  children,
}: {
  service: ServiceKey;
  children: React.ReactNode;
}) {
  const [status, setStatus] = useState<"checking" | "up" | "down">("checking");
  const [reason, setReason] = useState<string | null>(null);
  const [checkSeq, setCheckSeq] = useState(0);

  useEffect(() => {
    let active = true;
    serviceStatusApi
      .getAll(true)
      .then((res) => {
        if (!active) return;
        const entry = res.services.find((s) => s.key === service);
        if (entry?.isDown || res.downMap?.[service]) {
          setReason(entry?.reason ?? null);
          setStatus("down");
        } else {
          setReason(null);
          setStatus("up");
        }
      })
      .catch(() => {
        // If status endpoint itself is unreachable transiently, allow page to handle its own errors cleanly.
        if (active) setStatus("up");
      });
    return () => {
      active = false;
    };
  }, [service, checkSeq]);

  if (status === "down") {
    return (
      <ServiceDownView
        service={service}
        reason={reason}
        onRetry={() => {
          setStatus("checking");
          setCheckSeq((n) => n + 1);
        }}
      />
    );
  }

  // While checking briefly or once confirmed up, avoid flash of protected content while down:
  if (status === "checking") {
    return (
      <div className="min-h-screen bg-surface pt-24 px-6 flex items-center justify-center">
        <span className="font-body-md text-on-surface-variant">Checking service status…</span>
      </div>
    );
  }

  return <>{children}</>;
}
