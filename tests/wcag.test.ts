import { describe, expect, it } from "vitest";
import {
  compositeOver,
  contrastRatio,
  evaluateContrast,
  isWcagLargeText,
  parseCssColor,
  relativeLuminance,
  rgbaToHex,
} from "../src/checks/wcag.js";

describe("WCAG 2.1 AA contrast & alpha-compositing math", () => {
  it("parses hex, rgb, rgba, modern space-slash rgb, and transparent colors", () => {
    expect(parseCssColor("#fff")).toEqual({ r: 255, g: 255, b: 255, a: 1 });
    expect(parseCssColor("#DC2626")).toEqual({ r: 220, g: 38, b: 38, a: 1 });
    expect(parseCssColor("rgb(15, 23, 42)")).toEqual({ r: 15, g: 23, b: 42, a: 1 });
    expect(parseCssColor("rgba(15, 23, 42, 0.5)")).toEqual({ r: 15, g: 23, b: 42, a: 0.5 });
    expect(parseCssColor("rgb(247 246 242 / 50%)")).toEqual({ r: 247, g: 246, b: 242, a: 0.5 });
    expect(parseCssColor("transparent")).toEqual({ r: 0, g: 0, b: 0, a: 0 });
    expect(parseCssColor("not-a-color")).toBeNull();
  });

  it("alpha-composites translucent layers accurately via Porter-Duff source-over", () => {
    const black50 = { r: 0, g: 0, b: 0, a: 0.5 };
    const white = { r: 255, g: 255, b: 255, a: 1 };
    const blended = compositeOver(black50, white);
    expect(blended).toEqual({ r: 128, g: 128, b: 128, a: 1 });
    expect(rgbaToHex(blended)).toBe("#808080");
  });

  it("computes exact WCAG 2.1 luminance and extreme contrast ratios (21:1 and 1:1)", () => {
    const black = { r: 0, g: 0, b: 0, a: 1 };
    const white = { r: 255, g: 255, b: 255, a: 1 };
    expect(relativeLuminance(black)).toBe(0);
    expect(relativeLuminance(white)).toBe(1);
    expect(contrastRatio(black, white)).toBe(21);
    expect(contrastRatio(white, white)).toBe(1);
  });

  it("flags low-contrast body text (#A8B3C2 on #FFFFFF) as failing 4.5:1 AA", () => {
    const fg = parseCssColor("#a8b3c2")!;
    const bg = parseCssColor("#ffffff")!;
    const res = evaluateContrast(fg, bg, 12.5, 400);
    expect(res.passed).toBe(false);
    expect(res.requiredRatio).toBe(4.5);
    expect(res.ratio).toBeLessThan(2.5);
    expect(res.fgHex).toBe("#A8B3C2");
    expect(res.bgHex).toBe("#FFFFFF");
  });

  it("passes AA body contrast for #475569 on #FFFFFF and #57534E on Warm Alabaster #F7F6F2", () => {
    const slate = evaluateContrast(parseCssColor("#475569")!, parseCssColor("#ffffff")!, 14, 400);
    expect(slate.passed).toBe(true);
    expect(slate.ratio).toBeGreaterThan(7);

    const galleryMuted = evaluateContrast(
      parseCssColor("#57534e")!,
      parseCssColor("#f7f6f2")!,
      12,
      500
    );
    expect(galleryMuted.passed).toBe(true);
    expect(galleryMuted.ratio).toBeGreaterThan(6);
  });

  it("distinguishes WCAG 2.1 large text (>=24px normal or >=18.66px bold) at 3.0:1 threshold", () => {
    expect(isWcagLargeText(24, 400)).toBe(true);
    expect(isWcagLargeText(19, 700)).toBe(true);
    expect(isWcagLargeText(19, 400)).toBe(false);
    expect(isWcagLargeText(16, 700)).toBe(false);

    // #888888 on #FFFFFF is ~3.54:1 -> passes large text (3.0) but fails body text (4.5)
    const midGray = parseCssColor("#888888")!;
    const white = parseCssColor("#ffffff")!;
    expect(evaluateContrast(midGray, white, 14, 400).passed).toBe(false);
    expect(evaluateContrast(midGray, white, 24, 400).passed).toBe(true);
    expect(evaluateContrast(midGray, white, 19, 700).passed).toBe(true);
  });

  it("composites translucent text color over background before evaluating contrast", () => {
    // rgba(0, 0, 0, 0.35) over white blends to ~#A6A6A6 -> contrast ~2.45:1 < 4.5:1
    const faintBlack = parseCssColor("rgba(0, 0, 0, 0.35)")!;
    const white = parseCssColor("#ffffff")!;
    const res = evaluateContrast(faintBlack, white, 14, 400);
    expect(res.passed).toBe(false);
    expect(res.ratio).toBeLessThan(3.0);
  });
});
