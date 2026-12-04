import { z } from "zod";
import { PASSWORD_MAX_BYTES, PASSWORD_MIN_LENGTH } from "./auth.constants.js";

export const normalizedEmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email("Invalid email address"));

export const passwordSchema = z
  .string()
  .min(
    PASSWORD_MIN_LENGTH,
    `Password must be at least ${PASSWORD_MIN_LENGTH} characters`,
  )
  .refine((v) => Buffer.byteLength(v, "utf8") <= PASSWORD_MAX_BYTES, {
    message:
      "Password must be 8–72 bytes (long or non-Latin passwords may count extra)",
  });

/**
 * Request body for email/password signup.
 * `.strict()` rejects any extra fields (blocks field smuggling — see rule 12).
 */
export const signupSchema = z
  .object({
    email: normalizedEmailSchema,
    password: passwordSchema,
    confirmPassword: z.string(),
    username: z
      .string()
      .min(1, "Name is required")
      .max(100, "Name must be at most 100 characters"),
    occupation: z.union([z.literal("educator"), z.literal("student")], {
      error: "Occupation must be 'educator' or 'student'",
    }),
  })
  .strict()
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export type SignupInput = z.infer<typeof signupSchema>;

/**
 * Request body for email/password login.
 */
export const loginSchema = z
  .object({
    email: normalizedEmailSchema,
    password: z.string().min(1, "Password is required"),
  })
  .strict();

export type LoginInput = z.infer<typeof loginSchema>;

/**
 * Request body for verifying the 6-digit email code.
 */
export const verifyCodeSchema = z
  .object({
    email: normalizedEmailSchema,
    code: z.string().length(6, "Code must be exactly 6 digits"),
  })
  .strict();

export type VerifyCodeInput = z.infer<typeof verifyCodeSchema>;

/**
 * Request body for resending the verification code.
 */
export const resendCodeSchema = z
  .object({
    email: normalizedEmailSchema,
  })
  .strict();

export type ResendCodeInput = z.infer<typeof resendCodeSchema>;

/**
 * Request body for initiating a password reset.
 */
export const forgotPasswordSchema = z
  .object({
    email: normalizedEmailSchema,
  })
  .strict();

export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

/**
 * Request body for completing a 6-digit code password reset.
 */
export const resetPasswordSchema = z
  .object({
    email: normalizedEmailSchema,
    code: z.string().regex(/^\d{6}$/, "Code must be exactly 6 digits"),
    newPassword: passwordSchema,
    confirmPassword: z.string(),
  })
  .strict()
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
