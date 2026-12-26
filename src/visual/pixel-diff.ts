import { PNG } from "pngjs";
import pixelmatch from "pixelmatch";

export interface PixelDiffResult {
  width: number;
  height: number;
  diffPixels: number;
  totalPixels: number;
  diffPercent: number;
  diffPngBuffer: Buffer;
}

function padPngToSize(src: PNG, width: number, height: number): PNG {
  if (src.width === width && src.height === height) {
    return src;
  }
  const out = new PNG({ width, height, fill: true });
  // Fill with subtle neutral dark slate background for padded area
  for (let i = 0; i < out.data.length; i += 4) {
    out.data[i] = 15;
    out.data[i + 1] = 23;
    out.data[i + 2] = 42;
    out.data[i + 3] = 255;
  }
  PNG.bitblt(src, out, 0, 0, src.width, src.height, 0, 0);
  return out;
}

/**
 * Pure-JS pixel diff using pngjs + pixelmatch.
 * Handles mismatched dimensions gracefully by normalizing onto a shared canvas.
 */
export function comparePngBuffers(
  beforeBuf: Buffer,
  afterBuf: Buffer,
  threshold = 0.12
): PixelDiffResult {
  const beforeRaw = PNG.sync.read(beforeBuf);
  const afterRaw = PNG.sync.read(afterBuf);

  const width = Math.max(beforeRaw.width, afterRaw.width);
  const height = Math.max(beforeRaw.height, afterRaw.height);

  const beforeImg = padPngToSize(beforeRaw, width, height);
  const afterImg = padPngToSize(afterRaw, width, height);
  const diffImg = new PNG({ width, height });

  const diffPixels = pixelmatch(
    beforeImg.data,
    afterImg.data,
    diffImg.data,
    width,
    height,
    {
      threshold,
      alpha: 0.25,
      diffColor: [244, 63, 94], // crisp rose-red diff highlight
      diffColorAlt: [16, 185, 129], // emerald alt diff highlight
      aaColor: [251, 191, 36],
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
    diffPercent,
    diffPngBuffer,
  };
}
