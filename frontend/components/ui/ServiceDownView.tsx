"use client";

import Link from "next/link";
import { useState } from "react";
import type { ServiceKey } from "../../lib/serviceStatus";

interface ServiceCopy {
  heading: string;
  body: string;
  primaryLabel: string;
  secondaryLabel: string;
  secondaryHref: string;
  secondaryIcon: string;
  framedCard?: boolean;
}

const SERVICE_COPY: Record<ServiceKey, ServiceCopy> = {
  dashboard: {
    heading: "Dashboard is temporarily down",
    body: "Proctora is undergoing brief scheduled maintenance to keep your assessments running smoothly. We will be back up shortly.",
    primaryLabel: "Reload Dashboard",
    secondaryLabel: "Return Home",
    secondaryHref: "/",
    secondaryIcon: "home",
  },
  my_quizzes: {
    heading: "My Quizzes is taking a quick breather",
    body: "Your saved quizzes, question banks, and in-progress drafts are completely safe. We're restoring the service now and will have you back at it shortly.",
    primaryLabel: "Try Again",
    secondaryLabel: "Back to Dashboard",
    secondaryHref: "/dashboard",
    secondaryIcon: "arrow_back",
    framedCard: true,
  },
  browse_quizzes: {
    heading: "Browse Quizzes is offline right now",
    body: "The public quiz catalog is temporarily unreachable while we tune a few things behind the scenes. It will be back shortly.",
    primaryLabel: "Refresh Catalog",
    secondaryLabel: "Back to Dashboard",
    secondaryHref: "/dashboard",
    secondaryIcon: "arrow_back",
  },
  my_attempts: {
    heading: "Your attempt history is temporarily unavailable",
    body: "We're having a brief hiccup reaching our records server. Rest assured—all of your submitted scores and attempt records are safely stored.",
    primaryLabel: "Retry",
    secondaryLabel: "Back to Dashboard",
    secondaryHref: "/dashboard",
    secondaryIcon: "arrow_back",
  },
  quillix: {
    heading: "Quillix is resting its circuits",
    body: "Our AI quiz assistant is temporarily offline for maintenance. Don't worry—your recent conversations and quiz progress are safely saved.",
    primaryLabel: "Reconnect to Quillix",
    secondaryLabel: "Back to Dashboard",
    secondaryHref: "/dashboard",
    secondaryIcon: "arrow_back",
  },
};

function ServiceDownMascotSvg() {
  return (
    <div className="w-64 h-52 mx-auto">
      <svg
        height="220"
        viewBox="0 0 280 220"
        width="280"
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-full"
        aria-hidden="true"
      >
        <style>{`
          .sd-float { animation: sdFloat 3.2s ease-in-out infinite; }
          .sd-blink { animation: sdBlink 4s ease-in-out infinite; transform-origin: center; }
          .sd-steam1 { animation: sdSteam 2.4s ease-out infinite; }
          .sd-steam2 { animation: sdSteam 2.4s ease-out 0.8s infinite; }
          .sd-spark { animation: sdPulse 1.8s ease-in-out infinite; }
          .sd-wrench { animation: sdWiggle 2.6s ease-in-out infinite; transform-origin: 195px 128px; }
          @keyframes sdFloat { 0%, 100% { transform: translateY(0px); } 50% { transform: translateY(-6px); } }
          @keyframes sdBlink { 0%, 46%, 50%, 100% { transform: scaleY(1); } 48% { transform: scaleY(0.1); } }
          @keyframes sdSteam { 0% { opacity: 0; transform: translateY(4px); } 40% { opacity: 0.8; } 100% { opacity: 0; transform: translateY(-14px); } }
          @keyframes sdPulse { 0%, 100% { opacity: 0.35; transform: scale(0.85); } 50% { opacity: 1; transform: scale(1.15); } }
          @keyframes sdWiggle { 0%, 100% { transform: rotate(-6deg); } 50% { transform: rotate(8deg); } }
        `}</style>
        <ellipse cx="140" cy="196" fill="#E9E2F8" rx="72" ry="10" />
        <path
          className="sd-spark"
          d="M46 64 L50 54 L54 64 L64 68 L54 72 L50 82 L46 72 L36 68 Z"
          fill="#FFD51E"
          stroke="#18122B"
          strokeLinejoin="round"
          strokeWidth="2"
        />
        <circle className="sd-spark" cx="232" cy="58" fill="#5003C0" r="5" />
        <path
          d="M220 92 L226 86 M226 92 L220 86"
          stroke="#18122B"
          strokeLinecap="round"
          strokeWidth="2.5"
        />
        <g className="sd-float">
          <path
            d="M96 122 C74 134, 68 164, 78 176 C94 176, 108 166, 112 152 Z"
            fill="#5003C0"
            stroke="#18122B"
            strokeLinejoin="round"
            strokeWidth="3"
          />
          <rect
            fill="#FFFFFF"
            height="106"
            rx="46"
            stroke="#18122B"
            strokeWidth="3.5"
            width="92"
            x="94"
            y="64"
          />
          <path
            d="M98 68 C98 46, 182 46, 182 68 Z"
            fill="#FFD51E"
            stroke="#18122B"
            strokeLinejoin="round"
            strokeWidth="3.5"
          />
          <rect
            fill="#FFD51E"
            height="9"
            rx="4.5"
            stroke="#18122B"
            strokeWidth="3"
            width="96"
            x="92"
            y="65"
          />
          <g className="sd-blink">
            <circle cx="122" cy="102" fill="#18122B" r="6" />
            <circle cx="124" cy="100" fill="#FFFFFF" r="2" />
            <circle cx="158" cy="102" fill="#18122B" r="6" />
            <circle cx="160" cy="100" fill="#FFFFFF" r="2" />
          </g>
          <ellipse cx="110" cy="112" fill="#FFB3C6" rx="6" ry="3.5" />
          <ellipse cx="170" cy="112" fill="#FFB3C6" rx="6" ry="3.5" />
          <path
            d="M134 116 Q140 121 146 116"
            fill="none"
            stroke="#18122B"
            strokeLinecap="round"
            strokeWidth="2.8"
          />
          <g className="sd-wrench">
            <path
              d="M178 138 L206 112"
              stroke="#18122B"
              strokeLinecap="round"
              strokeWidth="7"
            />
            <path
              d="M178 138 L206 112"
              stroke="#DCD8E5"
              strokeLinecap="round"
              strokeWidth="3"
            />
            <circle
              cx="210"
              cy="108"
              fill="#DCD8E5"
              r="9"
              stroke="#18122B"
              strokeWidth="3"
            />
            <path d="M210 102 L217 108 L210 114" fill="#FCF8FF" />
          </g>
          <path
            d="M118 168 L118 184 C118 188, 106 188, 106 184"
            fill="none"
            stroke="#18122B"
            strokeLinecap="round"
            strokeWidth="3.5"
          />
          <path
            d="M162 168 L162 184 C162 188, 174 188, 174 184"
            fill="none"
            stroke="#18122B"
            strokeLinecap="round"
            strokeWidth="3.5"
          />
        </g>
        <rect
          fill="#FFD51E"
          height="24"
          rx="4"
          stroke="#18122B"
          strokeWidth="3"
          width="22"
          x="46"
          y="162"
        />
        <path
          d="M68 168 C75 168, 75 179, 68 179"
          fill="none"
          stroke="#18122B"
          strokeWidth="2.8"
        />
        <path
          className="sd-steam1"
          d="M53 156 Q50 148 54 142"
          fill="none"
          stroke="#5003C0"
          strokeLinecap="round"
          strokeWidth="2.2"
        />
        <path
          className="sd-steam2"
          d="M61 154 Q64 146 60 140"
          fill="none"
          stroke="#5003C0"
          strokeLinecap="round"
          strokeWidth="2.2"
        />
      </svg>
    </div>
  );
}

