import { NextResponse } from "next/server";
import sharp from "sharp";
import { z } from "zod";
import { describeImage, suggestAltText, suggestCaption, suggestTags } from "@/lib/ai/quick-suggest";
import { aiRateLimitPerHour } from "@/lib/config";
import { prisma } from "@/lib/db";
import { isMediaOwner } from "@/lib/media-access";
import { consumeRateLimit } from "@/lib/rate-limit";
import { getActor } from "@/lib/request-identity";
import { readLocalObject, readObject } from "@/lib/storage";

const schema = z.object({
  context: z.string().min(1).max(500),
  type: z.enum(["caption", "alt", "tags"]),
  mediaShortId: z.string().min(4).optional(),
});

export async function POST(req: Request) {
  const actor = await getActor(req);
  const body = await req.json().catch(() => ({}));
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });

  const { context, type, mediaShortId } = parsed.data;
  if (mediaShortId && type !== "caption") {
    try {
      await consumeRateLimit(`ai:${actor.userId ?? actor.ipHash}`, aiRateLimitPerHour(), 60 * 60 * 1000);
      const media = await prisma.media.findUnique({ where: { shortId: mediaShortId } });
      if (!media || !isMediaOwner(media, actor) || !media.mimeType.startsWith("image/")) {
        return NextResponse.json({ error: "Not found" }, { status: 404 });
      }
      const source = (await readObject(media.storageKey)) ?? (await readLocalObject(media.storageKey));
      if (!source) return NextResponse.json({ error: "Could not load the image." }, { status: 404 });
      const small = await sharp(source).rotate().resize(768, 768, { fit: "inside", withoutEnlargement: true }).jpeg().toBuffer();
      const text = await describeImage(small, type);
      if (type === "alt") return NextResponse.json({ text: text.slice(0, 200) });
      const tags = text.split(/[,#\n]+/).map((t) => t.trim().toLowerCase()).filter(Boolean).slice(0, 5);
      return NextResponse.json({ tags });
    } catch (e) {
      console.error("[suggest] vision failed:", e instanceof Error ? e.message : e);
      return NextResponse.json({ error: "Suggestions are unavailable right now." }, { status: 503 });
    }
  }
  if (type === "caption") return NextResponse.json({ text: await suggestCaption(context) });
  if (type === "alt") return NextResponse.json({ text: await suggestAltText(context) });
  const tags = await suggestTags(context);
  return NextResponse.json({ tags });
}
