import { NextResponse } from "next/server";
import { z } from "zod";
import { withSuperAdmin } from "@/lib/admin/api";
import { logAdminAction } from "@/lib/admin/audit";
import { prisma } from "@/lib/db";

const bodySchema = z.object({
  reason: z.string().trim().min(5).max(200),
});

/**
 * Super-admin recovery for the write-once birth date (e.g. a typo locked the user out).
 * Clears the stored birth date and adult verification so the user can verify once more, and resets
 * their attempt limiter. The birth date value itself is never logged or returned.
 */
export async function POST(
  req: Request,
  ctx: { params: Promise<{ userId: string }> },
) {
  const { userId } = await ctx.params;
  return withSuperAdmin(async (actor) => {
    const parsed = bodySchema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) {
      return NextResponse.json({ error: "A reason (5-200 characters) is required." }, { status: 400 });
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, birthDate: true, adultVerifiedAt: true },
    });
    if (!user) return NextResponse.json({ error: "Not found" }, { status: 404 });
    if (!user.birthDate && !user.adultVerifiedAt) {
      return NextResponse.json({ ok: true, changed: false });
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { birthDate: null, adultVerifiedAt: null },
    });
    await prisma.apiRateLimit.deleteMany({ where: { bucketKey: `age-verify:${user.id}` } });
    await logAdminAction({
      actorUserId: actor.id,
      action: "user.age-verification.reset",
      targetType: "user",
      targetId: user.id,
      metadata: {
        reason: parsed.data.reason,
        hadBirthDate: Boolean(user.birthDate),
        wasVerified: Boolean(user.adultVerifiedAt),
      },
    });
    return NextResponse.json({ ok: true, changed: true });
  });
}
