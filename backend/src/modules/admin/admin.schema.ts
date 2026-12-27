import { z } from "zod";
import { normalizedEmailSchema, passwordSchema } from "../auth/auth.schema.js";

export const AdminLoginSchema = z
  .object({
    email: normalizedEmailSchema,
    password: z.string().optional(),
  })
  .strict();

export const AdminRequestResetSchema = z
  .object({
    email: normalizedEmailSchema,
  })
  .strict();

export const AdminResetPasswordSchema = z
  .object({
    email: normalizedEmailSchema,
    code: z
      .string()
      .trim()
      .regex(/^\d{6}$/, "Code must be a 6-digit number"),
    newPassword: passwordSchema,
    confirmPassword: z.string(),
  })
  .strict()
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export const AddAdminSchema = z
  .object({
    email: normalizedEmailSchema,
  })
  .strict();

export const UpdateServiceStatusSchema = z
  .object({
    isDown: z.boolean(),
    reason: z.string().trim().max(300).nullable().optional(),
  })
  .strict();

export type AdminLoginInput = z.infer<typeof AdminLoginSchema>;
export type AdminRequestResetInput = z.infer<typeof AdminRequestResetSchema>;
export type AdminResetPasswordInput = z.infer<typeof AdminResetPasswordSchema>;
export type AddAdminInput = z.infer<typeof AddAdminSchema>;
export type UpdateServiceStatusInput = z.infer<typeof UpdateServiceStatusSchema>;
