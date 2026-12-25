import sharp from "sharp";

/** Lightweight local tweak when cloud image-edit is unavailable. */
const REFRAME: Record<string, number> = { vertical: 9 / 16, square: 1, wide: 16 / 9 };

export function reframeRatio(instruction: string): number | null {
  const m = /^fit to (vertical|square|wide)$/i.exec(instruction.trim());
  return m ? REFRAME[m[1].toLowerCase()] : null;
}

/** Expands the canvas to a new shape over a blurred copy, so nothing is cropped. */
async function reframe(buffer: Buffer, ratio: number): Promise<Buffer> {
  const upright = await sharp(buffer).rotate().png().toBuffer();
  const { width = 1, height = 1 } = await sharp(upright).metadata();
  let w = Math.max(width, Math.round(height * ratio));
  let h = Math.round(w / ratio);
  const scale = Math.min(1, 2048 / Math.max(w, h));
  w = Math.round(w * scale);
  h = Math.round(h * scale);
  const foreground = await sharp(upright).resize(w, h, { fit: "inside" }).toBuffer();
  return sharp(upright)
    .resize(w, h, { fit: "cover" })
    .blur(24)
    .composite([{ input: foreground, gravity: "center" }])
    .png()
    .toBuffer();
}

export async function simpleImageEdit(buffer: Buffer, instruction: string, strength = 1): Promise<Buffer> {
  const ratio = reframeRatio(instruction);
  if (ratio) return reframe(buffer, ratio);

  const scaled = (factor: number) => 1 + (factor - 1) * strength;
  const tone = (brightness: number, saturation = 1, hue = 0) => ({
    brightness: scaled(brightness),
    saturation: scaled(saturation),
    hue: Math.round(hue * strength),
  });
  const lower = instruction.toLowerCase();
  let pipeline = sharp(buffer).rotate();

  if (lower.includes("warm") || lower.includes("sunset") || lower.includes("golden")) {
    pipeline = pipeline.modulate(tone(1.05, 1.15, 8));
  }
  if (lower.includes("cool") || lower.includes("blue")) {
    pipeline = pipeline.modulate(tone(1.02, 0.95, -10));
  }
  if (lower.includes("bright")) {
    pipeline = pipeline.modulate(tone(1.12));
  }
  if (lower.includes("dark") || lower.includes("dim")) {
    pipeline = pipeline.modulate(tone(0.88));
  }
  if (lower.includes("pop") || lower.includes("vivid")) {
    pipeline = pipeline.modulate(tone(1.06, 1.25));
  }
  if (lower.includes("color") || lower.includes("balance")) {
    pipeline = pipeline.modulate(tone(1.03, 1.08));
  }
  if (lower.includes("sharp")) {
    pipeline = pipeline.sharpen({ sigma: strength });
  }
  if (lower.includes("blur") || lower.includes("soft")) {
    pipeline = pipeline.blur(0.6 * strength);
  }

  return pipeline.png().toBuffer();
}
