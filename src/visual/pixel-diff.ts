import { PNG } from "pngjs";
import pixelmatch from "pixelmatch";
import type { MaskRegion } from "../types.js";

export interface PixelDiffResult {
  width: number;
  height: number;
  diffPixels: number;
  totalPixels: number;
  maskedPixels: number;
  diffPercent: number;
  diffPngBuffer: Buffer;
}

function padPngToSize(src: PNG, width: number, height: number): PNG {
  if (src.width === width && src.height === height) {
    return src;
  }
  const out = new PNG({ width, height, fill: true });
  for (let i = 0; i < out.data.length; i += 4) {
    out.data[i] = 15;
    out.data[i + 1] = 23;
    out.data[i + 2] = 42;
    out.data[i + 3] = 255;
  }
  PNG.bitblt(src, out, 0, 0, src.width, src.height, 0, 0);
  return out;
}

function buildMaskedPixelSet(
  regions: MaskRegion[],
  width: number,
  height: number
): Uint8Array {
  const mask = new Uint8Array(width * height);
  for (const r of regions) {
    const x0 = Math.max(0, Math.floor(r.x));
    const y0 = Math.max(0, Math.floor(r.y));
    const x1 = Math.min(width, Math.ceil(r.x + r.width));
    const y1 = Math.min(height, Math.ceil(r.y + r.height));
    for (let y = y0; y < y1; y++) {
      const rowOff = y * width;
      for (let x = x0; x < x1; x++) {
        mask[rowOff + x] = 1;
      }
    }
  }
  return mask;
}

/**
 * Pure-JS pixel diff using pngjs + pixelmatch.
 * Handles mismatched dimensions gracefully and supports dynamic region masking
 * (`--mask "<css-selector>"`) so clocks, avatars, and counters never flake CI.
 */
export function comparePngBuffers(
  beforeBuf: Buffer,
  afterBuf: Buffer,
  threshold = 0.12,
  maskRegions: MaskRegion[] = []
): PixelDiffResult {
  const beforeRaw = PNG.sync.read(beforeBuf);
  const afterRaw = PNG.sync.read(afterBuf);

  const width = Math.max(beforeRaw.width, afterRaw.width);
  const height = Math.max(beforeRaw.height, afterRaw.height);

  const beforeImg = padPngToSize(beforeRaw, width, height);
  const afterImg = padPngToSize(afterRaw, width, height);
  const diffImg = new PNG({ width, height });

  let maskedPixels = 0;
  let maskBitmap: Uint8Array | null = null;

  if (maskRegions.length > 0) {
    maskBitmap = buildMaskedPixelSet(maskRegions, width, height);
    // Clone data buffers before neutralizing masked pixels so callers' buffers remain untouched
    const beforeCopy = Buffer.from(beforeImg.data);
    const afterCopy = Buffer.from(afterImg.data);

    for (let p = 0; p < maskBitmap.length; p++) {
      if (maskBitmap[p] === 1) {
        maskedPixels++;
        const idx = p << 2;
        beforeCopy[idx] = 128;
        beforeCopy[idx + 1] = 128;
        beforeCopy[idx + 2] = 128;
        beforeCopy[idx + 3] = 255;
        afterCopy[idx] = 128;
        afterCopy[idx + 1] = 128;
        afterCopy[idx + 2] = 128;
        afterCopy[idx + 3] = 255;
      }
    }

    const diffPixels = pixelmatch(
      beforeCopy,
      afterCopy,
      diffImg.data,
      width,
      height,
      {
        threshold,
        alpha: 0.25,
        diffColor: [220, 38, 38], // Architectural Vermilion diff highlight
        diffColorAlt: [21, 128, 61], // Verified Forest alt diff highlight
        aaColor: [217, 119, 6],
      }
    );

    // Render subtle diagonal neutral hatch on masked regions in diff PNG for reviewer clarity
    for (let y = 0; y < height; y++) {
      const rowOff = y * width;
      for (let x = 0; x < width; x++) {
        if (maskBitmap[rowOff + x] === 1) {
          const idx = (rowOff + x) << 2;
          const stripe = ((x + y) % 10) < 3;
          const shade = stripe ? 82 : 39;
          diffImg.data[idx] = shade;
          diffImg.data[idx + 1] = shade;
          diffImg.data[idx + 2] = shade + 4;
          diffImg.data[idx + 3] = 255;
        }
      }
    }

    const effectiveTotal = Math.max(1, width * height - maskedPixels);
    const diffPercent = Number(((diffPixels / effectiveTotal) * 100).toFixed(2));
    return {
      width,
      height,
      diffPixels,
      totalPixels: width * height,
      maskedPixels,
      diffPercent,
      diffPngBuffer: PNG.sync.write(diffImg),
    };
  }

  const diffPixels = pixelmatch(
    beforeImg.data,
    afterImg.data,
    diffImg.data,
    width,
    height,
    {
      threshold,
      alpha: 0.25,
      diffColor: [220, 38, 38],
      diffColorAlt: [21, 128, 61],
      aaColor: [217, 119, 6],
    }
  );

  const totalPixels = width * height;
  const diffPercent = totalPixels > 0 ? Number(((diffPixels / totalPixels) * 100).toFixed(2)) : 0;
  const diffPngBuffer = PNG.sync.write(diffImg);

  return {
    width,
    height,
    diffPixels,
    totalPixels,
    maskedPixels: 0,
    diffPercent,
    diffPngBuffer,
  };
}
