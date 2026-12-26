import { PNG } from "pngjs";
import { describe, expect, it } from "vitest";
import { comparePngBuffers } from "../src/visual/pixel-diff.js";

function makeSolidPng(width: number, height: number, rgb: [number, number, number]): Buffer {
  const png = new PNG({ width, height });
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (width * y + x) << 2;
      png.data[idx] = rgb[0];
      png.data[idx + 1] = rgb[1];
      png.data[idx + 2] = rgb[2];
      png.data[idx + 3] = 255;
    }
  }
  return PNG.sync.write(png);
}

function paintRect(
  buf: Buffer,
  rect: { x: number; y: number; width: number; height: number },
  rgb: [number, number, number]
): Buffer {
  const png = PNG.sync.read(buf);
  for (let y = rect.y; y < rect.y + rect.height; y++) {
    for (let x = rect.x; x < rect.x + rect.width; x++) {
      const idx = (png.width * y + x) << 2;
      png.data[idx] = rgb[0];
      png.data[idx + 1] = rgb[1];
      png.data[idx + 2] = rgb[2];
      png.data[idx + 3] = 255;
    }
  }
  return PNG.sync.write(png);
}

describe("pure-JS pixel diff & dynamic region masking", () => {
  it("returns 0% diff for identical PNG buffers", () => {
    const a = makeSolidPng(40, 20, [30, 41, 59]);
    const b = makeSolidPng(40, 20, [30, 41, 59]);
    const res = comparePngBuffers(a, b);
    expect(res.diffPixels).toBe(0);
    expect(res.diffPercent).toBe(0);
    expect(res.maskedPixels).toBe(0);
    expect(res.width).toBe(40);
    expect(res.height).toBe(20);
  });

  it("computes exact changed pixel percentage when images differ", () => {
    const a = makeSolidPng(20, 20, [0, 0, 0]);
    const b = paintRect(a, { x: 0, y: 0, width: 10, height: 20 }, [255, 255, 255]);
    const res = comparePngBuffers(a, b);
    expect(res.diffPixels).toBe(200);
    expect(res.diffPercent).toBe(50);
    expect(res.diffPngBuffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))).toBe(
      true
    );
  });

  it("handles mismatched dimensions without throwing", () => {
    const small = makeSolidPng(20, 20, [255, 255, 255]);
    const big = makeSolidPng(30, 20, [255, 255, 255]);
    const res = comparePngBuffers(small, big);
    expect(res.width).toBe(30);
    expect(res.height).toBe(20);
    expect(res.diffPixels).toBeGreaterThan(0);
  });

  it("excludes changes inside dynamic maskRegions so clocks/avatars produce 0% diff", () => {
    const a = makeSolidPng(40, 40, [20, 20, 24]);
    const b = paintRect(a, { x: 10, y: 10, width: 12, height: 10 }, [240, 240, 240]);

    const unmasked = comparePngBuffers(a, b);
    expect(unmasked.diffPixels).toBe(120);

    const masked = comparePngBuffers(a, b, 0.12, [
      { selector: ".live-clock", x: 10, y: 10, width: 12, height: 10 },
    ]);
    expect(masked.diffPixels).toBe(0);
    expect(masked.diffPercent).toBe(0);
    expect(masked.maskedPixels).toBe(120);
  });

  it("still detects unmasked regressions outside maskRegions", () => {
    const a = makeSolidPng(40, 40, [20, 20, 24]);
    let b = paintRect(a, { x: 0, y: 0, width: 10, height: 10 }, [255, 255, 255]); // masked clock
    b = paintRect(b, { x: 25, y: 25, width: 10, height: 10 }, [220, 38, 38]); // real regression

    const res = comparePngBuffers(a, b, 0.12, [
      { selector: ".live-clock", x: 0, y: 0, width: 10, height: 10 },
    ]);
    expect(res.maskedPixels).toBe(100);
    expect(res.diffPixels).toBe(100);
    expect(res.diffPercent).toBeGreaterThan(5);
  });

  it("clamps overlapping and out-of-bounds maskRegions safely", () => {
    const a = makeSolidPng(30, 30, [255, 255, 255]);
    const b = makeSolidPng(30, 30, [255, 255, 255]);
    const res = comparePngBuffers(a, b, 0.12, [
      { selector: ".a", x: -10, y: -5, width: 20, height: 20 },
      { selector: ".b", x: 5, y: 5, width: 50, height: 50 },
    ]);
    expect(res.diffPixels).toBe(0);
    expect(res.maskedPixels).toBeGreaterThan(0);
    expect(res.maskedPixels).toBeLessThanOrEqual(900);
  });
});
