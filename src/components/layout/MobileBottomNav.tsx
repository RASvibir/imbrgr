"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import { useState } from "react";
import { MobileBottomSheet } from "@/components/layout/MobileBottomSheet";
import { FIELDPRESS_URL } from "@/lib/fieldpress";

const PRIMARY = [
  { href: "/", label: "Gallery" },
  { href: "/hot", label: "Hot" },
  { href: "/create", label: "Create", accent: true },
  { href: "/search", label: "Search" },
] as const;

export function MobileBottomNav() {
  const pathname = usePathname();
  const { data: session } = useSession();
  const [moreOpen, setMoreOpen] = useState(false);

  const isActive = (href: string) => {
    if (href === "/") return pathname === "/";
    // The image studio and tools live under the Create hub, so keep "Create" highlighted there.
    if (href === "/create") {
      return (
        pathname.startsWith("/create") ||
        pathname.startsWith("/studio") ||
        pathname.startsWith("/tools") ||
        pathname.startsWith("/sequences")
      );
    }
    return pathname.startsWith(href);
  };

  return (
    <>
      <nav
        className="fixed bottom-0 left-0 right-0 z-50 border-t border-[var(--border-subtle)] bg-[var(--surface-base)]/95 backdrop-blur-md lg:hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
        aria-label="Mobile navigation"
        data-testid="mobile-bottom-nav"
      >
        <ul className="mx-auto flex max-w-lg items-stretch justify-around gap-1 px-1 pt-1">
          {PRIMARY.map((item) => (
            <li key={item.href} className="flex-1">
              <Link
                href={item.href}
                className={`tap-target flex flex-col items-center justify-center rounded-lg px-1 py-2 text-[11px] font-medium leading-tight ${
                  isActive(item.href)
                    ? "accent" in item && item.accent
                      ? "text-[var(--accent-primary)]"
                      : "text-[var(--text-primary)]"
                    : "text-[var(--text-muted)]"
                }`}
              >
                {item.label}
              </Link>
            </li>
          ))}
          <li className="flex-1">
            <button
              type="button"
              onClick={() => setMoreOpen(true)}
              className="tap-target flex w-full flex-col items-center justify-center rounded-lg px-1 py-2 text-[11px] font-medium text-[var(--text-muted)]"
              data-testid="mobile-nav-more"
            >
              More
            </button>
          </li>
        </ul>
      </nav>

      <MobileBottomSheet open={moreOpen} onClose={() => setMoreOpen(false)} title="More">
        <ul className="space-y-1 text-base" data-testid="mobile-nav-menu">
          <li>
            <Link
              href="/tools"
              className="tap-target flex items-center justify-between rounded-lg px-3 py-3 hover:bg-[var(--surface-hover)]"
              onClick={() => setMoreOpen(false)}
              data-testid="mobile-nav-tools"
            >
              <span>🧰 Tools</span>
              <span className="rounded-full bg-[var(--accent-primary)]/20 px-2 py-0.5 text-[10px] font-bold text-[var(--accent-primary)]">
                All
              </span>
            </Link>
          </li>
          <li className="px-3 pt-2 pb-1 text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
            Quick Tools
          </li>
          <li className="grid grid-cols-2 gap-1.5 px-3 pb-2">
            <Link
              href="/tools/meme"
              className="tap-target flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-base)] px-2.5 py-2 text-xs font-semibold hover:border-[var(--accent-primary)]"
              onClick={() => setMoreOpen(false)}
            >
              <span>🐸</span>
              <span>Meme Maker</span>
            </Link>
            <Link
              href="/tools/gif"
              className="tap-target flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-base)] px-2.5 py-2 text-xs font-semibold hover:border-[var(--accent-primary)]"
              onClick={() => setMoreOpen(false)}
            >
              <span>🎞️</span>
              <span>GIF Maker</span>
            </Link>
            <Link
              href="/tools/collage"
              className="tap-target flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-base)] px-2.5 py-2 text-xs font-semibold hover:border-[var(--accent-primary)]"
              onClick={() => setMoreOpen(false)}
            >
              <span>🖼️</span>
              <span>Collage</span>
            </Link>
            <Link
              href="/tools/filters"
              className="tap-target flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-base)] px-2.5 py-2 text-xs font-semibold hover:border-[var(--accent-primary)]"
              onClick={() => setMoreOpen(false)}
            >
              <span>🎨</span>
              <span>Filters</span>
            </Link>
            <Link
              href="/tools/ar"
              prefetch={false}
              className="tap-target col-span-2 flex items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-base)] px-2.5 py-2 text-xs font-semibold hover:border-[var(--accent-primary)]"
              onClick={() => setMoreOpen(false)}
            >
              <div className="flex items-center gap-1.5">
                <span>👁️</span>
                <span>AR Camera</span>
              </div>
              <span className="rounded bg-amber-500/20 px-1.5 py-0.2 text-[9px] font-bold text-amber-500">
                BETA
              </span>
            </Link>
          </li>
          <li className="my-1 border-t border-[var(--border-subtle)]" />
          <li className="px-3 pt-2 pb-1 text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
            Studio
          </li>
          <li>
            <Link
              href="/studio?tab=video"
              className="tap-target flex items-center justify-between rounded-lg px-3 py-3 hover:bg-[var(--surface-hover)]"
              onClick={() => setMoreOpen(false)}
            >
              <span>🎬 Video Studio</span>
            </Link>
          </li>
          <li>
            <Link
              href="/studio"
              className="tap-target block rounded-lg px-3 py-3 hover:bg-[var(--surface-hover)]"
              onClick={() => setMoreOpen(false)}
            >
              ✨ Image Studio
            </Link>
          </li>
          <li className="px-3 pt-2 pb-1 text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
            Workspace
          </li>
          <li>
            <Link
              href="/sequences"
              className="tap-target block rounded-lg px-3 py-3 hover:bg-[var(--surface-hover)]"
              onClick={() => setMoreOpen(false)}
            >
              🎞️ Sequences
            </Link>
          </li>
          <li>
            <Link
              href="/library"
              className="tap-target block rounded-lg px-3 py-3 hover:bg-[var(--surface-hover)]"
              onClick={() => setMoreOpen(false)}
            >
              📁 Library
            </Link>
          </li>
          <li>
            <Link
              href="/kits"
              className="tap-target block rounded-lg px-3 py-3 hover:bg-[var(--surface-hover)]"
              onClick={() => setMoreOpen(false)}
              data-testid="mobile-nav-kits"
            >
              🎭 Kits
            </Link>
          </li>
          <li>
            <Link
              href="/brands"
              className="tap-target block rounded-lg px-3 py-3 hover:bg-[var(--surface-hover)]"
              onClick={() => setMoreOpen(false)}
              data-testid="mobile-nav-brands"
            >
              🎨 Brands
            </Link>
          </li>
          <li>
            <Link href="/tags" className="tap-target block rounded-lg px-3 py-3 hover:bg-[var(--surface-hover)]" onClick={() => setMoreOpen(false)}>
              🏷️ Tags
            </Link>
          </li>
          <li>
            <Link href="/upload" className="tap-target block rounded-lg px-3 py-3 hover:bg-[var(--surface-hover)]" onClick={() => setMoreOpen(false)}>
              📤 Upload
            </Link>
          </li>
          <li>
            <a
              href={FIELDPRESS_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="tap-target block rounded-lg px-3 py-3 hover:bg-[var(--surface-hover)]"
              onClick={() => setMoreOpen(false)}
              data-testid="fieldpress-mobile-link"
            >
              FieldPress ↗
            </a>
          </li>
          <li>
            <Link
              href="/settings/manual"
              className="tap-target block rounded-lg px-3 py-3 hover:bg-[var(--surface-hover)]"
              onClick={() => setMoreOpen(false)}
              data-testid="mobile-nav-user-manual"
            >
              Manual
            </Link>
          </li>
          <li className="my-1 border-t border-[var(--border-subtle)]" />
          {session?.user ? (
            <>
              <li className="px-3 pt-2 pb-1 text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                Account
              </li>
              <li>
                <Link
                  href={`/u/${session.user.username}`}
                  className="tap-target block rounded-lg px-3 py-3 hover:bg-[var(--surface-hover)]"
                  onClick={() => setMoreOpen(false)}
                >
                  Your profile
                </Link>
              </li>
              <li>
                <Link
                  href={`/u/${session.user.username}/mature`}
                  className="tap-target block rounded-lg px-3 py-3 hover:bg-[var(--surface-hover)]"
                  onClick={() => setMoreOpen(false)}
                  data-testid="mobile-menu-uncensored-share"
                >
                  🔞 Uncensored share (18+)
                </Link>
              </li>
              <li>
                <Link href="/settings" className="tap-target block rounded-lg px-3 py-3 hover:bg-[var(--surface-hover)]" onClick={() => setMoreOpen(false)}>
                  Settings
                </Link>
              </li>
              <li>
                <button
                  type="button"
                  className="tap-target w-full rounded-lg px-3 py-3 text-left hover:bg-[var(--surface-hover)]"
                  onClick={() => signOut()}
                >
                  Sign out
                </button>
              </li>
            </>
          ) : (
            <li>
              <Link href="/auth/signin" className="tap-target block rounded-lg bg-[var(--accent-primary)] px-3 py-3 text-center font-semibold text-[var(--on-accent)]" onClick={() => setMoreOpen(false)}>
                Sign in
              </Link>
            </li>
          )}
        </ul>
      </MobileBottomSheet>
    </>
  );
}
