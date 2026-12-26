import { describe, expect, it } from "vitest";
import {
  computeIntersectionArea,
  computeOverlapRatio,
  evaluateModalCentering,
  evaluateOverflowClipping,
} from "../src/checks/geometry.js";

describe("geometry helpers", () => {
  it("reports centered modal within tolerance with zero clipping", () => {
    const res = evaluateModalCentering(
      { x: 490, y: 300, width: 460, height: 300 },
      { width: 1440, height: 900 },
      16
    );
    expect(res.dx).toBe(0);
    expect(res.dy).toBe(0);
    expect(res.isCenteredX).toBe(true);
    expect(res.isCenteredY).toBe(true);
    expect(res.isClipped).toBe(false);
    expect(res.hasTransformConflictHint).toBe(false);
  });

  it("flags Tailwind/Framer Motion left:50% transform conflict & viewport clipping", () => {
    const res = evaluateModalCentering(
      { x: 195, y: 422, width: 460, height: 260 },
      { width: 390, height: 844 },
      16,
      { position: "fixed", transform: "matrix(1, 0, 0, 1, 0, 0)" }
    );
    expect(res.isCenteredX).toBe(false);
    expect(res.isCenteredY).toBe(false);
    expect(res.dx).toBe(230);
    expect(res.clippedRight).toBe(265);
    expect(res.isClipped).toBe(true);
    expect(res.hasTransformConflictHint).toBe(true);
  });

  it("computes overflow-hidden clipping accurately", () => {
    const clip = evaluateOverflowClipping(
      { x: 100, y: 50, width: 320, height: 40 },
      { x: 100, y: 50, width: 240, height: 40 }
    );
    expect(clip.isClipped).toBe(true);
    expect(clip.clippedRight).toBe(80);
    expect(clip.maxClippedPx).toBe(80);
  });

  it("computes bounding box intersection and overlap ratio", () => {
    const a = { x: 0, y: 0, width: 100, height: 40 };
    const b = { x: 50, y: 0, width: 100, height: 40 };
    expect(computeIntersectionArea(a, b)).toBe(2000);
    expect(computeOverlapRatio(a, b)).toBeCloseTo(0.5, 5);
  });
});
