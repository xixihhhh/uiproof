import type { Page } from "playwright-core";
import type { CheckIssue, ThemeMode, ViewportSpec } from "../types.js";

export interface RgbaColor {
  r: number;
  g: number;
  b: number;
  a: number;
}

export interface ContrastEvaluation {
  ratio: number;
  requiredRatio: number;
  isLargeText: boolean;
  passed: boolean;
  fgHex: string;
  bgHex: string;
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function clampAlpha(n: number): number {
  return Math.max(0, Math.min(1, n));
}

/**
 * Parses CSS color strings (rgb, rgba, modern space-separated rgb(r g b / a), hex, transparent).
 */
export function parseCssColor(raw: string): RgbaColor | null {
  const input = raw.trim().toLowerCase();
  if (!input || input === "none") return null;
  if (input === "transparent") return { r: 0, g: 0, b: 0, a: 0 };

  // Hex: #rgb, #rgba, #rrggbb, #rrggbbaa
  if (input.startsWith("#")) {
    const hex = input.slice(1);
    if (hex.length === 3 || hex.length === 4) {
      const r = parseInt(hex[0]! + hex[0]!, 16);
      const g = parseInt(hex[1]! + hex[1]!, 16);
      const b = parseInt(hex[2]! + hex[2]!, 16);
      const a = hex.length === 4 ? parseInt(hex[3]! + hex[3]!, 16) / 255 : 1;
      if ([r, g, b, a].some((n) => Number.isNaN(n))) return null;
      return { r, g, b, a };
    }
    if (hex.length === 6 || hex.length === 8) {
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
      if ([r, g, b, a].some((n) => Number.isNaN(n))) return null;
      return { r, g, b, a };
    }
    return null;
  }

  // rgb(...) / rgba(...) with commas or spaces + optional slash alpha
  const rgbMatch =
    /^rgba?\(\s*([0-9.]+%?)\s*[,\s]\s*([0-9.]+%?)\s*[,\s]\s*([0-9.]+%?)(?:\s*[,/]\s*([0-9.]+%?))?\s*\)$/.exec(
      input
    );
  if (rgbMatch) {
    const parseChannel = (token: string) =>
      token.endsWith("%") ? (parseFloat(token) / 100) * 255 : parseFloat(token);
    const parseAlpha = (token?: string) => {
      if (token === undefined) return 1;
      return token.endsWith("%") ? parseFloat(token) / 100 : parseFloat(token);
    };
    const r = clampByte(parseChannel(rgbMatch[1]!));
    const g = clampByte(parseChannel(rgbMatch[2]!));
    const b = clampByte(parseChannel(rgbMatch[3]!));
    const a = clampAlpha(parseAlpha(rgbMatch[4]));
    if ([r, g, b, a].some((n) => Number.isNaN(n))) return null;
    return { r, g, b, a };
  }

  return null;
}

/**
 * Porter-Duff source-over alpha compositing of foreground over background.
 */
export function compositeOver(fg: RgbaColor, bg: RgbaColor): RgbaColor {
  const outA = fg.a + bg.a * (1 - fg.a);
  if (outA <= 0) {
    return { r: 0, g: 0, b: 0, a: 0 };
  }
  const r = (fg.r * fg.a + bg.r * bg.a * (1 - fg.a)) / outA;
  const g = (fg.g * fg.a + bg.g * bg.a * (1 - fg.a)) / outA;
  const b = (fg.b * fg.a + bg.b * bg.a * (1 - fg.a)) / outA;
  return {
    r: clampByte(r),
    g: clampByte(g),
    b: clampByte(b),
    a: clampAlpha(outA),
  };
}

export function rgbaToHex(color: RgbaColor): string {
  const toHex = (n: number) => clampByte(n).toString(16).padStart(2, "0").toUpperCase();
  return `#${toHex(color.r)}${toHex(color.g)}${toHex(color.b)}`;
}

/**
 * WCAG 2.1 relative luminance formula (sRGB linearization).
 */
export function relativeLuminance(color: RgbaColor): number {
  const linearize = (channel: number) => {
    const s = clampByte(channel) / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linearize(color.r) + 0.7152 * linearize(color.g) + 0.0722 * linearize(color.b);
}

/**
 * Exact WCAG 2.1 contrast ratio between two colors (compositing fg over bg if translucent).
 */
export function contrastRatio(fg: RgbaColor, bg: RgbaColor): number {
  const opaqueBg = bg.a < 1 ? compositeOver(bg, { r: 255, g: 255, b: 255, a: 1 }) : bg;
  const effectiveFg = fg.a < 1 ? compositeOver(fg, opaqueBg) : fg;
  const l1 = relativeLuminance(effectiveFg);
  const l2 = relativeLuminance(opaqueBg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

/**
 * WCAG 2.1 AA large text threshold: >= 24px (18pt) normal OR >= 18.66px (14pt) bold (>=700).
 */
export function isWcagLargeText(fontSizePx: number, fontWeight: number): boolean {
  return fontSizePx >= 24 || (fontSizePx >= 18.5 && fontWeight >= 700);
}

/**
 * Evaluates a foreground/background color pair against WCAG 2.1 AA thresholds.
 */
export function evaluateContrast(
  fg: RgbaColor,
  bg: RgbaColor,
  fontSizePx: number,
  fontWeight: number
): ContrastEvaluation {
  const opaqueBg = bg.a < 1 ? compositeOver(bg, { r: 255, g: 255, b: 255, a: 1 }) : bg;
  const effectiveFg = fg.a < 1 ? compositeOver(fg, opaqueBg) : fg;
  const ratio = contrastRatio(effectiveFg, opaqueBg);
  const isLargeText = isWcagLargeText(fontSizePx, fontWeight);
  const requiredRatio = isLargeText ? 3.0 : 4.5;
  return {
    ratio,
    requiredRatio,
    isLargeText,
    passed: ratio >= requiredRatio,
    fgHex: rgbaToHex(effectiveFg),
    bgHex: rgbaToHex(opaqueBg),
  };
}

const WCAG_CONTRAST_PROBE_SCRIPT = `(({ vpWidth, vpHeight, theme }) => {
  function cssSelector(el) {
    if (el.id) return "#" + CSS.escape(el.id);
    const testId = el.getAttribute("data-testid") || el.getAttribute("data-uiproof");
    if (testId) return el.tagName.toLowerCase() + '[data-testid="' + testId + '"]';
    const classes = Array.from(el.classList)
      .filter((c) => !c.startsWith("uiproof-"))
      .slice(0, 2);
    const tag = el.tagName.toLowerCase();
    if (classes.length > 0) return tag + "." + classes.map((c) => CSS.escape(c)).join(".");
    return tag;
  }

  function parseColor(str) {
    if (!str || str === "transparent" || str === "none") return { r: 0, g: 0, b: 0, a: 0 };
    const m = /rgba?\\(\\s*([0-9.]+)[,\\s]+([0-9.]+)[,\\s]+([0-9.]+)(?:\\s*[,/]\\s*([0-9.]+))?\\s*\\)/.exec(str);
    if (!m) return null;
    return {
      r: Math.max(0, Math.min(255, Math.round(parseFloat(m[1])))),
      g: Math.max(0, Math.min(255, Math.round(parseFloat(m[2])))),
      b: Math.max(0, Math.min(255, Math.round(parseFloat(m[3])))),
      a: m[4] !== undefined ? Math.max(0, Math.min(1, parseFloat(m[4]))) : 1,
    };
  }

  function parseGradientAverage(bgImg) {
    if (!bgImg || bgImg === "none") return null;
    if (/url\\(/i.test(bgImg)) return "image";
    if (!/gradient\\(/i.test(bgImg)) return null;
    const matches = bgImg.match(/rgba?\\([^)]+\\)/g);
    if (!matches || matches.length === 0) return null;
    const colors = matches.map(parseColor).filter((c) => c && c.a > 0.15);
    if (colors.length === 0) return null;
    let r = 0, g = 0, b = 0, a = 0;
    for (const c of colors) {
      r += c.r; g += c.g; b += c.b; a += c.a;
    }
    return {
      r: Math.round(r / colors.length),
      g: Math.round(g / colors.length),
      b: Math.round(b / colors.length),
      a: a / colors.length,
    };
  }

  function composite(fg, bg) {
    const outA = fg.a + bg.a * (1 - fg.a);
    if (outA <= 0) return { r: 255, g: 255, b: 255, a: 1 };
    return {
      r: Math.round((fg.r * fg.a + bg.r * bg.a * (1 - fg.a)) / outA),
      g: Math.round((fg.g * fg.a + bg.g * bg.a * (1 - fg.a)) / outA),
      b: Math.round((fg.b * fg.a + bg.b * bg.a * (1 - fg.a)) / outA),
      a: outA,
    };
  }

  function toHex(c) {
    const h = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0").toUpperCase();
    return "#" + h(c.r) + h(c.g) + h(c.b);
  }

  function luminance(c) {
    const lin = (ch) => {
      const s = ch / 255;
      return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
  }

  function isElementVisible(el) {
    let cur = el;
    while (cur && cur.nodeType === 1) {
      if (cur.hasAttribute("hidden") || cur.getAttribute("aria-hidden") === "true") return false;
      const st = window.getComputedStyle(cur);
      if (st.display === "none" || st.visibility === "hidden" || parseFloat(st.opacity) === 0) {
        return false;
      }
      cur = cur.parentElement;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 1 && rect.height > 1;
  }

  function resolveEffectiveColors(el) {
    const chain = [];
    let cur = el;
    while (cur && cur.nodeType === 1) {
      chain.push(cur);
      cur = cur.parentElement;
    }
    chain.reverse(); // root -> leaf

    const rootColorScheme = (window.getComputedStyle(document.documentElement).colorScheme || "").toLowerCase();
    const bodyColorScheme = document.body ? (window.getComputedStyle(document.body).colorScheme || "").toLowerCase() : "";
    const isDarkCanvas =
      theme === "dark" &&
      (rootColorScheme.includes("dark") || bodyColorScheme.includes("dark"));
    let bg = isDarkCanvas ? { r: 18, g: 18, b: 18, a: 1 } : { r: 255, g: 255, b: 255, a: 1 };
    let cumulativeOpacity = 1;

    for (const node of chain) {
      const st = window.getComputedStyle(node);
      const nodeOpacity = Math.max(0, Math.min(1, parseFloat(st.opacity || "1")));
      cumulativeOpacity *= nodeOpacity;

      const parsedBg = parseColor(st.backgroundColor);
      if (parsedBg && parsedBg.a > 0) {
        bg = composite({ r: parsedBg.r, g: parsedBg.g, b: parsedBg.b, a: parsedBg.a * cumulativeOpacity }, bg);
      } else if (st.backgroundImage && st.backgroundImage !== "none") {
        const grad = parseGradientAverage(st.backgroundImage);
        if (grad === "image") {
          return null; // Skip photographic/image backgrounds to avoid false positives
        }
        if (grad) {
          bg = composite({ r: grad.r, g: grad.g, b: grad.b, a: grad.a * cumulativeOpacity }, bg);
        }
      }
    }

    const leafStyle = window.getComputedStyle(el);
    const rawFg = parseColor(leafStyle.color);
    if (!rawFg) return null;
    const fg = composite({ r: rawFg.r, g: rawFg.g, b: rawFg.b, a: rawFg.a * cumulativeOpacity }, bg);
    return { fg, bg, style: leafStyle };
  }

  const skipTags = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "SVG", "OPTION", "TITLE"]);
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const inspected = new Set();
  const findings = [];

  let node = walker.nextNode();
  while (node) {
    const text = (node.nodeValue || "").trim();
    const el = node.parentElement;
    if (
      text.length >= 2 &&
      el &&
      !inspected.has(el) &&
      !skipTags.has(el.tagName) &&
      !el.closest("svg") &&
      !el.matches(":disabled") &&
      isElementVisible(el)
    ) {
      inspected.add(el);
      const rect = el.getBoundingClientRect();
      // Ignore offscreen/sr-only elements
      const st = window.getComputedStyle(el);
      const isSrOnly =
        (rect.width <= 2 && rect.height <= 2) ||
        st.clip === "rect(0px, 0px, 0px, 0px)" ||
        st.clipPath === "inset(50%)";
      if (!isSrOnly && rect.right > 0 && rect.left < vpWidth && rect.bottom > -200 && rect.top < Math.max(vpHeight * 3, 2400)) {
        const resolved = resolveEffectiveColors(el);
        if (resolved) {
          const { fg, bg, style } = resolved;
          const fontSizePx = parseFloat(style.fontSize || "16");
          const rawWeight = style.fontWeight || "400";
          const fontWeight = rawWeight === "bold" ? 700 : rawWeight === "normal" ? 400 : parseInt(rawWeight, 10) || 400;
          const isLarge = fontSizePx >= 24 || (fontSizePx >= 18.5 && fontWeight >= 700);
          const required = isLarge ? 3.0 : 4.5;
          const l1 = luminance(fg);
          const l2 = luminance(bg);
          const ratio = Number(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toFixed(2));

          if (ratio < required) {
            const sel = cssSelector(el);
            const fgHex = toHex(fg);
            const bgHex = toHex(bg);
            findings.push({
              ratio,
              required,
              isLarge,
              fontSizePx: Number(fontSizePx.toFixed(1)),
              fontWeight,
              sel,
              fgHex,
              bgHex,
              sample: text.slice(0, 48),
              box: {
                x: Math.round(rect.left),
                y: Math.round(rect.top),
                width: Math.round(rect.width),
                height: Math.round(rect.height),
              },
            });
          }
        }
      }
    }
    node = walker.nextNode();
  }

  // Sort worst contrast failures first and deduplicate by selector+colors
  findings.sort((a, b) => a.ratio - b.ratio);
  const issues = [];
  const seenKey = new Set();
  let seq = 0;

  for (const f of findings) {
    const key = f.sel + "|" + f.fgHex + "|" + f.bgHex;
    if (seenKey.has(key)) continue;
    seenKey.add(key);

    const isDarkTheme = theme === "dark";
    const modePrefix = isDarkTheme ? "Dark-mode WCAG AA contrast " : "WCAG AA contrast ";
    const detailsPrefix = isDarkTheme ? "In dark mode (prefers-color-scheme: dark), text " : "Text ";
    const fixPrefix = isDarkTheme ? "Adjust dark-mode foreground color on " : "Adjust foreground color on ";

    issues.push({
      id: "wcag-" + (++seq),
      kind: "wcag-contrast",
      severity: "error",
      selector: f.sel,
      summary:
        modePrefix +
        f.ratio +
        ":1 (< " +
        f.required +
        ":1" +
        (f.isLarge ? " large" : "") +
        ") on " +
        f.sel +
        " (" +
        f.fgHex +
        " on " +
        f.bgHex +
        ")",
      details:
        detailsPrefix +
        '"' +
        f.sample +
        '" (' +
        f.fontSizePx +
        "px/" +
        f.fontWeight +
        ") has effective contrast " +
        f.ratio +
        ":1 between " +
        f.fgHex +
        " and composited background " +
        f.bgHex +
        " (WCAG 2.1 AA requires >= " +
        f.required +
        ":1).",
      metrics: {
        ratio: f.ratio,
        requiredRatio: f.required,
        fgHex: f.fgHex,
        bgHex: f.bgHex,
        fontSizePx: f.fontSizePx,
        fontWeight: f.fontWeight,
        isLargeText: f.isLarge,
        theme: theme || "light",
        ...(isDarkTheme ? { darkModeContrastFailure: true } : {}),
      },
      box: f.box,
      css: {
        color: f.fgHex,
        backgroundColor: f.bgHex,
        fontSize: f.fontSizePx + "px",
        fontWeight: String(f.fontWeight),
      },
      fixHint:
        fixPrefix +
        f.sel +
        " from " +
        f.fgHex +
        " against " +
        f.bgHex +
        " to reach >= " +
        f.required +
        ":1 WCAG 2.1 AA contrast.",
    });

    if (issues.length >= 6) break;
  }

  return issues;
})`;

/**
 * Walks visible DOM text nodes, alpha-composites real background colors up the DOM chain,
 * and flags WCAG 2.1 AA failures (<4.5:1 body text / <3.0:1 large text) with exact hex & ratio.
 */
export async function runWcagContrastProbe(
  page: Page,
  viewport: ViewportSpec,
  theme: ThemeMode = "light"
): Promise<CheckIssue[]> {
  const payload = { vpWidth: viewport.width, vpHeight: viewport.height, theme };
  return (await page.evaluate(
    `${WCAG_CONTRAST_PROBE_SCRIPT}(${JSON.stringify(payload)})`
  )) as CheckIssue[];
}
