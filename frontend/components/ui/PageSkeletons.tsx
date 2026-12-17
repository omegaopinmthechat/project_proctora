"use client";

function SrStatus({ label }: { label: string }) {
  return <span className="sr-only">{label}</span>;
}

export function DashboardSkeleton({ label = "Loading dashboard..." }: { label?: string }) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      className="min-h-screen w-full bg-surface pt-24 pb-16 px-5 md:px-10 flex justify-center select-none pointer-events-none cursor-wait"
    >
      <SrStatus label={label} />
      <div className="w-full max-w-2xl flex flex-col gap-7 pt-4">
        <div className="flex flex-col items-center gap-3">
          <div className="w-16 h-16 rounded-full skeleton-shimmer border-2 border-on-surface/15" />
          <div className="h-7 w-56 rounded-lg skeleton-shimmer" />
          <div className="h-4 w-80 max-w-full rounded skeleton-shimmer-alt" />
        </div>

        {/* Join Quiz Card */}
        <section className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl p-5 md:p-6 shadow-[4px_4px_0px_#1c1a24] flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <div className="h-5 w-32 rounded-md skeleton-shimmer" />
            <div className="h-5 w-28 rounded-full skeleton-shimmer-alt" />
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="h-11 flex-1 rounded-xl border-2 border-outline-variant skeleton-shimmer" />
            <div className="h-11 w-full sm:w-36 rounded-xl border-2 border-outline-variant skeleton-shimmer-alt" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            {[0, 1].map((idx) => (
              <div
                key={idx}
                className="rounded-xl border-2 border-outline-variant bg-surface-container-low/60 p-4 flex items-center gap-3.5"
              >
                <div className="w-11 h-11 rounded-lg skeleton-shimmer shrink-0" />
                <div className="flex flex-col gap-2 flex-1">
                  <div className="h-4 w-24 rounded-md skeleton-shimmer" />
                  <div className="h-3 w-32 rounded-md skeleton-shimmer-alt" />
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* CTA Pill Cluster */}
        <div className="flex flex-col items-center gap-3">
          <div className="flex flex-wrap justify-center gap-3">
            <div className="h-10 w-32 rounded-full border border-outline-variant skeleton-shimmer" />
            <div className="h-10 w-36 rounded-full border border-outline-variant skeleton-shimmer" />
            <div className="h-10 w-32 rounded-full border border-outline-variant skeleton-shimmer" />
          </div>
          <div className="flex flex-wrap justify-center gap-3">
            <div className="h-10 w-40 rounded-full border border-outline-variant skeleton-shimmer-alt" />
            <div className="h-10 w-32 rounded-full border border-outline-variant skeleton-shimmer-alt" />
          </div>
        </div>

        {/* Account Summary Card */}
        <section className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl p-5 md:p-6 shadow-[4px_4px_0px_#1c1a24] flex flex-col gap-5 max-w-md w-full mx-auto">
          <div className="h-4 w-28 rounded-md skeleton-shimmer" />
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-full skeleton-shimmer shrink-0 border border-outline-variant" />
            <div className="flex flex-col gap-2 flex-1">
              <div className="h-4 w-36 rounded-md skeleton-shimmer" />
              <div className="h-3.5 w-48 max-w-full rounded-md skeleton-shimmer-alt" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {[0, 1].map((idx) => (
              <div
                key={idx}
                className="rounded-xl bg-surface-container border border-outline-variant p-3 flex flex-col gap-2"
              >
                <div className="h-3 w-14 rounded-md skeleton-shimmer" />
                <div className="h-4 w-24 rounded-md skeleton-shimmer-alt" />
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

export function PreExamReadinessSkeleton({
  label = "Loading quiz rules and readiness...",
}: {
  label?: string;
}) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      className="w-full space-y-6 select-none pointer-events-none cursor-wait"
    >
      <SrStatus label={label} />

      {/* Top Integrity Protocol Header */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b-2 border-on-surface/15">
        <div className="flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-full bg-surface-container-high border-2 border-on-surface/20 flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-on-surface-variant/40 text-xl">
              shield
            </span>
          </div>
          <div className="space-y-2">
            <div className="skeleton-shimmer h-5 w-52 sm:w-64 rounded" />
            <div className="skeleton-shimmer-alt h-3.5 w-36 rounded" />
          </div>
        </div>
        <div className="skeleton-shimmer h-9 w-48 rounded-full border border-on-surface/20 self-start sm:self-auto" />
      </section>

      {/* Split Quiz Title + 2x2 Stats Grid */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 flex flex-col justify-center space-y-4 py-2">
          <div className="skeleton-shimmer-alt h-7 w-36 rounded-full" />
          <div className="space-y-2.5">
            <div className="skeleton-shimmer h-10 md:h-12 w-11/12 rounded-lg" />
            <div className="skeleton-shimmer h-10 md:h-12 w-2/3 rounded-lg" />
          </div>
          <div className="flex items-center gap-3 pt-1">
            <div className="skeleton-shimmer-alt h-7 w-24 rounded-full" />
            <div className="skeleton-shimmer h-4 w-36 rounded" />
          </div>
        </div>

        <div className="lg:col-span-5 bg-surface-container-lowest border-2 border-on-surface rounded-2xl p-5 shadow-[4px_4px_0px_#1c1a24]">
          <div className="grid grid-cols-2 gap-3.5 h-full">
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="bg-surface-container-low rounded-xl p-3.5 border border-on-surface/10 flex flex-col justify-between space-y-2.5"
              >
                <div className="skeleton-shimmer-alt h-3 w-16 rounded" />
                <div className="skeleton-shimmer h-6 w-20 rounded" />
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 3-Column Monitoring Rules Card */}
      <section className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl p-6 shadow-[4px_4px_0px_#1c1a24] space-y-5">
        <div className="flex items-center justify-between border-b border-on-surface/15 pb-4">
          <div className="skeleton-shimmer h-6 w-52 rounded" />
          <div className="skeleton-shimmer-alt h-5 w-24 rounded-full" />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {[0, 1, 2].map((col) => (
            <div key={col} className="space-y-3">
              <div className="flex items-center gap-3">
                <div className="skeleton-shimmer-alt w-8 h-8 rounded-full shrink-0" />
                <div className="skeleton-shimmer h-5 w-32 rounded" />
              </div>
              <div className="space-y-2 pl-11">
                <div className="skeleton-shimmer h-3.5 w-full rounded" />
                <div className="skeleton-shimmer h-3.5 w-11/12 rounded" />
                <div className="skeleton-shimmer-alt h-3.5 w-3/4 rounded" />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Acknowledgment + Ready to Begin Card */}
      <section className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl p-6 shadow-[4px_4px_0px_#1c1a24]">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-7 space-y-4">
            <div className="skeleton-shimmer-alt h-5 w-48 rounded" />
            <div className="flex items-center gap-3 rounded-xl border-2 border-on-surface/20 p-3.5 bg-surface-container-low">
              <div className="skeleton-shimmer w-5 h-5 rounded border border-on-surface/20 shrink-0" />
              <div className="skeleton-shimmer h-4 w-56 rounded" />
            </div>
          </div>
          <div className="lg:col-span-5 rounded-xl border-2 border-on-surface bg-primary-fixed/60 p-5 space-y-3">
            <div className="skeleton-shimmer-alt h-4 w-28 rounded" />
            <div className="skeleton-shimmer h-6 w-40 rounded" />
            <div className="skeleton-shimmer h-11 w-full rounded-full border-2 border-on-surface/20" />
          </div>
        </div>
      </section>
    </div>
  );
}

export function LiveMcqExamSkeleton({
  label = "Preparing your exam workspace...",
}: {
  label?: string;
}) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      className="min-h-[100dvh] w-full bg-surface flex flex-col select-none pointer-events-none cursor-wait"
    >
      <SrStatus label={label} />

      {/* Top Exam Strip */}
      <header className="w-full bg-surface-container-lowest border-b-2 border-on-surface px-4 md:px-8 py-3">
        <div className="max-w-[1280px] mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="h-8 w-40 rounded-full skeleton-shimmer border border-surface-container-highest" />
          <div className="hidden sm:block h-9 w-44 rounded-full skeleton-shimmer border border-surface-container-highest" />
          <div className="flex items-center gap-3">
            <div className="h-9 w-28 rounded-full skeleton-shimmer border border-surface-container-highest" />
            <div className="h-9 w-28 rounded-full skeleton-shimmer-alt border-2 border-surface-dim" />
          </div>
        </div>
      </header>

      {/* Two-Column Exam Workspace */}
      <main className="max-w-[1280px] w-full mx-auto px-4 md:px-8 py-6 md:py-8">
        <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-6 items-start">
          {/* Left Palette */}
          <aside className="w-full lg:w-[280px] bg-surface-container-lowest border-2 border-on-surface rounded-xl p-5 shadow-[4px_4px_0px_#1c1a24]">
            <div className="h-5 w-36 rounded skeleton-shimmer mb-4" />
            <div className="grid grid-cols-4 gap-2 mb-5">
              {[0, 1, 2, 3].map((stat) => (
                <div
                  key={stat}
                  className="bg-surface-container-low border border-surface-container-highest rounded-lg p-2 flex flex-col items-center gap-1.5"
                >
                  <div className="h-4 w-5 rounded skeleton-shimmer" />
                  <div className="h-2.5 w-8 rounded skeleton-shimmer-alt" />
                </div>
              ))}
            </div>
            <div className="grid grid-cols-5 gap-2 mb-6">
              {Array.from({ length: 15 }, (_, idx) => (
                <div key={idx} className="aspect-square rounded-lg skeleton-shimmer" />
              ))}
            </div>
            <div className="pt-4 border-t-2 border-surface-container-highest space-y-2.5">
              {["w-28", "w-32", "w-24", "w-36"].map((widthCls, idx) => (
                <div key={idx} className="flex items-center gap-2.5">
                  <div className="w-4 h-4 rounded skeleton-shimmer shrink-0" />
                  <div className={`h-3 ${widthCls} rounded skeleton-shimmer-alt`} />
                </div>
              ))}
            </div>
          </aside>

          {/* Right Question Card */}
          <section className="w-full bg-surface-container-lowest border-2 border-on-surface rounded-xl p-6 md:p-8 shadow-[4px_4px_0px_#1c1a24]">
            <div className="h-7 w-40 rounded skeleton-shimmer mb-5" />
            <div className="space-y-3 mb-8">
              <div className="h-5 w-full rounded skeleton-shimmer" />
              <div className="h-5 w-4/5 rounded skeleton-shimmer-alt" />
            </div>
            <div className="space-y-3.5 mb-8">
              {["w-3/5", "w-2/3", "w-1/2", "w-3/4"].map((widthCls, idx) => (
                <div
                  key={idx}
                  className="flex items-center gap-4 p-4 rounded-xl border-2 border-surface-container-highest bg-surface-container-low/50"
                >
                  <div className="w-8 h-8 rounded-lg skeleton-shimmer shrink-0" />
                  <div className={`h-4 ${widthCls} rounded skeleton-shimmer-alt`} />
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-4 pt-6 border-t-2 border-surface-container-highest">
              <div className="flex flex-wrap items-center gap-3">
                <div className="h-10 w-32 rounded-full skeleton-shimmer" />
                <div className="h-10 w-40 rounded-full skeleton-shimmer-alt" />
              </div>
              <div className="h-10 w-36 rounded-full skeleton-shimmer" />
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}

const DESKTOP_CODE_LINES = [
  { w: "w-44", indent: "" },
  { w: "w-64", indent: "ml-6" },
  { w: "w-52", indent: "ml-12" },
  { w: "w-72", indent: "ml-12" },
  { w: "w-36", indent: "ml-16" },
  { w: "w-60", indent: "ml-16" },
  { w: "w-40", indent: "ml-12" },
  { w: "w-56", indent: "ml-6" },
  { w: "w-28", indent: "ml-6" },
  { w: "w-16", indent: "" },
];

export function CodingExamSkeleton({
  label = "Loading coding workspace...",
}: {
  label?: string;
}) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      className="min-h-[100dvh] w-full bg-surface text-on-surface flex flex-col select-none pointer-events-none cursor-wait"
    >
      <SrStatus label={label} />

      {/* Desktop Skeleton (lg:) */}
      <div className="hidden lg:flex flex-col flex-1 h-[100dvh] overflow-hidden">
        <header className="w-full bg-surface-container-lowest border-b-2 border-on-surface px-6 py-3 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg border-2 border-on-surface skeleton-shimmer" />
            <div className="h-7 w-24 rounded-full border-2 border-on-surface skeleton-shimmer" />
          </div>
          <div className="flex items-center gap-3">
            <div className="h-6 w-32 rounded-full skeleton-shimmer" />
            <div className="h-7 w-36 rounded-full border-2 border-on-surface skeleton-shimmer-alt" />
          </div>
          <div className="flex items-center gap-3">
            <div className="h-9 w-24 rounded-full border-2 border-on-surface skeleton-shimmer" />
            <div className="h-9 w-28 rounded-full border-2 border-on-surface skeleton-shimmer-alt" />
          </div>
        </header>

        <div className="flex-1 flex gap-4 p-4 overflow-hidden max-w-[1600px] w-full mx-auto">
          <aside className="w-[240px] shrink-0 bg-surface-container-lowest border-2 border-on-surface rounded-xl shadow-[4px_4px_0px_#1c1a24] p-4 flex flex-col gap-5 overflow-hidden">
            <div className="flex items-center justify-between">
              <div className="h-5 w-28 rounded skeleton-shimmer" />
              <div className="h-5 w-8 rounded-full skeleton-shimmer-alt" />
            </div>
            <div className="grid grid-cols-4 gap-2 p-2.5 rounded-lg bg-surface-container border-2 border-on-surface">
              {[0, 1, 2, 3].map((idx) => (
                <div key={idx} className="flex flex-col items-center gap-1.5">
                  <div className="h-4 w-5 rounded skeleton-shimmer" />
                  <div className="h-2.5 w-8 rounded skeleton-shimmer-alt" />
                </div>
              ))}
            </div>
            <div className="grid grid-cols-4 gap-2.5">
              {Array.from({ length: 8 }, (_, idx) => (
                <div
                  key={idx}
                  className="aspect-square rounded-lg border-2 border-on-surface skeleton-shimmer"
                />
              ))}
            </div>
          </aside>

          <section className="w-[38%] min-w-[340px] bg-surface-container-lowest border-2 border-on-surface rounded-xl shadow-[4px_4px_0px_#1c1a24] flex flex-col overflow-hidden">
            <div className="p-4 border-b-2 border-on-surface bg-surface-container-low flex items-center justify-between gap-3">
              <div className="flex flex-col gap-2 flex-1">
                <div className="h-6 w-3/4 rounded skeleton-shimmer" />
                <div className="flex items-center gap-2">
                  <div className="h-5 w-16 rounded-full skeleton-shimmer-alt" />
                  <div className="h-5 w-20 rounded-full skeleton-shimmer" />
                </div>
              </div>
              <div className="h-8 w-20 rounded-full border-2 border-on-surface skeleton-shimmer shrink-0" />
            </div>
            <div className="p-5 flex-1 flex flex-col gap-4 overflow-hidden">
              <div className="space-y-2.5">
                <div className="h-4 w-full rounded skeleton-shimmer" />
                <div className="h-4 w-[92%] rounded skeleton-shimmer" />
                <div className="h-4 w-[80%] rounded skeleton-shimmer-alt" />
              </div>
              {[0, 1].map((sample) => (
                <div
                  key={sample}
                  className="p-4 rounded-xl bg-surface-container border-2 border-on-surface space-y-2"
                >
                  <div className="h-4 w-24 rounded skeleton-shimmer" />
                  <div className="h-3.5 w-[85%] rounded skeleton-shimmer-alt" />
                  <div className="h-3.5 w-[65%] rounded skeleton-shimmer-alt" />
                </div>
              ))}
            </div>
          </section>

          <section className="flex-1 flex flex-col gap-4 min-w-0 overflow-hidden">
            <div className="flex-1 bg-surface-container-lowest border-2 border-on-surface rounded-xl shadow-[4px_4px_0px_#1c1a24] flex flex-col overflow-hidden">
              <div className="px-4 py-2.5 border-b-2 border-on-surface bg-surface-container-low flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2.5">
                  <div className="h-8 w-32 rounded-lg border-2 border-on-surface skeleton-shimmer" />
                  <div className="h-8 w-24 rounded-full border-2 border-on-surface skeleton-shimmer-alt" />
                </div>
                <div className="flex items-center gap-2">
                  <div className="h-8 w-20 rounded-full border-2 border-on-surface skeleton-shimmer" />
                  <div className="h-8 w-28 rounded-full border-2 border-on-surface skeleton-shimmer" />
                  <div className="h-8 w-24 rounded-full border-2 border-on-surface skeleton-shimmer-alt" />
                </div>
              </div>
              <div className="flex-1 bg-[#272822] p-5 flex flex-col gap-3 overflow-hidden">
                {DESKTOP_CODE_LINES.map((line, idx) => (
                  <div key={idx} className="flex items-center gap-4">
                    <div className="h-3.5 w-4 rounded skeleton-shimmer-dark opacity-50" />
                    <div className={`h-3.5 rounded-full skeleton-shimmer-dark ${line.w} ${line.indent}`} />
                  </div>
                ))}
              </div>
            </div>

            <div className="h-[180px] shrink-0 bg-surface-container-lowest border-2 border-on-surface rounded-xl shadow-[4px_4px_0px_#1c1a24] flex flex-col overflow-hidden">
              <div className="px-4 py-2.5 border-b-2 border-on-surface bg-surface-container-low flex items-center gap-3">
                <div className="h-7 w-24 rounded-full border-2 border-on-surface skeleton-shimmer" />
                <div className="h-7 w-28 rounded-full skeleton-shimmer-alt" />
              </div>
              <div className="p-4 space-y-2.5">
                <div className="h-10 w-full rounded-lg border-2 border-on-surface bg-surface-container px-4 flex items-center justify-between">
                  <div className="h-3.5 w-36 rounded skeleton-shimmer" />
                  <div className="h-5 w-16 rounded-full skeleton-shimmer-alt" />
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>

      {/* Mobile Skeleton (< lg) */}
      <div className="flex lg:hidden flex-col flex-1 pb-20">
        <header className="bg-secondary border-b-2 border-on-surface flex justify-between items-center w-full px-4 py-2 sticky top-0 z-40">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-secondary-container/60 animate-pulse border border-on-secondary/20" />
            <div className="w-20 h-5 rounded-full bg-secondary-container/60 animate-pulse" />
          </div>
          <div className="w-16 h-8 rounded-full bg-primary-container/80 border-2 border-on-surface animate-pulse" />
        </header>

        <main className="flex-1 flex flex-col px-4 pt-3 gap-3 max-w-md w-full mx-auto">
          <div className="flex items-center justify-between gap-2">
            <div className="w-24 h-7 rounded-full skeleton-shimmer border border-outline-variant" />
            <div className="w-20 h-7 rounded-full skeleton-shimmer-alt border border-outline-variant" />
          </div>

          <div className="bg-surface-container-lowest border-2 border-on-surface rounded-xl p-3 flex items-center justify-between">
            <div className="w-28 h-8 rounded-lg skeleton-shimmer border border-outline-variant" />
            <div className="w-16 h-6 rounded-full skeleton-shimmer-alt border border-outline-variant" />
          </div>

          <div className="bg-[#272822] border-2 border-on-surface rounded-xl p-4 flex-1 min-h-[260px] flex flex-col gap-3">
            {DESKTOP_CODE_LINES.slice(0, 8).map((line, idx) => (
              <div key={idx} className="flex items-center gap-3">
                <div className="w-4 h-3 rounded-sm skeleton-shimmer-dark opacity-50" />
                <div className={`h-3.5 rounded-full skeleton-shimmer-dark ${line.w} ${line.indent}`} />
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-2">
              <div className="w-20 h-10 rounded-full skeleton-shimmer border-2 border-on-surface" />
              <div className="w-28 h-10 rounded-full skeleton-shimmer-alt border-2 border-on-surface" />
            </div>
            <div className="w-24 h-10 rounded-full skeleton-shimmer border-2 border-on-surface" />
          </div>
        </main>

        <nav className="bg-surface border-t-2 border-on-surface fixed bottom-0 left-0 w-full z-50 flex justify-around items-center px-2 py-2">
          {[0, 1, 2].map((tab) => (
            <div
              key={tab}
              className={`flex flex-col items-center justify-center px-4 py-1.5 gap-1 rounded-full ${
                tab === 1 ? "bg-primary-container/40 border border-on-surface/20" : ""
              }`}
            >
              <div className="w-5 h-5 rounded-md skeleton-shimmer" />
              <div className="w-12 h-2.5 rounded-full skeleton-shimmer-alt" />
            </div>
          ))}
        </nav>
      </div>
    </div>
  );
}

export function EducatorReviewSkeleton({
  label = "Loading analytics...",
  showKpis = true,
  rowCount = 5,
}: {
  label?: string;
  showKpis?: boolean;
  rowCount?: number;
}) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      className="w-full space-y-6 select-none pointer-events-none cursor-wait"
    >
      <SrStatus label={label} />

      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-2.5">
          <div className="h-8 md:h-10 w-64 sm:w-80 rounded-lg skeleton-shimmer" />
          <div className="h-4 w-72 max-w-full rounded-full skeleton-shimmer-alt" />
        </div>
        <div className="h-10 w-36 rounded-full skeleton-shimmer border-2 border-on-surface/15 shrink-0" />
      </div>

      {showKpis && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
          {[0, 1, 2].map((card) => (
            <div
              key={card}
              className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl p-5 shadow-[4px_4px_0px_#1c1a24] space-y-3.5"
            >
              <div className="flex items-center justify-between">
                <div className="h-3.5 w-28 rounded-full skeleton-shimmer" />
                <div className="w-7 h-7 rounded-full skeleton-shimmer-alt" />
              </div>
              <div className="h-8 w-20 rounded-lg skeleton-shimmer" />
              <div className="h-3 w-24 rounded-full skeleton-shimmer-alt" />
            </div>
          ))}
        </div>
      )}

      <div className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl shadow-[4px_4px_0px_#1c1a24] overflow-hidden">
        <div className="bg-surface-container border-b-2 border-on-surface px-5 py-3.5 grid grid-cols-12 gap-4 items-center">
          <div className="col-span-5 sm:col-span-4 h-3.5 w-24 rounded-full skeleton-shimmer" />
          <div className="col-span-3 h-3.5 w-20 rounded-full skeleton-shimmer-alt" />
          <div className="hidden sm:block sm:col-span-3 h-3.5 w-24 rounded-full skeleton-shimmer" />
          <div className="col-span-4 sm:col-span-2 flex justify-end">
            <div className="h-3.5 w-14 rounded-full skeleton-shimmer-alt" />
          </div>
        </div>
        <div className="divide-y divide-outline-variant/60">
          {Array.from({ length: rowCount }, (_, idx) => (
            <div key={idx} className="px-5 py-4 grid grid-cols-12 gap-4 items-center">
              <div className="col-span-5 sm:col-span-4 flex items-center gap-3">
                <div className="w-9 h-9 rounded-full skeleton-shimmer shrink-0" />
                <div className="space-y-2 flex-1">
                  <div className="h-3.5 w-32 max-w-full rounded-full skeleton-shimmer" />
                  <div className="h-2.5 w-20 rounded-full skeleton-shimmer-alt" />
                </div>
              </div>
              <div className="col-span-3">
                <div className="h-6 w-24 max-w-full rounded-full skeleton-shimmer-alt" />
              </div>
              <div className="hidden sm:block sm:col-span-3">
                <div className="h-3.5 w-16 rounded-full skeleton-shimmer" />
              </div>
              <div className="col-span-4 sm:col-span-2 flex justify-end">
                <div className="h-8 w-20 rounded-full skeleton-shimmer-alt" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function CardsListSkeleton({
  label = "Loading items...",
  count = 4,
}: {
  label?: string;
  count?: number;
}) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      className="w-full space-y-4 select-none pointer-events-none cursor-wait"
    >
      <SrStatus label={label} />
      {Array.from({ length: count }, (_, idx) => (
        <div
          key={idx}
          className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl shadow-[4px_4px_0px_#1c1a24] p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <div className="h-6 w-20 rounded-full skeleton-shimmer border border-on-surface/20" />
              <div className="h-5 w-24 rounded-full skeleton-shimmer-alt" />
            </div>
            <div className="h-5 w-16 rounded-full skeleton-shimmer-alt" />
          </div>
          <div className="h-7 w-2/3 max-w-md rounded-lg skeleton-shimmer" />
          <div className="flex flex-wrap gap-4">
            <div className="h-4 w-32 rounded skeleton-shimmer-alt" />
            <div className="h-4 w-20 rounded skeleton-shimmer-alt" />
            <div className="h-4 w-24 rounded skeleton-shimmer-alt" />
          </div>
          <div className="pt-3 border-t border-outline-variant/50 flex flex-wrap justify-between gap-2">
            <div className="flex gap-2">
              <div className="h-9 w-28 rounded-full skeleton-shimmer" />
              <div className="h-9 w-24 rounded-full skeleton-shimmer-alt" />
            </div>
            <div className="flex gap-2">
              <div className="h-9 w-20 rounded-full skeleton-shimmer" />
              <div className="h-9 w-24 rounded-full skeleton-shimmer-alt" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function AttemptDetailModalSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading attempt detail..."
      className="space-y-4 select-none pointer-events-none"
    >
      <SrStatus label="Loading attempt detail..." />
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-surface-container p-4 rounded-xl">
        {[0, 1, 2, 3].map((idx) => (
          <div key={idx} className="space-y-1.5">
            <div className="h-3 w-14 rounded skeleton-shimmer-alt" />
            <div className="h-4 w-20 rounded skeleton-shimmer" />
          </div>
        ))}
      </div>
      {[0, 1, 2].map((idx) => (
        <div
          key={idx}
          className="border border-on-surface/20 rounded-xl p-4 space-y-2.5 bg-surface-container-lowest"
        >
          <div className="h-4 w-1/2 rounded skeleton-shimmer" />
          <div className="h-3.5 w-3/4 rounded skeleton-shimmer-alt" />
        </div>
      ))}
    </div>
  );
}
