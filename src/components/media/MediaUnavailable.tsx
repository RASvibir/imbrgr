"use client";

import type { ReactNode } from "react";

/** Shared "this file is gone" placeholder so a dead media key never leaves a blank or spinning tile. */
export function MediaUnavailable({
  label = "Media unavailable",
  className,
  children,
}: {
  label?: string;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div
      role="img"
      aria-label={label}
      data-testid="media-unavailable"
      className={`flex h-full w-full flex-col items-center justify-center gap-1 bg-[var(--surface-sunken)] p-3 text-center text-xs text-[var(--text-muted)] ${className ?? ""}`}
    >
      <span aria-hidden className="text-lg">🖼️</span>
      <span>{label}</span>
      {children}
    </div>
  );
}
