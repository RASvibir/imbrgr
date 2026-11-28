import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { authMock, userFindUnique, userUpdateMany, consumeRateLimitMock } = vi.hoisted(() => ({
  authMock: vi.fn(),
  userFindUnique: vi.fn(),
  userUpdateMany: vi.fn(),
  consumeRateLimitMock: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: authMock }));
vi.mock("@/lib/rate-limit", () => ({ consumeRateLimit: consumeRateLimitMock }));
vi.mock("@/lib/db", () => ({
  prisma: {
    user: { findUnique: userFindUnique, updateMany: userUpdateMany },
  },
}));

import { POST } from "./route";

function req(body: unknown) {
  return new Request("http://localhost:3000/api/me/age-verify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

const ADULT = { birthDate: "1995-05-20", confirmAdult: true };
const MINOR = { birthDate: "2015-05-01", confirmAdult: true };

describe("POST /api/me/age-verify", () => {
  beforeEach(() => {
    authMock.mockReset().mockResolvedValue({ user: { id: "u1" } });
    userFindUnique.mockReset().mockResolvedValue({ birthDate: null, adultVerifiedAt: null });
    userUpdateMany.mockReset().mockResolvedValue({ count: 1 });
    consumeRateLimitMock.mockReset().mockResolvedValue(1);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("fails closed with 404 when the kill switch is off", async () => {
    vi.stubEnv("ADULT_CONTENT_ENABLED", "false");
    const res = await POST(req(ADULT));
    expect(res.status).toBe(404);
    expect(userUpdateMany).not.toHaveBeenCalled();
  });

  it("rejects unauthenticated requests with 401", async () => {
    authMock.mockResolvedValueOnce(null);
    expect((await POST(req(ADULT))).status).toBe(401);
  });

  it("rejects invalid dates or missing attestation with 400 without spending an attempt", async () => {
    expect((await POST(req({ ...ADULT, confirmAdult: false }))).status).toBe(400);
    expect((await POST(req({ birthDate: "2000-02-30", confirmAdult: true }))).status).toBe(400);
    expect(consumeRateLimitMock).not.toHaveBeenCalled();
  });

  it("rate-limits attempts per user", async () => {
    consumeRateLimitMock.mockRejectedValueOnce(new Error("slow down"));
    const res = await POST(req(ADULT));
    expect(res.status).toBe(429);
    expect(consumeRateLimitMock).toHaveBeenCalledWith("age-verify:u1", 5, 24 * 60 * 60 * 1000);
    expect(userUpdateMany).not.toHaveBeenCalled();
  });

  it("stores an adult birth date once and never returns it", async () => {
    const res = await POST(req(ADULT));
    expect(res.status).toBe(200);
    const json = (await res.json()) as Record<string, unknown>;
    expect(json).toEqual({ ageVerified: true });
    expect(userUpdateMany).toHaveBeenCalledWith({
      where: { id: "u1", birthDate: null },
      data: { birthDate: new Date("1995-05-20T00:00:00.000Z"), adultVerifiedAt: expect.any(Date) },
    });
  });

  it("records an under-18 entry (so it cannot be retried) and returns 403", async () => {
    const res = await POST(req(MINOR));
    expect(res.status).toBe(403);
    expect(((await res.json()) as { code: string }).code).toBe("AGE_VERIFICATION_LOCKED");
    expect(userUpdateMany).toHaveBeenCalledWith({
      where: { id: "u1", birthDate: null },
      data: { birthDate: new Date("2015-05-01T00:00:00.000Z"), adultVerifiedAt: null },
    });
  });

  it("does not let a recorded minor retry with an adult birth date", async () => {
    userFindUnique.mockResolvedValueOnce({ birthDate: new Date("2015-05-01T00:00:00Z"), adultVerifiedAt: null });
    const res = await POST(req(ADULT));
    expect(res.status).toBe(403);
    expect(((await res.json()) as { code: string }).code).toBe("AGE_VERIFICATION_LOCKED");
    expect(userUpdateMany).not.toHaveBeenCalled();
  });

  it("does not overwrite an existing birth date, and is idempotent for verified adults", async () => {
    userFindUnique.mockResolvedValueOnce({
      birthDate: new Date("1990-01-01T00:00:00Z"),
      adultVerifiedAt: new Date("2026-01-01T00:00:00Z"),
    });
    const res = await POST(req({ birthDate: "1980-12-12", confirmAdult: true }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ageVerified: true });
    expect(userUpdateMany).not.toHaveBeenCalled();
  });

  it("verifies a previously recorded minor once their stored birth date reaches 18", async () => {
    userFindUnique.mockResolvedValueOnce({ birthDate: new Date("2000-01-01T00:00:00Z"), adultVerifiedAt: null });
    const res = await POST(req(ADULT));
    expect(res.status).toBe(200);
    expect(userUpdateMany).toHaveBeenCalledWith({
      where: { id: "u1", adultVerifiedAt: null },
      data: { adultVerifiedAt: expect.any(Date) },
    });
  });

  it("returns 409 when a concurrent request already recorded a birth date", async () => {
    userUpdateMany.mockResolvedValueOnce({ count: 0 });
    const res = await POST(req(ADULT));
    expect(res.status).toBe(409);
  });
});
