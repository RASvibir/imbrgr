import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getActor } from "@/lib/request-identity";
import { consumeRateLimit, RateLimitError } from "@/lib/rate-limit";
import { buildSupportEmail, makeSupportRef, supportSchema } from "@/lib/support/message";
import { sendSupportNotification } from "@/lib/support/mail";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const session = await auth();
  const actor = await getActor(req);

  try {
    await consumeRateLimit(`support:${actor.voterKey}`, 5, 60 * 60 * 1000);
    await consumeRateLimit(`support-ip:${actor.ipHash}`, 15, 24 * 60 * 60 * 1000);
  } catch (err) {
    if (err instanceof RateLimitError) {
      return NextResponse.json(
        { error: "You've sent a few messages already. Please try again later." },
        { status: 429 },
      );
    }
    throw err;
  }

  // Payloads are tiny (2 KB message + diagnostics); refuse anything oversized before parsing.
  if (Number(req.headers.get("content-length") ?? 0) > 16 * 1024) {
    return NextResponse.json({ error: "Message too large." }, { status: 413 });
  }
  const body = await req.json().catch(() => null);
  const parsed = supportSchema.safeParse(body);
  if (!parsed.success) {
    const msg = parsed.error.issues[0]?.message ?? "Invalid message";
    return NextResponse.json({ error: msg }, { status: 400 });
  }

  // Honeypot tripped: pretend success so bots learn nothing.
  if (parsed.data.website) {
    return NextResponse.json({ ok: true, ref: makeSupportRef() });
  }

  const userId = session?.user?.id ?? null;
  const user = userId
    ? await prisma.user.findUnique({ where: { id: userId }, select: { username: true } })
    : null;

  const ref = makeSupportRef();
  const row = await prisma.supportMessage.create({
    data: {
      ref,
      userId,
      category: parsed.data.category,
      message: parsed.data.message,
      replyEmail: parsed.data.replyEmail,
      diagnostics: parsed.data.diagnostics ?? undefined,
      ipHash: actor.ipHash,
    },
    select: { id: true },
  });

  const { subject, text } = buildSupportEmail({
    ref,
    category: parsed.data.category,
    message: parsed.data.message,
    replyEmail: parsed.data.replyEmail,
    username: user?.username,
    userId,
    diagnostics: parsed.data.diagnostics ?? null,
  });
  const sent = await sendSupportNotification({ subject, text, replyTo: parsed.data.replyEmail });
  if (sent) {
    await prisma.supportMessage.update({ where: { id: row.id }, data: { emailSentAt: new Date() } });
  }

  return NextResponse.json({ ok: true, ref });
}
