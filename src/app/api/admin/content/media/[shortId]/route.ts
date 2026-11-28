import { NextResponse } from "next/server";
import { z } from "zod";
import { withSuperAdmin } from "@/lib/admin/api";
import { logAdminAction } from "@/lib/admin/audit";
import { prisma } from "@/lib/db";
import { onStandaloneMediaRestricted } from "@/lib/media-access-restrict";
import { cleanupPostIfNoMedia } from "@/lib/post-cleanup";
import { deleteMediaStorage } from "@/lib/media-storage";
import { removeAnonymousStorage, removeUserStorage } from "@/lib/storage-quota";

const patchSchema = z.object({
  mature: z.boolean().optional(),
  visibility: z.enum(["PUBLIC", "UNLISTED", "PRIVATE"]).optional(),
  delete: z.boolean().optional(),
});

export async function PATCH(
  req: Request,
  ctx: { params: Promise<{ shortId: string }> },
) {
  const { shortId } = await ctx.params;
  return withSuperAdmin(async (actor) => {
    const media = await prisma.media.findUnique({ where: { shortId } });
    if (!media) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const body = await req.json().catch(() => ({}));
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "Invalid" }, { status: 400 });

    if (parsed.data.delete) {
      await deleteMediaStorage(media);
      if (media.userId) await removeUserStorage(media.userId, media.byteSize);
      else if (media.voterKey) await removeAnonymousStorage(media.voterKey, media.byteSize);
      const postId = media.postId;
      await prisma.media.delete({ where: { id: media.id } });
      await cleanupPostIfNoMedia(postId);
      await logAdminAction({
        actorUserId: actor.id,
        action: "media.delete",
        targetType: "media",
        targetId: shortId,
      });
      return NextResponse.json({ ok: true, deleted: true });
    }

    // Mature media must never be PUBLIC: clamp the media and its whole post, like every other writer.
    const nextMature = parsed.data.mature ?? media.mature;
    let nextVisibility = parsed.data.visibility;
    if (nextMature && (nextVisibility ?? media.visibility) === "PUBLIC") nextVisibility = "UNLISTED";
    await prisma.media.update({
      where: { id: media.id },
      data: { mature: parsed.data.mature, visibility: nextVisibility },
    });
    if (nextMature && media.postId) {
      await prisma.post.updateMany({
        where: { id: media.postId, visibility: "PUBLIC" },
        data: { visibility: "UNLISTED" },
      });
      await prisma.media.updateMany({
        where: { postId: media.postId, visibility: "PUBLIC" },
        data: { visibility: "UNLISTED" },
      });
    }
    if (parsed.data.visibility === "PRIVATE") {
      await onStandaloneMediaRestricted(media.id);
    }
    await logAdminAction({
      actorUserId: actor.id,
      action: "media.moderate",
      targetType: "media",
      targetId: shortId,
      metadata: { ...parsed.data, effectiveVisibility: nextVisibility } as Record<string, unknown>,
    });
    return NextResponse.json({ ok: true });
  });
}
