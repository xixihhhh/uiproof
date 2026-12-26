import type { Page } from "playwright-core";
import type { PrivacyAudit, PrivacyCategory } from "../types.js";
import { buildPrivacyAudit } from "./patterns.js";

export interface PrivacyShieldOptions {
  enabled: boolean;
  maskCurrency?: boolean;
  redactSelectors?: string[];
}

const PRIVACY_SHIELD_SCRIPT = `(({ shouldMaskCurrency, customSelectors }) => {
  const countsMap = {
    email: 0,
    phone: 0,
    "api-key": 0,
    jwt: 0,
    password: 0,
    currency: 0,
    "explicit-selector": 0,
  };

  const restoreOps = [];

  if (!document.getElementById("uiproof-privacy-style")) {
    const style = document.createElement("style");
    style.id = "uiproof-privacy-style";
    style.textContent = [
      ".uiproof-redacted-token {",
      "  display: inline-block;",
      "  background: rgba(15, 23, 42, 0.90) !important;",
      "  color: rgba(226, 232, 240, 0.95) !important;",
      "  border: 1px solid rgba(148, 163, 184, 0.45) !important;",
      "  border-radius: 4px !important;",
      "  padding: 0 5px !important;",
      "  font-family: ui-monospace, SFMono-Regular, Menlo, monospace !important;",
      "  font-size: 0.9em !important;",
      "  letter-spacing: 0.04em !important;",
      "  line-height: 1.35 !important;",
      "  vertical-align: baseline !important;",
      "  user-select: none !important;",
      "}",
      ".uiproof-redacted-block {",
      "  position: relative !important;",
      "  color: transparent !important;",
      "  text-shadow: none !important;",
      "  user-select: none !important;",
      "}",
      ".uiproof-redacted-block * { visibility: hidden !important; }",
      ".uiproof-redacted-block::after {",
      '  content: "REDACTED";',
      "  position: absolute; inset: 0;",
      "  display: flex; align-items: center; justify-content: center;",
      "  background: repeating-linear-gradient(-45deg, rgba(15,23,42,0.92), rgba(15,23,42,0.92) 6px, rgba(30,41,59,0.92) 6px, rgba(30,41,59,0.92) 12px);",
      "  color: #e2e8f0; font: 600 10px/1 ui-monospace, SFMono-Regular, Menlo, monospace;",
      "  letter-spacing: 0.08em; border-radius: 4px; z-index: 2;",
      "}",
    ].join("\\n");
    document.head.appendChild(style);
  }

  const allSelectors = ["[data-private]", "[data-uiproof-redact]", ".uiproof-redact", ...customSelectors];
  const maskedElements = new Set();

  for (const sel of allSelectors) {
    try {
      for (const el of document.querySelectorAll(sel)) {
        if (maskedElements.has(el) || el.hasAttribute("data-uiproof-redacted")) continue;
        maskedElements.add(el);
        el.classList.add("uiproof-redacted-block");
        el.setAttribute("data-uiproof-redacted", "explicit-selector");
        countsMap["explicit-selector"] += 1;
        restoreOps.push(() => {
          el.classList.remove("uiproof-redacted-block");
          el.removeAttribute("data-uiproof-redacted");
        });
      }
    } catch (_) {}
  }

  const patternDefs = [
    {
      category: "jwt",
      regex: /\\beyJ[A-Za-z0-9_-]{8,}\\.eyJ[A-Za-z0-9_-]{8,}\\.[A-Za-z0-9_-]{8,}\\b/g,
      mask: "JWT ••••••••",
    },
    {
      category: "api-key",
      regex: /\\b(?:sk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{16,}|pk_(?:live|test)_[A-Za-z0-9]{16,}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9-]{12,}|AIza[0-9A-Za-z_-]{30,})\\b/g,
      mask: "KEY ••••••••",
    },
    {
      category: "email",
      regex: /\\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}\\b/g,
      mask: "••••@••••",
    },
    {
      category: "phone",
      regex: /(?:\\+?\\d{1,3}[\\s.-]?)?(?:\\(\\d{3}\\)|\\d{3})[\\s.-]\\d{3}[\\s.-]\\d{4}\\b|\\b1[3-9]\\d{9}\\b/g,
      mask: "•••-•••-••••",
    },
  ];

  if (shouldMaskCurrency) {
    patternDefs.push({
      category: "currency",
      regex: /(?:\\$|€|£|¥)\\s?\\d{1,3}(?:,\\d{3})+(?:\\.\\d{2})?|\\$\\d+(?:\\.\\d{2})?/g,
      mask: "$•,•••",
    });
  }

  for (const el of document.querySelectorAll("input, textarea")) {
    if (el.closest("[data-uiproof-redacted]")) continue;
    if (el.tagName === "INPUT" && el.type === "password") {
      const origVal = el.value;
      el.value = "••••••••••••";
      el.setAttribute("data-uiproof-redacted", "password");
      countsMap.password += 1;
      restoreOps.push(() => {
        el.value = origVal;
        el.removeAttribute("data-uiproof-redacted");
      });
      continue;
    }
    let val = el.value;
    if (!val) continue;
    const origVal = val;
    let changed = false;
    for (const def of patternDefs) {
      const rx = new RegExp(def.regex.source, def.regex.flags);
      val = val.replace(rx, () => {
        countsMap[def.category] += 1;
        changed = true;
        return def.mask;
      });
    }
    if (changed) {
      el.value = val;
      el.setAttribute("data-uiproof-redacted", "input");
      restoreOps.push(() => {
        el.value = origVal;
        el.removeAttribute("data-uiproof-redacted");
      });
    }
  }

  const skipTags = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "SVG"]);
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const textNodes = [];
  let current = walker.nextNode();
  while (current) {
    const parent = current.parentElement;
    if (
      parent &&
      !skipTags.has(parent.tagName) &&
      !parent.closest("[data-uiproof-redacted]") &&
      !parent.classList.contains("uiproof-redacted-token") &&
      current.nodeValue &&
      current.nodeValue.trim().length > 0
    ) {
      textNodes.push(current);
    }
    current = walker.nextNode();
  }

  for (const textNode of textNodes) {
    const raw = textNode.nodeValue || "";
    const hits = [];
    for (const def of patternDefs) {
      const rx = new RegExp(def.regex.source, def.regex.flags);
      let m;
      while ((m = rx.exec(raw)) !== null) {
        hits.push({ start: m.index, end: m.index + m[0].length, category: def.category, mask: def.mask });
        if (m.index === rx.lastIndex) rx.lastIndex++;
      }
    }
    if (hits.length === 0) continue;

    hits.sort((a, b) => a.start - b.start || b.end - a.end);
    const nonOverlapping = [];
    let cursor = 0;
    for (const h of hits) {
      if (h.start >= cursor) {
        nonOverlapping.push(h);
        cursor = h.end;
      }
    }

    const parent = textNode.parentNode;
    if (!parent) continue;
    const insertedNodes = [];
    const frag = document.createDocumentFragment();
    let lastIdx = 0;
    for (const h of nonOverlapping) {
      if (h.start > lastIdx) {
        const tn = document.createTextNode(raw.slice(lastIdx, h.start));
        insertedNodes.push(tn);
        frag.appendChild(tn);
      }
      const span = document.createElement("span");
      span.className = "uiproof-redacted-token";
      span.setAttribute("data-uiproof-redacted", h.category);
      span.textContent = h.mask;
      insertedNodes.push(span);
      frag.appendChild(span);
      countsMap[h.category] += 1;
      lastIdx = h.end;
    }
    if (lastIdx < raw.length) {
      const tn = document.createTextNode(raw.slice(lastIdx));
      insertedNodes.push(tn);
      frag.appendChild(tn);
    }
    parent.replaceChild(frag, textNode);
    restoreOps.push(() => {
      if (insertedNodes.length > 0 && insertedNodes[0].parentNode) {
        const p = insertedNodes[0].parentNode;
        p.insertBefore(textNode, insertedNodes[0]);
        for (const n of insertedNodes) {
          if (n.parentNode === p) p.removeChild(n);
        }
      }
    });
  }

  window.__uiproofRestorePrivacy = () => {
    for (let i = restoreOps.length - 1; i >= 0; i--) {
      try { restoreOps[i](); } catch (_) {}
    }
    window.__uiproofRestorePrivacy = null;
  };

  return countsMap;
})`;

/**
 * Post-PixelLeak Privacy Shield.
 * Runs in-page BEFORE screenshot capture so zero original PII pixels can ever leak.
 */
export async function applyPrivacyShield(
  page: Page,
  options: PrivacyShieldOptions
): Promise<PrivacyAudit> {
  if (!options.enabled) {
    return buildPrivacyAudit(false, {});
  }

  const payload = {
    shouldMaskCurrency: Boolean(options.maskCurrency),
    customSelectors: options.redactSelectors ?? [],
  };

  const counts = (await page.evaluate(
    `${PRIVACY_SHIELD_SCRIPT}(${JSON.stringify(payload)})`
  )) as Partial<Record<PrivacyCategory, number>>;

  return buildPrivacyAudit(true, counts);
}

/**
 * Restores DOM mutations made by Privacy Shield between checkpoints so subsequent
 * interactive steps and probes operate on the clean original page.
 */
export async function restorePrivacyShield(page: Page): Promise<void> {
  await page.evaluate(() => {
    const fn = (window as unknown as { __uiproofRestorePrivacy?: (() => void) | null })
      .__uiproofRestorePrivacy;
    if (typeof fn === "function") fn();
  });
}
