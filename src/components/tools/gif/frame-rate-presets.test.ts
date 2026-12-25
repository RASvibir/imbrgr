import { describe, it, expect } from "vitest";
import { FRAME_RATE_PRESETS, activePresetId } from "./frame-rate-presets";

describe("FRAME_RATE_PRESETS", () => {
  it("defines Small file (8), Balanced (12), and Smooth (20)", () => {
    expect(FRAME_RATE_PRESETS).toEqual([
      { id: "small", label: "Small file", fps: 8 },
      { id: "balanced", label: "Balanced", fps: 12 },
      { id: "smooth", label: "Smooth", fps: 20 },
    ]);
  });
});

describe("activePresetId", () => {
  it("returns the matching preset id on exact fps match", () => {
    expect(activePresetId(8)).toBe("small");
    expect(activePresetId(12)).toBe("balanced");
    expect(activePresetId(20)).toBe("smooth");
  });

  it("returns null when fps does not match any preset", () => {
    expect(activePresetId(5)).toBeNull();
    expect(activePresetId(10)).toBeNull();
    expect(activePresetId(15)).toBeNull();
    expect(activePresetId(30)).toBeNull();
  });
});
