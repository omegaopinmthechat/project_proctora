import nodemailer from "nodemailer";
import { env, isProduction } from "../../config/env.js";
import { logger } from "../logger/logger.js";
import { PROCTORA_LOGO_BASE64 } from "./logoData.js";

const PROCTORA_LOGO_CID = "proctora-logo@proctora";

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

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

interface EmailCardOptions {
  documentTitle: string;
  heading: string;
  eyebrow: string;
  bodyParagraph: string;
  code?: string;
  expiryNote?: string;
}

function buildProctoraCardEmailHtml(opts: EmailCardOptions): string {
  const safeHeading = escapeHtml(opts.heading);
  const safeEyebrow = escapeHtml(opts.eyebrow);
  const safeBody = escapeHtml(opts.bodyParagraph);
  const safeCode = opts.code !== undefined ? escapeHtml(opts.code) : null;
  const safeExpiry = opts.expiryNote ? escapeHtml(opts.expiryNote) : null;

  const codeRows = safeCode
    ? `
                  <tr>
                    <td align="center" style="padding-bottom:16px;">
                      <div style="background-color:#F6F1FF;border:1px solid #E5DCF5;border-radius:8px;padding:20px 24px;text-align:center;">
                        <span style="display:inline-block;font-family:'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:40px;line-height:48px;font-weight:700;letter-spacing:0.25em;padding-left:0.25em;font-variant-numeric:tabular-nums;color:#0f172a;">${safeCode}</span>
                      </div>
                    </td>
                  </tr>${
                    safeExpiry
                      ? `
                  <tr>
                    <td align="center" style="padding-bottom:32px;">
                      <p style="margin:0;font-size:14px;line-height:20px;color:#64748b;">
                        ${safeExpiry}
                      </p>
                    </td>
                  </tr>`
                      : ""
                  }`
    : "";

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(opts.documentTitle)}</title>
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link
      href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@700&family=Newsreader:opsz,wght@6..72,600;6..72,700&display=swap"
      rel="stylesheet"
    />
  </head>
  <body style="margin:0;padding:0;background-color:#F6F1FF;font-family:'Inter',-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#1e293b;-webkit-font-smoothing:antialiased;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#F6F1FF;width:100%;">
      <tr>
        <td align="center" style="padding:40px 16px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;width:100%;margin:0 auto;">
            <tr>
              <td align="center" style="background-color:#5003C0;border-radius:12px 12px 0 0;padding:24px 32px;border-bottom:4px solid #FFD51E;">
                <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 auto;">
                  <tr>
                    <td align="center" style="background-color:#ffffff;border-radius:8px;padding:8px 16px;">
                      <img
                        src="cid:${PROCTORA_LOGO_CID}"
                        alt="Proctora - Fair Exams. Brighter Futures."
                        width="94"
                        height="48"
                        style="display:block;width:94px;height:48px;border:0;outline:none;text-decoration:none;font-family:'Newsreader',Georgia,serif;font-size:16px;font-weight:700;color:#1c1a24;"
                      />
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="background-color:#ffffff;border:1px solid #E5DCF5;border-top:0;border-radius:0 0 12px 12px;padding:36px 40px;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                  <tr>
                    <td align="center" style="padding-bottom:24px;">
                      <h1 style="margin:0;font-family:'Newsreader',Georgia,serif;font-size:28px;line-height:36px;font-weight:700;color:#0f172a;letter-spacing:-0.015em;">
                        ${safeHeading}
                      </h1>
                      <p style="margin:4px 0 0 0;font-size:12px;line-height:16px;font-weight:600;letter-spacing:0.1em;text-transform:uppercase;color:#5003C0;">
                        ${safeEyebrow}
                      </p>
                    </td>
                  </tr>
                  <tr>
                    <td align="center" style="padding-bottom:24px;">
                      <p style="margin:0;font-size:16px;line-height:24px;color:#334155;">
                        ${safeBody}
                      </p>
                    </td>
                  </tr>${codeRows}
                  <tr>
                    <td style="padding-bottom:28px;">
                      <div style="border-top:1px solid #e2e8f0;height:1px;line-height:1px;font-size:1px;">&nbsp;</div>
                    </td>
                  </tr>
                  <tr>
                    <td style="font-size:14px;line-height:22px;color:#475569;">
                      <p style="margin:0;font-size:12px;line-height:19px;color:#64748b;">
                        Proctora will never email you and ask you to disclose or verify your password, credit card, or banking account number. If you did not request this code, please ignore this email.
                      </p>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td align="center" style="padding:24px 16px 0 16px;">
                <p style="margin:0;font-size:12px;line-height:18px;color:#64748b;">
                  &copy; 2026 Proctora CLM. Fair Exams. Brighter Futures.
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

