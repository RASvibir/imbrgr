import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  userFindUnique: vi.fn(),
  userUpdate: vi.fn(),
  rateLimitDeleteMany: vi.fn(),
  logAdminAction: vi.fn(),
}));

vi.mock("@/lib/admin/api", () => ({
  withSuperAdmin: (fn: (actor: { id: string }) => Promise<Response>) => fn({ id: "admin-1" }),
}));
vi.mock("@/lib/admin/audit", () => ({ logAdminAction: m.logAdminAction }));
vi.mock("@/lib/db", () => ({
  prisma: {
    user: { findUnique: m.userFindUnique, update: m.userUpdate },
    apiRateLimit: { deleteMany: m.rateLimitDeleteMany },
  },
}));

import { POST } from "./route";

const ctx = { params: Promise.resolve({ userId: "u1" }) };
const post = (body: unknown) =>
  POST(
    new Request("http://localhost/api/admin/users/u1/age-verification/reset", {
      method: "POST",
      body: JSON.stringify(body),
    }),
    ctx,
  );

describe("admin age-verification reset", () => {
  beforeEach(() => {
    Object.values(m).forEach((fn) => fn.mockReset());
    m.userUpdate.mockResolvedValue({});
    m.rateLimitDeleteMany.mockResolvedValue({ count: 1 });
  });

  it("requires a reason", async () => {
    expect((await post({})).status).toBe(400);
    expect((await post({ reason: "no" })).status).toBe(400);
    expect(m.userFindUnique).not.toHaveBeenCalled();
    expect(m.userUpdate).not.toHaveBeenCalled();
  });

  it("404s for an unknown user", async () => {
    m.userFindUnique.mockResolvedValue(null);
    expect((await post({ reason: "typo in birth date" })).status).toBe(404);
    expect(m.userUpdate).not.toHaveBeenCalled();
  });

  it("is a no-op when nothing is on file", async () => {
    m.userFindUnique.mockResolvedValue({ id: "u1", birthDate: null, adultVerifiedAt: null });
    const res = await post({ reason: "typo in birth date" });
    expect(await res.json()).toEqual({ ok: true, changed: false });
    expect(m.userUpdate).not.toHaveBeenCalled();
    expect(m.logAdminAction).not.toHaveBeenCalled();
  });

  it("clears birth date and verification, resets the limiter and audits without the date", async () => {
    m.userFindUnique.mockResolvedValue({
      id: "u1",
      birthDate: new Date("2012-03-04T00:00:00Z"),
      adultVerifiedAt: null,
    });
    const res = await post({ reason: "  typo in birth date  " });
    expect(await res.json()).toEqual({ ok: true, changed: true });
    expect(m.userUpdate).toHaveBeenCalledWith({
      where: { id: "u1" },
      data: { birthDate: null, adultVerifiedAt: null },
    });
    expect(m.rateLimitDeleteMany).toHaveBeenCalledWith({ where: { bucketKey: "age-verify:u1" } });
    expect(m.logAdminAction).toHaveBeenCalledWith({
      actorUserId: "admin-1",
      action: "user.age-verification.reset",
      targetType: "user",
      targetId: "u1",
      metadata: { reason: "typo in birth date", hadBirthDate: true, wasVerified: false },
    });
    expect(JSON.stringify(m.logAdminAction.mock.calls)).not.toContain("2012");
  });
});
