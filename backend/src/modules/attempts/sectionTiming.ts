// Pure helper — no Express or Prisma imports.
import type { Snapshot } from "../quiz/snapshot.js";

export type ActiveSectionKey = "mcq" | "coding";

export interface TakerSectionsInfo {
  mode: "free" | "sequential";
  order: "mcq_first" | "coding_first" | null;
  timingMode: "single" | "per_section";
  hasMcq: boolean;
  hasCoding: boolean;
  firstSectionFinished: boolean;
  current: "mcq" | "coding" | "both";
  currentExpiresAt: string | null;
}

export interface EvaluatedSections {
  sections: TakerSectionsInfo;
  accessible: Set<ActiveSectionKey>;
  locked: Set<ActiveSectionKey>;
  unavailable: Set<ActiveSectionKey>;
  autoFinishNotice: {
    firstSectionFinishedAt: Date;
    updatedExpiresAt: Date | null;
  } | null;
}

function minDate(dates: Array<Date | null | undefined>): Date | null {
  let best: Date | null = null;
  for (const d of dates) {
    if (!d) continue;
    if (!best || d.getTime() < best.getTime()) {
      best = d;
    }
  }
  return best;
}

export function getSequentialOrder(
  order: "mcq_first" | "coding_first" | null | undefined,
): { first: ActiveSectionKey; second: ActiveSectionKey } {
  return order === "coding_first"
    ? { first: "coding", second: "mcq" }
    : { first: "mcq", second: "coding" };
}

export function getSectionDurationSeconds(
  snapshot: Snapshot,
  section: ActiveSectionKey,
): number | null {
  return section === "mcq"
    ? (snapshot.settings.mcqDurationSeconds ?? null)
    : (snapshot.settings.codingDurationSeconds ?? null);
}

/**
 * Evaluates current section accessibility, locks, and per-section deadlines per §5.1.
 */
