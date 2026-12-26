import { describe, it, expect } from "vitest";
import { SPACING_PRESETS, activeSpacingId } from "./spacing-presets";

describe("SPACING_PRESETS", () => {
  it("defines Tight, Classic, Airy, and Rounded presets", () => {
    expect(SPACING_PRESETS).toEqual([
      { id: "tight", label: "Tight", padding: 4, gap: 2, cornerRadius: 0 },
      { id: "classic", label: "Classic", padding: 12, gap: 8, cornerRadius: 8 },
      { id: "airy", label: "Airy", padding: 28, gap: 20, cornerRadius: 16 },
      { id: "rounded", label: "Rounded", padding: 16, gap: 12, cornerRadius: 32 },
    ]);
  });
});

describe("activeSpacingId", () => {
  it("returns the matching preset id when all three values match", () => {
    expect(activeSpacingId({ padding: 4, gap: 2, cornerRadius: 0 })).toBe("tight");
    expect(activeSpacingId({ padding: 12, gap: 8, cornerRadius: 8 })).toBe("classic");
    expect(activeSpacingId({ padding: 28, gap: 20, cornerRadius: 16 })).toBe("airy");
    expect(activeSpacingId({ padding: 16, gap: 12, cornerRadius: 32 })).toBe("rounded");
  });

  it("returns null when any value differs from a preset", () => {
    expect(activeSpacingId({ padding: 6, gap: 2, cornerRadius: 0 })).toBeNull();
    expect(activeSpacingId({ padding: 12, gap: 10, cornerRadius: 8 })).toBeNull();
    expect(activeSpacingId({ padding: 28, gap: 20, cornerRadius: 12 })).toBeNull();
    expect(activeSpacingId({ padding: 0, gap: 0, cornerRadius: 0 })).toBeNull();
  });
});
