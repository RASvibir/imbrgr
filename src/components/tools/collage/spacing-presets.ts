export type SpacingPresetId = "tight" | "classic" | "airy" | "rounded";

export interface SpacingPreset {
  id: SpacingPresetId;
  label: string;
  padding: number;
  gap: number;
  cornerRadius: number;
}

export interface SpacingValues {
  padding: number;
  gap: number;
  cornerRadius: number;
}

export const SPACING_PRESETS: readonly SpacingPreset[] = [
  { id: "tight", label: "Tight", padding: 4, gap: 2, cornerRadius: 0 },
  { id: "classic", label: "Classic", padding: 12, gap: 8, cornerRadius: 8 },
  { id: "airy", label: "Airy", padding: 28, gap: 20, cornerRadius: 16 },
  { id: "rounded", label: "Rounded", padding: 16, gap: 12, cornerRadius: 32 },
];

/** Returns the matching preset id when padding, gap, and cornerRadius all match, or null if custom. */
export function activeSpacingId(state: SpacingValues): SpacingPresetId | null {
  const match = SPACING_PRESETS.find(
    (preset) =>
      preset.padding === state.padding &&
      preset.gap === state.gap &&
      preset.cornerRadius === state.cornerRadius,
  );
  return match ? match.id : null;
}
