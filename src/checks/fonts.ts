import type { Page } from "playwright-core";
import type { CheckIssue } from "../types.js";

const FONT_LOAD_PROBE_SCRIPT = `(async () => {
  if (!document.fonts) return [];

  // Wait for document.fonts.ready with a short safety timeout so hung font URLs never block CI
  await Promise.race([
    document.fonts.ready.catch(() => {}),
    new Promise((resolve) => setTimeout(resolve, 1500)),
  ]);

  function normalizeFamily(name) {
    return String(name || "").replace(/^["']|["']$/g, "").trim().toLowerCase();
  }

  // Collect primary & fallback families actively referenced by visible elements
  const usedFamilies = new Map(); // normalizedFamily -> { selector, fullStack }
  const els = document.querySelectorAll("body, h1, h2, h3, h4, p, button, a, code, span, label");
  for (const el of els) {
    const text = (el.textContent || "").trim();
    if (!text) continue;
    const st = window.getComputedStyle(el);
    if (st.display === "none" || st.visibility === "hidden") continue;
    const stack = st.fontFamily || "";
    const parts = stack.split(",").map(normalizeFamily).filter(Boolean);
    for (const fam of parts) {
      if (!usedFamilies.has(fam)) {
        const sel = el.id ? "#" + CSS.escape(el.id) : el.tagName.toLowerCase();
        usedFamilies.set(fam, { selector: sel, fullStack: stack });
      }
    }
  }

  const faces = Array.from(document.fonts);
  // Proactively attempt loading any declared @font-face that is actually used but still "unloaded"
  const loadTasks = [];
  for (const face of faces) {
    const fam = normalizeFamily(face.family);
    if (face.status === "unloaded" && usedFamilies.has(fam)) {
      loadTasks.push(
        Promise.race([
          face.load().catch(() => {}),
          new Promise((resolve) => setTimeout(resolve, 1000)),
        ])
      );
    }
  }
  if (loadTasks.length > 0) {
    await Promise.all(loadTasks);
  }

  // Group declared faces by family
  const byFamily = new Map();
  for (const face of faces) {
    const key = normalizeFamily(face.family);
    const list = byFamily.get(key) || [];
    list.push({
      family: String(face.family || "").replace(/^["']|["']$/g, ""),
      weight: String(face.weight || "400"),
      style: String(face.style || "normal"),
      status: String(face.status || "unloaded"),
    });
    byFamily.set(key, list);
  }

  const issues = [];
  let seq = 0;

  for (const [normFamily, familyFaces] of byFamily.entries()) {
    const failed = familyFaces.filter((f) => f.status === "error");
    const loaded = familyFaces.filter((f) => f.status === "loaded");
    const usage = usedFamilies.get(normFamily);

    if (failed.length > 0) {
      const displayFamily = failed[0].family;
      const weights = failed.map((f) => f.weight + "/" + f.style).join(", ");
      const fellBackTo = usage ? usage.fullStack : "system fallback";
      issues.push({
        id: "font-" + (++seq),
        kind: "font-load",
        severity: "error",
        selector: usage ? usage.selector : "@font-face(" + displayFamily + ")",
        summary: 'Webfont "' + displayFamily + '" failed to load (' + failed.length + " face(s) in error)",
        details:
          'FontFace "' +
          displayFamily +
          '" (' +
          weights +
          ') reported status="error" in document.fonts; text fell back to "' +
          fellBackTo +
          '".',
        metrics: {
          failedFamily: displayFamily,
          failedFaces: failed.length,
          loadedFaces: loaded.length,
          fallbackStack: fellBackTo,
        },
        css: {
          fontFamily: fellBackTo,
        },
        fixHint:
          'Verify @font-face src URL, CORS headers, and WOFF2 asset availability for "' +
          displayFamily +
          '".',
      });
    }
  }

  return issues;
})()`;

/**
 * Inspects document.fonts for failed/missing @font-face declarations and fallback regressions.
 */
export async function runFontLoadProbe(page: Page): Promise<CheckIssue[]> {
  return (await page.evaluate(FONT_LOAD_PROBE_SCRIPT)) as CheckIssue[];
}
