import { prisma } from "@/lib/db";

/** Thrown when a bucket is exhausted (as opposed to an infrastructure failure). */
export class RateLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RateLimitError";
  }
}

/**
 * Takes one unit from a bucket and returns the new count.
 * Every write is conditional, so simultaneous requests cannot go past the limit.
 */
export async function consumeRateLimit(bucketKey: string, limit: number, windowMs: number): Promise<number> {
  // The second pass covers a request that lost the race to open or reset the window.
  for (let attempt = 0; attempt < 2; attempt++) {
    const now = new Date();
    const resetAt = new Date(now.getTime() + windowMs);

    const taken = await prisma.apiRateLimit.updateManyAndReturn({
      where: { bucketKey, resetAt: { gt: now }, count: { lt: limit } },
      data: { count: { increment: 1 } },
    });
    if (taken[0]) return taken[0].count;

    const reset = await prisma.apiRateLimit.updateMany({
      where: { bucketKey, resetAt: { lte: now } },
      data: { count: 1, resetAt },
    });
    if (reset.count) return 1;

    const created = await prisma.apiRateLimit.createMany({
      data: [{ bucketKey, count: 1, resetAt }],
      skipDuplicates: true,
    });
    if (created.count) return 1;
  }
  throw new RateLimitError("We're plating as fast as we can — pause a moment and try again.");
}
