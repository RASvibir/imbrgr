"use client";

import { useEffect, useState } from "react";

type Listener = (allowed: boolean) => void;
let queue = new Map<string, Listener[]>();

/** Batches the cards rendered in one tick into as few requests as possible. */
async function flush() {
  const batch = queue;
  queue = new Map();
  const ids = [...batch.keys()];
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    let allowed = new Set<string>();
    try {
      const res = await fetch("/api/posts/manageable", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: chunk }),
      });
      if (res.ok) allowed = new Set(((await res.json()) as { ids: string[] }).ids);
    } catch {
      /* no delete button if the check fails */
    }
    for (const id of chunk) batch.get(id)?.forEach((notify) => notify(allowed.has(id)));
  }
}

export function useCanDelete(shortId: string): boolean {
  const [allowed, setAllowed] = useState(false);
  useEffect(() => {
    if (queue.size === 0) setTimeout(() => void flush(), 0);
    queue.set(shortId, [...(queue.get(shortId) ?? []), setAllowed]);
  }, [shortId]);
  return allowed;
}
