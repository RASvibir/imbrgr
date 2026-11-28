import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  getActor: vi.fn(),
  isUserAgeVerified: vi.fn(),
  mediaFindUnique: vi.fn(),
  mediaCount: vi.fn(),
  mediaUpdate: vi.fn(),
  mediaUpdateMany: vi.fn(),
  postUpdate: vi.fn(),
  onPostRestrictedAccess: vi.fn(),
  onStandaloneMediaRestricted: vi.fn(),
}));

vi.mock("@/lib/request-identity", () => ({ getActor: m.getActor }));
vi.mock("@/lib/age-gate", () => ({ isUserAgeVerified: m.isUserAgeVerified }));
vi.mock("@/lib/db", () => ({
  prisma: {
    media: {
      findUnique: m.mediaFindUnique,
      count: m.mediaCount,
      update: m.mediaUpdate,
      updateMany: m.mediaUpdateMany,
    },
    post: { update: m.postUpdate },
  },
}));
vi.mock("@/lib/media-access-restrict", () => ({
  onPostRestrictedAccess: m.onPostRestrictedAccess,
  onStandaloneMediaRestricted: m.onStandaloneMediaRestricted,
}));
vi.mock("@/lib/anon-delete", () => ({ verifyDeleteToken: vi.fn() }));
vi.mock("@/lib/post-cleanup", () => ({ cleanupPostIfNoMedia: vi.fn() }));
vi.mock("@/lib/media-storage", () => ({ deleteMediaStorage: vi.fn() }));
vi.mock("@/lib/storage-quota", () => ({ removeAnonymousStorage: vi.fn(), removeUserStorage: vi.fn() }));

import { GET, PATCH } from "./route";

const actor = { userId: "u1", voterKey: "u:u1", ipHash: "ip-1" };
const ctx = { params: Promise.resolve({ shortId: "abc123" }) };

function patch(body: unknown) {
  return PATCH(
    new Request("http://localhost/api/media/abc123", { method: "PATCH", body: JSON.stringify(body) }),
    ctx,
  );
}

function ownedMedia(over: Record<string, unknown> = {}) {
  return {
    id: "m1",
    shortId: "abc123",
    userId: "u1",
    voterKey: null,
    postId: "p1",
    mature: false,
    visibility: "PUBLIC",
    post: { id: "p1", visibility: "PUBLIC", userId: "u1" },
    ...over,
  };
}

