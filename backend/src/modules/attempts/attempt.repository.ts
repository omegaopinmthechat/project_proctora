import type { Prisma } from "../../generated/prisma/client.js";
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
} from "../quiz/quiz.errors.js";
import { NotFoundError, UnauthorizedError } from "../../core/errors/index.js";

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "P2002"
  );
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
  async startOrResumeAttempt(quizId: string, userId: string) {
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
            const activeSnapshot = activeAttempt.quizVersion.snapshot as unknown as Snapshot;
            const savedAnswers = Object.fromEntries(
              activeAttempt.answers.map((a) => [a.questionId, a.selectedOptionIds]),
            );
            const { score, maxScore, answers } = scoreAttempt(
              activeSnapshot.questions,
              savedAnswers,
            );

            const finalized = await tx.attempt.updateMany({
              where: { id: activeAttempt.id, status: "in_progress" },
              data: {
                status: "auto_submitted",
                submittedAt: activeAttempt.expiresAt,
                score,
                maxScore,
              },
            });

            if (finalized.count > 0) {
              for (const answer of answers) {
                await tx.attemptAnswer.updateMany({
                  where: { attemptId: activeAttempt.id, questionId: answer.questionId },
                  data: {
                    isCorrect: answer.isCorrect,
                    pointsAwarded: answer.pointsAwarded,
                  },
                });
              }
            }
          } else {
            // 5. Active, non-expired attempt exists -> resume (HTTP 200)
            return { attempt: activeAttempt, resumed: true };
          }
        }

        // 6. Check maxAttempts (all existing attempts are now non-in_progress)
        const attemptsCount = await tx.attempt.count({
          where: { quizId, userId },
        });
        if (quiz.maxAttempts !== null && attemptsCount >= quiz.maxAttempts) {
          throw new MaxAttemptsReachedError();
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

  async finalizeAttemptIfInProgress(
    attemptId: string,
    data: {
      status: "submitted" | "auto_submitted";
      submittedAt: Date;
      score: number;
      maxScore: number;
      answers: Array<{
        questionId: string;
        isCorrect: boolean;
        pointsAwarded: number;
      }>;
    },
  ): Promise<boolean> {
    return prisma.$transaction(async (tx) => {
      const updated = await tx.attempt.updateMany({
        where: { id: attemptId, status: "in_progress" },
        data: {
          status: data.status,
          submittedAt: data.submittedAt,
          score: data.score,
          maxScore: data.maxScore,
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
    });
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

  async addProctorEvent(
    attemptId: string,
    type: "tab_hidden" | "tab_visible" | "window_blur" | "window_focus" | "paste" | "copy",
    clientOccurredAt?: Date,
  ) {
    return prisma.proctorEvent.create({
      data: {
        attemptId,
        type,
        clientOccurredAt,
      },
    });
  }
}
