"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import RequireAuth from "../../../components/ui/RequireAuth";
import ServiceGate from "../../../components/ui/ServiceGate";
import ConfirmDialog from "../../../components/ui/ConfirmDialog";
import { AiUiBlocks } from "../../../components/ai/AiUiBlocks";
import { ApiError, generateIdempotencyKey } from "../../../lib/api";
import {
  AI_MAX_MESSAGE_CHARS,
  AI_MESSAGE_COUNTER_THRESHOLD,
  type AiAction,
  type AiConversationDetail,
  type AiUiBlock,
  type AiUsageSummary,
  aiApi,
  getTimeBasedGreeting,
  notifyAiConversationsChanged,
} from "../../../lib/aiApi";
import { authApi } from "../../../lib/quizApi";

interface LocalChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  ui: AiUiBlock[];
  createdAt: string;
}

interface FailedTurnPayload {
  turnId: string;
  conversationId?: string;
  message?: string;
  action?: AiAction;
}

const STARTER_CARDS = [
  {
    icon: "quiz",
    bgClass: "bg-secondary-fixed text-on-secondary-fixed",
    title: "Create a 15-min MCQ quiz",
    subtitle: "Draft timed questions with answer keys",
    prompt: "Create a 15-minute timed quiz.",
  },
  {
    icon: "psychology",
    bgClass: "bg-tertiary-fixed text-on-tertiary-fixed",
    title: "Generate missing wrong options",
    subtitle: "Create balanced, realistic distractors",
    prompt:
      "I want to create an untimed quiz with my questions and have you generate the missing wrong options.",
  },
  {
    icon: "fact_check",
    bgClass: "bg-primary-fixed text-on-primary-fixed",
    title: "Review my quizzes",
    subtitle: "List, edit, or publish existing quizzes",
    prompt: "Show my quizzes.",
  },
  {
    icon: "analytics",
    bgClass: "bg-surface-container text-on-surface",
    title: "Summarize exam results",
    subtitle: "Spot score trends and hard questions",
    prompt: "Summarize results for my latest quiz.",
  },
] as const;

function cleanAssistantReply(content: string): string {
  return content
    .replace(/^\s*\[(?:confirm|cancel|select):[^\]\r\n]+\]\s*$/gim, "")
    .trim();
}

function QuillixChatContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlConversationId = searchParams.get("c");

  const [conversationId, setConversationId] = useState<string | null>(urlConversationId);
  const [conversationTitle, setConversationTitle] = useState<string | null>(null);
  const [messages, setMessages] = useState<LocalChatMessage[]>([]);
  const [confirmedActionIds, setConfirmedActionIds] = useState<Set<string>>(() => new Set());
  const [inputText, setInputText] = useState("");
  const [sending, setSending] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [greetingText, setGreetingText] = useState("Hello");
  const [usage, setUsage] = useState<AiUsageSummary | null>(null);
  const [errorBanner, setErrorBanner] = useState<{
    message: string;
    canRetry: boolean;
    failedPayload?: FailedTurnPayload;
  } | null>(null);

  const scrollAreaRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  // Tracks an in-flight/retryable turnId across 401 refreshes or transient 503 retries.
  const activeTurnRef = useRef<FailedTurnPayload | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([authApi.me(true).catch(() => null), aiApi.getUsage(true).catch(() => null)]).then(
      ([meRes, usageRes]) => {
        if (!active) return;
        const name = meRes?.user?.username || meRes?.user?.email?.split("@")[0] || "Creator";
        setGreetingText(getTimeBasedGreeting(new Date().getHours(), name));
        if (usageRes) {
          setUsage(usageRes);
        }
      },
    );
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    if (!urlConversationId) {
      Promise.resolve().then(() => {
        if (!active) return;
        setConversationId(null);
        setConversationTitle(null);
        setMessages([]);
        setErrorBanner(null);
        setLoadingHistory(false);
      });
      return () => {
        active = false;
      };
    }

    Promise.resolve().then(() => {
      if (!active) return;
      setLoadingHistory(true);
      setErrorBanner(null);
    });

    aiApi
      .getConversation(urlConversationId)
      .then((detail: AiConversationDetail) => {
        if (!active) return;
        setConversationId(detail.id);
        setConversationTitle(detail.title);
        setMessages(
          detail.messages.map((m, idx) => ({
            id: `${detail.id}-${idx}`,
            role: m.role,
            content: m.role === "assistant" ? cleanAssistantReply(m.content) : m.content,
            ui: Array.isArray(m.ui) ? m.ui : [],
            createdAt: m.createdAt,
          })),
        );
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 404) {
          router.replace("/dashboard/ai");
          return;
        }
        setErrorBanner({
          message: err instanceof Error ? err.message : "Could not load conversation.",
          canRetry: false,
        });
      })
      .finally(() => {
        if (active) setLoadingHistory(false);
      });

    return () => {
      active = false;
    };
  }, [urlConversationId, router]);

  useEffect(() => {
    if (scrollAreaRef.current) {
      scrollAreaRef.current.scrollTop = scrollAreaRef.current.scrollHeight;
    }
  }, [messages, sending]);

  const executeTurn = useCallback(
    async (payload: FailedTurnPayload, optimisticUserText: string | null, isRetry = false) => {
      setSending(true);
      setErrorBanner(null);
      activeTurnRef.current = payload;

      if (!isRetry && optimisticUserText) {
        setMessages((prev) => [
          ...prev,
          {
            id: `u-${payload.turnId}`,
            role: "user",
            content: optimisticUserText,
            ui: [],
            createdAt: new Date().toISOString(),
          },
        ]);
      }

      try {
        const res = await aiApi.chat({
          ...(payload.conversationId ? { conversationId: payload.conversationId } : {}),
          turnId: payload.turnId,
          ...(payload.message !== undefined ? { message: payload.message } : {}),
          ...(payload.action !== undefined ? { action: payload.action } : {}),
        });

        activeTurnRef.current = null;
        setConversationId(res.conversationId);
        if (!conversationTitle && optimisticUserText) {
          setConversationTitle(optimisticUserText.slice(0, 60));
        }

        setUsage((prev) => ({
          quota: res.usage.quota,
          used: Math.max(0, res.usage.quota - res.usage.remainingTokens),
          remaining: res.usage.remainingTokens,
          resetsAt: res.usage.resetsAt,
          approxQuestionsLeft: res.usage.approxQuestionsLeft ?? prev?.approxQuestionsLeft ?? 0,
        }));

        setMessages((prev) => [
          ...prev,
          {
            id: `a-${res.turnId}`,
            role: "assistant",
            content: cleanAssistantReply(res.reply),
            ui: res.ui ?? [],
            createdAt: new Date().toISOString(),
          },
        ]);

        if (!urlConversationId || urlConversationId !== res.conversationId) {
          router.replace(`/dashboard/ai?c=${res.conversationId}`);
        }
        notifyAiConversationsChanged();
      } catch (err) {
        let friendlyMessage = "Quillix could not complete that request. Please try again.";
        let canRetry = true;

        if (err instanceof ApiError) {
          if (err.code === "AI_QUOTA_EXCEEDED") {
            const details = err.details as { resetsAt?: string } | undefined;
            const resetLabel = details?.resetsAt
              ? new Date(details.resetsAt).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })
              : "tomorrow (UTC)";
            friendlyMessage = `Daily AI quota reached. Resets at ${resetLabel}.`;
            canRetry = false;
          } else if (err.code === "RATE_LIMITED") {
            friendlyMessage = err.message;
            canRetry = true;
          } else if (err.code === "TURN_IN_PROGRESS") {
            friendlyMessage = "Another message is still processing for this chat. Please wait a moment.";
            canRetry = true;
          } else if (err.status === 503 || err.code === "AI_BUSY" || err.code === "AI_UNAVAILABLE") {
            friendlyMessage = err.message;
            canRetry = true;
          } else {
            friendlyMessage = err.message;
            canRetry = err.status >= 500;
          }
        }

        setErrorBanner({
          message: friendlyMessage,
          canRetry,
          failedPayload: payload,
        });
      } finally {
        setSending(false);
      }
    },
    [conversationTitle, router, urlConversationId],
  );

  const handleSendText = async (textOverride?: string) => {
    const text = (textOverride ?? inputText).trim();
    if (!text || sending || text.length > AI_MAX_MESSAGE_CHARS) return;

    if (!textOverride) {
      setInputText("");
    }
    const turnId = generateIdempotencyKey();
    await executeTurn(
      {
        turnId,
        conversationId: conversationId ?? undefined,
        message: text,
      },
      text,
    );
  };

  const handleBlockAction = async (action: AiAction, displayLabel?: string) => {
    if (sending) return;
    const turnId = generateIdempotencyKey();
    const label = displayLabel || {
      confirm: "Confirm",
      cancel: "Cancel",
      select: "Select",
      text: "Choose option",
    }[action.kind];
    const confirmedId = action.kind === "confirm" ? action.value : undefined;
    if (confirmedId) {
      setConfirmedActionIds((current) => new Set(current).add(confirmedId));
    }
    await executeTurn(
      {
        turnId,
        conversationId: conversationId ?? undefined,
        action,
      },
      action.kind === "confirm" ? null : label,
    );
  };

  const handleRetryFailedTurn = async () => {
    const failed = errorBanner?.failedPayload ?? activeTurnRef.current;
    if (!failed || sending) return;
    await executeTurn(failed, null, true);
  };

  const handleDeleteConversation = async () => {
    if (!conversationId || deleting) return;
    setDeleting(true);
    try {
      await aiApi.deleteConversation(conversationId);
      setDeleteDialogOpen(false);
      setConversationId(null);
      setConversationTitle(null);
      setMessages([]);
      setErrorBanner(null);
      notifyAiConversationsChanged();
      router.replace("/dashboard/ai");
    } catch (err) {
      setDeleteDialogOpen(false);
      setErrorBanner({
        message: err instanceof Error ? err.message : "Failed to delete conversation.",
        canRetry: false,
      });
    } finally {
      setDeleting(false);
    }
  };

  const isEmptyState = !loadingHistory && messages.length === 0;
  const charCount = inputText.length;
  const isTooLong = charCount > AI_MAX_MESSAGE_CHARS;

  return (
    <div className="h-[calc(100vh-5rem)] mt-20 bg-surface flex flex-col overflow-hidden">
      {/* Top Chat Toolbar (Conversation Title, Usage Counter, Delete) */}
      <div className="shrink-0 border-b-2 border-on-surface/15 bg-surface px-4 sm:px-6 md:px-10 py-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-primary-container border-2 border-on-surface flex items-center justify-center shrink-0">
            <span
              className="material-symbols-outlined text-[16px] text-on-primary-fixed"
              style={{ fontVariationSettings: "'FILL' 1" }}
            >
              auto_awesome
            </span>
          </div>
          <span className="font-headline-sm text-lg sm:text-headline-sm text-on-surface font-semibold truncate">
            {conversationTitle?.trim() || "Quillix"}
          </span>
          <span className="px-2 py-0.5 rounded-full bg-surface-container-high border border-on-surface/20 font-label-sm text-label-sm text-on-surface-variant shrink-0">
            {conversationId ? "Draft Ready" : "Assessment Mode"}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {usage && (
            <span
              className="px-2.5 py-1 rounded-full bg-surface-container-low border border-on-surface/30 font-label-sm text-[11px] text-on-surface-variant"
              title={`${usage.remaining.toLocaleString()} / ${usage.quota.toLocaleString()} tokens remaining today`}
            >
              ≈ {usage.approxQuestionsLeft} questions left today
            </span>
          )}
          {conversationId && (
            <button
              type="button"
              disabled={sending}
              onClick={() => setDeleteDialogOpen(true)}
              className="px-3 py-1 rounded-full bg-surface-container-lowest hover:bg-error-container hover:text-on-error-container border border-on-surface font-label-sm text-[11px] flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-50"
              title="Delete conversation"
            >
              <span className="material-symbols-outlined text-[14px]">delete</span>
              <span className="hidden sm:inline">Delete</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Scrollable Thread / Welcome Area */}
      <div
        ref={scrollAreaRef}
        className="flex-1 overflow-y-auto px-4 sm:px-6 md:px-10 py-6"
      >
        {loadingHistory ? (
          <div className="max-w-3xl mx-auto space-y-4 pt-6 animate-pulse">
            <div className="h-16 w-2/3 ml-auto rounded-2xl bg-surface-container" />
            <div className="h-28 w-5/6 rounded-2xl bg-surface-container-low border-2 border-outline-variant" />
          </div>
        ) : isEmptyState ? (
          <div className="min-h-full max-w-3xl mx-auto flex flex-col items-center justify-center py-6">
            <h1 className="font-headline-xl text-3xl sm:text-headline-xl text-on-surface text-center mb-3">
              {greetingText}
            </h1>
            <p className="font-body-lg text-body-md sm:text-body-lg text-on-surface-variant text-center max-w-xl mb-8">
              Ready to build a quiz, generate distractor options, or review results?
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 w-full max-w-2xl">
              {STARTER_CARDS.map((card) => (
                <button
                  key={card.title}
                  type="button"
                  disabled={sending}
                  onClick={() => {
                    setInputText(card.prompt);
                    textareaRef.current?.focus();
                  }}
                  className="group text-left bg-surface-container-lowest border-2 border-on-surface rounded-xl p-4 shadow-[3px_3px_0px_#1c1a24] hover:bg-primary-container hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-[1px_1px_0px_#1c1a24] transition-all duration-150 flex items-start gap-3 cursor-pointer disabled:opacity-50"
                >
                  <div
                    className={`w-9 h-9 rounded-lg ${card.bgClass} border-2 border-on-surface flex items-center justify-center shrink-0 group-hover:bg-surface-container-lowest transition-colors`}
                  >
                    <span className="material-symbols-outlined text-[20px]">{card.icon}</span>
                  </div>
                  <div>
                    <p className="font-label-md text-label-md text-on-surface mb-0.5">
                      {card.title}
                    </p>
                    <p className="font-body-sm text-body-sm text-on-surface-variant">
                      {card.subtitle}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="max-w-3xl mx-auto flex flex-col gap-6 pb-4">
            {messages.map((msg) =>
              msg.role === "user" ? (
                <div key={msg.id} className="flex justify-end">
                  <div className="max-w-[85%] sm:max-w-[75%] bg-secondary-fixed/70 text-on-surface border-2 border-on-surface rounded-2xl rounded-tr-sm px-4 py-3 shadow-[2px_2px_0px_#1c1a24]">
                    <p className="font-body-md text-body-md whitespace-pre-wrap break-words">
                      {msg.content}
                    </p>
                  </div>
                </div>
              ) : (
                <div key={msg.id} className="flex items-start gap-3.5">
                  <div className="w-9 h-9 rounded-xl bg-primary-container border-2 border-on-surface shadow-[2px_2px_0px_#1c1a24] flex items-center justify-center text-on-primary-fixed shrink-0 mt-0.5">
                    <span
                      className="material-symbols-outlined text-[20px]"
                      style={{ fontVariationSettings: "'FILL' 1" }}
                    >
                      smart_toy
                    </span>
                  </div>
                  <div className="flex-1 min-w-0 flex flex-col gap-3">
                    <div className="flex items-center gap-2">
                      <span className="font-label-md text-label-md text-on-surface">
                        Quillix
                      </span>
                    </div>
                    {msg.content && (
                      <div className="font-body-md text-body-md text-on-surface whitespace-pre-wrap break-words">
                        {msg.content}
                      </div>
                    )}
                    <AiUiBlocks
                      blocks={msg.ui}
                      disabled={sending}
                      confirmedActionIds={confirmedActionIds}
                      onAction={(act, lbl) => void handleBlockAction(act, lbl)}
                    />
                  </div>
                </div>
              ),
            )}

            {sending && (
              <div className="flex items-start gap-3.5">
                <div className="w-9 h-9 rounded-xl bg-primary-container border-2 border-on-surface shadow-[2px_2px_0px_#1c1a24] flex items-center justify-center text-on-primary-fixed shrink-0 mt-0.5">
                  <span
                    className="material-symbols-outlined text-[20px] animate-pulse"
                    style={{ fontVariationSettings: "'FILL' 1" }}
                  >
                    smart_toy
                  </span>
                </div>
                <div className="flex flex-col gap-1 pt-1">
                  <span className="font-label-md text-label-md text-on-surface">Quillix</span>
                  <span className="font-body-sm text-body-sm text-on-surface-variant italic">
                    working…
                  </span>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Docked Composer Area */}
      <div className="shrink-0 px-4 sm:px-6 md:px-10 pb-4 pt-2 bg-surface">
        <div className="max-w-3xl mx-auto flex flex-col gap-2.5">
          {errorBanner && (
            <div
              role="alert"
              className="bg-error-container text-on-error-container border-2 border-on-surface rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 shadow-[2px_2px_0px_#1c1a24]"
            >
              <span className="font-body-sm text-body-sm">{errorBanner.message}</span>
              {errorBanner.canRetry && (
                <button
                  type="button"
                  disabled={sending}
                  onClick={() => void handleRetryFailedTurn()}
                  className="px-3 py-1 rounded-full bg-surface-container-lowest text-on-surface border border-on-surface font-label-sm text-label-sm cursor-pointer hover:bg-primary-container transition-colors"
                >
                  Retry
                </button>
              )}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSendText();
            }}
            className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl p-3 shadow-[4px_4px_0px_#1c1a24] focus-within:ring-2 focus-within:ring-primary-container transition-all"
          >
            <textarea
              ref={textareaRef}
              rows={2}
              value={inputText}
              disabled={sending}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void handleSendText();
                }
              }}
              placeholder="Ask Quillix to build a quiz, complete missing wrong options, or review results..."
              className="w-full resize-none border-0 bg-transparent px-1.5 py-1 font-body-md text-body-md text-on-surface placeholder:text-on-surface-variant/70 focus:ring-0 focus:outline-none disabled:opacity-60"
            />
            <div className="flex items-center justify-between pt-2 border-t border-on-surface/10 mt-1 px-1">
              <div className="flex items-center gap-3">
                <span className="font-body-sm text-[12px] text-on-surface-variant hidden sm:inline">
                  Shift + Enter for new line
                </span>
                {charCount >= AI_MESSAGE_COUNTER_THRESHOLD && (
                  <span
                    className={`font-label-sm text-[11px] ${
                      isTooLong ? "text-error font-bold" : "text-on-surface-variant"
                    }`}
                  >
                    {charCount} / {AI_MAX_MESSAGE_CHARS}
                  </span>
                )}
              </div>
              <button
                type="submit"
                disabled={sending || !inputText.trim() || isTooLong}
                className="bg-secondary text-on-secondary border-2 border-on-surface rounded-full px-4 py-1.5 font-label-md text-label-md flex items-center gap-1.5 shadow-[2px_2px_0px_#1c1a24] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[1px_1px_0px_#1c1a24] transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <span>{sending ? "Sending" : "Send"}</span>
                <span className="material-symbols-outlined text-[18px]">arrow_upward</span>
              </button>
            </div>
          </form>

        </div>
      </div>

      <ConfirmDialog
        open={deleteDialogOpen}
        title="Delete conversation?"
        description="This permanently removes this Quillix chat history. Saved quizzes in your dashboard will not be deleted."
        confirmLabel="Delete Chat"
        destructive
        loading={deleting}
        onConfirm={() => void handleDeleteConversation()}
        onCancel={() => setDeleteDialogOpen(false)}
      />
    </div>
  );
}

export default function AiChatbotPage() {
  return (
    <ServiceGate service="quillix">
      <RequireAuth>
        <Suspense
          fallback={
            <div className="min-h-screen bg-surface pt-24 px-6 flex items-center justify-center">
              <span className="font-body-md text-on-surface-variant">Loading Quillix…</span>
            </div>
          }
        >
          <QuillixChatContent />
        </Suspense>
      </RequireAuth>
    </ServiceGate>
  );
}