describe("PATCH /api/media/[shortId] mature clamp", () => {
  beforeEach(() => {
    Object.values(m).forEach((fn) => fn.mockReset());
    m.getActor.mockResolvedValue(actor);
    m.mediaCount.mockResolvedValue(0);
    m.mediaUpdate.mockResolvedValue({});
    m.mediaUpdateMany.mockResolvedValue({ count: 1 });
    m.postUpdate.mockResolvedValue({});
  });

  it("moves a PUBLIC post to UNLISTED when only mature is switched on", async () => {
    m.mediaFindUnique.mockResolvedValue(ownedMedia());
    const res = await patch({ mature: true });
    expect(res.status).toBe(200);
    expect(m.postUpdate).toHaveBeenCalledWith({ where: { id: "p1" }, data: { visibility: "UNLISTED" } });
    expect(m.mediaUpdateMany).toHaveBeenCalledWith({ where: { postId: "p1" }, data: { visibility: "UNLISTED" } });
    expect(m.mediaUpdate).toHaveBeenCalledWith({
      where: { id: "m1" },
      data: { altText: undefined, mature: true },
    });
  });

  it("moves standalone PUBLIC media to UNLISTED when only mature is switched on", async () => {
    m.mediaFindUnique.mockResolvedValue(ownedMedia({ postId: null, post: null }));
    await patch({ mature: true });
    expect(m.mediaUpdate).toHaveBeenCalledWith({ where: { id: "m1" }, data: { visibility: "UNLISTED" } });
    expect(m.postUpdate).not.toHaveBeenCalled();
  });

  it("clamps an explicit PUBLIC request when the media is mature", async () => {
    m.mediaFindUnique.mockResolvedValue(ownedMedia({ mature: true, post: { id: "p1", visibility: "UNLISTED", userId: "u1" } }));
    await patch({ visibility: "PUBLIC" });
    expect(m.postUpdate).toHaveBeenCalledWith({ where: { id: "p1" }, data: { visibility: "UNLISTED" } });
  });

  it("keeps the post clamped when un-marking one item while a sibling is still mature", async () => {
    m.mediaFindUnique.mockResolvedValue(ownedMedia({ mature: true }));
    m.mediaCount.mockResolvedValue(1);
    await patch({ mature: false, visibility: "PUBLIC" });
    expect(m.mediaCount).toHaveBeenCalledWith({
      where: { postId: "p1", mature: true, NOT: { id: "m1" } },
    });
    expect(m.postUpdate).toHaveBeenCalledWith({ where: { id: "p1" }, data: { visibility: "UNLISTED" } });
  });

  it("leaves PRIVATE alone and does not touch visibility for unrelated edits", async () => {
    m.mediaFindUnique.mockResolvedValue(ownedMedia());
    await patch({ mature: true, visibility: "PRIVATE" });
    expect(m.postUpdate).toHaveBeenCalledWith({ where: { id: "p1" }, data: { visibility: "PRIVATE" } });

    m.postUpdate.mockClear();
    await patch({ altText: "a cat" });
    expect(m.postUpdate).not.toHaveBeenCalled();
  });

  it("rejects non-owners", async () => {
    m.mediaFindUnique.mockResolvedValue(ownedMedia({ userId: "someone-else" }));
    expect((await patch({ mature: true })).status).toBe(403);
    expect(m.mediaUpdate).not.toHaveBeenCalled();
  });
});

describe("GET /api/media/[shortId] mature redaction", () => {
  const row = (mature: boolean) => ({
    shortId: "abc123",
    storageKey: "secret-key.jpg",
    mimeType: "image/jpeg",
    width: 10,
    height: 10,
    byteSize: 100,
    altText: null,
    mature,
    visibility: "UNLISTED",
    aiGenerated: false,
    aiEdited: false,
    userId: "owner-1",
    voterKey: null,
    post: { title: "t", userId: "owner-1", visibility: "UNLISTED", shortId: "post1" },
  });
  const get = () => GET(new Request("http://localhost/api/media/abc123"), ctx);

  beforeEach(() => {
    Object.values(m).forEach((fn) => fn.mockReset());
    m.getActor.mockResolvedValue({ userId: null, voterKey: "anon:1", ipHash: "ip-1" });
  });

  it("hides the storage key and share codes from unverified viewers of mature media", async () => {
    m.mediaFindUnique.mockResolvedValue(row(true));
    m.isUserAgeVerified.mockResolvedValue(false);
    const json = (await (await get()).json()) as { storageKey: unknown; share: unknown; mature: boolean };
    expect(json.mature).toBe(true);
    expect(json.storageKey).toBeNull();
    expect(json.share).toBeNull();
  });

  it("returns the storage key and share codes to verified viewers", async () => {
    m.mediaFindUnique.mockResolvedValue(row(true));
    m.isUserAgeVerified.mockResolvedValue(true);
    const json = (await (await get()).json()) as { storageKey: string; share: unknown };
    expect(json.storageKey).toBe("secret-key.jpg");
    expect(json.share).not.toBeNull();
  });

  it("does not redact non-mature media", async () => {
    m.mediaFindUnique.mockResolvedValue(row(false));
    const json = (await (await get()).json()) as { storageKey: string };
    expect(json.storageKey).toBe("secret-key.jpg");
    expect(m.isUserAgeVerified).not.toHaveBeenCalled();
  });
});
