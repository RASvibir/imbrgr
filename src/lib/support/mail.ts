import type { Transporter } from "nodemailer";

let transporter: Transporter | null = null;

export const SUPPORT_INBOX = process.env.SUPPORT_INBOX_EMAIL || "vibir@fieldpress.studio";

/** True when SMTP credentials are configured (same Zoho mailbox FieldPress uses). */
export function supportMailConfigured(): boolean {
  return Boolean(process.env.ZOHO_SMTP_PASS);
}

async function getTransporter(): Promise<Transporter> {
  if (transporter) return transporter;
  const nodemailer = await import("nodemailer");
  transporter = nodemailer.createTransport({
    host: process.env.ZOHO_SMTP_HOST || "smtp.zoho.com",
    port: Number(process.env.ZOHO_SMTP_PORT || 465),
    secure: true,
    auth: {
      user: process.env.ZOHO_SMTP_USER || SUPPORT_INBOX,
      pass: process.env.ZOHO_SMTP_PASS,
    },
  });
  return transporter;
}

/** Best-effort: never throws. Returns true when the message was handed to SMTP. */
export async function sendSupportNotification(args: {
  subject: string;
  text: string;
  replyTo: string;
}): Promise<boolean> {
  if (!supportMailConfigured()) return false;
  try {
    const t = await getTransporter();
    await t.sendMail({
      from: process.env.ZOHO_SMTP_FROM || `imbrgr Support <${SUPPORT_INBOX}>`,
      to: SUPPORT_INBOX,
      replyTo: args.replyTo,
      subject: args.subject,
      text: args.text,
    });
    return true;
  } catch (err) {
    console.error("[support] email notification failed", err instanceof Error ? err.message : err);
    return false;
  }
}
