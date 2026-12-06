"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import DoodleBackground from "../ui/DoodleBackground";
import { RevisionConflictBanner } from "../ui/StateViews";
import AccessListManager from "./import/AccessListManager";
import ListImportDialog from "./import/ListImportDialog";
import QuestionImportDialog from "./import/QuestionImportDialog";
import { checkQuizPayloadSize } from "../../lib/import";
import { ApiError, generateIdempotencyKey } from "../../lib/api";
import { quizCreatorApi } from "../../lib/quizApi";
import type { QuizDetail } from "../../lib/types";
import {
  type BuilderQuestionInput,
  type BuilderSettingsInput,
  type ValidationIssue,
  DEFAULT_MAX_VIOLATIONS,
  MAX_OPTIONS_PER_QUESTION,
  MAX_VIOLATIONS_MAX,
  MAX_VIOLATIONS_MIN,
  MIN_OPTIONS_PER_QUESTION,
  normalizeDomainEntry,
  parseCsvList,
  validateQuestions,
  validateQuizBuilder,
  validateSettings,
} from "../../lib/quizValidation";

function buildSettingsPayloadFrom(settings: BuilderSettingsInput): Record<string, unknown> {
  const subtopics = parseCsvList(settings.subtopicsText);
  const allowedEmailDomains = parseCsvList(settings.allowedEmailDomainsText).map(
    normalizeDomainEntry,
  );
  const allowedEmails = parseCsvList(settings.allowedEmailsText).map((e) =>
    e.toLowerCase(),
  );

  return {
    title: settings.title.trim(),
    ...(settings.description.trim() ? { description: settings.description.trim() } : {}),
    ...(settings.topic.trim() ? { topic: settings.topic.trim() } : {}),
    subtopics,
    ...(settings.difficulty ? { difficulty: settings.difficulty } : {}),
    timed: settings.timed === true,
    ...(settings.timed === true
      ? { durationSeconds: Math.round(Number(settings.durationMinutes.trim()) * 60) }
      : {}),
    ...(settings.opensAt ? { opensAt: new Date(settings.opensAt).toISOString() } : {}),
    ...(settings.closesAt ? { closesAt: new Date(settings.closesAt).toISOString() } : {}),
    maxAttempts: settings.maxAttempts.trim()
      ? Number(settings.maxAttempts.trim())
      : null,
    shuffleQuestions: settings.shuffleQuestions,
    shuffleOptions: settings.shuffleOptions,
    resultDisplay: settings.resultDisplay,
    listedPublicly: settings.listedPublicly,
    allowedEmailDomains,
    allowedEmails,
    proctoringEnabled: settings.proctoringEnabled,
    ...(settings.proctoringEnabled
      ? {
          maxViolations: Number(settings.maxViolations.trim()),
          checkMultiScreen: settings.checkMultiScreen,
          checkVirtualMachine: settings.checkVirtualMachine,
          requireNewTab: settings.requireNewTab,
          consoleLockdown: settings.consoleLockdown,
        }
      : {
          checkMultiScreen: false,
          checkVirtualMachine: false,
          requireNewTab: false,
          consoleLockdown: false,
        }),
  };
}

function buildQuestionBodies(questions: readonly BuilderQuestionInput[]) {
  return questions.map((q) => ({
    type: q.type,
    prompt: q.prompt.trim(),
    points: Number(q.points.trim()),
    options: q.options.map((o) => ({
      text: o.text.trim(),
      isCorrect: o.isCorrect,
    })),
  }));
}

function formatBuilderApiError(err: unknown, fallback: string): string {
  if (!(err instanceof ApiError)) return fallback;
  if (Array.isArray(err.details) && err.details.length > 0) {
    const items = err.details
      .map((d) => {
        if (d && typeof d === "object" && "message" in d) {
          const path = "path" in d && d.path ? `${String(d.path)}: ` : "";
          return `${path}${String((d as { message: unknown }).message)}`;
        }
        return "";
      })
      .filter(Boolean);
    if (items.length > 0) {
      return `${err.message} (${items.join("; ")})`;
    }
  }
  return err.message;
}

function createBlankQuestion(): BuilderQuestionInput {
  return {
    localId: generateIdempotencyKey(),
    type: "single_choice",
    prompt: "",
    points: "1",
    options: Array.from({ length: MIN_OPTIONS_PER_QUESTION }, () => ({
      text: "",
      isCorrect: false,
    })),
  };
}

