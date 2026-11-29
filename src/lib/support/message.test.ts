import { describe, expect, it } from "vitest";
import { buildSupportEmail, makeSupportRef, oneLine, supportSchema } from "./message";

describe("supportSchema", () => {
  const base = { category: "BUG", message: "The studio crashes when I click Cook up image", replyEmail: "A@Example.com " };

  it("accepts a valid message and normalizes the email", () => {
    const r = supportSchema.safeParse(base);
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.replyEmail).toBe("a@example.com");
  });

  it("rejects short messages, bad emails and unknown categories", () => {
    expect(supportSchema.safeParse({ ...base, message: "help" }).success).toBe(false);
    expect(supportSchema.safeParse({ ...base, replyEmail: "nope" }).success).toBe(false);
    expect(supportSchema.safeParse({ ...base, category: "SPAM" }).success).toBe(false);
  });

  it("rejects oversized messages and unexpected diagnostics keys", () => {
    expect(supportSchema.safeParse({ ...base, message: "x".repeat(2001) }).success).toBe(false);
    expect(supportSchema.safeParse({ ...base, diagnostics: { token: "secret" } }).success).toBe(false);
  });
});

describe("support helpers", () => {
  it("makes SUP- references without look-alike characters", () => {
    for (let i = 0; i < 50; i++) expect(makeSupportRef()).toMatch(/^SUP-[A-HJ-NP-Z2-9]{6}$/);
  });

  it("strips newlines so text cannot inject mail headers", () => {
    expect(oneLine("hi\r\nBcc: evil@x.com")).toBe("hi Bcc: evil@x.com");
    const { subject } = buildSupportEmail({
      ref: "SUP-AAAAAA",
      category: "BUG",
      message: "broken\r\nBcc: evil@x.com and more text here",
      replyEmail: "a@b.co",
    });
    expect(subject).not.toMatch(/[\r\n]/);
  });

  it("includes diagnostics and guest marker in the email body", () => {
    const { text } = buildSupportEmail({
      ref: "SUP-AAAAAA",
      category: "OTHER",
      message: "Please add dark mode to the studio.",
      replyEmail: "a@b.co",
      diagnostics: { path: "/settings", userAgent: "UA" },
    });
    expect(text).toContain("guest (not signed in)");
    expect(text).toContain("path: /settings");
  });
});
