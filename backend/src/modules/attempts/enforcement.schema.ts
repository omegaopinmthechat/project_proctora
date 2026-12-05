import { z } from "zod";
import {
  DEVICE_CLASSES,
  DEVICE_STRING_MAX,
  PROCTOR_REVIEW_ACTIONS,
  SCREEN_PERMISSIONS,
} from "./enforcement.constants.js";

const trimmedCappedString = z
  .string()
  .transform((val) => val.trim().slice(0, DEVICE_STRING_MAX));

export const ScreensReportSchema = z
  .object({
    isExtended: z.boolean().nullable(),
    screenCount: z.number().int().min(0).nullable(),
    apiAvailable: z.boolean(),
    permission: z.enum(SCREEN_PERMISSIONS),
  })
  .strict();

export const VmReportSchema = z
  .object({
    webglVendor: trimmedCappedString.nullable(),
    webglRenderer: trimmedCappedString.nullable(),
    hardwareConcurrency: z.number().int().min(0).nullable(),
    deviceMemory: z.number().min(0).nullable(),
  })
  .strict();

export const DeviceReportSchema = z
  .object({
    deviceClass: z.enum(DEVICE_CLASSES),
    maxTouchPoints: z.number().int().min(0),
    screens: ScreensReportSchema.optional(),
    vm: VmReportSchema.optional(),
  })
  .strict();

export const TerminateAttemptBodySchema = z.object({}).strict();

export const ExtendedProctorReviewBodySchema = z
  .object({
    action: z.enum(PROCTOR_REVIEW_ACTIONS),
  })
  .strict();

export type DeviceReportInput = z.infer<typeof DeviceReportSchema>;
export type TerminateAttemptBody = z.infer<typeof TerminateAttemptBodySchema>;
export type ExtendedProctorReviewBody = z.infer<typeof ExtendedProctorReviewBodySchema>;
