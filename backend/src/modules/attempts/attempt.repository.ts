import type { Prisma } from "../../generated/prisma/client.js";
import { randomUUID } from "crypto";
import { prisma } from "../../config/database.js";
import { isEligible } from "../quiz/access.js";
import { buildOrders } from "../quiz/order.js";
import { computeCodingScore, scoreAttempt } from "../quiz/scoring.js";
import type { Snapshot } from "../quiz/snapshot.js";
import {
  AttemptNotActiveError,
  AttemptOnAnotherDeviceError,
  TerminateNotApplicableError,
  ExamTabRequiredError,
  AttemptTabReplacedError,
  ScreenCheckUnavailableError,
  MultipleScreensError,
  VirtualMachineDetectedError,
  QuizNotAvailableError,
  QuizNotOpenError,
  QuizClosedError,
  NotEligibleError,
  MaxAttemptsReachedError,
  QuizValidationError,
  AttemptExpiredError,
} from "../quiz/quiz.errors.js";
import { computeManualSectionFinishDates, evaluateAttemptSections } from "./sectionTiming.js";
import type { CodeLanguage } from "../coding/coding.constants.js";
import { NotFoundError, UnauthorizedError } from "../../core/errors/index.js";
import {
  classifyDetail,
  isCountable,
  shouldCount,
  shouldTerminate,
  type ProctorEventType,
} from "./proctorRules.js";
import {
  classifyVm,
  effectiveDeviceClass,
  evaluateScreens,
  type DeviceClass,
  type DeviceClassHeadersInput,
  type VmVerdict,
} from "./enforcement.rules.js";
import type { DeviceReportInput } from "./enforcement.schema.js";

export function assertAttemptSession(
  attempt: { id: string; sessionId: string | null; startedAt: Date; expiresAt: Date | null },
  sid: string | undefined,
): void {
  if (attempt.sessionId !== null && attempt.sessionId !== sid) {
    throw new AttemptOnAnotherDeviceError({
      attemptId: attempt.id,
      startedAt: attempt.startedAt.toISOString(),
      expiresAt: attempt.expiresAt?.toISOString() ?? null,
    });
  }
}

export function assertExamTab(
  attempt: { requireNewTab: boolean; activeTabId: string | null },
  examTabId: string | undefined,
): void {
  if (!attempt.requireNewTab) return;
  if (!examTabId) {
    throw new ExamTabRequiredError();
  }
  if (attempt.activeTabId !== examTabId) {
    throw new AttemptTabReplacedError();
  }
}

export function assertActiveAttemptAccess(
  attempt: {
    id: string;
    sessionId: string | null;
    startedAt: Date;
    expiresAt: Date | null;
    requireNewTab: boolean;
    activeTabId: string | null;
  },
  context: { sid?: string; examTabId?: string },
): void {
  if (attempt.sessionId !== null) {
    if (!context.sid) {
      throw new UnauthorizedError("Login session expired; please refresh your session");
    }
    assertAttemptSession(attempt, context.sid);
  }
  assertExamTab(attempt, context.examTabId);
}

function evaluateDeviceGates(params: {
  checkMultiScreen: boolean;
  checkVirtualMachine: boolean;
  device: DeviceReportInput | undefined;
}): { vmVerdict: VmVerdict | null; sanitizedReport: Prisma.InputJsonValue | undefined } {
  if (params.checkMultiScreen) {
    const screenOutcome = evaluateScreens(params.device?.screens);
    if (screenOutcome === "multiple") {
      throw new MultipleScreensError();
    }
    if (screenOutcome === "unavailable") {
      throw new ScreenCheckUnavailableError();
    }
  }

  let vmVerdict: VmVerdict | null = null;
  if (params.checkVirtualMachine) {
    const vmResult = classifyVm(params.device?.vm);
    if (vmResult.verdict !== "clear") {
      throw new VirtualMachineDetectedError();
    }
    vmVerdict = vmResult.verdict;
  }

  return {
    vmVerdict,
    sanitizedReport: params.device as unknown as Prisma.InputJsonValue | undefined,
  };
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "P2002"
  );
}

