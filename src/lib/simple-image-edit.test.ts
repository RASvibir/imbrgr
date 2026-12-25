import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { simpleImageEdit } from "@/lib/simple-image-edit";

const source = () =>
  sharp({ create: { width: 160, height: 90, channels: 3, background: "#804020" } }).png().toBuffer();
const red = async (b: Buffer) => (await sharp(b).stats()).channels[0].mean;

describe("simpleImageEdit", () => {
  it("returns a png buffer", async () => {
    const src = await sharp({
      create: { width: 32, height: 32, channels: 3, background: "#888888" },
    })
      .png()
      .toBuffer();
    const out = await simpleImageEdit(src, "warmer light");
    expect(out.length).toBeGreaterThan(100);
  });

  it.each([
    ["fit to vertical", 9 / 16],
    ["fit to square", 1],
    ["fit to wide", 16 / 9],
  ])("%s changes the shape", async (instruction, ratio) => {
    const { width, height } = await sharp(await simpleImageEdit(await source(), instruction)).metadata();
    expect(width! / height!).toBeCloseTo(ratio, 1);
  });

  it("scales a tweak by strength", async () => {
    const src = await source();
    const subtle = await red(await simpleImageEdit(src, "make it brighter", 0.5));
    const strong = await red(await simpleImageEdit(src, "make it brighter", 1.6));
    expect(strong).toBeGreaterThan(subtle);
  });
});
