import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { canDeletePost } from "@/lib/post-cleanup";
import { getActor } from "@/lib/request-identity";

const schema = z.object({ ids: z.array(z.string().min(1).max(32)).min(1).max(100) });

/** Which of these posts the caller may delete. Kept apart from the feed so the feed stays public. */
export async function POST(req: Request) {
  const actor = await getActor(req);
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const posts = await prisma.post.findMany({
    where: { shortId: { in: parsed.data.ids } },
    include: { media: true },
  });
  return NextResponse.json({
    ids: posts.filter((p) => canDeletePost(p, p.media, actor)).map((p) => p.shortId),
  });
}
