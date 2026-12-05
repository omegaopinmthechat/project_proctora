import { z } from "zod";
import {
  MAX_VIOLATIONS_MAX,
  MAX_VIOLATIONS_MIN,
  PROCTOR_DETAIL_REGEX,
  PROCTOR_EVENT_TYPES,
} from "./proctor.constants.js";
import { DeviceReportSchema } from "./enforcement.schema.js";

export const ProctorEventsBodySchema = z
  .object({
    eventId: z.string().uuid().optional(),
    type: z.enum(PROCTOR_EVENT_TYPES),
    detail: z.string().regex(PROCTOR_DETAIL_REGEX, "Invalid proctor detail format").optional(),
    clientOccurredAt: z.iso.datetime().optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (val.type === "key_blocked" && !val.detail) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["detail"],
        message: "detail is required when type is key_blocked",
      });
    }
    if (val.type !== "key_blocked" && val.detail !== undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["detail"],
        message: "detail is only allowed when type is key_blocked",
      });
    }
  });

export const StartAttemptBodySchema = z
  .object({
    fullscreenSupported: z.boolean().optional(),
    proctoringAcknowledged: z.boolean().optional(),
    device: DeviceReportSchema.optional(),
  })
  .strict();

export const ProctorReviewBodySchema = z
  .object({
    action: z.literal("dismiss_and_grant_attempt"),
  })
  .strict();

export const MaxViolationsValueSchema = z
  .number()
  .int()
  .min(MAX_VIOLATIONS_MIN)
  .max(MAX_VIOLATIONS_MAX);
