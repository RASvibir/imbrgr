import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  mediaFindUnique: vi.fn(),
  mediaUpdate: vi.fn(),
  mediaUpdateMany: vi.fn(),
  postUpdateMany: vi.fn(),
  logAdminAction: vi.fn(),
}));

vi.mock("@/lib/admin/api", () => ({
  withSuperAdmin: (fn: (actor: { id: string }) => Promise<Response>) => fn({ id: "admin-1" }),
}));
vi.mock("@/lib/admin/audit", () => ({ logAdminAction: m.logAdminAction }));
vi.mock("@/lib/db", () => ({
  prisma: {
    media: { findUnique: m.mediaFindUnique, update: m.mediaUpdate, updateMany: m.mediaUpdateMany },
    post: { updateMany: m.postUpdateMany },
  },
}));
vi.mock("@/lib/media-access-restrict", () => ({ onStandaloneMediaRestricted: vi.fn() }));
vi.mock("@/lib/post-cleanup", () => ({ cleanupPostIfNoMedia: vi.fn() }));
vi.mock("@/lib/media-storage", () => ({ deleteMediaStorage: vi.fn() }));
vi.mock("@/lib/storage-quota", () => ({ removeAnonymousStorage: vi.fn(), removeUserStorage: vi.fn() }));

import { PATCH } from "./route";

const ctx = { params: Promise.resolve({ shortId: "abc123" }) };
const patch = (body: unknown) =>
  PATCH(new Request("http://localhost/api/admin/content/media/abc123", { method: "PATCH", body: JSON.stringify(body) }), ctx);
const media = (over: Record<string, unknown> = {}) => ({
  id: "m1",
  postId: "p1",
  mature: false,
  visibility: "PUBLIC",
  ...over,
});

describe("admin PATCH media mature clamp", () => {
  beforeEach(() => {
    Object.values(m).forEach((fn) => fn.mockReset());
    m.mediaUpdate.mockResolvedValue({});
    m.mediaUpdateMany.mockResolvedValue({ count: 1 });
    m.postUpdateMany.mockResolvedValue({ count: 1 });
  });

  it("marking public media mature clamps the media and its whole post to UNLISTED", async () => {
    m.mediaFindUnique.mockResolvedValue(media());
    expect((await patch({ mature: true })).status).toBe(200);
    expect(m.mediaUpdate).toHaveBeenCalledWith({
      where: { id: "m1" },
      data: { mature: true, visibility: "UNLISTED" },
    });
    expect(m.postUpdateMany).toHaveBeenCalledWith({
      where: { id: "p1", visibility: "PUBLIC" },
      data: { visibility: "UNLISTED" },
    });
    expect(m.mediaUpdateMany).toHaveBeenCalledWith({
      where: { postId: "p1", visibility: "PUBLIC" },
      data: { visibility: "UNLISTED" },
    });
    expect(m.logAdminAction).toHaveBeenCalledWith(
      expect.objectContaining({ metadata: expect.objectContaining({ effectiveVisibility: "UNLISTED" }) }),
    );
  });

  it("clamps an explicit PUBLIC visibility on already-mature media", async () => {
    m.mediaFindUnique.mockResolvedValue(media({ mature: true, visibility: "UNLISTED" }));
    await patch({ visibility: "PUBLIC" });
    expect(m.mediaUpdate).toHaveBeenCalledWith({
      where: { id: "m1" },
      data: { mature: undefined, visibility: "UNLISTED" },
    });
  });

  it("does not clamp when the media is not mature", async () => {
    m.mediaFindUnique.mockResolvedValue(media());
    await patch({ visibility: "PUBLIC" });
    expect(m.mediaUpdate).toHaveBeenCalledWith({
      where: { id: "m1" },
      data: { mature: undefined, visibility: "PUBLIC" },
    });
    expect(m.postUpdateMany).not.toHaveBeenCalled();
  });

  it("handles standalone mature media without a post", async () => {
    m.mediaFindUnique.mockResolvedValue(media({ postId: null }));
    await patch({ mature: true });
    expect(m.postUpdateMany).not.toHaveBeenCalled();
    expect(m.mediaUpdate).toHaveBeenCalledWith({
      where: { id: "m1" },
      data: { mature: true, visibility: "UNLISTED" },
    });
  });
});
