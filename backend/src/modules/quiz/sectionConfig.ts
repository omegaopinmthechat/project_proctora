// Pure helper — no Express or Prisma imports.
import { DURATION_MAX_SECONDS, DURATION_MIN_SECONDS } from "./quiz.constants.js";
import type { SectionMode, SectionOrder, TimingMode } from "../coding/coding.constants.js";
import { InvalidSectionConfigError } from "../coding/coding.errors.js";

export interface SectionSettingsInput {
  sectionMode?: SectionMode;
  sectionOrder?: SectionOrder | null;
  timingMode?: TimingMode;
  timed?: boolean;
  durationSeconds?: number | null;
  mcqDurationSeconds?: number | null;
  codingDurationSeconds?: number | null;
}

export interface CurrentSectionState {
  sectionMode: SectionMode;
  sectionOrder: SectionOrder | null;
  timingMode: TimingMode;
  durationSeconds: number | null;
  mcqDurationSeconds: number | null;
  codingDurationSeconds: number | null;
}

export interface SectionResolvedUpdate {
  sectionMode: SectionMode;
  sectionOrder: SectionOrder | null;
  timingMode: TimingMode;
  durationSeconds: number | null;
  mcqDurationSeconds: number | null;
  codingDurationSeconds: number | null;
}

/**
 * Validates and resolves sectionMode / sectionOrder / timingMode / durations
 * against the merged quiz state and MCQ/coding question counts per §5.1.
 */
export function resolveSectionSettings(
  input: SectionSettingsInput,
  current: CurrentSectionState | null,
  counts: { mcqCount: number; codingCount: number },
): SectionResolvedUpdate {
  const hasMcq = counts.mcqCount > 0;
  const hasCoding = counts.codingCount > 0;
  const hasBoth = hasMcq && hasCoding;

  const sectionMode: SectionMode = input.sectionMode ?? current?.sectionMode ?? "free";
  const rawOrder =
    input.sectionOrder !== undefined ? input.sectionOrder : (current?.sectionOrder ?? null);
  const sectionOrder: SectionOrder | null = sectionMode === "sequential" ? rawOrder : null;

  if (sectionMode === "sequential" && hasBoth && !sectionOrder) {
    throw new InvalidSectionConfigError(
      "sectionOrder is required when sectionMode is sequential and both MCQ and coding sections exist",
      [{ path: "sectionOrder", message: "sectionOrder is required" }],
    );
  }

  const timingMode: TimingMode = input.timingMode ?? current?.timingMode ?? "single";

  const currentTimed = current ? current.durationSeconds !== null : false;
  const effectiveTimed =
    input.timed !== undefined
      ? input.timed
      : input.durationSeconds !== undefined
        ? input.durationSeconds !== null
        : currentTimed;

  if (timingMode === "per_section") {
    if (input.durationSeconds !== undefined && input.durationSeconds !== null) {
      throw new InvalidSectionConfigError(
        "durationSeconds cannot be supplied directly when timingMode is per_section",
        [{ path: "durationSeconds", message: "durationSeconds is derived for per_section timing" }],
      );
    }

    if (!effectiveTimed) {
      throw new InvalidSectionConfigError(
        "timingMode per_section requires the quiz to be timed",
        [{ path: "timingMode", message: "timingMode per_section requires a timed quiz" }],
      );
    }

    if (sectionMode !== "sequential") {
      throw new InvalidSectionConfigError(
        "timingMode per_section is valid only when sectionMode is sequential",
        [{ path: "timingMode", message: "per_section timing requires sequential sectionMode" }],
      );
    }

    if (!hasBoth) {
      throw new InvalidSectionConfigError(
        "timingMode per_section requires both MCQ and coding sections to have at least one question",
        [{ path: "timingMode", message: "per_section timing requires both sections" }],
      );
    }

    if (!sectionOrder) {
      throw new InvalidSectionConfigError(
        "sectionOrder is required for sequential per_section timing",
        [{ path: "sectionOrder", message: "sectionOrder is required" }],
      );
    }

    const mcqDurationSeconds =
      input.mcqDurationSeconds !== undefined
        ? input.mcqDurationSeconds
        : (current?.mcqDurationSeconds ?? null);
    const codingDurationSeconds =
      input.codingDurationSeconds !== undefined
        ? input.codingDurationSeconds
        : (current?.codingDurationSeconds ?? null);

    if (
      mcqDurationSeconds === null ||
      !Number.isInteger(mcqDurationSeconds) ||
      mcqDurationSeconds < DURATION_MIN_SECONDS ||
      mcqDurationSeconds > DURATION_MAX_SECONDS
    ) {
      throw new InvalidSectionConfigError(
        `mcqDurationSeconds must be an integer between ${DURATION_MIN_SECONDS} and ${DURATION_MAX_SECONDS}`,
        [{ path: "mcqDurationSeconds", message: "Invalid mcqDurationSeconds" }],
      );
    }

    if (
      codingDurationSeconds === null ||
      !Number.isInteger(codingDurationSeconds) ||
      codingDurationSeconds < DURATION_MIN_SECONDS ||
      codingDurationSeconds > DURATION_MAX_SECONDS
    ) {
      throw new InvalidSectionConfigError(
        `codingDurationSeconds must be an integer between ${DURATION_MIN_SECONDS} and ${DURATION_MAX_SECONDS}`,
        [{ path: "codingDurationSeconds", message: "Invalid codingDurationSeconds" }],
      );
    }

    return {
      sectionMode,
      sectionOrder,
      timingMode: "per_section",
      mcqDurationSeconds,
      codingDurationSeconds,
      durationSeconds: mcqDurationSeconds + codingDurationSeconds,
    };
  }

  // timingMode === "single"
  if (
    (input.mcqDurationSeconds !== undefined && input.mcqDurationSeconds !== null) ||
    (input.codingDurationSeconds !== undefined && input.codingDurationSeconds !== null)
  ) {
    throw new InvalidSectionConfigError(
      "mcqDurationSeconds and codingDurationSeconds are only allowed when timingMode is per_section",
      [{ path: "timingMode", message: "Section durations require timingMode per_section" }],
    );
  }

  if (!effectiveTimed) {
    return {
      sectionMode,
      sectionOrder,
      timingMode: "single",
      mcqDurationSeconds: null,
      codingDurationSeconds: null,
      durationSeconds: null,
    };
  }

  // If switching from per_section -> single on a timed quiz without a fresh durationSeconds, require valid single duration.
  const switchingFromPerSection =
    current?.timingMode === "per_section" && input.timingMode === "single";
  const singleDuration =
    input.durationSeconds !== undefined
      ? input.durationSeconds
      : switchingFromPerSection
        ? null
        : (current?.durationSeconds ?? null);

  if (
    singleDuration === null ||
    !Number.isInteger(singleDuration) ||
    singleDuration < DURATION_MIN_SECONDS ||
    singleDuration > DURATION_MAX_SECONDS
  ) {
    throw new InvalidSectionConfigError(
      `durationSeconds must be between ${DURATION_MIN_SECONDS} and ${DURATION_MAX_SECONDS}`,
      [{ path: "durationSeconds", message: "Valid durationSeconds is required" }],
    );
  }

  return {
    sectionMode,
    sectionOrder,
    timingMode: "single",
    mcqDurationSeconds: null,
    codingDurationSeconds: null,
    durationSeconds: singleDuration,
  };
}
