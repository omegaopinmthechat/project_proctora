import type { Prisma } from "../../generated/prisma/client.js";
import { randomUUID } from "crypto";
import { prisma } from "../../config/database.js";
import { isEligible } from "../quiz/access.js";
import { buildOrders } from "../quiz/order.js";
import { scoreAttempt } from "../quiz/scoring.js";
import type { Snapshot } from "../quiz/snapshot.js";
import {
  QuizNotAvailableError,
  QuizNotOpenError,
  QuizClosedError,
  NotEligibleError,
  MaxAttemptsReachedError,
  QuizValidationError,
  AttemptExpiredError,
  AttemptNotActiveError,
} from "../quiz/quiz.errors.js";
import { NotFoundError, UnauthorizedError } from "../../core/errors/index.js";
import {
  classifyDetail,
  isCountable,
  shouldCount,
  shouldTerminate,
  type ProctorEventType,
} from "./proctorRules.js";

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
    terminationReason?: "proctor_violation_limit" | null;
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

function scoreAttemptFromAnswers(
  quizVersion: { snapshot: unknown },
  saved: Array<{ questionId: string; selectedOptionIds: string[] }>,
) {
  const snapshot = quizVersion.snapshot as unknown as Snapshot;
  const savedAnswers = Object.fromEntries(saved.map((a) => [a.questionId, a.selectedOptionIds]));
  return scoreAttempt(snapshot.questions, savedAnswers);
}

export class AttemptRepository {
  async findById(id: string) {
    return prisma.attempt.findUnique({
      where: { id },
      include: {
        quiz: true,
        quizVersion: true,
        answers: true,
      },
    });
  }

  async findByIdForUser(id: string, userId: string) {
    return prisma.attempt.findFirst({
      where: { id, userId },
      include: {
        quiz: true,
        quizVersion: true,
        answers: true,
      },
    });
  }

  async findActiveAttempt(quizId: string, userId: string) {
    return prisma.attempt.findFirst({
      where: {
        quizId,
        userId,
        status: "in_progress",
      },
      include: {
        quiz: true,
        quizVersion: true,
        answers: true,
      },
    });
  }

  async findActiveAttemptsForUser(userId: string) {
    return prisma.attempt.findMany({
      where: { userId, status: "in_progress" },
      include: {
        quiz: true,
        quizVersion: true,
        answers: true,
      },
    });
  }

  /**
   * Executes all 7 start-attempt steps from §4.8 inside a single transaction.
   * Handles concurrent duplicate-start race on `attempt_one_active` via P2002 fallback.
   */
  async startOrResumeAttempt(
    quizId: string,
    userId: string,
    body: { fullscreenSupported?: boolean; proctoringAcknowledged?: boolean } = {},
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

        // Validate start body against quiz proctoring setting (§5.3)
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
          if (issues.length > 0) {
            throw new QuizValidationError(issues[0].message, issues);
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
          if (issues.length > 0) {
            throw new QuizValidationError(issues[0].message, issues);
          }
        }

        // 4. Lazy-finalize any expired in_progress attempt of this user on this quiz
        const activeAttempt = await tx.attempt.findFirst({
          where: { quizId, userId, status: "in_progress" },
          include: {
            quiz: true,
            quizVersion: true,
            answers: true,
          },
        });

        if (activeAttempt) {
          if (activeAttempt.expiresAt && now >= activeAttempt.expiresAt) {
            const { score, maxScore, answers } = scoreAttemptFromAnswers(
              activeAttempt.quizVersion,
              activeAttempt.answers,
            );
            await finalizeAttemptInTx(tx, activeAttempt.id, {
              status: "auto_submitted",
              submittedAt: activeAttempt.expiresAt,
              score,
              maxScore,
              answers,
            });
          } else {
            // 5. Active, non-expired attempt exists -> resume (HTTP 200)
            return { attempt: activeAttempt, resumed: true };
          }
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
          },
          include: {
            quiz: true,
            quizVersion: true,
            answers: true,
          },
        });

        return { attempt, resumed: false };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        const existing = await this.findActiveAttempt(quizId, userId);
        if (existing) {
          return { attempt: existing, resumed: true };
        }
      }
      throw error;
    }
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

  async saveAnswersAndFinalizeExpired(
    attemptId: string,
    userId: string,
    selectedAnswers: Record<string, string[]>,
    data: {
      score: number;
      maxScore: number;
      answers: Array<{ questionId: string; isCorrect: boolean; pointsAwarded: number }>;
    },
  ) {
    return prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM "Attempt" WHERE id = ${attemptId} AND "userId" = ${userId} FOR UPDATE
      `;
      if (locked.length === 0) throw new NotFoundError("Attempt not found");

      const attempt = await tx.attempt.findUnique({ where: { id: attemptId } });
      if (!attempt) throw new NotFoundError("Attempt not found");
      if (attempt.status !== "in_progress") return false;

      for (const [questionId, selectedOptionIds] of Object.entries(selectedAnswers)) {
        await tx.attemptAnswer.upsert({
          where: { attemptId_questionId: { attemptId, questionId } },
          update: { selectedOptionIds, updatedAt: new Date() },
          create: { attemptId, questionId, selectedOptionIds },
        });
      }

      return finalizeAttemptInTx(tx, attemptId, {
        status: "auto_submitted",
        submittedAt: attempt.expiresAt ?? new Date(),
        ...data,
      });
    });
  }

  async finalizeAttemptIfInProgress(
    attemptId: string,
    data: {
      status: "submitted" | "auto_submitted";
      submittedAt: Date;
      score: number;
      maxScore: number;
      terminationReason?: "proctor_violation_limit" | null;
      proctorFlagged?: boolean;
      answers: Array<{
        questionId: string;
        isCorrect: boolean;
        pointsAwarded: number;
      }>;
    },
  ): Promise<boolean> {
    return prisma.$transaction((tx) => finalizeAttemptInTx(tx, attemptId, data));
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

  async recordProctorEvent(
    attemptId: string,
    userId: string,
    input: {
      eventId?: string;
      type: ProctorEventType;
      detail?: string;
      clientOccurredAt?: Date;
    },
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
        const { score, maxScore, answers } = scoreAttemptFromAnswers(
          attempt.quizVersion,
          attempt.answers,
        );
        await finalizeAttemptInTx(tx, attempt.id, {
          status: "auto_submitted",
          submittedAt: attempt.expiresAt,
          score,
          maxScore,
          answers,
        });
        return { outcome: "expired" as const };
      }

      if (attempt.status !== "in_progress") {
        return { outcome: "not_active" as const };
      }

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
        isProctored && isCountable(attempt.proctorMode!, input.type, detailClass);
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
        const { score, maxScore, answers } = scoreAttemptFromAnswers(
          attempt.quizVersion,
          attempt.answers,
        );
        await finalizeAttemptInTx(tx, attempt.id, {
          status: "auto_submitted",
          submittedAt: now,
          score,
          maxScore,
          terminationReason: "proctor_violation_limit",
          proctorFlagged: true,
          answers,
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
      throw new AttemptNotActiveError();
    }
    if (outcome.outcome === "missing_event_id") {
      throw new QuizValidationError("eventId is required for proctored attempts", [
        { path: "eventId", message: "eventId is required for proctored attempts" },
      ]);
    }

    return outcome.data;
  }
}