async function finalizeAttemptInTx(
  tx: Prisma.TransactionClient,
  attemptId: string,
  data: {
    status: "submitted" | "auto_submitted";
    submittedAt: Date;
    score: number;
    maxScore: number;
    mcqScore: number;
    mcqMaxScore: number;
    codingScore: number;
    codingMaxScore: number;
    terminationReason?: "proctor_violation_limit" | "terminated_from_other_device" | null;
    proctorFlagged?: boolean;
    answers: Array<{
      questionId: string;
      isCorrect: boolean;
      pointsAwarded: number;
    }>;
  },
): Promise<boolean> {
  const updated = await tx.attempt.updateMany({
    where: { id: attemptId, status: "in_progress" },
    data: {
      status: data.status,
      submittedAt: data.submittedAt,
      score: data.score,
      maxScore: data.maxScore,
      mcqScore: data.mcqScore,
      mcqMaxScore: data.mcqMaxScore,
      codingScore: data.codingScore,
      codingMaxScore: data.codingMaxScore,
      ...(data.terminationReason !== undefined
        ? { terminationReason: data.terminationReason }
        : {}),
      ...(data.proctorFlagged !== undefined
        ? { proctorFlagged: data.proctorFlagged }
        : {}),
    },
  });

  if (updated.count === 0) {
    return false;
  }

  for (const answer of data.answers) {
    await tx.attemptAnswer.updateMany({
      where: { attemptId, questionId: answer.questionId },
      data: {
        isCorrect: answer.isCorrect,
        pointsAwarded: answer.pointsAwarded,
      },
    });
  }

  return true;
}

async function scoreAttemptWithCodingInTx(
  tx: Prisma.TransactionClient,
  attemptId: string,
  quizVersion: { snapshot: unknown },
  saved: Array<{ questionId: string; selectedOptionIds: string[] }>,
) {
  const snapshot = quizVersion.snapshot as unknown as Snapshot;
  const savedAnswers = Object.fromEntries(saved.map((a) => [a.questionId, a.selectedOptionIds]));
  const mcq = scoreAttempt(snapshot.questions, savedAnswers);

  const codingQuestions = snapshot.codingQuestions ?? [];
  let codingScore = 0;
  let codingMaxScore = 0;

  if (codingQuestions.length > 0) {
    const completedJobs = await tx.codeJob.findMany({
      where: { attemptId, kind: "submit", status: "completed" },
      select: { codingQuestionId: true, earnedWeight: true },
    });
    const coding = computeCodingScore(codingQuestions, completedJobs);
    codingScore = coding.score;
    codingMaxScore = coding.maxScore;
  }

  return {
    score: mcq.score + codingScore,
    maxScore: mcq.maxScore + codingMaxScore,
    mcqScore: mcq.score,
    mcqMaxScore: mcq.maxScore,
    codingScore,
    codingMaxScore,
    answers: mcq.answers,
  };
}

export const ATTEMPT_DETAIL_INCLUDE = {
  quiz: true,
  quizVersion: true,
  answers: true,
  codeDrafts: true,
} satisfies Prisma.AttemptInclude;

export class AttemptRepository {
  async findById(id: string) {
    return prisma.attempt.findUnique({
      where: { id },
      include: ATTEMPT_DETAIL_INCLUDE,
    });
  }

  async findByIdForUser(id: string, userId: string) {
    return prisma.attempt.findFirst({
      where: { id, userId },
      include: ATTEMPT_DETAIL_INCLUDE,
    });
  }

  async findActiveAttempt(quizId: string, userId: string) {
    return prisma.attempt.findFirst({
      where: {
        quizId,
        userId,
        status: "in_progress",
      },
      include: ATTEMPT_DETAIL_INCLUDE,
    });
  }

  async findActiveAttemptsForUser(userId: string) {
    return prisma.attempt.findMany({
      where: { userId, status: "in_progress" },
      include: ATTEMPT_DETAIL_INCLUDE,
    });
  }