function toDatetimeLocalValue(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function initialSettingsFromQuiz(quiz?: QuizDetail): BuilderSettingsInput {
  if (!quiz) {
    // D35: timed MUST be null (neither preselected) and durationMinutes MUST be empty ""
    return {
      title: "",
      description: "",
      topic: "",
      subtopicsText: "",
      difficulty: "",
      timed: null,
      durationMinutes: "",
      opensAt: "",
      closesAt: "",
      maxAttempts: "",
      shuffleQuestions: false,
      shuffleOptions: false,
      resultDisplay: "score_and_answers",
      listedPublicly: false,
      allowedEmailDomainsText: "",
      allowedEmailsText: "",
      proctoringEnabled: false,
      maxViolations: String(DEFAULT_MAX_VIOLATIONS),
      checkMultiScreen: false,
      checkVirtualMachine: false,
      requireNewTab: false,
      consoleLockdown: false,
    };
  }

  return {
    title: quiz.title,
    description: quiz.description ?? "",
    topic: quiz.topic ?? "",
    subtopicsText: quiz.subtopics.join(", "),
    difficulty: quiz.difficulty ?? "",
    timed: quiz.durationSeconds !== null,
    durationMinutes:
      quiz.durationSeconds !== null ? String(quiz.durationSeconds / 60) : "",
    opensAt: toDatetimeLocalValue(quiz.opensAt),
    closesAt: toDatetimeLocalValue(quiz.closesAt),
    maxAttempts: quiz.maxAttempts !== null ? String(quiz.maxAttempts) : "",
    shuffleQuestions: quiz.shuffleQuestions,
    shuffleOptions: quiz.shuffleOptions,
    resultDisplay: quiz.resultDisplay,
    listedPublicly: quiz.listedPublicly,
    allowedEmailDomainsText: quiz.allowedEmailDomains.join(", "),
    allowedEmailsText: quiz.allowedEmails.join(", "),
    proctoringEnabled: quiz.proctoringEnabled,
    maxViolations:
      quiz.maxViolations !== null
        ? String(quiz.maxViolations)
        : String(DEFAULT_MAX_VIOLATIONS),
    checkMultiScreen: Boolean(quiz.proctoringEnabled && quiz.checkMultiScreen),
    checkVirtualMachine: Boolean(quiz.proctoringEnabled && quiz.checkVirtualMachine),
    requireNewTab: Boolean(quiz.proctoringEnabled && quiz.requireNewTab),
    consoleLockdown: Boolean(quiz.proctoringEnabled && quiz.consoleLockdown),
  };
}

function hasSettingsChanged(a: BuilderSettingsInput, b: BuilderSettingsInput): boolean {
  return (Object.keys(a) as Array<keyof BuilderSettingsInput>).some((key) => {
    const valA = a[key];
    const valB = b[key];
    if (typeof valA === "string" && typeof valB === "string") {
      return valA.trim() !== valB.trim();
    }
    return valA !== valB;
  });
}

function initialQuestionsFromQuiz(quiz?: QuizDetail): BuilderQuestionInput[] {
  if (!quiz) return [];
  return [...quiz.questions]
    .sort((a, b) => a.position - b.position)
    .map((q) => ({
      localId: q.id,
      serverId: q.id,
      type: q.type,
      prompt: q.prompt,
      points: String(q.points),
      options: q.options.map((o) => ({ text: o.text, isCorrect: o.isCorrect })),
    }));
}

export default function QuizBuilder({
  initialQuiz,
  onReloadQuiz,
}: {
  initialQuiz?: QuizDetail;
  onReloadQuiz?: () => Promise<void>;
}) {
  const router = useRouter();
  const isEditMode = Boolean(initialQuiz);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [settings, setSettings] = useState<BuilderSettingsInput>(() =>
    initialSettingsFromQuiz(initialQuiz),
  );
  const [savedSettings, setSavedSettings] = useState<BuilderSettingsInput>(() =>
    initialSettingsFromQuiz(initialQuiz),
  );
  const [questions, setQuestions] = useState<BuilderQuestionInput[]>(() =>
    initialQuestionsFromQuiz(initialQuiz),
  );
  const [revision, setRevision] = useState<number>(initialQuiz?.revision ?? 1);

  const [issues, setIssues] = useState<ValidationIssue[]>([]);
  const [serverError, setServerError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [revisionConflict, setRevisionConflict] = useState(false);
  const [saving, setSaving] = useState(false);
  const [activeListImport, setActiveListImport] = useState<"domains" | "emails" | null>(null);
  const [activeQuestionImport, setActiveQuestionImport] = useState(false);

  // Per-action Idempotency-Key for Save Draft (§9 M10)
  const draftIdempotencyKeyRef = useRef<string | null>(null);

  const invalidateDraftKey = () => {
    draftIdempotencyKeyRef.current = null;
  };

  const updateSettings = <K extends keyof BuilderSettingsInput>(
    key: K,
    value: BuilderSettingsInput[K],
  ) => {
    invalidateDraftKey();
    setSettings((prev) => ({ ...prev, [key]: value }));
  };

  const buildSettingsPayload = () => buildSettingsPayloadFrom(settings);

  const validateListImportPayloadSize = (
    kind: "domains" | "emails",
    newEntries: readonly string[],
  ): string | null => {
    const fieldKey =
      kind === "domains" ? "allowedEmailDomainsText" : "allowedEmailsText";
    const existing = parseCsvList(settings[fieldKey]).map((entry) =>
      kind === "domains" ? normalizeDomainEntry(entry) : entry.toLowerCase(),
    );
    const mergedText = [...existing, ...newEntries].join(", ");
    const nextSettings: BuilderSettingsInput = {
      ...settings,
      [fieldKey]: mergedText,
    };
    const nextPayload = isEditMode
      ? { revision, ...buildSettingsPayloadFrom(nextSettings) }
      : { ...buildSettingsPayloadFrom(nextSettings), questions: buildQuestionBodies(questions) };
    const sizeCheck = checkQuizPayloadSize(nextPayload);
    return sizeCheck.ok ? null : (sizeCheck.message ?? "This import would make the quiz too large to save.");
  };

  const applyListImport = (
    kind: "domains" | "emails",
    newEntries: readonly string[],
  ) => {
    const fieldKey =
      kind === "domains" ? "allowedEmailDomainsText" : "allowedEmailsText";
    const existing = parseCsvList(settings[fieldKey]).map((entry) =>
      kind === "domains" ? normalizeDomainEntry(entry) : entry.toLowerCase(),
    );
    const mergedText = [...existing, ...newEntries].join(", ");
    updateSettings(fieldKey, mergedText);
    setActiveListImport(null);
    if (newEntries.length > 0) {
      setStatusMessage(
        `Added ${newEntries.length} ${kind === "domains" ? "domain" : "email"}${newEntries.length === 1 ? "" : "s"} to builder state. Save settings to persist.`,
      );
    }
  };

  const validateQuestionImportPayloadSize = (
    imported: readonly BuilderQuestionInput[],
  ): string | null => {
    const nextPayload = isEditMode
      ? {
          revision,
          questions: buildQuestionBodies([
            ...questions.filter((q) => !q.serverId),
            ...imported,
          ]),
        }
      : {
          ...buildSettingsPayload(),
          questions: buildQuestionBodies([...questions, ...imported]),
        };
    const sizeCheck = checkQuizPayloadSize(nextPayload);
    return sizeCheck.ok
      ? null
      : (sizeCheck.message ?? "This import would make the quiz too large to save.");
  };

  const applyQuestionsImport = (imported: readonly BuilderQuestionInput[]) => {
    invalidateDraftKey();
    setQuestions((prev) => [...prev, ...imported]);
    setActiveQuestionImport(false);
    setStatusMessage(
      `Appended ${imported.length} question${imported.length === 1 ? "" : "s"} for review. ${isEditMode ? "Click Save New Questions to persist." : "Save as Draft to persist."}`,
    );
  };

  const handleSaveUnsavedQuestionsInEdit = async () => {
    if (!initialQuiz) return;
    const unsaved = questions.filter((q) => !q.serverId);
    if (unsaved.length === 0) return;

    setServerError("");
    setStatusMessage("");
    setRevisionConflict(false);

    const unsavedIssues = validateQuestions(unsaved, false);
    if (unsavedIssues.length > 0) {
      setIssues(validateQuestions(questions, false));
      return;
    }
    setIssues([]);

    setSaving(true);
    try {
      const updated = await quizCreatorApi.addQuestions(
        initialQuiz.id,
        revision,
        buildQuestionBodies(unsaved),
      );
      setRevision(updated.revision);
      setQuestions(initialQuestionsFromQuiz(updated));
      setStatusMessage(
        `Saved ${unsaved.length} new question${unsaved.length === 1 ? "" : "s"}.`,
      );
    } catch (err) {
      if (err instanceof ApiError && err.code === "REVISION_CONFLICT") {
        setRevisionConflict(true);
      } else {
        setServerError(formatBuilderApiError(err, "Failed to save new questions."));
      }
    } finally {
      setSaving(false);
    }
  };

  const jumpToIssue = (issue: ValidationIssue) => {
    setStep(issue.step);
    setTimeout(() => {
      const el = document.getElementById(issue.fieldId);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      el?.focus();
    }, 50);
  };

  // Step 1 -> Step 2
  const handleNextFromSettings = () => {
    setServerError("");
    const step1Issues = validateSettings(settings);
    if (step1Issues.length > 0) {
      setIssues(step1Issues);
      return;
    }
    setIssues([]);
    setStep(2);
  };

  // Step 2 -> Step 3
  const handleNextFromQuestions = () => {
    setServerError("");
    const step2Issues = validateQuestions(questions, false);
    if (step2Issues.length > 0) {
      setIssues(step2Issues);
      return;
    }
    setIssues([]);
    setStep(3);
  };

  // Create draft (new quiz)
  const handleSaveNewDraft = async () => {
    setServerError("");
    const allIssues = validateQuizBuilder(settings, questions);
    setIssues(allIssues);
    if (allIssues.length > 0) return;

    if (!draftIdempotencyKeyRef.current) {
      draftIdempotencyKeyRef.current = generateIdempotencyKey();
    }

    setSaving(true);
    try {
      const payload = {
        ...buildSettingsPayload(),
        questions: questions.map((q) => ({
          type: q.type,
          prompt: q.prompt.trim(),
          points: Number(q.points.trim()),
          options: q.options.map((o) => ({
            text: o.text.trim(),
            isCorrect: o.isCorrect,
          })),
        })),
      };

      const created = await quizCreatorApi.create(
        payload,
        draftIdempotencyKeyRef.current,
      );
      router.push(`/dashboard/quizzes/${created.id}/preview`);
    } catch (err) {
      setServerError(formatBuilderApiError(err, "Failed to save quiz draft."));
    } finally {
      setSaving(false);
    }
  };

  // Save settings changes in edit mode
  const handleSaveEditedSettings = async () => {
    if (!initialQuiz) return;
    setServerError("");
    setStatusMessage("");
    setRevisionConflict(false);

    const step1Issues = validateSettings(settings);
    setIssues(step1Issues);
    if (step1Issues.length > 0) return;

    setSaving(true);
    try {
      const updated = await quizCreatorApi.update(initialQuiz.id, {
        revision,
        ...buildSettingsPayload(),
      });
      const syncedSettings = initialSettingsFromQuiz(updated);
      setRevision(updated.revision);
      setSettings(syncedSettings);
      setSavedSettings(syncedSettings);
      setStatusMessage(
        initialQuiz.status === "published"
          ? "Settings saved. Republish from Preview & Publish for takers to receive updated Result Display Policy, timing, or questions."
          : "Settings saved.",
      );
    } catch (err) {
      if (err instanceof ApiError && err.code === "REVISION_CONFLICT") {
        setRevisionConflict(true);
      } else {
        setServerError(formatBuilderApiError(err, "Failed to save settings."));
      }
    } finally {
      setSaving(false);
    }
  };

  // Edit mode question mutations (using quiz + question routes with revision)
  const handleSaveQuestionInEdit = async (idx: number) => {
    if (!initialQuiz) return;
    const q = questions[idx];
    if (!q) return;

    setServerError("");
    setStatusMessage("");
    setRevisionConflict(false);

    const qIssues = validateQuestions([q], false);
    if (qIssues.length > 0) {
      setIssues(qIssues);
      return;
    }
    setIssues([]);

    setSaving(true);
    try {
      const bodyQuestion = {
        type: q.type,
        prompt: q.prompt.trim(),
        points: Number(q.points.trim()),
        options: q.options.map((o) => ({ text: o.text.trim(), isCorrect: o.isCorrect })),
      };

      const updated = q.serverId
        ? await quizCreatorApi.updateQuestion(initialQuiz.id, q.serverId, {
            revision,
            ...bodyQuestion,
          })
        : await quizCreatorApi.addQuestions(initialQuiz.id, revision, [bodyQuestion]);

      setRevision(updated.revision);
      setQuestions(initialQuestionsFromQuiz(updated));
      setStatusMessage(`Question ${idx + 1} saved.`);
    } catch (err) {
      if (err instanceof ApiError && err.code === "REVISION_CONFLICT") {
        setRevisionConflict(true);
      } else {
        setServerError(err instanceof ApiError ? err.message : "Failed to save question.");
      }
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveQuestion = async (idx: number) => {
    const q = questions[idx];
    if (!q) return;
    invalidateDraftKey();

    if (!isEditMode || !q.serverId || !initialQuiz) {
      setQuestions((prev) => prev.filter((_, i) => i !== idx));
      return;
    }

    setSaving(true);
    setServerError("");
    setStatusMessage("");
    setRevisionConflict(false);
    try {
      const updated = await quizCreatorApi.deleteQuestion(
        initialQuiz.id,
        q.serverId,
        revision,
      );
      setRevision(updated.revision);
      setQuestions(initialQuestionsFromQuiz(updated));
      setStatusMessage("Question deleted.");
    } catch (err) {
      if (err instanceof ApiError && err.code === "REVISION_CONFLICT") {
        setRevisionConflict(true);
      } else {
        setServerError(err instanceof ApiError ? err.message : "Failed to delete question.");
      }
    } finally {
      setSaving(false);
    }
  };

  const handleMoveQuestion = async (idx: number, direction: -1 | 1) => {
    const targetIdx = idx + direction;
    if (targetIdx < 0 || targetIdx >= questions.length) return;
    invalidateDraftKey();

    const reordered = [...questions];
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(targetIdx, 0, moved);
    setQuestions(reordered);

    if (
      isEditMode &&
      initialQuiz &&
      reordered.every((item) => Boolean(item.serverId))
    ) {
      setSaving(true);
      setServerError("");
      setRevisionConflict(false);
      try {
        const updated = await quizCreatorApi.reorderQuestions(
          initialQuiz.id,
          revision,
          reordered.map((item) => item.serverId!),
        );
        setRevision(updated.revision);
        setQuestions(initialQuestionsFromQuiz(updated));
        setStatusMessage("Question order updated.");
      } catch (err) {
        if (err instanceof ApiError && err.code === "REVISION_CONFLICT") {
          setRevisionConflict(true);
        } else {
          setServerError(err instanceof ApiError ? err.message : "Failed to reorder questions.");
        }
      } finally {
        setSaving(false);
      }
    }
  };

  const updateQuestionField = (
    idx: number,
    updater: (prev: BuilderQuestionInput) => BuilderQuestionInput,
  ) => {
    invalidateDraftKey();
    setQuestions((prev) => prev.map((q, i) => (i === idx ? updater(q) : q)));
  };

  const allCurrentIssues = validateQuizBuilder(settings, questions);
  const settingsChanged = isEditMode && hasSettingsChanged(settings, savedSettings);

  return (
    <DoodleBackground className="pt-28 pb-16 px-4 sm:px-6 lg:px-12">
      <div className="max-w-4xl mx-auto flex flex-col gap-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <Link
              href="/dashboard/quizzes"
              className="inline-flex items-center gap-1 font-label-sm text-label-sm text-secondary hover:underline mb-1"
            >
              <span className="material-symbols-outlined text-[16px]">arrow_back</span>
              Back to My Quizzes
            </Link>
            <h1 className="font-headline-xl text-headline-xl text-on-surface leading-tight">
              {isEditMode ? `Edit: ${settings.title || "Quiz"}` : "Create New Quiz"}
            </h1>
          </div>

          {isEditMode && initialQuiz && (
            <Link
              href={`/dashboard/quizzes/${initialQuiz.id}/preview`}
              className="bg-primary-container text-on-surface font-label-md text-label-md font-bold px-5 py-2.5 rounded-full border-2 border-on-surface shadow-[3px_3px_0px_#1c1a24] flex items-center gap-2"
            >
              <span className="material-symbols-outlined text-[18px]">visibility</span>
              Preview &amp; Publish
            </Link>
          )}
        </div>

        {/* Stepper */}
        <div className="grid grid-cols-3 gap-3">
          {(
            [
              { num: 1, label: "1. Settings" },
              { num: 2, label: "2. Questions" },
              { num: 3, label: "3. Review & Save" },
            ] as const
          ).map((s) => (
            <button
              key={s.num}
              type="button"
              disabled={s.num > 1 && settings.timed === null}
              onClick={() => setStep(s.num)}
              className={`py-3 px-4 rounded-2xl border-2 border-on-surface font-label-md text-label-md font-bold transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                step === s.num
                  ? "bg-[#5003C0] text-white shadow-[3px_3px_0px_#1c1a24]"
                  : "bg-surface-container-lowest text-on-surface hover:bg-surface-container"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        {revisionConflict && onReloadQuiz && (
          <RevisionConflictBanner onReload={() => void onReloadQuiz()} />
        )}

        {serverError && (
          <div
            role="alert"
            className="bg-red-100 border-2 border-on-surface rounded-2xl p-4 text-on-surface font-body-md"
          >
            {serverError}
          </div>
        )}

        {statusMessage && (
          <div className="bg-green-100 border-2 border-on-surface rounded-2xl p-4 text-on-surface font-label-md">
            {statusMessage}
          </div>
        )}

        {issues.length > 0 && (
          <div
            role="alert"
            className="bg-primary-fixed border-2 border-on-surface rounded-2xl p-4 flex flex-col gap-2"
          >
            <p className="font-label-md text-label-md text-on-surface font-bold">
              Please fix the following ({issues.length}):
            </p>
            <ul className="list-disc pl-5 space-y-1">
              {issues.map((issue, idx) => (
                <li key={`${issue.fieldId}-${idx}`} className="font-body-sm text-body-sm">
                  <button
                    type="button"
                    onClick={() => jumpToIssue(issue)}
                    className="text-left text-secondary font-semibold underline cursor-pointer"
                  >
                    {issue.message}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* STEP 1: SETTINGS */}
        {step === 1 && (
          <section className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl shadow-[5px_5px_0px_#1c1a24] p-6 space-y-5">
            <div>
              <label htmlFor="quiz-title" className="block font-label-md text-label-md mb-1">
                Title *
              </label>
              <input
                id="quiz-title"
                type="text"
                value={settings.title}
                onChange={(e) => updateSettings("title", e.target.value)}
                placeholder="Midterm Systems Architecture Quiz"
                className="w-full px-4 py-2.5 bg-surface border-2 border-on-surface rounded-xl font-body-md"
              />
            </div>

            <div>
              <label
                htmlFor="quiz-description"
                className="block font-label-md text-label-md mb-1"
              >
                Description
              </label>
              <textarea
                id="quiz-description"
                rows={3}
                value={settings.description}
                onChange={(e) => updateSettings("description", e.target.value)}
                placeholder="Instructions or scope for takers"
                className="w-full px-4 py-2.5 bg-surface border-2 border-on-surface rounded-xl font-body-md"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label htmlFor="quiz-topic" className="block font-label-md text-label-md mb-1">
                  Topic
                </label>
                <input
                  id="quiz-topic"
                  type="text"
                  value={settings.topic}
                  onChange={(e) => updateSettings("topic", e.target.value)}
                  placeholder="Distributed Systems"
                  className="w-full px-3.5 py-2.5 bg-surface border-2 border-on-surface rounded-xl font-body-md"
                />
              </div>

              <div>
                <label
                  htmlFor="quiz-subtopics"
                  className="block font-label-md text-label-md mb-1"
                >
                  Subtopics (comma-separated)
                </label>
                <input
                  id="quiz-subtopics"
                  type="text"
                  value={settings.subtopicsText}
                  onChange={(e) => updateSettings("subtopicsText", e.target.value)}
                  placeholder="Raft, Consensus, Logs"
                  className="w-full px-3.5 py-2.5 bg-surface border-2 border-on-surface rounded-xl font-body-md"
                />
              </div>

              <div>
                <label
                  htmlFor="quiz-difficulty"
                  className="block font-label-md text-label-md mb-1"
                >
                  Difficulty
                </label>
                <select
                  id="quiz-difficulty"
                  value={settings.difficulty}
                  onChange={(e) =>
                    updateSettings(
                      "difficulty",
                      e.target.value as BuilderSettingsInput["difficulty"],
                    )
                  }
                  className="w-full px-3.5 py-2.5 bg-surface border-2 border-on-surface rounded-xl font-body-md"
                >
                  <option value="">Unspecified</option>
                  <option value="easy">Easy</option>
                  <option value="medium">Medium</option>
                  <option value="hard">Hard</option>
                </select>
              </div>
            </div>

            {/* D35 Mandatory Explicit Timing Control */}
            <div
              id="quiz-timing"
              className="p-4 rounded-2xl bg-surface-container border-2 border-on-surface space-y-3"
            >
              <p className="font-label-md text-label-md text-on-surface font-bold">
                Timing * (required explicit choice)
              </p>
              <div className="flex flex-wrap gap-4">
                <label className="flex items-center gap-2 cursor-pointer font-body-md">
                  <input
                    type="radio"
                    name="quiz-timed"
                    checked={settings.timed === true}
                    onChange={() => updateSettings("timed", true)}
                    className="w-4 h-4 accent-[#5003C0]"
                  />
                  <span>Timed</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer font-body-md">
                  <input
                    type="radio"
                    name="quiz-timed"
                    checked={settings.timed === false}
                    onChange={() => {
                      updateSettings("timed", false);
                      updateSettings("durationMinutes", "");
                    }}
                    className="w-4 h-4 accent-[#5003C0]"
                  />
                  <span>Untimed</span>
                </label>
              </div>

              {settings.timed === true && (
                <div>
                  <label
                    htmlFor="quiz-duration"
                    className="block font-label-sm text-label-sm mb-1"
                  >
                    Duration (minutes) *
                  </label>
                  <input
                    id="quiz-duration"
                    type="number"
                    min={1}
                    max={480}
                    step={1}
                    value={settings.durationMinutes}
                    onChange={(e) => updateSettings("durationMinutes", e.target.value)}
                    placeholder="Enter duration in minutes"
                    className="w-full max-w-xs px-3.5 py-2 bg-surface border-2 border-on-surface rounded-xl font-body-md"
                  />
                </div>
              )}
            </div>

            {/* Window & Attempts */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label htmlFor="quiz-opens-at" className="block font-label-md text-label-md mb-1">
                  Opens At (optional)
                </label>
                <input
                  id="quiz-opens-at"
                  type="datetime-local"
                  value={settings.opensAt}
                  onChange={(e) => updateSettings("opensAt", e.target.value)}
                  className="w-full px-3 py-2 bg-surface border-2 border-on-surface rounded-xl font-body-sm"
                />
              </div>
              <div>
                <label
                  htmlFor="quiz-closes-at"
                  className="block font-label-md text-label-md mb-1"
                >
                  Closes At (optional)
                </label>
                <input
                  id="quiz-closes-at"
                  type="datetime-local"
                  value={settings.closesAt}
                  onChange={(e) => updateSettings("closesAt", e.target.value)}
                  className="w-full px-3 py-2 bg-surface border-2 border-on-surface rounded-xl font-body-sm"
                />
              </div>
              <div>
                <label
                  htmlFor="quiz-max-attempts"
                  className="block font-label-md text-label-md mb-1"
                >
                  Max Attempts (blank = unlimited)
                </label>
                <input
                  id="quiz-max-attempts"
                  type="number"
                  min={1}
                  step={1}
                  value={settings.maxAttempts}
                  onChange={(e) => updateSettings("maxAttempts", e.target.value)}
                  placeholder="Unlimited"
                  className="w-full px-3.5 py-2 bg-surface border-2 border-on-surface rounded-xl font-body-md"
                />
              </div>
            </div>

            {/* Shuffle & Result Display */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-surface-container border border-on-surface/30 space-y-2">
                <p className="font-label-md text-label-md font-bold">Shuffle Options</p>
                <label className="flex items-center gap-2 cursor-pointer font-body-sm">
                  <input
                    type="checkbox"
                    checked={settings.shuffleQuestions}
                    onChange={(e) => updateSettings("shuffleQuestions", e.target.checked)}
                    className="w-4 h-4 accent-[#5003C0]"
                  />
                  <span>Shuffle question order per attempt</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer font-body-sm">
                  <input
                    type="checkbox"
                    checked={settings.shuffleOptions}
                    onChange={(e) => updateSettings("shuffleOptions", e.target.checked)}
                    className="w-4 h-4 accent-[#5003C0]"
                  />
                  <span>Shuffle option order per question</span>
                </label>
              </div>

              <div className="p-4 rounded-xl bg-surface-container border border-on-surface/30 space-y-2">
                <label
                  htmlFor="quiz-result-display"
                  className="block font-label-md text-label-md font-bold"
                >
                  Result Display Policy
                </label>
                <select
                  id="quiz-result-display"
                  value={settings.resultDisplay}
                  onChange={(e) =>
                    updateSettings(
                      "resultDisplay",
                      e.target.value as BuilderSettingsInput["resultDisplay"],
                    )
                  }
                  className="w-full px-3 py-2 bg-surface border-2 border-on-surface rounded-xl font-body-sm"
                >
                  <option value="score_and_answers">Score &amp; Correct Answers</option>
                  <option value="score_only">Score Only</option>
                </select>
              </div>
            </div>

            {/* Access */}
            <div className="p-4 rounded-2xl bg-surface-container border-2 border-on-surface space-y-3">
              <label className="flex items-center gap-2 cursor-pointer font-label-md">
                <input
                  type="checkbox"
                  checked={settings.listedPublicly}
                  onChange={(e) => updateSettings("listedPublicly", e.target.checked)}
                  className="w-4 h-4 accent-[#5003C0]"
                />
                <span>List quiz in public directory (/quizzes)</span>
              </label>

              <div className="grid grid-cols-1 gap-4">
                <AccessListManager
                  kind="domains"
                  inputId="quiz-domains"
                  label="Allowed Email Domains (comma-separated, supports *.domain)"
                  placeholder="vitapstudent.ac.in, *.vit.ac.in"
                  rawText={settings.allowedEmailDomainsText}
                  onChangeRawText={(val) =>
                    updateSettings("allowedEmailDomainsText", val)
                  }
                  onOpenImport={() => setActiveListImport("domains")}
                />
                <AccessListManager
                  kind="emails"
                  inputId="quiz-emails"
                  label="Invited Emails (comma-separated)"
                  placeholder="student1@example.com, student2@example.com"
                  rawText={settings.allowedEmailsText}
                  onChangeRawText={(val) =>
                    updateSettings("allowedEmailsText", val)
                  }
                  onOpenImport={() => setActiveListImport("emails")}
                />
              </div>
            </div>

            {/* Proctoring (live setting — applies without re-publish) */}
            <div className="p-4 rounded-2xl bg-surface-container border-2 border-on-surface space-y-3">
              <label className="flex items-center gap-2 cursor-pointer font-label-md">
                <input
                  id="quiz-proctoring-enabled"
                  type="checkbox"
                  checked={settings.proctoringEnabled}
                  onChange={(e) => {
                    const nextEnabled = e.target.checked;
                    invalidateDraftKey();
                    setSettings((prev) => ({
                      ...prev,
                      proctoringEnabled: nextEnabled,
                      maxViolations:
                        nextEnabled && !prev.maxViolations.trim()
                          ? String(DEFAULT_MAX_VIOLATIONS)
                          : prev.maxViolations,
                      ...(!nextEnabled
                        ? {
                            checkMultiScreen: false,
                            checkVirtualMachine: false,
                            requireNewTab: false,
                            consoleLockdown: false,
                          }
                        : {}),
                    }));
                  }}
                  className="w-4 h-4 accent-[#5003C0]"
                />
                <span>Enable Proctoring (fullscreen, shortcut &amp; focus monitoring)</span>
              </label>

              {settings.proctoringEnabled && (
                <div className="pl-6 space-y-2">
                  <div>
                    <label htmlFor="quiz-max-violations" className="block font-label-sm mb-1">
                      Maximum Allowed Warnings ({MAX_VIOLATIONS_MIN}–{MAX_VIOLATIONS_MAX})
                    </label>
                    <input
                      id="quiz-max-violations"
                      type="number"
                      min={MAX_VIOLATIONS_MIN}
                      max={MAX_VIOLATIONS_MAX}
                      step={1}
                      value={settings.maxViolations}
                      onChange={(e) => updateSettings("maxViolations", e.target.value)}
                      className="w-full max-w-xs px-3 py-2 bg-surface border-2 border-on-surface rounded-xl font-body-sm"
                    />
                  </div>
                  <p className="font-body-sm text-on-surface-variant">
                    Warnings 1–N show an alert overlay; violation N+1 submits the attempt
                    automatically. Updating proctoring takes effect immediately without
                    re-publishing.
                  </p>

                  <div className="pt-3 mt-3 border-t border-on-surface/20 space-y-3">
                    <p className="font-label-sm uppercase tracking-wider text-on-surface-variant font-bold">
                      Desktop Enforcement Checks
                    </p>

                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        id="quiz-check-multi-screen"
                        type="checkbox"
                        checked={settings.checkMultiScreen}
                        onChange={(e) => updateSettings("checkMultiScreen", e.target.checked)}
                        className="mt-0.5 w-4 h-4 accent-[#5003C0] shrink-0"
                      />
                      <span>
                        <span className="block font-label-md font-semibold text-on-surface">
                          Check for multiple screens
                        </span>
                        <span className="block font-body-sm text-on-surface-variant">
                          Blocks the exam if a second display is connected. Students must use Chrome or Edge on a laptop or desktop and allow the multiple-screens permission. Not applied on phones or tablets.
                        </span>
                      </span>
                    </label>

                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        id="quiz-check-vm"
                        type="checkbox"
                        checked={settings.checkVirtualMachine}
                        onChange={(e) => updateSettings("checkVirtualMachine", e.target.checked)}
                        className="mt-0.5 w-4 h-4 accent-[#5003C0] shrink-0"
                      />
                      <span>
                        <span className="block font-label-md font-semibold text-on-surface">
                          Check for virtual machines
                        </span>
                        <span className="block font-body-sm text-on-surface-variant">
                          Blocks known virtual machines and suspected virtualized environments.
                        </span>
                      </span>
                    </label>

                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        id="quiz-require-new-tab"
                        type="checkbox"
                        checked={settings.requireNewTab}
                        onChange={(e) => updateSettings("requireNewTab", e.target.checked)}
                        className="mt-0.5 w-4 h-4 accent-[#5003C0] shrink-0"
                      />
                      <span>
                        <span className="block font-label-md font-semibold text-on-surface">
                          Open the exam in a new tab
                        </span>
                        <span className="block font-body-sm text-on-surface-variant">
                          The exam runs in its own tab, which closes after the result.
                        </span>
                      </span>
                    </label>

                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        id="quiz-console-lockdown"
                        type="checkbox"
                        checked={settings.consoleLockdown}
                        onChange={(e) => updateSettings("consoleLockdown", e.target.checked)}
                        className="mt-0.5 w-4 h-4 accent-[#5003C0] shrink-0"
                      />
                      <span>
                        <span className="block font-label-md font-semibold text-on-surface">
                          Lock down the browser console
                        </span>
                        <span className="block font-body-sm text-on-surface-variant">
                          Makes developer tools hard to use and counts opening them as a violation.
                        </span>
                      </span>
                    </label>
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
              {isEditMode && settingsChanged && (
                <button
                  type="button"
                  disabled={saving || settings.timed === null}
                  onClick={handleSaveEditedSettings}
                  className="px-5 py-2.5 rounded-full bg-secondary-container text-white border-2 border-on-surface shadow-[3px_3px_0px_#1c1a24] font-label-md font-bold cursor-pointer disabled:opacity-50"
                >
                  {saving ? "Saving..." : "Save Settings"}
                </button>
              )}
              <button
                type="button"
                disabled={settings.timed === null}
                onClick={handleNextFromSettings}
                className="px-6 py-2.5 rounded-full bg-primary-container text-on-surface border-2 border-on-surface shadow-[3px_3px_0px_#1c1a24] font-label-md font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Next: Questions →
              </button>
            </div>
          </section>
        )}

        {/* STEP 2: QUESTIONS */}
        {step === 2 && (
          <section id="questions-list" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-headline-md text-headline-md text-on-surface">
                Questions ({questions.length})
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                {isEditMode && questions.some((q) => !q.serverId) && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSaveUnsavedQuestionsInEdit()}
                    className="px-4 py-2.5 rounded-full bg-secondary-container text-white border-2 border-on-surface shadow-[3px_3px_0px_#1c1a24] font-label-md font-bold cursor-pointer disabled:opacity-50"
                  >
                    {saving
                      ? "Saving..."
                      : `Save Unsaved Questions (${questions.filter((q) => !q.serverId).length})`}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setActiveQuestionImport(true)}
                  className="px-4 py-2.5 rounded-full bg-surface-container-lowest text-on-surface border-2 border-on-surface shadow-[3px_3px_0px_#1c1a24] font-label-md font-bold flex items-center gap-1.5 cursor-pointer hover:bg-surface-container"
                >
                  <span className="material-symbols-outlined text-[18px]">upload_file</span>
                  Import questions
                </button>
              </div>
            </div>

            {questions.length === 0 && (
              <div className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl p-8 text-center text-on-surface-variant">
                No questions added yet. Click &ldquo;Add Question&rdquo; to create your first
                single-choice or multi-choice question.
              </div>
            )}

            {questions.map((q, qIdx) => (
              <div
                key={q.localId}
                className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl shadow-[4px_4px_0px_#1c1a24] p-5 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-surface-container-highest">
                  <span className="font-headline-sm text-headline-sm text-secondary">
                    Question {qIdx + 1}
                  </span>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={qIdx === 0 || saving}
                      onClick={() => void handleMoveQuestion(qIdx, -1)}
                      className="px-2.5 py-1 rounded-lg bg-surface-container border border-on-surface font-label-sm disabled:opacity-40 cursor-pointer"
                    >
                      ↑ Up
                    </button>
                    <button
                      type="button"
                      disabled={qIdx === questions.length - 1 || saving}
                      onClick={() => void handleMoveQuestion(qIdx, 1)}
                      className="px-2.5 py-1 rounded-lg bg-surface-container border border-on-surface font-label-sm disabled:opacity-40 cursor-pointer"
                    >
                      ↓ Down
                    </button>
                    {isEditMode && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleSaveQuestionInEdit(qIdx)}
                        className="px-3 py-1 rounded-lg bg-secondary-container text-white border border-on-surface font-label-sm cursor-pointer disabled:opacity-50"
                      >
                        {q.serverId ? "Update Question" : "Save New Question"}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleRemoveQuestion(qIdx)}
                      className="px-3 py-1 rounded-lg bg-error-container text-on-error-container border border-on-surface font-label-sm cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="md:col-span-2">
                    <label className="block font-label-sm mb-1">Question Type</label>
                    <select
                      value={q.type}
                      onChange={(e) => {
                        const nextType = e.target.value as BuilderQuestionInput["type"];
                        updateQuestionField(qIdx, (prev) => ({
                          ...prev,
                          type: nextType,
                          options:
                            nextType === "single_choice"
                              ? prev.options.map((o, i) => ({
                                  ...o,
                                  isCorrect:
                                    i === prev.options.findIndex((x) => x.isCorrect),
                                }))
                              : prev.options,
                        }));
                      }}
                      className="w-full px-3 py-2 bg-surface border-2 border-on-surface rounded-xl font-body-sm"
                    >
                      <option value="single_choice">Single Choice (1 correct)</option>
                      <option value="multi_choice">Multiple Choice (1+ correct)</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor={`question-${qIdx}-points`}
                      className="block font-label-sm mb-1"
                    >
                      Points
                    </label>
                    <input
                      id={`question-${qIdx}-points`}
                      type="number"
                      min={1}
                      step={1}
                      value={q.points}
                      onChange={(e) =>
                        updateQuestionField(qIdx, (prev) => ({
                          ...prev,
                          points: e.target.value,
                        }))
                      }
                      className="w-full px-3 py-2 bg-surface border-2 border-on-surface rounded-xl font-body-sm"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor={`question-${qIdx}-prompt`}
                    className="block font-label-sm mb-1"
                  >
                    Prompt *
                  </label>
                  <textarea
                    id={`question-${qIdx}-prompt`}
                    rows={2}
                    value={q.prompt}
                    onChange={(e) =>
                      updateQuestionField(qIdx, (prev) => ({
                        ...prev,
                        prompt: e.target.value,
                      }))
                    }
                    placeholder="Enter question prompt"
                    className="w-full px-3.5 py-2 bg-surface border-2 border-on-surface rounded-xl font-body-md"
                  />
                </div>

                <div id={`question-${qIdx}-options`} className="space-y-2">
                  <p className="font-label-sm text-on-surface-variant">
                    Options (min {MIN_OPTIONS_PER_QUESTION}, max {MAX_OPTIONS_PER_QUESTION}; mark{" "}
                    {q.type === "single_choice" ? "1 correct" : "at least 1 correct"}):
                  </p>
                  {q.options.map((opt, oIdx) => (
                    <div key={oIdx} className="flex items-center gap-3">
                      <input
                        type={q.type === "single_choice" ? "radio" : "checkbox"}
                        name={`q-${q.localId}-correct`}
                        checked={opt.isCorrect}
                        aria-label={`Mark option ${oIdx + 1} correct`}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          updateQuestionField(qIdx, (prev) => ({
                            ...prev,
                            options: prev.options.map((item, idx) =>
                              prev.type === "single_choice"
                                ? { ...item, isCorrect: idx === oIdx }
                                : idx === oIdx
                                ? { ...item, isCorrect: checked }
                                : item,
                            ),
                          }));
                        }}
                        className="w-4 h-4 accent-[#5003C0]"
                      />
                      <input
                        id={`question-${qIdx}-opt-${oIdx}`}
                        type="text"
                        value={opt.text}
                        onChange={(e) => {
                          const val = e.target.value;
                          updateQuestionField(qIdx, (prev) => ({
                            ...prev,
                            options: prev.options.map((item, idx) =>
                              idx === oIdx ? { ...item, text: val } : item,
                            ),
                          }));
                        }}
                        placeholder={`Option ${String.fromCharCode(65 + oIdx)}`}
                        className="flex-1 px-3.5 py-2 bg-surface border-2 border-on-surface rounded-xl font-body-sm"
                      />
                      {q.options.length > MIN_OPTIONS_PER_QUESTION && (
                        <button
                          type="button"
                          aria-label={`Remove option ${oIdx + 1}`}
                          onClick={() =>
                            updateQuestionField(qIdx, (prev) => {
                              if (prev.options.length <= MIN_OPTIONS_PER_QUESTION) return prev;
                              return {
                                ...prev,
                                options: prev.options.filter((_, idx) => idx !== oIdx),
                              };
                            })
                          }
                          className="px-2.5 py-2 rounded-xl bg-surface-container border-2 border-on-surface font-label-sm font-bold text-error hover:bg-red-50 cursor-pointer"
                          title="Remove option"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  ))}
                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      disabled={q.options.length >= MAX_OPTIONS_PER_QUESTION}
                      onClick={() =>
                        updateQuestionField(qIdx, (prev) => {
                          if (prev.options.length >= MAX_OPTIONS_PER_QUESTION) return prev;
                          return {
                            ...prev,
                            options: [...prev.options, { text: "", isCorrect: false }],
                          };
                        })
                      }
                      className="px-3.5 py-1.5 rounded-full bg-primary-container text-on-surface border-2 border-on-surface shadow-[2px_2px_0px_#1c1a24] font-label-sm font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      + Add Option
                    </button>
                  </div>
                </div>
              </div>
            ))}

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  invalidateDraftKey();
                  setQuestions((prev) => [...prev, createBlankQuestion()]);
                }}
                className="px-5 py-2.5 rounded-full bg-primary-container text-on-surface border-2 border-on-surface shadow-[3px_3px_0px_#1c1a24] font-label-md font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">add</span>
                Add Question
              </button>
            </div>

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="px-5 py-2.5 rounded-full bg-surface-container border-2 border-on-surface font-label-md cursor-pointer"
              >
                ← Back to Settings
              </button>
              <button
                type="button"
                onClick={handleNextFromQuestions}
                className="px-6 py-2.5 rounded-full bg-primary-container text-on-surface border-2 border-on-surface shadow-[3px_3px_0px_#1c1a24] font-label-md font-bold cursor-pointer"
              >
                Next: Review &amp; Save →
              </button>
            </div>
          </section>
        )}

        {/* STEP 3: REVIEW & SAVE */}
        {step === 3 && (
          <section className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl shadow-[5px_5px_0px_#1c1a24] p-6 space-y-5">
            <h2 className="font-headline-md text-headline-md text-on-surface">
              Review Quiz Summary
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-surface-container p-4 rounded-xl border border-on-surface/30 font-body-sm">
              <div>
                <strong>Title:</strong> {settings.title || "—"}
              </div>
              <div>
                <strong>Timing:</strong>{" "}
                {settings.timed === true
                  ? `Timed (${settings.durationMinutes} min)`
                  : settings.timed === false
                  ? "Untimed"
                  : "Not chosen"}
              </div>
              <div>
                <strong>Questions:</strong> {questions.length}
              </div>
              <div>
                <strong>Result Policy:</strong> {settings.resultDisplay}
              </div>
              <div>
                <strong>Public Listing:</strong> {settings.listedPublicly ? "Yes" : "No"}
              </div>
              <div>
                <strong>Proctoring:</strong>{" "}
                {settings.proctoringEnabled
                  ? `Enabled (${settings.maxViolations} max warnings)`
                  : "Off"}
              </div>
              <div>
                <strong>Shuffle:</strong>{" "}
                {[
                  settings.shuffleQuestions ? "Questions" : null,
                  settings.shuffleOptions ? "Options" : null,
                ]
                  .filter(Boolean)
                  .join(", ") || "None"}
              </div>
            </div>

            {allCurrentIssues.length > 0 ? (
              <div className="bg-primary-fixed border-2 border-on-surface rounded-xl p-4 space-y-1">
                <p className="font-label-md font-bold">
                  Validation errors found ({allCurrentIssues.length}):
                </p>
                <ul className="list-disc pl-5 space-y-1">
                  {allCurrentIssues.map((issue, idx) => (
                    <li key={`${issue.fieldId}-${idx}`} className="font-body-sm">
                      <button
                        type="button"
                        onClick={() => jumpToIssue(issue)}
                        className="text-secondary underline font-semibold cursor-pointer"
                      >
                        {issue.message}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <div className="bg-green-100 border-2 border-on-surface rounded-xl p-4 font-label-md">
                All validation checks pass.{" "}
                {questions.length === 0
                  ? "You can save as a draft now and add questions before publishing."
                  : "Ready to save and preview."}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="px-5 py-2.5 rounded-full bg-surface-container border-2 border-on-surface font-label-md cursor-pointer"
              >
                ← Back to Questions
              </button>

              {!isEditMode ? (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveNewDraft()}
                  className="px-6 py-3 rounded-full bg-primary-container text-on-surface border-2 border-on-surface shadow-[3px_3px_0px_#1c1a24] font-label-lg font-bold cursor-pointer disabled:opacity-60"
                >
                  {saving ? "Saving Draft..." : "Save as Draft & Preview"}
                </button>
              ) : (
                initialQuiz && (
                  <Link
                    href={`/dashboard/quizzes/${initialQuiz.id}/preview`}
                    className="px-6 py-3 rounded-full bg-primary-container text-on-surface border-2 border-on-surface shadow-[3px_3px_0px_#1c1a24] font-label-lg font-bold"
                  >
                    Go to Preview &amp; Publish →
                  </Link>
                )
              )}
            </div>
          </section>
        )}
      </div>

      {activeListImport && (
        <ListImportDialog
          open
          importType={activeListImport}
          existingEntries={parseCsvList(
            activeListImport === "domains"
              ? settings.allowedEmailDomainsText
              : settings.allowedEmailsText,
          )}
          validatePayloadSize={(newEntries) =>
            validateListImportPayloadSize(activeListImport, newEntries)
          }
          onClose={() => setActiveListImport(null)}
          onConfirm={(newEntries) =>
            applyListImport(activeListImport, newEntries)
          }
        />
      )}

      <QuestionImportDialog
        open={activeQuestionImport}
        existingQuestions={questions}
        validatePayloadSize={validateQuestionImportPayloadSize}
        onClose={() => setActiveQuestionImport(false)}
        onConfirm={applyQuestionsImport}
      />
    </DoodleBackground>
  );
}
