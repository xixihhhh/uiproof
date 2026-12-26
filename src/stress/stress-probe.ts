import type { Page } from "playwright-core";
import type { CheckIssue, ViewportSpec } from "../types.js";

export const WORST_CASE_STRINGS = {
  longName: "欧阳修长测试用户名 Alexandria-Maximilian-Von-Schwarzenberg",
  unbreakableEmail:
    "super.long.unbreakable.enterprise.billing.admin@subdepartment.global-megacorp-internal.example.com",
  extremeCurrency: "$9,999,999,999.99",
  longBadge: "ENTERPRISE_PRIORITY_UNBREAKABLE_STATUS_BADGE_2026",
  emptyState: "",
};

const STRESS_PROBE_SCRIPT = `(({ vpWidth, customSelectors, payloads }) => {
  const selectors =
    customSelectors.length > 0
      ? customSelectors
      : [
          "[data-uiproof-stress]",
          "h1, h2, h3",
          ".user-name, .plan-name, .price, .badge, .email, .kv-val, .metric-num",
          "td, th",
        ];

  function cssSelector(el) {
    if (el.id) return "#" + CSS.escape(el.id);
    const cls = Array.from(el.classList).slice(0, 2);
    return cls.length
      ? el.tagName.toLowerCase() + "." + cls.map((c) => CSS.escape(c)).join(".")
      : el.tagName.toLowerCase();
  }

  const targets = [];
  const seen = new Set();
  for (const sel of selectors) {
    try {
      for (const el of document.querySelectorAll(sel)) {
        if (seen.has(el)) continue;
        if (el.children.length > 0) continue;
        const text = el.textContent ? el.textContent.trim() : "";
        if (!text) continue;
        const style = window.getComputedStyle(el);
        if (style.display === "none" || style.visibility === "hidden") continue;
        seen.add(el);
        targets.push(el);
        if (targets.length >= 12) break;
      }
    } catch (_) {}
    if (targets.length >= 12) break;
  }

  const baselineScrollW = document.documentElement.scrollWidth;
  const saved = [];
  for (const el of targets) {
    const orig = el.textContent || "";
    saved.push({ el, text: orig });

    let stressValue = payloads.longName;
    if (/@/.test(orig)) stressValue = payloads.unbreakableEmail;
    else if (/[$€£¥]\\s*\\d/.test(orig)) stressValue = payloads.extremeCurrency;
    else if (orig.length <= 16 && /^[A-Z0-9 _-]+$/i.test(orig)) stressValue = payloads.longBadge;

    el.textContent = stressValue;
  }

  const found = [];
  let seq = 0;

  const stressedScrollW = document.documentElement.scrollWidth;
  const deltaOverflow = Math.round(stressedScrollW - Math.max(baselineScrollW, vpWidth));
  if (deltaOverflow > 4) {
    found.push({
      id: "stress-" + (++seq),
      kind: "stress-regression",
      severity: "warning",
      selector: "document",
      summary: "Worst-case text causes +" + deltaOverflow + "px horizontal overflow",
      details:
        "Injecting long CJK/Latin/email/currency strings grew scrollWidth from " +
        baselineScrollW +
        "px to " +
        stressedScrollW +
        "px at " +
        vpWidth +
        "px viewport.",
      metrics: { deltaOverflowPx: deltaOverflow, stressedScrollWidth: stressedScrollW },
      fixHint:
        "Add overflow-wrap: anywhere / break-words and min-w-0 on flex/grid children holding dynamic user text.",
    });
  }

  for (const item of saved) {
    if (found.length >= 4) break;
    const el = item.el;
    const style = window.getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    if (rect.right > vpWidth + 4 && style.overflowWrap !== "anywhere" && style.wordBreak !== "break-all") {
      const sel = cssSelector(el);
      found.push({
        id: "stress-" + (++seq),
        kind: "stress-regression",
        severity: "warning",
        selector: sel,
        summary: "Stress text breaks container bounds on " + sel + " (+" + Math.round(rect.right - vpWidth) + "px)",
        details:
          "Under long/unbreakable text, " +
          sel +
          " extends past viewport width " +
          vpWidth +
          "px without word-break or ellipsis.",
        metrics: { overflowPx: Math.round(rect.right - vpWidth) },
        box: {
          x: Math.round(rect.left),
          y: Math.round(rect.top),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        },
        fixHint: "Add overflow-wrap: anywhere, truncate (text-overflow: ellipsis), or min-w-0 on " + sel + ".",
      });
    }
  }

  // Restore original DOM text non-destructively
  for (const item of saved) {
    item.el.textContent = item.text;
  }

  return found;
})`;

/**
 * Non-destructively injects worst-case text payloads into target text slots,
 * detects newly triggered horizontal overflow or overflow-hidden clipping,
 * then immediately restores the exact original DOM text.
 */
export async function runStressProbe(
  page: Page,
  viewport: ViewportSpec,
  stressSelectors?: string[]
): Promise<CheckIssue[]> {
  const payload = {
    vpWidth: viewport.width,
    customSelectors: stressSelectors ?? [],
    payloads: WORST_CASE_STRINGS,
  };
  return (await page.evaluate(
    `${STRESS_PROBE_SCRIPT}(${JSON.stringify(payload)})`
  )) as CheckIssue[];
}
