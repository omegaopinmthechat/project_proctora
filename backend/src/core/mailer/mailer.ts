import nodemailer from "nodemailer";
import { env } from "../../config/env.js";
import { logger } from "../logger/logger.js";

/**
 * Creates the Nodemailer transport using SMTP settings from the environment.
 * If SMTP is not configured, it will log warnings and fail on send.
 */
function createTransport() {
  if (!env.SMTP_HOST) {
    logger.warn("SMTP_HOST is not configured. Emails will not be sent.");
  }

  return nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT || 587,
    secure: env.SMTP_PORT === 465, // true for 465, false for other ports
    auth:
      env.SMTP_USER && env.SMTP_PASS
        ? {
            user: env.SMTP_USER,
            pass: env.SMTP_PASS,
          }
        : undefined,
  });
}

const transporter = createTransport();

/**
 * Sends a 6-digit verification code to the user's email address.
 */
export async function sendVerificationEmail(to: string, code: string): Promise<void> {
  if (!env.SMTP_HOST) {
    logger.warn({ to, code }, "Mock email send (SMTP not configured)");
    return;
  }

  try {
    await transporter.sendMail({
      from: env.EMAIL_FROM,
      to,
      subject: "Your Proctora Verification Code",
      text: `Your login verification code is: ${code}\n\nThis code will expire in 10 minutes.`,
      html: `
        <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
          <h2>Proctora Verification Code</h2>
          <p>Your login verification code is:</p>
          <div style="font-size: 24px; font-weight: bold; letter-spacing: 4px; padding: 10px; background: #f4f4f4; border-radius: 4px; text-align: center;">
            ${code}
          </div>
          <p style="color: #666; font-size: 14px; margin-top: 20px;">
            This code will expire in 10 minutes. If you did not request this, please ignore this email.
          </p>
        </div>
      `,
    });
    logger.info({ to }, "Verification email sent successfully");
  } catch (err) {
    logger.error({ err, to }, "Failed to send verification email");
    // Depending on requirements, we could re-throw here or just log it.
    // Re-throwing so the user knows if the SMTP is misconfigured during setup.
    throw new Error("Failed to send verification email. Please try again later.");
  }
}