export default function ServiceDownView({
  service,
  reason,
  onRetry,
}: {
  service: ServiceKey;
  reason?: string | null;
  onRetry?: () => void;
}) {
  const [checking, setChecking] = useState(false);
  const copy = SERVICE_COPY[service];

  const handlePrimaryClick = () => {
    setChecking(true);
    if (onRetry) {
      onRetry();
      window.setTimeout(() => setChecking(false), 600);
      return;
    }
    window.setTimeout(() => {
      window.location.reload();
    }, 350);
  };

  const innerContent = (
    <>
      <div className="mb-6 flex justify-center">
        <ServiceDownMascotSvg />
      </div>

      <h1 className="font-headline-lg text-3xl sm:text-headline-lg text-on-surface mb-4 leading-tight">
        {copy.heading}
      </h1>

      <p className="font-body-lg text-body-md sm:text-body-lg text-on-surface-variant max-w-lg mx-auto mb-6">
        {copy.body}
      </p>

      {reason && reason.trim() && (
        <div className="mb-6 inline-block px-4 py-2 rounded-xl bg-primary-container/50 border-2 border-on-surface font-body-sm text-body-sm text-on-surface">
          {reason.trim()}
        </div>
      )}

      <div className="flex flex-col sm:flex-row items-center justify-center gap-4 w-full sm:w-auto">
        <button
          type="button"
          disabled={checking}
          onClick={handlePrimaryClick}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 bg-secondary text-on-secondary border-2 border-on-surface rounded-full px-7 py-3 font-label-lg text-label-lg shadow-[3px_3px_0px_#1c1a24] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-[1px_1px_0px_#1c1a24] active:translate-x-[3px] active:translate-y-[3px] active:shadow-none transition-all cursor-pointer disabled:opacity-75"
        >
          <span className="material-symbols-outlined text-[20px]">refresh</span>
          <span>{checking ? "Checking status..." : copy.primaryLabel}</span>
        </button>

        <Link
          href={copy.secondaryHref}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 bg-surface-container-lowest text-on-surface border-2 border-on-surface rounded-full px-7 py-3 font-label-lg text-label-lg shadow-[2px_2px_0px_#1c1a24] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[1px_1px_0px_#1c1a24] transition-all"
        >
          <span className="material-symbols-outlined text-[20px]">{copy.secondaryIcon}</span>
          <span>{copy.secondaryLabel}</span>
        </Link>
      </div>
    </>
  );

  return (
    <div className="min-h-[calc(100vh-5rem)] mt-20 bg-surface text-on-surface flex items-center justify-center px-5 py-12">
      <div className={`w-full mx-auto text-center ${copy.framedCard ? "max-w-2xl" : "max-w-xl flex flex-col items-center"}`}>
        {copy.framedCard ? (
          <section className="bg-surface-container-lowest border-2 border-on-surface rounded-xl shadow-[4px_4px_0px_#1c1a24] px-6 py-10 sm:px-12 sm:py-14">
            {innerContent}
          </section>
        ) : (
          innerContent
        )}
      </div>
    </div>
  );
}
