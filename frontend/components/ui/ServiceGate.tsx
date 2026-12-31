"use client";

import { useEffect, useState } from "react";
import {
  peekCachedServiceStatus,
  serviceStatusApi,
  type ServiceKey,
  type ServicesStatusResponse,
} from "../../lib/serviceStatus";
import ServiceDownView from "./ServiceDownView";

function evaluateService(
  res: ServicesStatusResponse,
  service: ServiceKey,
): { status: "up" | "down"; reason: string | null } {
  const entry = res.services.find((s) => s.key === service);
  if (entry?.isDown || res.downMap?.[service]) {
    return { status: "down", reason: entry?.reason ?? null };
  }
  return { status: "up", reason: null };
}

export default function ServiceGate({
  service,
  children,
}: {
  service: ServiceKey;
  children: React.ReactNode;
}) {
  const [gateState, setGateState] = useState<{
    status: "checking" | "up" | "down";
    reason: string | null;
  }>(() => {
    const cached = peekCachedServiceStatus();
    if (cached) {
      return evaluateService(cached.data, service);
    }
    return { status: "checking", reason: null };
  });
  const [checkSeq, setCheckSeq] = useState(0);

  useEffect(() => {
    let active = true;
    const force = checkSeq > 0;
    serviceStatusApi
      .getAll(true, { force })
      .then((res) => {
        if (!active) return;
        setGateState(evaluateService(res, service));
      })
      .catch(() => {
        // If status endpoint times out or is unreachable transiently, allow page to render cleanly.
        if (active) setGateState({ status: "up", reason: null });
      });
    return () => {
      active = false;
    };
  }, [service, checkSeq]);

  if (gateState.status === "down") {
    return (
      <ServiceDownView
        service={service}
        reason={gateState.reason}
        onRetry={() => {
          setGateState({ status: "checking", reason: null });
          setCheckSeq((n) => n + 1);
        }}
      />
    );
  }

  // Only shown on very first uncached load; repeat navigations render instantly from cache.
  if (gateState.status === "checking") {
    return (
      <div className="min-h-screen bg-surface pt-24 px-6 flex items-center justify-center">
        <span className="font-body-md text-on-surface-variant">Checking service status…</span>
      </div>
    );
  }

  return <>{children}</>;
}
