import { afterEach, describe, expect, it, vi } from "vitest";
import robots from "./robots";

describe("robots", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("blocks everything outside production", () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    expect(robots().rules).toEqual({ userAgent: "*", disallow: "/" });
  });

  it("allows the public site in production but not private areas", () => {
    vi.stubEnv("VERCEL_ENV", "production");
    expect(robots().rules).toMatchObject({
      allow: ["/", "/api/og/"],
      disallow: expect.arrayContaining(["/api/", "/admin", "/library"]),
    });
  });
});
