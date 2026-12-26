import type { BoundingBox } from "../types.js";

export interface CenteringEvaluation {
  dx: number;
  dy: number;
  isCenteredX: boolean;
  isCenteredY: boolean;
  clippedTop: number;
  clippedBottom: number;
  clippedLeft: number;
  clippedRight: number;
  isClipped: boolean;
  hasTransformConflictHint: boolean;
}

/**
 * Evaluates whether a modal/dialog bounding box is centered in the viewport
 * and checks for viewport clipping + Tailwind/Framer Motion CSS transform conflicts.
 */
export function evaluateModalCentering(
  box: BoundingBox,
  viewport: { width: number; height: number },
  tolerancePx = 16,
  css?: { position?: string; transform?: string; translate?: string; left?: string; top?: string }
): CenteringEvaluation {
  const elemCx = box.x + box.width / 2;
  const elemCy = box.y + box.height / 2;
  const vpCx = viewport.width / 2;
  const vpCy = viewport.height / 2;

  const dx = Math.round(elemCx - vpCx);
  const dy = Math.round(elemCy - vpCy);

  const clippedTop = Math.max(0, Math.round(-box.y));
  const clippedLeft = Math.max(0, Math.round(-box.x));
  const clippedRight = Math.max(0, Math.round(box.x + box.width - viewport.width));
  const clippedBottom = Math.max(0, Math.round(box.y + box.height - viewport.height));

  const isClipped = clippedTop > 2 || clippedLeft > 2 || clippedRight > 2 || clippedBottom > 2;
  const isCenteredX = Math.abs(dx) <= tolerancePx;
  const isCenteredY = Math.abs(dy) <= tolerancePx;

  // Classic Tailwind `-translate-x-1/2 -translate-y-1/2` colliding with `transform: scale(...)` or missing translate:
  // When `left: 50%` / `top: 50%` is set (`box.x` sits right at ~50% of viewport width) and transform lacks negative 50% translation!
  const nearHalfX = Math.abs(box.x - vpCx) <= Math.max(24, box.width * 0.12);
  const nearHalfY = Math.abs(box.y - vpCy) <= Math.max(24, box.height * 0.12);
  const hasMatrix = Boolean(css?.transform && css.transform !== "none");
  const hasSeparateTranslate = Boolean(css?.translate && css.translate !== "none");

  const hasTransformConflictHint =
    (!isCenteredX || !isCenteredY) &&
    ((nearHalfX || nearHalfY) || (hasMatrix && hasSeparateTranslate));

  return {
    dx,
    dy,
    isCenteredX,
    isCenteredY,
    clippedTop,
    clippedBottom,
    clippedLeft,
    clippedRight,
    isClipped,
    hasTransformConflictHint,
  };
}

/**
 * Computes intersection area between two bounding boxes.
 */
export function computeIntersectionArea(a: BoundingBox, b: BoundingBox): number {
  const xOverlap = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x));
  const yOverlap = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
  return xOverlap * yOverlap;
}

/**
 * Computes fraction of the smaller box overlapped by the larger box.
 */
export function computeOverlapRatio(a: BoundingBox, b: BoundingBox): number {
  const areaA = Math.max(0, a.width * a.height);
  const areaB = Math.max(0, b.width * b.height);
  const minArea = Math.min(areaA, areaB);
  if (minArea <= 0) return 0;
  return computeIntersectionArea(a, b) / minArea;
}

/**
 * Evaluates how many pixels of child are clipped outside a container with overflow hidden/clip.
 */
export function evaluateOverflowClipping(
  child: BoundingBox,
  container: BoundingBox,
  tolerancePx = 4
): { isClipped: boolean; clippedRight: number; clippedBottom: number; clippedLeft: number; clippedTop: number; maxClippedPx: number } {
  const clippedLeft = Math.max(0, Math.round(container.x - child.x));
  const clippedTop = Math.max(0, Math.round(container.y - child.y));
  const clippedRight = Math.max(0, Math.round(child.x + child.width - (container.x + container.width)));
  const clippedBottom = Math.max(0, Math.round(child.y + child.height - (container.y + container.height)));
  const maxClippedPx = Math.max(clippedLeft, clippedTop, clippedRight, clippedBottom);
  return {
    isClipped: maxClippedPx > tolerancePx,
    clippedLeft,
    clippedTop,
    clippedRight,
    clippedBottom,
    maxClippedPx,
  };
}
