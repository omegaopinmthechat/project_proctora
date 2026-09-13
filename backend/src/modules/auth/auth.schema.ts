import { z } from "zod";

/**
 * Request body for email/password signup.
 * `.strict()` rejects any extra fields (blocks field smuggling — see rule 12).
 */
export const signupSchema = z
  .object({
    email: z.string().email("Invalid email address"),
    password: z
      .string()
      .min(8, "Password must be at least 8 characters")
      .max(128, "Password must be at most 128 characters"),
    confirmPassword: z.string(),
    username: z.string().min(1, "Name is required").max(100, "Name must be at most 100 characters"),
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
    email: z.string().email("Invalid email address"),
    password: z.string().min(1, "Password is required"),
  })
  .strict();

export type LoginInput = z.infer<typeof loginSchema>;

/**
 * Request body for verifying the 6-digit email code.
 */
export const verifyCodeSchema = z
  .object({
    email: z.string().email("Invalid email address"),
    code: z.string().length(6, "Code must be exactly 6 digits"),
  })
  .strict();

export type VerifyCodeInput = z.infer<typeof verifyCodeSchema>;

/**
 * Request body for resending the verification code.
 */
export const resendCodeSchema = z
  .object({
    email: z.string().email("Invalid email address"),
  })
  .strict();

export type ResendCodeInput = z.infer<typeof resendCodeSchema>;