  /**
   * Executes all 7 start-attempt steps from §4.8 inside a single transaction.
   * Handles concurrent duplicate-start race on `attempt_one_active` via P2002 fallback.
   */
  async startOrResumeAttempt(
    quizId: string,
    userId: string,
    body: {
      fullscreenSupported?: boolean;
      proctoringAcknowledged?: boolean;
      device?: DeviceReportInput;
    } = {},
    context: {
      sid?: string;
      examTabId?: string;
      headers?: DeviceClassHeadersInput;
    } = {},
  ) {
    const now = new Date();

    try {
      return await prisma.$transaction(async (tx) => {
        const [user, quiz] = await Promise.all([
          tx.user.findUnique({
            where: { id: userId, deleted: false },
            select: { email: true },
          }),
          tx.quiz.findFirst({
            where: { id: quizId, deleted: false },
          }),
        ]);

        if (!user) throw new UnauthorizedError("User not found");
        // 1. Quiz exists, not deleted, published
        if (!quiz) throw new NotFoundError("Quiz not found");
        if (quiz.status !== "published") {
          throw new QuizNotAvailableError();
        }

        // 2. Window [opensAt, closesAt]
        if (quiz.opensAt && now < quiz.opensAt) {
          throw new QuizNotOpenError();
        }
        if (quiz.closesAt && now > quiz.closesAt) {
          throw new QuizClosedError();
        }

        // 3. Eligibility (§4.4 / O7; owner may always attempt own quiz)
        if (
          quiz.ownerId !== userId &&
          !isEligible(user.email, {
            allowedEmailDomains: quiz.allowedEmailDomains,
            allowedEmails: quiz.allowedEmails,
          })
        ) {
          throw new NotEligibleError();
        }

        // Validate start body against quiz proctoring & enforcement toggles (§5.3, §4.4)
        const anyToggleOn =
          quiz.proctoringEnabled &&
          (quiz.checkMultiScreen ||
            quiz.checkVirtualMachine ||
            quiz.requireNewTab ||
            quiz.consoleLockdown);

        if (quiz.proctoringEnabled) {
          const issues: Array<{ path: string; message: string }> = [];
          if (body.fullscreenSupported === undefined) {
            issues.push({
              path: "fullscreenSupported",
              message: "fullscreenSupported is required for proctored quizzes",
            });
          }
          if (body.proctoringAcknowledged !== true) {
            issues.push({
              path: "proctoringAcknowledged",
              message: "proctoringAcknowledged must be true for proctored quizzes",
            });
          }
          if (anyToggleOn && !body.device) {
            issues.push({
              path: "device",
              message: "device is required when enforcement checks are enabled",
            });
          }
          if (!anyToggleOn && body.device !== undefined) {
            issues.push({
              path: "device",
              message: "device must be absent when no enforcement checks are enabled",
            });
          }
          if (issues.length > 0) {
            throw new QuizValidationError(issues[0].message, issues);
          }

          if (!context.sid) {
            throw new UnauthorizedError("Login session expired; please refresh your session");
          }
        } else {
          const issues: Array<{ path: string; message: string }> = [];
          if (body.fullscreenSupported !== undefined) {
            issues.push({
              path: "fullscreenSupported",
              message: "fullscreenSupported must be absent for non-proctored quizzes",
            });
          }
          if (body.proctoringAcknowledged !== undefined) {
            issues.push({
              path: "proctoringAcknowledged",
              message: "proctoringAcknowledged must be absent for non-proctored quizzes",
            });
          }
          if (body.device !== undefined) {
            issues.push({
              path: "device",
              message: "device must be absent for non-proctored quizzes",
            });
          }
          if (issues.length > 0) {
            throw new QuizValidationError(issues[0].message, issues);
          }
        }

        const resolvedDeviceClass: DeviceClass | null = quiz.proctoringEnabled
          ? body.device
            ? effectiveDeviceClass(body.device, context.headers ?? {})
            : "desktop"
          : null;
        const isDesktop = resolvedDeviceClass === "desktop";

        const effCheckMultiScreen = quiz.proctoringEnabled && quiz.checkMultiScreen && isDesktop;
        const effCheckVirtualMachine =
          quiz.proctoringEnabled && quiz.checkVirtualMachine && isDesktop;
        const effRequireNewTab = quiz.proctoringEnabled && quiz.requireNewTab && isDesktop;
        const effConsoleLockdown = quiz.proctoringEnabled && quiz.consoleLockdown && isDesktop;

        // Enforce nested `screens` / `vm` presence strictly on desktop when required (§5.2)
        if (body.device) {
          const nestedIssues: Array<{ path: string; message: string }> = [];
          if (effCheckMultiScreen && body.device.screens === undefined) {
            nestedIssues.push({
              path: "device.screens",
              message: "device.screens is required when checkMultiScreen is enabled",
            });
          } else if (!quiz.checkMultiScreen && body.device.screens !== undefined) {
            nestedIssues.push({
              path: "device.screens",
              message: "device.screens must be absent when checkMultiScreen is disabled",
            });
          }
          if (effCheckVirtualMachine && body.device.vm === undefined) {
            nestedIssues.push({
              path: "device.vm",
              message: "device.vm is required when checkVirtualMachine is enabled",
            });
          } else if (!quiz.checkVirtualMachine && body.device.vm !== undefined) {
            nestedIssues.push({
              path: "device.vm",
              message: "device.vm must be absent when checkVirtualMachine is disabled",
            });
          }
          if (nestedIssues.length > 0) {
            throw new QuizValidationError(nestedIssues[0].message, nestedIssues);
          }
        }

        // 4. Lazy-finalize any expired in_progress attempt of this user on this quiz
        const activeAttempt = await tx.attempt.findFirst({
          where: { quizId, userId, status: "in_progress" },
          include: ATTEMPT_DETAIL_INCLUDE,
        });

        if (activeAttempt) {
          if (activeAttempt.expiresAt && now >= activeAttempt.expiresAt) {
            const scored = await scoreAttemptWithCodingInTx(
              tx,
              activeAttempt.id,
              activeAttempt.quizVersion,
              activeAttempt.answers,
            );
            await finalizeAttemptInTx(tx, activeAttempt.id, {
              status: "auto_submitted",
              submittedAt: activeAttempt.expiresAt,
              ...scored,
            });
          } else {
            // 5. Active, non-expired attempt exists -> session bind + re-run gates + claim tab
            if (quiz.proctoringEnabled || activeAttempt.sessionId !== null) {
              assertAttemptSession(activeAttempt, context.sid);
            }

            evaluateDeviceGates({
              checkMultiScreen: activeAttempt.checkMultiScreen,
              checkVirtualMachine: activeAttempt.checkVirtualMachine,
              device: body.device,
            });

            if (activeAttempt.requireNewTab) {
              if (!context.examTabId) {
                throw new ExamTabRequiredError();
              }
              const updatedAttempt = await tx.attempt.update({
                where: { id: activeAttempt.id },
                data: { activeTabId: context.examTabId },
                include: ATTEMPT_DETAIL_INCLUDE,
              });
              return { attempt: updatedAttempt, resumed: true };
            }

            return { attempt: activeAttempt, resumed: true };
          }
        }

        // 5b/6a. Run screen & VM checks BEFORE consuming any attempt or creating row (§4.4 steps 5-6)
        const { vmVerdict, sanitizedReport } = evaluateDeviceGates({
          checkMultiScreen: effCheckMultiScreen,
          checkVirtualMachine: effCheckVirtualMachine,
          device: body.device,
        });

        if (effRequireNewTab && !context.examTabId) {
          throw new ExamTabRequiredError();
        }

        // 6. Check maxAttempts (all existing attempts are now non-in_progress), including AttemptGrant (§5.7)
        const attemptsCount = await tx.attempt.count({
          where: { quizId, userId },
        });
        if (quiz.maxAttempts !== null) {
          const grant = await tx.attemptGrant.findUnique({
            where: { quizId_userId: { quizId, userId } },
            select: { extraAttempts: true },
          });
          const allowedAttempts = quiz.maxAttempts + (grant?.extraAttempts ?? 0);
          if (attemptsCount >= allowedAttempts) {
            throw new MaxAttemptsReachedError();
          }
        }

        // 7. Create new attempt pinned to currentVersionNumber
        if (quiz.currentVersionNumber === null) {
          throw new QuizNotAvailableError();
        }

        const version = await tx.quizVersion.findUnique({
          where: {
            quizId_versionNumber: {
              quizId,
              versionNumber: quiz.currentVersionNumber,
            },
          },
        });
        if (!version) {
          throw new QuizNotAvailableError();
        }

        const snapshot = version.snapshot as unknown as Snapshot;
        const durationSeconds = snapshot.settings.durationSeconds;

        let expiresAt: Date | null = null;
        if (durationSeconds !== null) {
          const durationEnd = new Date(now.getTime() + durationSeconds * 1000);
          expiresAt = quiz.closesAt
            ? new Date(Math.min(durationEnd.getTime(), quiz.closesAt.getTime()))
            : durationEnd;
        } else if (quiz.closesAt) {
          expiresAt = quiz.closesAt;
        }

        const { questionOrder, optionOrders } = buildOrders(
          snapshot.questions,
          snapshot.settings.shuffleQuestions,
          snapshot.settings.shuffleOptions,
        );

        const attempt = await tx.attempt.create({
          data: {
            quizId,
            quizVersionId: version.id,
            userId,
            attemptNumber: attemptsCount + 1,
            startedAt: now,
            expiresAt,
            questionOrder: questionOrder as unknown as Prisma.InputJsonValue,
            optionOrders: optionOrders as unknown as Prisma.InputJsonValue,
            proctorMode: quiz.proctoringEnabled
              ? body.fullscreenSupported
                ? "fullscreen"
                : "monitor_only"
              : null,
            maxViolations: quiz.proctoringEnabled ? quiz.maxViolations : null,
            sessionId: quiz.proctoringEnabled ? context.sid ?? null : null,
            deviceClass: resolvedDeviceClass,
            checkMultiScreen: effCheckMultiScreen,
            checkVirtualMachine: effCheckVirtualMachine,
            requireNewTab: effRequireNewTab,
            consoleLockdown: effConsoleLockdown,
            vmVerdict,
            ...(body.device !== undefined ? { deviceReport: sanitizedReport } : {}),
            activeTabId: effRequireNewTab ? context.examTabId ?? null : null,
          },
          include: ATTEMPT_DETAIL_INCLUDE,
        });

        return { attempt, resumed: false };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        const existing = await this.findActiveAttempt(quizId, userId);
        if (existing) {
          if (existing.sessionId !== null) {
            assertAttemptSession(existing, context.sid);
          }
          if (existing.requireNewTab) {
            if (!context.examTabId) throw new ExamTabRequiredError();
            const claimed = await prisma.attempt.update({
              where: { id: existing.id },
              data: { activeTabId: context.examTabId },
              include: ATTEMPT_DETAIL_INCLUDE,
            });
            return { attempt: claimed, resumed: true };
          }
          return { attempt: existing, resumed: true };
        }
      }
      throw error;
    }
  }

  async findCodingSubmitJobsForAttempt(attemptId: string) {
    return prisma.codeJob.findMany({
      where: { attemptId, kind: "submit" },
      select: {
        codingQuestionId: true,
        status: true,
        language: true,
        code: true,
        result: true,
        earnedWeight: true,
        totalWeight: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
    });
  }

  async applySectionAutoFinishIfNeeded(
    attemptId: string,
    firstSectionFinishedAt: Date,
    updatedExpiresAt: Date | null,
  ): Promise<boolean> {
    const res = await prisma.attempt.updateMany({
      where: {
        id: attemptId,
        status: "in_progress",
        firstSectionFinishedAt: null,
      },
      data: {
        firstSectionFinishedAt,
        expiresAt: updatedExpiresAt,
      },
    });
    return res.count > 0;
  }

  async finishFirstSection(
    attemptId: string,
    userId: string,
    requestedSection: "mcq" | "coding",
    context: { sid?: string; examTabId?: string } = {},
  ) {
    const outcome = await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM "Attempt" WHERE id = ${attemptId} AND "userId" = ${userId} FOR UPDATE
      `;
      if (locked.length === 0) {
        throw new NotFoundError("Attempt not found");
      }

      const now = new Date();
      const attempt = await tx.attempt.findUnique({
        where: { id: attemptId },
        include: ATTEMPT_DETAIL_INCLUDE,
      });
      if (!attempt) {
        throw new NotFoundError("Attempt not found");
      }

      if (attempt.status === "in_progress" && attempt.expiresAt && now >= attempt.expiresAt) {
      const scoredExpired = await scoreAttemptWithCodingInTx(
        tx,
        attempt.id,
        attempt.quizVersion,
        attempt.answers,
      );
      await finalizeAttemptInTx(tx, attempt.id, {
        status: "auto_submitted",
        submittedAt: attempt.expiresAt,
        ...scoredExpired,
      });
        return { outcome: "expired" as const };
      }

      if (attempt.status !== "in_progress") {
        return { outcome: "not_active" as const, terminationReason: attempt.terminationReason };
      }

      assertActiveAttemptAccess(attempt, context);

      const snapshot = attempt.quizVersion.snapshot as unknown as Snapshot;
      const evaluated = evaluateAttemptSections(snapshot, attempt, now);

      if (evaluated.autoFinishNotice) {
        await tx.attempt.update({
          where: { id: attempt.id },
          data: {
            firstSectionFinishedAt: evaluated.autoFinishNotice.firstSectionFinishedAt,
            expiresAt: evaluated.autoFinishNotice.updatedExpiresAt,
          },
        });
      }

      const hasBoth =
        snapshot.questions.length > 0 && (snapshot.codingQuestions?.length ?? 0) > 0;
      if (!hasBoth || snapshot.settings.sectionMode !== "sequential") {
        return {
          outcome: "invalid_request" as const,
          message: "Sections can only be finished on sequential quizzes with MCQ and coding sections",
        };
      }

      const firstSection =
        snapshot.settings.sectionOrder === "coding_first" ? "coding" : "mcq";
      if (requestedSection !== firstSection) {
        return {
          outcome: "invalid_request" as const,
          message: `Only the first section ('${firstSection}') can be finished via sections/finish`,
        };
      }

      if (attempt.firstSectionFinishedAt || evaluated.autoFinishNotice) {
        const refreshed = await tx.attempt.findUnique({
          where: { id: attempt.id },
          include: ATTEMPT_DETAIL_INCLUDE,
        });
        return { outcome: "ok" as const, attempt: refreshed! };
      }

      const dates = computeManualSectionFinishDates(snapshot, attempt, now);
      const updated = await tx.attempt.update({
        where: { id: attempt.id },
        data: {
          firstSectionFinishedAt: dates.firstSectionFinishedAt,
          expiresAt: dates.expiresAt,
        },
        include: ATTEMPT_DETAIL_INCLUDE,
      });

      return { outcome: "ok" as const, attempt: updated };
    });

    if (outcome.outcome === "expired") {
      throw new AttemptExpiredError();
    }
    if (outcome.outcome === "not_active") {
      throw new AttemptNotActiveError(
        outcome.terminationReason ? { terminationReason: outcome.terminationReason } : undefined,
      );
    }
    if (outcome.outcome === "invalid_request") {
      throw new QuizValidationError(outcome.message, [
        { path: "section", message: outcome.message },
      ]);
    }

    return outcome.attempt;
  }

  async upsertCodeDraft(
    attemptId: string,
    codingQuestionId: string,
    language: CodeLanguage,
    code: string,
  ) {
    return prisma.codeDraft.upsert({
      where: {
        attemptId_codingQuestionId_language: {
          attemptId,
          codingQuestionId,
          language,
        },
      },
      update: { code },
      create: {
        attemptId,
        codingQuestionId,
        language,
        code,
      },
    });
  }

  async updateAnswer(
    attemptId: string,
    questionId: string,
    selectedOptionIds: string[],
  ) {
    return prisma.attemptAnswer.upsert({
      where: { attemptId_questionId: { attemptId, questionId } },
      update: { selectedOptionIds, updatedAt: new Date() },
      create: {
        attemptId,
        questionId,
        selectedOptionIds,
      },
    });
  }

  async saveAnswersAndFinalize(
    attemptId: string,
    userId: string,
    selectedAnswers: Record<string, string[]>,
    options: {
      status: "submitted" | "auto_submitted";
      submittedAt?: Date;
    },
  ): Promise<boolean> {
    return prisma.$transaction(
      async (tx) => {
        const locked = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM "Attempt" WHERE id = ${attemptId} AND "userId" = ${userId} FOR UPDATE
        `;
        if (locked.length === 0) throw new NotFoundError("Attempt not found");

        const attempt = await tx.attempt.findUnique({
          where: { id: attemptId },
          include: { quizVersion: true, answers: true },
        });
        if (!attempt) throw new NotFoundError("Attempt not found");
        if (attempt.status !== "in_progress") return false;

        const mergedAnswers: Record<string, string[]> = {};
        for (const existing of attempt.answers) {
          mergedAnswers[existing.questionId] = existing.selectedOptionIds;
        }
        const submittedEntries = Object.entries(selectedAnswers);
        for (const [questionId, selectedOptionIds] of submittedEntries) {
          mergedAnswers[questionId] = selectedOptionIds;
        }

        const snapshot = attempt.quizVersion.snapshot as unknown as Snapshot;
        const mcq = scoreAttempt(snapshot.questions, mergedAnswers);

        const codingQuestions = snapshot.codingQuestions ?? [];
        let codingScore = 0;
        let codingMaxScore = 0;
        if (codingQuestions.length > 0) {
          const completedJobs = await tx.codeJob.findMany({
            where: { attemptId, kind: "submit", status: "completed" },
            select: { codingQuestionId: true, earnedWeight: true },
          });
          const coding = computeCodingScore(codingQuestions, completedJobs);
          codingScore = coding.score;
          codingMaxScore = coding.maxScore;
        }

        const scoredByQ = new Map(
          mcq.answers.map((a) => [
            a.questionId,
            { isCorrect: a.isCorrect, pointsAwarded: a.pointsAwarded },
          ]),
        );

        const rowsToPersist = Array.from(
          new Set([
            ...Object.keys(mergedAnswers),
            ...mcq.answers.map((a) => a.questionId),
          ]),
        ).map((questionId) => {
          const graded = scoredByQ.get(questionId);
          return {
            attemptId,
            questionId,
            selectedOptionIds: mergedAnswers[questionId] ?? [],
            isCorrect: graded?.isCorrect ?? false,
            pointsAwarded: graded?.pointsAwarded ?? 0,
          };
        });

        await tx.attemptAnswer.deleteMany({ where: { attemptId } });
        if (rowsToPersist.length > 0) {
          await tx.attemptAnswer.createMany({ data: rowsToPersist });
        }

        const submittedAt = options.submittedAt ?? attempt.expiresAt ?? new Date();
        const updatedAttempt = await tx.attempt.updateMany({
          where: { id: attemptId, status: "in_progress" },
          data: {
            status: options.status,
            submittedAt,
            score: mcq.score + codingScore,
            maxScore: mcq.maxScore + codingMaxScore,
            mcqScore: mcq.score,
            mcqMaxScore: mcq.maxScore,
            codingScore,
            codingMaxScore,
          },
        });
        if (updatedAttempt.count === 0) return false;

        if (submittedEntries.length > 0) {
          const persistedRows = await tx.attemptAnswer.findMany({
            where: { attemptId },
            select: { questionId: true, selectedOptionIds: true },
          });
          const persistedByQ = new Map(
            persistedRows.map((row) => [row.questionId, row.selectedOptionIds]),
          );
          for (const [questionId, expectedOptionIds] of submittedEntries) {
            const persisted = persistedByQ.get(questionId);
            if (
              !persisted ||
              persisted.length !== expectedOptionIds.length ||
              persisted.some((optId, idx) => optId !== expectedOptionIds[idx])
            ) {
              throw new Error(`Database verification failed for answer ${questionId}`);
            }
          }
        }

        const verifiedRow = await tx.attempt.findUnique({
          where: { id: attemptId },
          select: { status: true, submittedAt: true },
        });
        if (!verifiedRow || verifiedRow.status !== options.status || !verifiedRow.submittedAt) {
          throw new Error("Database verification failed for attempt finalization");
        }

        return true;
      },
      { maxWait: 15_000, timeout: 25_000 },
    );
  }

