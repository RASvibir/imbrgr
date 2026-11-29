import { describe, expect, it } from "vitest";
import { activeStrengthId, STRENGTH_PRESETS } from "./strength-presets";

describe("activeStrengthId", () => {
  it("matches exact preset values", () => {
    for (const preset of STRENGTH_PRESETS) {
      expect(activeStrengthId(preset.value)).toBe(preset.id);
    }
  });

  it("matches values within 0.01 tolerance", () => {
    expect(activeStrengthId(0.34)).toBe("subtle");
    expect(activeStrengthId(0.355)).toBe("subtle");
    expect(activeStrengthId(0.36)).toBe("subtle");
    expect(activeStrengthId(0.645)).toBe("medium");
    expect(activeStrengthId(0.659)).toBe("medium");
    expect(activeStrengthId(0.99)).toBe("full");
  });

  it("returns null outside tolerance", () => {
    expect(activeStrengthId(0)).toBeNull();
    expect(activeStrengthId(0.33)).toBeNull();
    expect(activeStrengthId(0.5)).toBeNull();
    expect(activeStrengthId(0.67)).toBeNull();
    expect(activeStrengthId(0.98)).toBeNull();
  });
});
