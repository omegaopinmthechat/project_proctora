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