  async saveAnswersAndFinalizeExpired(
    attemptId: string,
    userId: string,
    selectedAnswers: Record<string, string[]>,
  ) {
    return this.saveAnswersAndFinalize(attemptId, userId, selectedAnswers, {
      status: "auto_submitted",
    });
  }

  async finalizeAttemptTransactional(
    attemptId: string,
    options: {
      status: "submitted" | "auto_submitted";
      submittedAt: Date;
      terminationReason?: "proctor_violation_limit" | "terminated_from_other_device" | null;
      proctorFlagged?: boolean;
    },
  ): Promise<boolean> {
    return prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM "Attempt" WHERE id = ${attemptId} FOR UPDATE
      `;
      if (locked.length === 0) return false;

      const attempt = await tx.attempt.findUnique({
        where: { id: attemptId },
        include: { quizVersion: true, answers: true },
      });
      if (!attempt || attempt.status !== "in_progress") return false;

      const scored = await scoreAttemptWithCodingInTx(
        tx,
        attemptId,
        attempt.quizVersion,
        attempt.answers,
      );

      return finalizeAttemptInTx(tx, attemptId, {
        status: options.status,
        submittedAt: options.submittedAt,
        ...(options.terminationReason !== undefined
          ? { terminationReason: options.terminationReason }
          : {}),
        ...(options.proctorFlagged !== undefined
          ? { proctorFlagged: options.proctorFlagged }
          : {}),
        ...scored,
      });
    }, { maxWait: 15_000, timeout: 25_000 });
  }

  async listUserAttempts(
    userId: string,
    options: { page: number; pageSize: number },
  ) {
    const [attempts, total] = await Promise.all([
      prisma.attempt.findMany({
        where: { userId },
        skip: (options.page - 1) * options.pageSize,
        take: options.pageSize,
        orderBy: { startedAt: "desc" },
        include: {
          quiz: { select: { id: true, title: true } },
          quizVersion: { select: { snapshot: true } },
        },
      }),
      prisma.attempt.count({ where: { userId } }),
    ]);

    return { attempts, total };
  }

  async findActiveNewTabAttemptForSession(userId: string, sid: string) {
    return prisma.attempt.findFirst({
      where: {
        userId,
        sessionId: sid,
        status: "in_progress",
        requireNewTab: true,
      },
      include: {
        quiz: { select: { id: true, title: true, shareSlug: true } },
        quizVersion: true,
        answers: true,
      },
      orderBy: { startedAt: "desc" },
    });
  }

  async terminateAttemptFromOtherDevice(attemptId: string, userId: string, sid: string) {
    return prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM "Attempt" WHERE id = ${attemptId} AND "userId" = ${userId} FOR UPDATE
      `;
      if (locked.length === 0) {
        throw new NotFoundError("Attempt not found");
      }

      const now = new Date();
      const attempt = await tx.attempt.findUnique({
        where: { id: attemptId },
        include: {
          quizVersion: true,
          answers: true,
        },
      });
      if (!attempt) {
        throw new NotFoundError("Attempt not found");
      }

      if (attempt.status === "in_progress" && attempt.expiresAt && now >= attempt.expiresAt) {
      const scoredExpired = await scoreAttemptWithCodingInTx(
        tx,
        attempt.id,
        attempt.quizVersion,
        attempt.answers,
      );
      await finalizeAttemptInTx(tx, attempt.id, {
        status: "auto_submitted",
        submittedAt: attempt.expiresAt,
        ...scoredExpired,
      });
        throw new AttemptExpiredError();
      }

      if (attempt.sessionId === null || attempt.sessionId === sid) {
        throw new TerminateNotApplicableError();
      }

      if (attempt.status !== "in_progress") {
        throw new AttemptNotActiveError(
          attempt.terminationReason ? { terminationReason: attempt.terminationReason } : undefined,
        );
      }

      const scoredTerm = await scoreAttemptWithCodingInTx(
        tx,
        attempt.id,
        attempt.quizVersion,
        attempt.answers,
      );
      await finalizeAttemptInTx(tx, attempt.id, {
        status: "auto_submitted",
        submittedAt: now,
        terminationReason: "terminated_from_other_device",
        proctorFlagged: true,
        ...scoredTerm,
      });

      return { terminated: true as const };
    });
  }

  async recordProctorEvent(
    attemptId: string,
    userId: string,
    input: {
      eventId?: string;
      type: ProctorEventType;
      detail?: string;
      clientOccurredAt?: Date;
    },
    context: {
      sid?: string;
      examTabId?: string;
    } = {},
  ) {
    const outcome = await prisma.$transaction(async (tx) => {
      // Lock the attempt row for this user so concurrent reports serialize cleanly (§5.2)
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM "Attempt" WHERE id = ${attemptId} AND "userId" = ${userId} FOR UPDATE
      `;
      if (locked.length === 0) {
        throw new NotFoundError("Attempt not found");
      }

      const now = new Date();

      const attempt = await tx.attempt.findUnique({
        where: { id: attemptId },
        include: {
          quizVersion: true,
          answers: true,
        },
      });
      if (!attempt) {
        throw new NotFoundError("Attempt not found");
      }

      // 1. Run lazy expiration first inside the same transaction
      if (attempt.status === "in_progress" && attempt.expiresAt && now >= attempt.expiresAt) {
      const scoredExpired = await scoreAttemptWithCodingInTx(
        tx,
        attempt.id,
        attempt.quizVersion,
        attempt.answers,
      );
      await finalizeAttemptInTx(tx, attempt.id, {
        status: "auto_submitted",
        submittedAt: attempt.expiresAt,
        ...scoredExpired,
      });
        return { outcome: "expired" as const };
      }

      if (attempt.status !== "in_progress") {
        return { outcome: "not_active" as const, terminationReason: attempt.terminationReason };
      }

      assertActiveAttemptAccess(attempt, context);

      const isProctored = attempt.proctorMode !== null && attempt.maxViolations !== null;
      if (isProctored && !input.eventId) {
        return { outcome: "missing_event_id" as const };
      }

      const effectiveEventId = input.eventId ?? randomUUID();

      // 2. Idempotency check on (attemptId, clientEventId)
      if (input.eventId) {
        const existing = await tx.proctorEvent.findUnique({
          where: {
            attemptId_clientEventId: {
              attemptId,
              clientEventId: input.eventId,
            },
          },
          select: { counted: true },
        });

        if (existing) {
          return {
            outcome: "ok" as const,
            data: {
              recorded: true as const,
              duplicate: true,
              counted: existing.counted,
              serverNow: now.toISOString(),
              proctor: isProctored
                ? {
                    mode: attempt.proctorMode!,
                    violationCount: attempt.violationCount,
                    maxViolations: attempt.maxViolations!,
                    warningsRemaining: Math.max(0, attempt.maxViolations! - attempt.violationCount),
                    terminated: false,
                    terminationReason: null,
                  }
                : null,
            },
          };
        }
      }

      // 3 & 4. Counting matrix + coalescing window (§4.2, §5.2)
      const detailClass = input.detail ? classifyDetail(input.detail) : null;
      const countable =
        isProctored &&
        isCountable(attempt.proctorMode!, input.type, detailClass, {
          checkMultiScreen: attempt.checkMultiScreen,
          consoleLockdown: attempt.consoleLockdown,
        });
      const counted = countable && shouldCount(attempt.lastCountedViolationAt, now);
      const nextViolationCount = counted ? attempt.violationCount + 1 : attempt.violationCount;

      if (counted) {
        await tx.attempt.update({
          where: { id: attempt.id },
          data: {
            violationCount: nextViolationCount,
            lastCountedViolationAt: now,
          },
        });
      }

      // 5. Append-only ProctorEvent row
      await tx.proctorEvent.create({
        data: {
          attemptId,
          type: input.type,
          clientEventId: effectiveEventId,
          detail: input.detail ?? null,
          counted,
          clientOccurredAt: input.clientOccurredAt ?? null,
        },
      });

      // 6. Termination on (maxViolations + 1)th counted violation
      const terminated =
        isProctored && counted && shouldTerminate(nextViolationCount, attempt.maxViolations!);

      if (terminated) {
        const scoredProctor = await scoreAttemptWithCodingInTx(
          tx,
          attempt.id,
          attempt.quizVersion,
          attempt.answers,
        );
        await finalizeAttemptInTx(tx, attempt.id, {
          status: "auto_submitted",
          submittedAt: now,
          terminationReason: "proctor_violation_limit",
          proctorFlagged: true,
          ...scoredProctor,
        });
      }

      return {
        outcome: "ok" as const,
        data: {
          recorded: true as const,
          duplicate: false,
          counted,
          serverNow: now.toISOString(),
          proctor: isProctored
            ? {
                mode: attempt.proctorMode!,
                violationCount: nextViolationCount,
                maxViolations: attempt.maxViolations!,
                warningsRemaining: Math.max(0, attempt.maxViolations! - nextViolationCount),
                terminated,
                terminationReason: terminated ? ("proctor_violation_limit" as const) : null,
              }
            : null,
        },
      };
    });

    if (outcome.outcome === "expired") {
      throw new AttemptExpiredError();
    }
    if (outcome.outcome === "not_active") {
      throw new AttemptNotActiveError(
        outcome.terminationReason ? { terminationReason: outcome.terminationReason } : undefined,
      );
    }
    if (outcome.outcome === "missing_event_id") {
      throw new QuizValidationError("eventId is required for proctored attempts", [
        { path: "eventId", message: "eventId is required for proctored attempts" },
      ]);
    }

    return outcome.data;
  }
}
