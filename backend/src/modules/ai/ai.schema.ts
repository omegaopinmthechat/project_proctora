import { z } from "zod";
import { AI_PAGE_DEFAULT, AI_PAGE_MAX } from "./ai.constants.js";

export const ActionSchema = z
  .object({
    kind: z.enum(["confirm", "cancel", "select", "text"]),
    value: z.string().max(256).optional(),
  })
  .strict();

export type AiActionInput = z.infer<typeof ActionSchema>;

export const ChatBodySchema = z
  .object({
    conversationId: z.string().uuid().optional(),
    turnId: z.string().uuid(),
    message: z.string().min(1).optional(),
    action: ActionSchema.optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    const hasMessage = val.message !== undefined;
    const hasAction = val.action !== undefined;
    if (hasMessage === hasAction) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Provide exactly one of message or action",
      });
    }
  });

export type ChatBodyInput = z.infer<typeof ChatBodySchema>;

export const ListConversationsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(AI_PAGE_MAX).default(AI_PAGE_DEFAULT),
});

const RelativePathSchema = z
  .string()
  .min(1)
  .refine((val) => val.startsWith("/") && !val.startsWith("//"), {
    message: "Link path must be a safe relative path",
  });

const UiBlockSchema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("quick_replies"),
      options: z.array(z.object({ label: z.string(), action: ActionSchema }).strict()),
    })
    .strict(),
  z
    .object({
      type: z.literal("confirm"),
      summary: z.string(),
      confirm: ActionSchema,
      cancel: ActionSchema,
    })
    .strict(),
  z
    .object({
      type: z.literal("quiz_preview"),
      title: z.string(),
      summary: z.array(z.string()),
      questions: z.array(
        z
          .object({
            n: z.number().int().positive(),
            prompt: z.string(),
            kind: z.enum(["single", "multi"]),
            options: z.array(
              z
                .object({
                  text: z.string(),
                  correct: z.boolean(),
                  ai: z.boolean(),
                })
                .strict(),
            ),
            points: z.number().int().positive().nullable().optional(),
          })
          .strict(),
      ),
    })
    .strict(),
  z
    .object({
      type: z.literal("quiz_list"),
      items: z.array(
        z
          .object({
            id: z.string(),
            title: z.string(),
            status: z.string(),
            action: ActionSchema,
          })
          .strict(),
      ),
    })
    .strict(),
  z
    .object({
      type: z.literal("link"),
      label: z.string(),
      path: RelativePathSchema,
    })
    .strict(),
  z
    .object({
      type: z.literal("quiz_share"),
      quizId: z.string().min(1),
      title: z.string(),
      sharePath: RelativePathSchema,
    })
    .strict(),
]);

export type UiBlock = z.infer<typeof UiBlockSchema>;

export const PythonUsageSchema = z
  .object({
    inputTokens: z.number().int().nonnegative(),
    outputTokens: z.number().int().nonnegative(),
    thinkingTokens: z.number().int().nonnegative(),
    totalTokens: z.number().int().nonnegative(),
    llmCalls: z.number().int().nonnegative(),
    model: z.string().nullable().optional(),
  })
  .strict();

export const PythonErrorSchema = z
  .object({
    code: z.enum([
      "AUTH_EXPIRED",
      "MODEL_ERROR",
      "MODEL_RATE_LIMITED",
      "TURN_TOKEN_CAP",
      "BACKEND_UNAVAILABLE",
      "INVALID_REQUEST",
    ]),
    message: z.string(),
  })
  .strict();

export const PythonTurnResponseSchema = z
  .object({
    status: z.enum(["ok", "error"]),
    state: z.record(z.string(), z.unknown()).nullable(),
    reply: z.string(),
    ui: z.array(UiBlockSchema).max(3),
    usage: PythonUsageSchema,
    error: PythonErrorSchema.nullable().optional(),
  })
  .strict();

export type PythonTurnResponse = z.infer<typeof PythonTurnResponseSchema>;
