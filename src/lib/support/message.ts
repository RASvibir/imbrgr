import { randomInt } from "node:crypto";
import { z } from "zod";

export const SUPPORT_CATEGORIES = ["BUG", "ACCOUNT", "OTHER"] as const;
export type SupportCategory = (typeof SUPPORT_CATEGORIES)[number];

export const SUPPORT_CATEGORY_LABELS: Record<SupportCategory, string> = {
  BUG: "Error or bug",
  ACCOUNT: "Account or billing",
  OTHER: "Feature request or other",
};

export const SUPPORT_MESSAGE_MAX = 2000;

const diagnosticsSchema = z
  .object({
    path: z.string().max(300).optional(),
    userAgent: z.string().max(300).optional(),
    viewport: z.string().max(40).optional(),
    language: z.string().max(40).optional(),
    appVersion: z.string().max(80).optional(),
  })
  .strict();

export const supportSchema = z.object({
  category: z.enum(SUPPORT_CATEGORIES),
  message: z.string().trim().min(10, "Please add a few more details.").max(SUPPORT_MESSAGE_MAX),
  replyEmail: z.string().trim().toLowerCase().email("Enter a valid reply email.").max(254),
  diagnostics: diagnosticsSchema.optional(),
  /** Honeypot: real users never fill this in. */
  website: z.string().max(200).optional(),
});

export type SupportInput = z.infer<typeof supportSchema>;

const REF_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Short, human-readable reference such as SUP-7K3QXM (no look-alike characters). */
export function makeSupportRef(): string {
  let out = "";
  for (let i = 0; i < 6; i++) out += REF_ALPHABET[randomInt(REF_ALPHABET.length)];
  return `SUP-${out}`;
}

/** Strip CR/LF so user text can never inject mail headers. */
export function oneLine(text: string, max = 80): string {
  return text.replace(/[\r\n\u2028\u2029]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

export function buildSupportEmail(args: {
  ref: string;
  category: SupportCategory;
  message: string;
  replyEmail: string;
  username?: string | null;
  userId?: string | null;
  diagnostics?: Record<string, unknown> | null;
}) {
  const label = SUPPORT_CATEGORY_LABELS[args.category];
  const subject = `[imbrgr support] ${label}: ${oneLine(args.message, 60)} (${args.ref})`;
  const lines = [
    `Reference: ${args.ref}`,
    `Category: ${label}`,
    `From: ${args.username ? `@${oneLine(args.username)} ` : ""}<${args.replyEmail}>`,
    args.userId ? `User id: ${args.userId}` : "User: guest (not signed in)",
    "",
    args.message,
  ];
  if (args.diagnostics && Object.keys(args.diagnostics).length > 0) {
    lines.push("", "--- Diagnostics ---");
    for (const [k, v] of Object.entries(args.diagnostics)) lines.push(`${k}: ${oneLine(String(v), 300)}`);
  }
  return { subject, text: lines.join("\n") };
}