export function evaluateAttemptSections(
  snapshot: Snapshot,
  attempt: {
    startedAt: Date;
    expiresAt: Date | null;
    firstSectionFinishedAt: Date | null;
    quiz?: { closesAt: Date | null } | null;
  },
  now: Date,
): EvaluatedSections {
  const hasMcq = snapshot.questions.length > 0;
  const hasCoding = (snapshot.codingQuestions?.length ?? 0) > 0;
  const hasBoth = hasMcq && hasCoding;

  const effectiveMode: "free" | "sequential" = hasBoth
    ? (snapshot.settings.sectionMode ?? "free")
    : "free";
  const effectiveOrder = hasBoth && effectiveMode === "sequential"
    ? (snapshot.settings.sectionOrder ?? "mcq_first")
    : null;
  const effectiveTiming: "single" | "per_section" =
    hasBoth && effectiveMode === "sequential"
      ? (snapshot.settings.timingMode ?? "single")
      : "single";

  if (!hasBoth || effectiveMode === "free") {
    const accessible = new Set<ActiveSectionKey>();
    const locked = new Set<ActiveSectionKey>();
    if (hasMcq) accessible.add("mcq");
    else locked.add("mcq");
    if (hasCoding) accessible.add("coding");
    else locked.add("coding");

    const current: "mcq" | "coding" | "both" = hasBoth
      ? "both"
      : hasCoding
        ? "coding"
        : "mcq";

    return {
      sections: {
        mode: effectiveMode,
        order: effectiveOrder,
        timingMode: effectiveTiming,
        hasMcq,
        hasCoding,
        firstSectionFinished: false,
        current,
        currentExpiresAt: attempt.expiresAt ? new Date(attempt.expiresAt).toISOString() : null,
      },
      accessible,
      locked,
      unavailable: new Set<ActiveSectionKey>(),
      autoFinishNotice: null,
    };
  }

  // Both sections exist AND sequential mode is active
  const { first, second } = getSequentialOrder(effectiveOrder);
  const firstDurationSec = getSectionDurationSeconds(snapshot, first);
  const secondDurationSec = getSectionDurationSeconds(snapshot, second);

  let effectiveFinishedAt = attempt.firstSectionFinishedAt
    ? new Date(attempt.firstSectionFinishedAt)
    : null;
  let effectiveExpiresAt = attempt.expiresAt ? new Date(attempt.expiresAt) : null;
  let autoFinishNotice: EvaluatedSections["autoFinishNotice"] = null;

  const firstDeadline =
    effectiveTiming === "per_section" && firstDurationSec !== null
      ? minDate([
          new Date(new Date(attempt.startedAt).getTime() + firstDurationSec * 1000),
          attempt.expiresAt ? new Date(attempt.expiresAt) : null,
        ])
      : null;

  if (!effectiveFinishedAt && firstDeadline && now.getTime() >= firstDeadline.getTime()) {
    effectiveFinishedAt = firstDeadline;
    if (secondDurationSec !== null) {
      const secondEnd = new Date(firstDeadline.getTime() + secondDurationSec * 1000);
      effectiveExpiresAt = minDate([
        attempt.expiresAt ? new Date(attempt.expiresAt) : null,
        secondEnd,
        attempt.quiz?.closesAt ? new Date(attempt.quiz.closesAt) : null,
      ]);
    }
    autoFinishNotice = {
      firstSectionFinishedAt: firstDeadline,
      updatedExpiresAt: effectiveExpiresAt,
    };
  }

  const accessible = new Set<ActiveSectionKey>();
  const locked = new Set<ActiveSectionKey>();
  const unavailable = new Set<ActiveSectionKey>();

  if (!effectiveFinishedAt) {
    accessible.add(first);
    unavailable.add(second);

    const currentExpiresAt =
      effectiveTiming === "per_section" && firstDeadline
        ? firstDeadline.toISOString()
        : (effectiveExpiresAt?.toISOString() ?? null);

    return {
      sections: {
        mode: "sequential",
        order: effectiveOrder,
        timingMode: effectiveTiming,
        hasMcq,
        hasCoding,
        firstSectionFinished: false,
        current: first,
        currentExpiresAt,
      },
      accessible,
      locked,
      unavailable,
      autoFinishNotice,
    };
  }

  accessible.add(second);
  locked.add(first);

  return {
    sections: {
      mode: "sequential",
      order: effectiveOrder,
      timingMode: effectiveTiming,
      hasMcq,
      hasCoding,
      firstSectionFinished: true,
      current: second,
      currentExpiresAt: effectiveExpiresAt?.toISOString() ?? null,
    },
    accessible,
    locked,
    unavailable,
    autoFinishNotice,
  };
}

/**
 * Computes new (firstSectionFinishedAt, expiresAt) when the taker finishes
 * the first section manually at `now`.
 */
export function computeManualSectionFinishDates(
  snapshot: Snapshot,
  attempt: {
    expiresAt: Date | null;
    quiz?: { closesAt: Date | null } | null;
  },
  now: Date,
): { firstSectionFinishedAt: Date; expiresAt: Date | null } {
  const { second } = getSequentialOrder(snapshot.settings.sectionOrder);
  const timingMode = snapshot.settings.timingMode ?? "single";
  const secondDurationSec = getSectionDurationSeconds(snapshot, second);

  if (timingMode === "per_section" && secondDurationSec !== null) {
    const secondEnd = new Date(now.getTime() + secondDurationSec * 1000);
    const updatedExpiresAt = minDate([
      attempt.expiresAt ? new Date(attempt.expiresAt) : null,
      secondEnd,
      attempt.quiz?.closesAt ? new Date(attempt.quiz.closesAt) : null,
    ]);
    return { firstSectionFinishedAt: now, expiresAt: updatedExpiresAt };
  }

  return {
    firstSectionFinishedAt: now,
    expiresAt: attempt.expiresAt ? new Date(attempt.expiresAt) : null,
  };
}
