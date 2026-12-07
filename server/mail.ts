import nodemailer, { type Transporter } from "nodemailer";
import { env } from "./env";

/**
 * Transactional email for account verification.
 *
 * Configured entirely from server-side environment variables (`SMTP_URL`,
 * `MAIL_FROM`). When SMTP is not configured, or a send fails, callers fall back
 * to showing the one-time link in-app to the signed-in account owner — the app
 * never tells a user an email was sent when it was not.
 */
export function emailConfigured(): boolean {
  return Boolean(env.smtpUrl);
}

let transporter: Transporter | null = null;

function getTransporter(): Transporter | null {
  if (!env.smtpUrl) return null;
  if (!transporter) {
    // SMTP_URL form: smtp://user:pass@smtp.example.com:587 (or smtps:// for TLS).
    transporter = nodemailer.createTransport(env.smtpUrl);
  }
  return transporter;
}

function senderAddress(): string {
  if (env.mailFrom) return env.mailFrom;
  // Fall back to the SMTP account so a half-configured deployment still sends
  // something the receiving server will accept.
  try {
    const user = decodeURIComponent(new URL(env.smtpUrl).username);
    if (user.includes("@")) return `India Short Editor Guru <${user}>`;
  } catch {
    /* ignore malformed SMTP_URL */
  }
  return "India Short Editor Guru <no-reply@localhost>";
}

export type MailResult = { sent: boolean; error?: string };

export async function sendVerificationEmail(to: string, link: string): Promise<MailResult> {
  const mailer = getTransporter();
  if (!mailer) return { sent: false, error: "SMTP not configured" };

  try {
    await mailer.sendMail({
      from: senderAddress(),
      to,
      subject: "Verify your email · India Short Editor Guru",
      text: [
        "Confirm your email address for India Short Editor Guru:",
        "",
        link,
        "",
        "This link expires in 24 hours. If you did not sign up, you can ignore this email.",
      ].join("\n"),
      html: `<p>Confirm your email address for <strong>India Short Editor Guru</strong>:</p>
<p><a href="${link}" style="display:inline-block;padding:10px 18px;background:#f59e0b;color:#111;border-radius:8px;text-decoration:none;font-weight:600">Verify my email</a></p>
<p>Or paste this link into your browser:<br><a href="${link}">${link}</a></p>
<p>This link expires in 24 hours. If you did not sign up, you can ignore this email.</p>`,
    });
    return { sent: true };
  } catch (err: any) {
    // Never log the SMTP URL or credentials; the message alone is enough.
    console.error("[mail] verification email failed:", err?.message ?? String(err));
    return { sent: false, error: err?.message ?? "send failed" };
  }
}
