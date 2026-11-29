"use client";

import { useState } from "react";
import {
  SUPPORT_CATEGORIES,
  SUPPORT_CATEGORY_LABELS,
  SUPPORT_MESSAGE_MAX,
  type SupportCategory,
} from "@/lib/support/message";

type Props = { defaultEmail?: string };

export function SupportCard({ defaultEmail = "" }: Props) {
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<SupportCategory>("BUG");
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState(defaultEmail);
  const [includeDiagnostics, setIncludeDiagnostics] = useState(true);
  const [website, setWebsite] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [ref, setRef] = useState("");

  const submit = async () => {
    setError("");
    setBusy(true);
    try {
      const diagnostics = includeDiagnostics
        ? {
            path: window.location.pathname,
            userAgent: navigator.userAgent.slice(0, 300),
            viewport: `${window.innerWidth}x${window.innerHeight}`,
            language: navigator.language,
            appVersion: process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA?.slice(0, 7),
          }
        : undefined;
      const res = await fetch("/api/support", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category, message, replyEmail: email, diagnostics, website }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; ref?: string; error?: string };
      if (!res.ok || !data.ok) {
        setError(data.error ?? "Something went wrong sending your message. Please try again.");
        return;
      }
      setRef(data.ref ?? "");
      setMessage("");
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      className="mt-6 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-4"
      data-testid="settings-support-card"
    >
      <h2 className="font-semibold">Contact support</h2>
      <p className="mt-1 text-sm text-[var(--text-muted)]">
        Hit an error or need something? Send a message straight to the team.
      </p>

      {!open && !ref ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="tap-target mt-3 inline-flex rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-sm font-semibold text-[var(--on-accent)]"
        >
          Contact support
        </button>
      ) : null}

      {ref ? (
        <div className="mt-3 rounded-lg border border-[var(--border-subtle)] p-3 text-sm" role="status">
          <p className="font-semibold">Message sent. Thank you!</p>
          <p className="mt-1 text-[var(--text-muted)]">
            Your reference is <span className="font-mono">{ref}</span>. We&apos;ll reply to {email || "your email"}.
          </p>
          <button
            type="button"
            onClick={() => {
              setRef("");
              setOpen(true);
            }}
            className="mt-2 text-[var(--accent-primary)] underline"
          >
            Send another message
          </button>
        </div>
      ) : null}

      {open && !ref ? (
        <div className="mt-3 space-y-3">
          <label className="block text-sm">
            What do you need help with?
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as SupportCategory)}
              className="mt-1 w-full rounded-lg border px-3 py-2"
            >
              {SUPPORT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {SUPPORT_CATEGORY_LABELS[c]}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            Message
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value.slice(0, SUPPORT_MESSAGE_MAX))}
              rows={5}
              placeholder="What happened? What were you trying to do?"
              className="mt-1 w-full rounded-lg border px-3 py-2"
            />
            <span className="mt-1 block text-right text-xs text-[var(--text-muted)]">
              {message.length}/{SUPPORT_MESSAGE_MAX}
            </span>
          </label>
          <label className="block text-sm">
            Reply to
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full rounded-lg border px-3 py-2"
            />
          </label>
          {/* Honeypot: hidden from people, tempting to bots. */}
          <input
            type="text"
            name="website"
            tabIndex={-1}
            autoComplete="off"
            aria-hidden="true"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
            className="absolute -left-[9999px] h-0 w-0 opacity-0"
          />
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={includeDiagnostics}
              onChange={(e) => setIncludeDiagnostics(e.target.checked)}
              className="mt-1"
            />
            <span>
              Include basic diagnostics (page, browser, screen size, app version). Never includes passwords or tokens.
            </span>
          </label>
          {error ? (
            <p className="text-sm text-[var(--danger)]" role="alert">
              {error}
            </p>
          ) : null}
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy || message.trim().length < 10 || !email}
              onClick={() => void submit()}
              className="tap-target inline-flex rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-sm font-semibold text-[var(--on-accent)] disabled:opacity-50"
            >
              {busy ? "Sending…" : "Send message"}
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="tap-target inline-flex rounded-xl border px-4 py-2 text-sm"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
