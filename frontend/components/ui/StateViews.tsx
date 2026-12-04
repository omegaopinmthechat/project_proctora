"use client";

export function LoadingState({ label = "Loading..." }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 px-4 text-center gap-4">
      <div className="w-10 h-10 rounded-full border-4 border-[#5003C0] border-t-transparent animate-spin" />
      <p className="font-label-md text-label-md text-on-surface-variant uppercase tracking-wider">
        {label}
      </p>
    </div>
  );
}

export function SessionSkeleton({
  variant = "page",
  label = "Verifying session…",
}: {
  variant?: "page" | "dashboard" | "auth" | "landing";
  label?: string;
}) {
  return (
    <div
      aria-busy="true"
      aria-live="polite"
      className="min-h-screen w-full bg-surface pt-24 pb-16 px-4 sm:px-6 lg:px-12 select-none pointer-events-none cursor-wait"
      role="status"
    >
      <div className="max-w-[1180px] mx-auto space-y-8">
        <div className="flex items-center justify-between gap-4">
          <span className="font-label-sm text-label-sm text-on-surface-variant font-semibold uppercase tracking-wider">
            {label}
          </span>
          <div className="hidden sm:flex items-center gap-3">
            <div className="h-9 w-28 rounded-full bg-surface-container animate-pulse border-2 border-on-surface/10" />
            <div className="h-9 w-28 rounded-full bg-surface-container animate-pulse border-2 border-on-surface/10" />
          </div>
        </div>

        {variant === "auth" ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 rounded-3xl overflow-hidden border-2 border-on-surface/20 shadow-[6px_6px_0px_rgba(28,26,36,0.12)] bg-surface-container-lowest">
            <div className="hidden md:block lg:col-span-5 bg-primary-container/40 p-8 sm:p-10 space-y-6 border-b-2 lg:border-b-0 lg:border-r-2 border-on-surface/15 animate-pulse">
              <div className="h-6 w-36 rounded-full bg-on-surface/10" />
              <div className="h-10 w-4/5 rounded-xl bg-on-surface/10" />
              <div className="h-4 w-full rounded bg-on-surface/10" />
              <div className="h-4 w-3/4 rounded bg-on-surface/10" />
              <div className="h-48 w-48 mx-auto rounded-2xl bg-on-surface/10 mt-6" />
            </div>
            <div className="lg:col-span-7 p-6 sm:p-10 lg:p-12 space-y-6 animate-pulse">
              <div className="h-12 max-w-md mx-auto rounded-full bg-surface-container" />
              <div className="h-12 w-full rounded-full bg-surface-container" />
              <div className="h-12 w-full rounded-xl bg-surface-container" />
              <div className="h-12 w-full rounded-xl bg-surface-container" />
              <div className="h-12 w-full rounded-full bg-[#5003C0]/20" />
            </div>
          </div>
        ) : variant === "dashboard" ? (
          <div className="max-w-2xl mx-auto pt-4 space-y-6 animate-pulse text-center flex flex-col items-center">
            <div className="w-72 h-56 rounded-3xl bg-primary-container/35 border-2 border-on-surface/15" />
            <div className="h-10 w-64 rounded-xl bg-surface-container-high" />
            <div className="h-4 w-96 max-w-full rounded bg-surface-container" />
            <div className="h-4 w-80 max-w-full rounded bg-surface-container" />
            <div className="flex flex-wrap justify-center gap-4 pt-2">
              <div className="h-12 w-44 rounded-full bg-[#5003C0]/20 border-2 border-on-surface/15" />
              <div className="h-12 w-44 rounded-full bg-surface-container-lowest border-2 border-on-surface/15" />
            </div>
          </div>
        ) : variant === "landing" ? (
          <div className="space-y-8 animate-pulse">
            <div className="rounded-3xl bg-primary-container/35 border-2 border-on-surface/15 p-8 sm:p-14 flex flex-col items-center gap-5">
              <div className="h-12 w-3/4 max-w-2xl rounded-2xl bg-on-surface/10" />
              <div className="h-5 w-2/3 max-w-xl rounded bg-on-surface/10" />
              <div className="flex flex-wrap justify-center gap-4 pt-2">
                <div className="h-12 w-52 rounded-full bg-[#5003C0]/25" />
                <div className="h-12 w-52 rounded-full bg-surface" />
              </div>
              <div className="h-60 w-full max-w-2xl rounded-2xl bg-surface/80 mt-4" />
            </div>
          </div>
        ) : (
          <div className="space-y-6 animate-pulse">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-2.5">
                <div className="h-9 w-56 rounded-xl bg-surface-container-high" />
                <div className="h-4 w-80 max-w-full rounded bg-surface-container" />
              </div>
              <div className="h-11 w-40 rounded-full bg-[#5003C0]/20 border-2 border-on-surface/15" />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {[0, 1, 2].map((item) => (
                <div
                  key={item}
                  className="bg-surface-container-lowest border-2 border-on-surface/15 rounded-2xl shadow-[4px_4px_0px_rgba(28,26,36,0.08)] p-5 space-y-3"
                >
                  <div className="h-4 w-24 rounded bg-surface-container" />
                  <div className="h-8 w-20 rounded-lg bg-surface-container-high" />
                </div>
              ))}
            </div>

            <div className="space-y-4">
              {[0, 1, 2].map((item) => (
                <div
                  key={item}
                  className="bg-surface-container-lowest border-2 border-on-surface/15 rounded-2xl shadow-[4px_4px_0px_rgba(28,26,36,0.08)] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-2.5 flex-1">
                    <div className="h-6 w-2/5 min-w-44 rounded-lg bg-surface-container-high" />
                    <div className="h-4 w-3/5 rounded bg-surface-container" />
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="h-9 w-24 rounded-full bg-surface-container" />
                    <div className="h-9 w-28 rounded-full bg-primary-container/40" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function EmptyState({
  icon = "inbox",
  title,
  description,
  action,
}: {
  icon?: string;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl shadow-[4px_4px_0px_#1c1a24] p-10 text-center flex flex-col items-center gap-3">
      <div className="w-14 h-14 rounded-full bg-surface-container flex items-center justify-center border-2 border-on-surface">
        <span className="material-symbols-outlined text-[28px] text-secondary">{icon}</span>
      </div>
      <h3 className="font-headline-sm text-headline-sm text-on-surface">{title}</h3>
      <p className="font-body-md text-body-md text-on-surface-variant max-w-md">{description}</p>
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="bg-error-container/60 border-2 border-on-surface rounded-2xl shadow-[4px_4px_0px_#1c1a24] p-8 text-center flex flex-col items-center gap-3">
      <div className="w-12 h-12 rounded-full bg-red-400 border-2 border-on-surface flex items-center justify-center">
        <span className="material-symbols-outlined text-on-surface">error</span>
      </div>
      <h3 className="font-headline-sm text-headline-sm text-on-surface">Something went wrong</h3>
      <p className="font-body-md text-body-md text-on-error-container max-w-md">{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-2 bg-red-400 text-on-surface font-label-md text-label-md font-bold px-5 py-2.5 rounded-full border-2 border-on-surface shadow-[3px_3px_0px_#1c1a24] hover:shadow-[1px_1px_0px_#1c1a24] hover:translate-x-[1px] hover:translate-y-[1px] transition-all flex items-center gap-2 cursor-pointer"
        >
          <span className="material-symbols-outlined text-[18px]">refresh</span>
          Error, try again
        </button>
      )}
    </div>
  );
}

export function RevisionConflictBanner({ onReload }: { onReload: () => void }) {
  return (
    <div
      role="alert"
      className="bg-primary-container border-2 border-on-surface rounded-2xl shadow-[4px_4px_0px_#1c1a24] p-4 flex flex-wrap items-center justify-between gap-3"
    >
      <div className="flex items-center gap-2.5">
        <span className="material-symbols-outlined text-on-surface">sync_problem</span>
        <span className="font-label-md text-label-md text-on-surface font-bold">
          This quiz changed elsewhere. Reload to get the latest revision before continuing.
        </span>
      </div>
      <button
        type="button"
        onClick={onReload}
        className="bg-surface-container-lowest text-on-surface font-label-md text-label-md font-bold px-4 py-1.5 rounded-full border-2 border-on-surface shadow-[2px_2px_0px_#1c1a24] hover:shadow-[1px_1px_0px_#1c1a24] cursor-pointer"
      >
        Reload
      </button>
    </div>
  );
}
