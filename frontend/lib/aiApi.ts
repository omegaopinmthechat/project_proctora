import { apiRequest, apiRequestWithMeta } from "./api";

export const AI_MAX_MESSAGE_CHARS = 4000;
export const AI_MESSAGE_COUNTER_THRESHOLD = 3200;
export const AI_CONVERSATIONS_CHANGED_EVENT = "proctora:ai-conversations-changed";

export type AiActionKind = "confirm" | "cancel" | "select" | "text";

export interface AiAction {
  kind: AiActionKind;
  value?: string;
}

export interface AiQuickRepliesBlock {
  type: "quick_replies";
  options: Array<{ label: string; action: AiAction }>;
}

export interface AiConfirmBlock {
  type: "confirm";
  summary: string;
  confirm: AiAction;
  cancel: AiAction;
}

export interface AiQuizPreviewOption {
  text: string;
  correct: boolean;
  ai: boolean;
}

export interface AiQuizPreviewQuestion {
  n: number;
  prompt: string;
  kind: "single" | "multi";
  options: AiQuizPreviewOption[];
  points?: number | null;
}

export interface AiQuizPreviewBlock {
  type: "quiz_preview";
  title: string;
  summary: string[];
  questions: AiQuizPreviewQuestion[];
}

export interface AiQuizListBlock {
  type: "quiz_list";
  items: Array<{
    id: string;
    title: string;
    status: string;
    action: AiAction;
  }>;
}

export interface AiLinkBlock {
  type: "link";
  label: string;
  path: string;
}

export interface AiQuizShareBlock {
  type: "quiz_share";
  quizId: string;
  title: string;
  sharePath: string;
}

export type AiUiBlock =
  | AiQuickRepliesBlock
  | AiConfirmBlock
  | AiQuizPreviewBlock
  | AiQuizListBlock
  | AiLinkBlock
  | AiQuizShareBlock;

export interface AiUsageSummary {
  quota: number;
  used: number;
  remaining: number;
  resetsAt: string;
  approxQuestionsLeft: number;
}

export interface AiChatUsage {
  remainingTokens: number;
  quota: number;
  resetsAt: string;
  approxQuestionsLeft: number;
}

export interface AiChatRequest {
  conversationId?: string;
  turnId: string;
  message?: string;
  action?: AiAction;
}

export interface AiChatResponse {
  conversationId: string;
  turnId: string;
  reply: string;
  ui: AiUiBlock[];
  usage: AiChatUsage;
}

export interface AiConversationSummary {
  id: string;
  title: string | null;
  lastMessageAt: string;
}

export interface AiMessageItem {
  role: "user" | "assistant";
  content: string;
  ui: AiUiBlock[] | null;
  createdAt: string;
}

export interface AiConversationDetail {
  id: string;
  title: string | null;
  messages: AiMessageItem[];
}

export const aiApi = {
  chat(body: AiChatRequest, options?: { signal?: AbortSignal }) {
    return apiRequest<AiChatResponse>("/api/ai/chat", {
      method: "POST",
      body,
      signal: options?.signal,
    });
  },
  listConversations(page = 1, pageSize = 20, skipAuthRedirect = false) {
    return apiRequestWithMeta<AiConversationSummary[]>(
      `/api/ai/conversations?page=${page}&pageSize=${pageSize}`,
      { skipAuthRedirect },
    );
  },
  getConversation(id: string) {
    return apiRequest<AiConversationDetail>(`/api/ai/conversations/${id}`);
  },
  deleteConversation(id: string) {
    return apiRequest<{ deleted: boolean }>(`/api/ai/conversations/${id}`, {
      method: "DELETE",
    });
  },
  getUsage(skipAuthRedirect = false) {
    return apiRequest<AiUsageSummary>("/api/ai/usage", { skipAuthRedirect });
  },
};

export function notifyAiConversationsChanged(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(AI_CONVERSATIONS_CHANGED_EVENT));
  }
}

export function getTimeBasedGreeting(hour: number, rawName: string): string {
  const cleanName = rawName.trim() || "Creator";
  const firstName = cleanName.split(/\s+/)[0] || cleanName;
  if (hour >= 21 || hour < 5) {
    return `Night shift? ${firstName}`;
  }
  if (hour < 12) {
    return `Good Morning, ${firstName}`;
  }
  if (hour < 17) {
    return `Good Afternoon, ${firstName}`;
  }
  return `Good Evening, ${firstName}`;
}
