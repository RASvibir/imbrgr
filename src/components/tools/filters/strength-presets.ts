export interface StrengthPreset {
  id: "subtle" | "medium" | "full";
  label: string;
  value: number;
}

export const STRENGTH_PRESETS: readonly StrengthPreset[] = [
  { id: "subtle", label: "Subtle", value: 0.35 },
  { id: "medium", label: "Medium", value: 0.65 },
  { id: "full", label: "Full", value: 1 },
] as const;

const STRENGTH_TOLERANCE = 0.01 + 1e-9;

export function activeStrengthId(intensity: number): StrengthPreset["id"] | null {
  const match = STRENGTH_PRESETS.find(
    (preset) => Math.abs(intensity - preset.value) <= STRENGTH_TOLERANCE,
  );
  return match ? match.id : null;
}
