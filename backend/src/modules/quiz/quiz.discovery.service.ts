import { QuizDiscoveryRepository } from "./quiz.discovery.repository.js";
import { isEligible } from "./access.js";
import { NotEligibleError } from "./quiz.errors.js";
import { NotFoundError, UnauthorizedError } from "../../core/errors/index.js";
import { AttemptService } from "../attempts/attempt.service.js";
import type { Snapshot } from "./snapshot.js";

export class QuizDiscoveryService {
  private repository = new QuizDiscoveryRepository();
  private attemptService = new AttemptService();

  async getQuizBySlug(slug: string, viewerId: string) {
    const [quiz, viewerEmail] = await Promise.all([
      this.repository.findPublishedBySlug(slug),
      this.repository.getUserEmail(viewerId),
    ]);

    if (!quiz) throw new NotFoundError("Quiz not found");
    if (!viewerEmail) throw new UnauthorizedError("User not found");

    // Check eligibility (owner may always access/attempt own quiz per O7)
    if (
      quiz.ownerId !== viewerId &&
      !isEligible(viewerEmail, {
        allowedEmailDomains: quiz.allowedEmailDomains,
        allowedEmails: quiz.allowedEmails,
      })
    ) {
      throw new NotEligibleError();
    }

    const now = new Date();

    // Lazy-finalize any expired active attempt before computing attemptsUsed / canStart
    let activeAttempt = await this.repository.findActiveAttempt(quiz.id, viewerId);
    if (activeAttempt) {
      const finalized = await this.attemptService.finalizeIfExpired(activeAttempt, now);
      if (finalized) {
        activeAttempt = null;
      }
    }

    const [attemptsUsed, grant] = await Promise.all([
      this.repository.countUserAttempts(quiz.id, viewerId),
      this.repository.findUserAttemptGrant(quiz.id, viewerId),
    ]);
    const allowedAttempts =
      quiz.maxAttempts !== null ? quiz.maxAttempts + (grant?.extraAttempts ?? 0) : null;
    const opensAt = quiz.opensAt ? new Date(quiz.opensAt) : null;
    const closesAt = quiz.closesAt ? new Date(quiz.closesAt) : null;

    let canStart = true;
    let blockedReason: string | undefined;

    if (opensAt && now < opensAt) {
      canStart = false;
      blockedReason = "QUIZ_NOT_OPEN";
    } else if (closesAt && now > closesAt) {
      canStart = false;
      blockedReason = "QUIZ_CLOSED";
    } else if (activeAttempt) {
      canStart = true;
    } else if (allowedAttempts !== null && attemptsUsed >= allowedAttempts) {
      canStart = false;
      blockedReason = "MAX_ATTEMPTS_REACHED";
    }

    const snapshot = (quiz.versions[0]?.snapshot as unknown as Snapshot | undefined) ?? undefined;
    const mcqCount = snapshot ? snapshot.questions.length : quiz._count.questions;
    const codingCount = snapshot
      ? (snapshot.codingQuestions?.length ?? 0)
      : quiz._count.codingQuestions;
    const hasMcq = mcqCount > 0;
    const hasCoding = codingCount > 0;
    const sectionMode = snapshot?.settings?.sectionMode ?? quiz.sectionMode;
    const sectionOrder = snapshot?.settings?.sectionOrder ?? quiz.sectionOrder;
    const timingMode = snapshot?.settings?.timingMode ?? quiz.timingMode;
    const effectiveDurationSeconds = snapshot
      ? snapshot.settings.durationSeconds
      : quiz.durationSeconds;

    return {
      id: quiz.id,
      title: quiz.title,
      description: quiz.description,
      topic: quiz.topic,
      subtopics: quiz.subtopics,
      difficulty: quiz.difficulty,
      timed: effectiveDurationSeconds !== null,
      durationSeconds: effectiveDurationSeconds,
      opensAt: quiz.opensAt,
      closesAt: quiz.closesAt,
      maxAttempts: allowedAttempts,
      proctored: quiz.proctoringEnabled,
      maxViolations: quiz.proctoringEnabled ? quiz.maxViolations : null,
      checks: quiz.proctoringEnabled
        ? {
            multiScreen: quiz.checkMultiScreen,
            virtualMachine: quiz.checkVirtualMachine,
            newTab: quiz.requireNewTab,
            consoleLockdown: quiz.consoleLockdown,
          }
        : {
            multiScreen: false,
            virtualMachine: false,
            newTab: false,
            consoleLockdown: false,
          },
      questionCount: mcqCount,
      codingQuestionCount: codingCount,
      hasMcq,
      hasCoding,
      sectionMode,
      sectionOrder,
      timingMode,
      requiresRunner: hasCoding,
      attemptsUsed,
      hasActiveAttempt: Boolean(activeAttempt),
      canStart,
      ...(blockedReason ? { blockedReason } : {}),
    };
  }

  async listPublicQuizzes(
    viewerId: string,
    options: { page: number; pageSize: number },
  ) {
    const viewerEmail = await this.repository.getUserEmail(viewerId);
    if (!viewerEmail) throw new UnauthorizedError("User not found");

    const candidates = await this.repository.listPublicQuizCandidates();
    const eligible = candidates.filter(
      (quiz) =>
        quiz.ownerId === viewerId ||
        isEligible(viewerEmail, {
          allowedEmailDomains: quiz.allowedEmailDomains,
          allowedEmails: quiz.allowedEmails,
        }),
    );

    const total = eligible.length;
    const offset = (options.page - 1) * options.pageSize;
    const quizzes = eligible.slice(offset, offset + options.pageSize);

    const enriched = quizzes.map((quiz) => {
      const snapshot = (quiz.versions[0]?.snapshot as unknown as Snapshot | undefined) ?? undefined;
      const mcqCount = snapshot ? snapshot.questions.length : quiz._count.questions;
      const codingCount = snapshot
        ? (snapshot.codingQuestions?.length ?? 0)
        : quiz._count.codingQuestions;
      const hasMcq = mcqCount > 0;
      const hasCoding = codingCount > 0;

      return {
        id: quiz.id,
        title: quiz.title,
        description: quiz.description,
        topic: quiz.topic,
        subtopics: quiz.subtopics,
        difficulty: quiz.difficulty,
        timed: quiz.durationSeconds !== null,
        durationSeconds: quiz.durationSeconds,
        opensAt: quiz.opensAt,
        closesAt: quiz.closesAt,
        maxAttempts: quiz.maxAttempts,
        shuffleQuestions: quiz.shuffleQuestions,
        shuffleOptions: quiz.shuffleOptions,
        resultDisplay: quiz.resultDisplay,
        shareSlug: quiz.shareSlug,
        questionCount: mcqCount,
        codingQuestionCount: codingCount,
        hasMcq,
        hasCoding,
        sectionMode: snapshot?.settings?.sectionMode ?? quiz.sectionMode,
        sectionOrder: snapshot?.settings?.sectionOrder ?? quiz.sectionOrder,
        timingMode: snapshot?.settings?.timingMode ?? quiz.timingMode,
        requiresRunner: hasCoding,
        createdAt: quiz.createdAt,
      };
    });

    return { quizzes: enriched, total };
  }
}
