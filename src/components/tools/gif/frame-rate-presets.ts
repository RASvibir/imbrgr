export type FrameRatePresetId = "small" | "balanced" | "smooth";

export interface FrameRatePreset {
  id: FrameRatePresetId;
  label: string;
  fps: number;
}

export const FRAME_RATE_PRESETS: readonly FrameRatePreset[] = [
  { id: "small", label: "Small file", fps: 8 },
  { id: "balanced", label: "Balanced", fps: 12 },
  { id: "smooth", label: "Smooth", fps: 20 },
];

/** Returns the matching preset id for an exact FPS value, or null if custom. */
export function activePresetId(fps: number): FrameRatePresetId | null {
  const match = FRAME_RATE_PRESETS.find((preset) => preset.fps === fps);
  return match ? match.id : null;
}
