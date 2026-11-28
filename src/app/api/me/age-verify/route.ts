import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { adultContentEnabled, isAtLeast18, parseBirthDate } from "@/lib/age-gate";
import { prisma } from "@/lib/db";
import { consumeRateLimit } from "@/lib/rate-limit";

const verifySchema = z.object({
  birthDate: z.string().min(8).max(20),
  confirmAdult: z.literal(true),
});

const ATTEMPTS_PER_DAY = 5;
const DAY_MS = 24 * 60 * 60 * 1000;

const LOCKED = {
  error: "Age verification is locked for this account.",
  code: "AGE_VERIFICATION_LOCKED",
} as const;

/**
 * Records a signed-in user's birth date once and derives 18+ status from it.
 * The birth date is write-once (a rejected under-18 entry is stored too), so it cannot be retried
 * with a different date, and it is never returned to the client.
 */
export async function POST(req: Request) {
  if (!adultContentEnabled()) {
    return NextResponse.json({ error: "Adult content is currently unavailable." }, { status: 404 });
  }

  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }
  const userId = session.user.id;

  const body = await req.json().catch(() => ({}));
  const parsed = verifySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Enter a valid birth date and confirm you are 18 or older." },
      { status: 400 },
    );
  }

  const birthDate = parseBirthDate(parsed.data.birthDate);
  if (!birthDate) {
    return NextResponse.json({ error: "Invalid birth date format (YYYY-MM-DD)." }, { status: 400 });
  }

  try {
    await consumeRateLimit(`age-verify:${userId}`, ATTEMPTS_PER_DAY, DAY_MS);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Too many attempts";
    return NextResponse.json({ error: msg }, { status: 429 });
  }

  const now = new Date();
  const existing = await prisma.user.findUnique({
    where: { id: userId },
    select: { birthDate: true, adultVerifiedAt: true },
  });

  // A birth date is already on file: it cannot be replaced.
  if (existing?.birthDate) {
    if (!isAtLeast18(existing.birthDate)) return NextResponse.json(LOCKED, { status: 403 });
    if (!existing.adultVerifiedAt) {
      // Recorded earlier as under 18; the stored date has since reached 18.
      await prisma.user.updateMany({
        where: { id: userId, adultVerifiedAt: null },
        data: { adultVerifiedAt: now },
      });
    }
    return NextResponse.json({ ageVerified: true });
  }

  const adult = isAtLeast18(birthDate);
  const claimed = await prisma.user.updateMany({
    where: { id: userId, birthDate: null },
    data: { birthDate, adultVerifiedAt: adult ? now : null },
  });
  if (claimed.count !== 1) {
    return NextResponse.json(LOCKED, { status: 409 });
  }
  if (!adult) {
    return NextResponse.json(
      { ...LOCKED, error: "You must be at least 18 years old to unlock uncensored content." },
      { status: 403 },
    );
  }

  return NextResponse.json({ ageVerified: true });
}
