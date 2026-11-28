import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  mediaFindUnique: vi.fn(),
  mediaUpdate: vi.fn(),
  mediaUpdateMany: vi.fn(),
  postFindUnique: vi.fn(),
  postUpdate: vi.fn(),
  postCreate: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  prisma: {
    media: { findUnique: m.mediaFindUnique, update: m.mediaUpdate, updateMany: m.mediaUpdateMany },
    post: { findUnique: m.postFindUnique, update: m.postUpdate, create: m.postCreate },
  },
}));

import { createGalleryPostForAiMedia, ensureGalleryPostForMedia } from "./gallery-post";

describe("gallery post helpers enforce the mature clamp themselves", () => {
  beforeEach(() => {
    Object.values(m).forEach((fn) => fn.mockReset());
    m.mediaUpdate.mockResolvedValue({});
    m.mediaUpdateMany.mockResolvedValue({ count: 1 });
    m.postUpdate.mockResolvedValue({});
    m.postCreate.mockResolvedValue({ id: "p-new" });
    m.postFindUnique.mockResolvedValue({ id: "p1" });
  });

  it("ensureGalleryPostForMedia clamps an existing post when the caller says mature", async () => {
    m.mediaFindUnique.mockResolvedValue({ id: "m1", postId: "p1", mature: false });
    await ensureGalleryPostForMedia({ mediaId: "m1", userId: "u1", visibility: "PUBLIC", mature: true });
    expect(m.postUpdate).toHaveBeenCalledWith({ where: { id: "p1" }, data: { visibility: "UNLISTED" } });
    expect(m.mediaUpdate).toHaveBeenCalledWith({
      where: { id: "m1" },
      data: { visibility: "UNLISTED", mature: true },
    });
  });

  it("ensureGalleryPostForMedia falls back to the media's own mature flag", async () => {
    m.mediaFindUnique.mockResolvedValue({ id: "m1", postId: null, mature: true });
    await ensureGalleryPostForMedia({ mediaId: "m1", userId: "u1", visibility: "PUBLIC" });
    expect(m.postCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({ visibility: "UNLISTED" }),
    });
    expect(m.mediaUpdate).toHaveBeenCalledWith({
      where: { id: "m1" },
      data: { postId: "p-new", visibility: "UNLISTED" },
    });
  });

  it("ensureGalleryPostForMedia leaves non-mature media public", async () => {
    m.mediaFindUnique.mockResolvedValue({ id: "m1", postId: null, mature: false });
    await ensureGalleryPostForMedia({ mediaId: "m1", userId: "u1", visibility: "PUBLIC" });
    expect(m.postCreate).toHaveBeenCalledWith({ data: expect.objectContaining({ visibility: "PUBLIC" }) });
  });

  it("createGalleryPostForAiMedia clamps mature AI output and keeps PRIVATE", async () => {
    await createGalleryPostForAiMedia({
      mediaIds: ["m1"],
      userId: "u1",
      visibility: "PUBLIC",
      title: "t",
      aiPrompt: "p",
      mature: true,
    });
    expect(m.postCreate).toHaveBeenCalledWith({ data: expect.objectContaining({ visibility: "UNLISTED" }) });
    expect(m.mediaUpdateMany).toHaveBeenCalledWith({
      where: { id: { in: ["m1"] } },
      data: { postId: "p-new", visibility: "UNLISTED", mature: true },
    });

    m.postCreate.mockClear();
    await createGalleryPostForAiMedia({
      mediaIds: ["m1"],
      userId: "u1",
      visibility: "PRIVATE",
      title: "t",
      aiPrompt: "p",
      mature: true,
    });
    expect(m.postCreate).toHaveBeenCalledWith({ data: expect.objectContaining({ visibility: "PRIVATE" }) });
  });

  it("createGalleryPostForAiMedia keeps non-mature output public", async () => {
    await createGalleryPostForAiMedia({ mediaIds: ["m1"], userId: "u1", visibility: "PUBLIC", title: "t", aiPrompt: "p" });
    expect(m.postCreate).toHaveBeenCalledWith({ data: expect.objectContaining({ visibility: "PUBLIC" }) });
  });
});
