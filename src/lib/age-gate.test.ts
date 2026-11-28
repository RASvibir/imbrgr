import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { userFindUnique } = vi.hoisted(() => ({ userFindUnique: vi.fn() }));
vi.mock("@/lib/db", () => ({ prisma: { user: { findUnique: userFindUnique } } }));

import {
  adultContentEnabled,
  getViewerAgeStatus,
  hasAdultVerification,
  isAtLeast18,
  parseBirthDate,
} from "./age-gate";

describe("age-gate", () => {
  it("parses valid YYYY-MM-DD dates and rejects invalid or future dates", () => {
    expect(parseBirthDate("1995-05-20")?.toISOString().slice(0, 10)).toBe("1995-05-20");
    expect(parseBirthDate("2000-02-30")).toBeNull();
    expect(parseBirthDate("1850-01-01")).toBeNull();
    expect(parseBirthDate("2999-01-01")).toBeNull();
    expect(parseBirthDate("not-a-date")).toBeNull();
  });

  it("checks exact 18th birthday boundary in UTC", () => {
    const now = new Date("2026-11-27T12:00:00Z");
    expect(isAtLeast18(new Date("2008-11-27T00:00:00Z"), now)).toBe(true);
    expect(isAtLeast18(new Date("2008-11-28T00:00:00Z"), now)).toBe(false);
    expect(isAtLeast18(new Date("2008-12-01T00:00:00Z"), now)).toBe(false);
    expect(isAtLeast18(new Date("2007-11-28T00:00:00Z"), now)).toBe(true);
  });

  describe("kill switch and verification status", () => {
    beforeEach(() => userFindUnique.mockReset());
    afterEach(() => vi.unstubAllEnvs());

    it("is on by default and off only for explicit false-like values", () => {
      expect(adultContentEnabled()).toBe(true);
      for (const off of ["false", "FALSE", "0", "off", "no", " false "]) {
        vi.stubEnv("ADULT_CONTENT_ENABLED", off);
        expect(adultContentEnabled()).toBe(false);
      }
      vi.stubEnv("ADULT_CONTENT_ENABLED", "true");
      expect(adultContentEnabled()).toBe(true);
    });

    it("requires both a stored adult birth date and an attestation timestamp", () => {
      const adult = new Date("1990-01-01T00:00:00Z");
      expect(hasAdultVerification({ birthDate: adult, adultVerifiedAt: new Date() })).toBe(true);
      expect(hasAdultVerification({ birthDate: adult, adultVerifiedAt: null })).toBe(false);
      expect(hasAdultVerification({ birthDate: null, adultVerifiedAt: new Date() })).toBe(false);
      expect(
        hasAdultVerification({ birthDate: new Date("2015-01-01T00:00:00Z"), adultVerifiedAt: new Date() }),
      ).toBe(false);
    });

    it("never exposes the birth date and fails closed without touching the DB when disabled", async () => {
      userFindUnique.mockResolvedValue({
        birthDate: new Date("1990-01-01T00:00:00Z"),
        adultVerifiedAt: new Date("2026-01-01T00:00:00Z"),
      });
      const on = await getViewerAgeStatus("u1");
      expect(on).toEqual({ signedIn: true, ageVerified: true });

      userFindUnique.mockClear();
      vi.stubEnv("ADULT_CONTENT_ENABLED", "false");
      expect(await getViewerAgeStatus("u1")).toEqual({ signedIn: true, ageVerified: false });
      expect(userFindUnique).not.toHaveBeenCalled();
      expect(await getViewerAgeStatus(null)).toEqual({ signedIn: false, ageVerified: false });
    });
  });
});
