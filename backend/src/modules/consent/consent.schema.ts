import { z } from "zod";

/**
 * POST /api/consent — a complete decision. `analytics` and `marketing` are
 * required; `necessary` may be omitted or must be literally true (it can never be
 * declined). `.strict()` rejects unknown keys so a client cannot smuggle extra
 * fields (such as a `userId`) into the body.
 */
export const fullConsentSchema = z
    .object({
        necessary: z.literal(true).optional(),
        analytics: z.boolean(),
        marketing: z.boolean(),
    })
    .strict();

/**
 * PATCH /api/consent — a partial update. At least one toggleable category must be
 * present. `necessary` may only ever be true.
 */
export const partialConsentSchema = z
    .object({
        necessary: z.literal(true).optional(),
        analytics: z.boolean().optional(),
        marketing: z.boolean().optional(),
    })
    .strict()
    .refine(
        (data) => data.analytics !== undefined || data.marketing !== undefined,
        { message: "Provide at least one of 'analytics' or 'marketing'" },
    );

export type FullConsentInput = z.infer<typeof fullConsentSchema>;
export type PartialConsentInput = z.infer<typeof partialConsentSchema>;