/**
 * Builds the Proctora HTML verification email matching `email_template`.
 * Uses table layout and inline styles so major email clients render it reliably.
 */
export function buildVerificationEmailHtml(code: string): string {
  return buildProctoraCardEmailHtml({
    documentTitle: "Proctora Verification Code",
    heading: "Verify your identity",
    eyebrow: "Proctora Verification Code",
    bodyParagraph: "Your login verification code is:",
    code,
    expiryNote: "(This code will expire in 10 minutes)",
  });
}

/**
 * Builds the Proctora HTML password-reset email matching `buildVerificationEmailHtml`.
 */
export function buildPasswordResetEmailHtml(code: string): string {
  return buildProctoraCardEmailHtml({
    documentTitle: "Reset your Proctora password",
    heading: "Reset your password",
    eyebrow: "Proctora Password Reset",
    bodyParagraph:
      "Use this code to reset your password. It expires in 10 minutes. If you didn't ask for this, you can ignore this email.",
    code,
    expiryNote: "(This code will expire in 10 minutes)",
  });
}

async function sendWithLogo(params: {
  to: string;
  subject: string;
  text: string;
  html: string;
  mockCode?: string;
}): Promise<void> {
  if (!env.SMTP_HOST) {
    if (isProduction) {
      throw new Error("SMTP configuration is required in production");
    }
    logger.warn(
      params.mockCode ? { to: params.to, code: params.mockCode } : { to: params.to },
      "Mock email send (SMTP not configured)",
    );
    return;
  }

  await transporter.sendMail({
    from: env.EMAIL_FROM,
    to: params.to,
    subject: params.subject,
    text: params.text,
    html: params.html,
    attachments: [
      {
        filename: "proctora-logo.png",
        content: Buffer.from(PROCTORA_LOGO_BASE64, "base64"),
        contentType: "image/png",
        cid: PROCTORA_LOGO_CID,
        contentDisposition: "inline",
      },
    ],
  });
}

/**
 * Sends a 6-digit verification code to the user's email address.
 */
export async function sendVerificationEmail(to: string, code: string): Promise<void> {
  try {
    await sendWithLogo({
      to,
      subject: "Your Proctora Verification Code",
      text: `Verify your identity\n\nYour login verification code is: ${code}\n\n(This code will expire in 10 minutes)\n\nFor additional help, contact Proctora Support (support@proctora.com).`,
      html: buildVerificationEmailHtml(code),
      mockCode: code,
    });
    logger.info({ to }, "Verification email sent successfully");
  } catch (err) {
    logger.error({ err, to }, "Failed to send verification email");
    throw new Error("Failed to send verification email. Please try again later.");
  }
}

/**
 * Sends a 6-digit password reset code to the user's email address.
 */
export async function sendPasswordResetEmail(to: string, code: string): Promise<void> {
  try {
    await sendWithLogo({
      to,
      subject: "Reset your Proctora password",
      text: `Reset your password\n\nUse this code to reset your password. It expires in 10 minutes. If you didn't ask for this, you can ignore this email.\n\nCode: ${code}`,
      html: buildPasswordResetEmailHtml(code),
      mockCode: code,
    });
    logger.info({ to }, "Password reset email sent successfully");
  } catch (err) {
    logger.error({ err, to }, "Failed to send password reset email");
    throw new Error("Failed to send password reset email. Please try again later.");
  }
}

/**
 * Sends a best-effort confirmation notice after a successful password reset.
 */
export async function sendPasswordChangedEmail(to: string): Promise<void> {
  try {
    await sendWithLogo({
      to,
      subject: "Your Proctora password was changed",
      text: "Your password was just changed. If this wasn't you, reset it now and contact support.",
      html: buildProctoraCardEmailHtml({
        documentTitle: "Your Proctora password was changed",
        heading: "Password updated",
        eyebrow: "Proctora Security Notice",
        bodyParagraph:
          "Your password was just changed. If this wasn't you, reset it now and contact support.",
      }),
    });
  } catch (err) {
    logger.error({ err, to }, "Failed to send password changed confirmation email");
  }
}
