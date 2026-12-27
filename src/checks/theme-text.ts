import type { Page } from "playwright-core";
import type { ScenarioCapture } from "../types.js";

// Keep matching information out of report JSON. No text or user-entered values leave the page.
const snapshots = new WeakMap<ScenarioCapture, Map<string, boolean>>();

export async function snapshotThemeText(page: Page) {
  const entries = await page.evaluate(() => {
    const nodes = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const seen = new Set<string>();
    const candidates: [string, string, boolean][] = [];
    for (let node = nodes.nextNode(); node && candidates.length < 4000; node = nodes.nextNode()) {
      const text = node.textContent?.trim();
      const el = node.parentElement;
      if (!text || !el || el.closest("script,style,template,noscript,option,textarea,[aria-hidden=true]")) continue;
      const style = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      const transparent = /, 0\)$/.test(style.webkitTextFillColor || style.color);
      const visible = el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
        rect.width > 0 && rect.height > 0 && parseFloat(style.fontSize) > 0 &&
        (!transparent || style.backgroundClip === "text");
      const parts: string[] = [];
      for (let cur: Element | null = el; cur && cur !== document.body; cur = cur.parentElement) {
        if (cur.id && /^[a-z][a-z0-9_-]{0,60}$/i.test(cur.id)) {
          parts.unshift("#" + cur.id);
          break;
        }
        let pos = 1;
        for (let sib = cur.previousElementSibling; sib; sib = sib.previousElementSibling) pos++;
        parts.unshift(cur.localName + ":nth-child(" + pos + ")");
      }
      if (visible) seen.add(text);
      candidates.push([parts.join(" > ") || "body", text, visible]);
    }
    // Alternate light/dark elements rendering the same label are a normal theme implementation.
    return candidates.map(([selector, text, visible]) => [selector, visible || seen.has(text)] as const);
  });
  return new Map(entries);
}

export function rememberThemeText(capture: ScenarioCapture, snapshot: Map<string, boolean>) {
  snapshots.set(capture, snapshot);
}

export function checkDarkText(captures: ScenarioCapture[]) {
  const key = (c: ScenarioCapture) => JSON.stringify([c.routeName, c.viewport.name, c.viewport.width,
    c.viewport.height, c.checkpointName ?? c.stepLabel]);
  const light = new Map(captures.filter(c => c.theme === "light").map(c => [key(c), snapshots.get(c)]));
  for (const capture of captures) {
    if (capture.theme !== "dark") continue;
    const before = light.get(key(capture));
    const after = snapshots.get(capture);
    if (!before || !after) continue;
    let count = 0;
    for (const [selector, visible] of before) {
      if (!visible || after.get(selector) !== false) continue;
      capture.issues.push({
        id: "dark-text-" + (++count),
        kind: "dark-text-missing",
        severity: "error",
        selector,
        summary: "Text visible in light mode disappears in dark mode",
        details: "The matching text element is hidden, transparent or has no visible area in the dark theme.",
        metrics: { theme: "dark" },
        fixHint: "Check the dark theme’s visibility, opacity, text fill and sizing for this element.",
      });
      if (count >= 10) break;
    }
  }
  for (const capture of captures) snapshots.delete(capture);
}
