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

describe("pure-JS pixel diff", () => {
  it("returns 0% diff for identical PNG buffers", () => {
    const a = makeSolidPng(40, 20, [30, 41, 59]);
    const b = makeSolidPng(40, 20, [30, 41, 59]);
    const res = comparePngBuffers(a, b);
    expect(res.diffPixels).toBe(0);
    expect(res.diffPercent).toBe(0);
    expect(res.width).toBe(40);
    expect(res.height).toBe(20);
  });

  it("computes exact changed pixel percentage when images differ", () => {
    const a = makeSolidPng(20, 20, [0, 0, 0]);
    const bPng = PNG.sync.read(a);
    // Change left half (10 x 20 = 200 pixels out of 400 = 50%)
    for (let y = 0; y < 20; y++) {
      for (let x = 0; x < 10; x++) {
        const idx = (20 * y + x) << 2;
        bPng.data[idx] = 255;
        bPng.data[idx + 1] = 255;
        bPng.data[idx + 2] = 255;
      }
    }
    const res = comparePngBuffers(a, PNG.sync.write(bPng));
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
});
