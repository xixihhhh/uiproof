import type { Page } from "playwright-core";
import type { CheckIssue, ViewportSpec } from "../types.js";

const FOCUS_INIT_SNAPSHOT_SCRIPT = `(() => {
  const focusableSel = [
    'a[href]',
    'button:not([disabled])',
    'input:not([disabled]):not([type="hidden"])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])',
  ].join(',');

  const map = new WeakMap();
  const scrollY = window.scrollY;
  const scrollX = window.scrollX;

  let count = 0;
  for (const el of document.querySelectorAll(focusableSel)) {
    const st = window.getComputedStyle(el);
    if (st.display === "none" || st.visibility === "hidden" || parseFloat(st.opacity) === 0) continue;
    const r = el.getBoundingClientRect();
    if (r.width <= 1 || r.height <= 1) continue;
    count++;
    map.set(el, {
      outlineStyle: st.outlineStyle,
      outlineWidth: st.outlineWidth,
      outlineColor: st.outlineColor,
      boxShadow: st.boxShadow,
      borderTopColor: st.borderTopColor,
      borderBottomColor: st.borderBottomColor,
      backgroundColor: st.backgroundColor,
      textDecorationLine: st.textDecorationLine,
    });
  }

  window.__uiproofUnfocusedMap = map;
  window.__uiproofOrigScroll = { x: scrollX, y: scrollY };

  if (document.activeElement && document.activeElement !== document.body && typeof document.activeElement.blur === "function") {
    document.activeElement.blur();
  }
  window.scrollTo(0, 0);

  return {
    focusableCount: count,
    isScrollable: document.documentElement.scrollHeight > window.innerHeight + 24,
  };
})()`;

const INSPECT_ACTIVE_FOCUS_SCRIPT = `(({ vpWidth, vpHeight }) => {
  const el = document.activeElement;
  if (!el || el === document.body || el === document.documentElement) {
    return null;
  }

  function cssSelector(node) {
    if (node.id) return "#" + CSS.escape(node.id);
    const testId = node.getAttribute("data-testid") || node.getAttribute("data-uiproof");
    if (testId) return node.tagName.toLowerCase() + '[data-testid="' + testId + '"]';
    const classes = Array.from(node.classList)
      .filter((c) => !c.startsWith("uiproof-"))
      .slice(0, 2);
    const tag = node.tagName.toLowerCase();
    if (classes.length > 0) return tag + "." + classes.map((c) => CSS.escape(c)).join(".");
    return tag;
  }

  function isTransparentColor(c) {
    if (!c || c === "transparent") return true;
    const m = /rgba\\([^,]+,[^,]+,[^,]+,\\s*([0-9.]+)\\s*\\)/.exec(c);
    return m ? parseFloat(m[1]) <= 0.05 : false;
  }

  const rect = el.getBoundingClientRect();
  if (rect.width <= 1 || rect.height <= 1) return null;

  const st = window.getComputedStyle(el);
  const before = window.__uiproofUnfocusedMap ? window.__uiproofUnfocusedMap.get(el) : null;

  const outlineW = parseFloat(st.outlineWidth || "0");
  const hasVisibleOutline =
    st.outlineStyle !== "none" &&
    outlineW >= 1 &&
    !isTransparentColor(st.outlineColor);

  const shadowChanged = before ? st.boxShadow !== before.boxShadow && st.boxShadow !== "none" : st.boxShadow !== "none";
  const borderChanged = before
    ? st.borderTopColor !== before.borderTopColor || st.borderBottomColor !== before.borderBottomColor
    : false;
  const bgChanged = before ? st.backgroundColor !== before.backgroundColor : false;
  const decorationChanged = before ? st.textDecorationLine !== before.textDecorationLine : false;

  const hasVisibleFocusIndicator =
    hasVisibleOutline || shadowChanged || borderChanged || bgChanged || decorationChanged;

  // Check if a sticky or fixed header/footer/bar occludes the focused element
  const samplePoints = [
    { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 },
    { x: rect.left + Math.min(rect.width * 0.5, 24), y: rect.top + Math.min(rect.height * 0.25, 8) },
  ];

  let stickyBlocker = null;
  for (const pt of samplePoints) {
    if (pt.x < 1 || pt.y < 1 || pt.x >= vpWidth - 1 || pt.y >= vpHeight - 1) continue;
    const hits = document.elementsFromPoint(pt.x, pt.y);
    for (const hit of hits) {
      if (hit === el || el.contains(hit) || hit.contains(el)) break;
      // Walk up hit's ancestors to see if it belongs to a fixed/sticky bar
      let bar = hit;
      while (bar && bar !== document.body && bar !== document.documentElement) {
        const bs = window.getComputedStyle(bar);
        if (bs.position === "fixed" || bs.position === "sticky") {
          const br = bar.getBoundingClientRect();
          const isFullScreenBackdrop =
            (br.width >= vpWidth - 8 && br.height >= vpHeight - 8) ||
            bar.hasAttribute("data-uiproof-backdrop") ||
            bar.getAttribute("role") === "dialog" ||
            bar.getAttribute("aria-modal") === "true";
          if (!isFullScreenBackdrop && br.height < vpHeight * 0.45 && br.height >= 20) {
            const xOv = Math.max(0, Math.min(rect.right, br.right) - Math.max(rect.left, br.left));
            const yOv = Math.max(0, Math.min(rect.bottom, br.bottom) - Math.max(rect.top, br.top));
            const area = Math.max(1, rect.width * rect.height);
            const ratio = (xOv * yOv) / area;
            if (ratio >= 0.2) {
              stickyBlocker = {
                blockerSelector: cssSelector(bar),
                blockerPosition: bs.position,
                blockerHeight: Math.round(br.height),
                overlapPercent: Math.round(ratio * 100),
                isTopBar: br.top <= vpHeight / 2,
              };
            }
          }
          break;
        }
        bar = bar.parentElement;
      }
      if (stickyBlocker) break;
    }
    if (stickyBlocker) break;
  }

  return {
    selector: cssSelector(el),
    tagName: el.tagName.toLowerCase(),
    text: (el.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 40),
    scrollY: Math.round(window.scrollY),
    hasVisibleFocusIndicator,
    outline: st.outlineStyle + " " + st.outlineWidth,
    stickyBlocker,
    box: {
      x: Math.round(rect.left),
      y: Math.round(rect.top),
      width: Math.round(rect.width),
      height: Math.round(rect.height),
    },
  };
})`;

const FIND_STICKY_HEADER_TEST_TARGET_SCRIPT = `(() => {
  const vpW = window.innerWidth;
  const vpH = window.innerHeight;
  const maxScrollY = Math.max(0, document.documentElement.scrollHeight - vpH);
  if (maxScrollY < 60) return null;

  // Find a sticky or fixed top header bar
  let topBar = null;
  for (const el of document.querySelectorAll("header, nav, [role='banner'], body > div, body > section")) {
    const st = window.getComputedStyle(el);
    if (st.position !== "sticky" && st.position !== "fixed") continue;
    const r = el.getBoundingClientRect();
    if (r.top <= 4 && r.height >= 28 && r.height <= vpH * 0.35 && r.width >= vpW * 0.5) {
      topBar = { el, height: r.height };
      break;
    }
  }
  if (!topBar) return null;

  // Collect visible focusable elements in DOM order outside the header itself
  const focusableSel = [
    'a[href]',
    'button:not([disabled])',
    'input:not([disabled]):not([type="hidden"])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])',
  ].join(',');

  const all = [];
  for (const el of document.querySelectorAll(focusableSel)) {
    const st = window.getComputedStyle(el);
    if (st.display === "none" || st.visibility === "hidden" || parseFloat(st.opacity) === 0) continue;
    const r = el.getBoundingClientRect();
    if (r.width <= 1 || r.height <= 1) continue;
    all.push(el);
  }

  for (let i = 0; i < all.length; i++) {
    const el = all[i];
    if (topBar.el.contains(el)) continue;
    const r = el.getBoundingClientRect();
    const docTop = r.top + window.scrollY;
    // We need to be able to scroll so el sits right under the sticky top bar (rect.top ~ 6px)
    const desiredScrollY = Math.round(docTop - Math.min(8, topBar.height * 0.25));
    if (desiredScrollY >= 20 && desiredScrollY <= maxScrollY) {
      // Focus the preceding element (or blur if index 0) then let real Tab move onto el
      window.scrollTo(0, desiredScrollY);
      if (i > 0) {
        all[i - 1].focus({ preventScroll: true });
      } else {
        if (!document.body.hasAttribute("tabindex")) {
          document.body.setAttribute("data-uiproof-temp-tabindex", "1");
          document.body.setAttribute("tabindex", "-1");
        }
        document.body.focus({ preventScroll: true });
      }
      return { hasTarget: true, desiredScrollY };
    }
  }
  return null;
})()`;

const RESTORE_FOCUS_STATE_SCRIPT = `(() => {
  if (document.activeElement && document.activeElement !== document.body && typeof document.activeElement.blur === "function") {
    document.activeElement.blur();
  }
  if (document.body.getAttribute("data-uiproof-temp-tabindex") === "1") {
    document.body.removeAttribute("tabindex");
    document.body.removeAttribute("data-uiproof-temp-tabindex");
  }
  const orig = window.__uiproofOrigScroll;
  if (orig) {
    window.scrollTo(orig.x || 0, orig.y || 0);
  }
  window.__uiproofUnfocusedMap = null;
  window.__uiproofOrigScroll = null;
})()`;

interface FocusStepReading {
  selector: string;
  tagName: string;
  text: string;
  scrollY: number;
  hasVisibleFocusIndicator: boolean;
  outline: string;
  stickyBlocker: {
    blockerSelector: string;
    blockerPosition: string;
    blockerHeight: number;
    overlapPercent: number;
    isTopBar: boolean;
  } | null;
  box: { x: number; y: number; width: number; height: number };
}

/**
 * Sends real keyboard Tab (and reverse Shift+Tab when scrolled) presses,
 * verifying both visible :focus-visible indicators AND that focused controls
 * are never hidden behind fixed/sticky headers or footers.
 */
export async function runKeyboardFocusProbe(
  page: Page,
  viewport: ViewportSpec,
  maxTabs = 16
): Promise<CheckIssue[]> {
  const init = (await page.evaluate(FOCUS_INIT_SNAPSHOT_SCRIPT)) as {
    focusableCount: number;
    isScrollable: boolean;
  };

  if (init.focusableCount === 0) {
    await page.evaluate(RESTORE_FOCUS_STATE_SCRIPT);
    return [];
  }

  const issues: CheckIssue[] = [];
  const missingIndicatorSeen = new Set<string>();
  const stickyOcclusionSeen = new Set<string>();
  const visitedOrder: string[] = [];
  const payload = JSON.stringify({ vpWidth: viewport.width, vpHeight: viewport.height });
  let issueSeq = 0;
  let maxScrollReached = 0;

  const recordReading = (reading: FocusStepReading | null) => {
    if (!reading) return;
    if (reading.scrollY > maxScrollReached) {
      maxScrollReached = reading.scrollY;
    }
    if (!reading.hasVisibleFocusIndicator && !missingIndicatorSeen.has(reading.selector) && missingIndicatorSeen.size < 3) {
      missingIndicatorSeen.add(reading.selector);
      issues.push({
        id: `focus-${++issueSeq}`,
        kind: "keyboard-focus",
        severity: "error",
        selector: reading.selector,
        summary: `No visible :focus-visible indicator on ${reading.selector}`,
        details: `Real keyboard Tab landed on ${reading.selector} (${reading.tagName}), but computed outline is "${reading.outline}" with no replacement box-shadow, border, or background focus state.`,
        metrics: {
          focusIssueType: "missing-indicator",
          outline: reading.outline,
        },
        box: reading.box,
        css: { outline: reading.outline },
        fixHint: `Restore a visible :focus-visible outline (e.g. outline: 2px solid #2563eb; outline-offset: 2px) on ${reading.selector}.`,
      });
    }

    if (reading.stickyBlocker && !stickyOcclusionSeen.has(reading.selector) && stickyOcclusionSeen.size < 3) {
      stickyOcclusionSeen.add(reading.selector);
      const b = reading.stickyBlocker;
      const edgeProp = b.isTopBar ? "scroll-padding-top / scroll-margin-top" : "scroll-padding-bottom / scroll-margin-bottom";
      issues.push({
        id: `focus-${++issueSeq}`,
        kind: "keyboard-focus",
        severity: "error",
        selector: reading.selector,
        summary: `Focused ${reading.selector} occluded (${b.overlapPercent}%) by ${b.blockerPosition} ${b.blockerSelector}`,
        details: `Keyboard Tab focus on ${reading.selector} sits behind ${b.blockerPosition} bar ${b.blockerSelector} (${b.blockerHeight}px tall, overlapping ${b.overlapPercent}% of the focused control).`,
        metrics: {
          focusIssueType: "sticky-occlusion",
          occludedByHeader: b.blockerSelector,
          blockerPosition: b.blockerPosition,
          blockerHeight: b.blockerHeight,
          overlapPercent: b.overlapPercent,
        },
        box: reading.box,
        css: { position: b.blockerPosition },
        fixHint: `Add ${edgeProp}: ${b.blockerHeight + 16}px on html / ${reading.selector} so keyboard focus clears ${b.blockerSelector}.`,
      });
    }
  };

  try {
    const forwardLimit = Math.min(maxTabs, Math.max(init.focusableCount, 1));
    let wrappedCount = 0;

    for (let step = 0; step < forwardLimit; step++) {
      await page.keyboard.press("Tab");
      const reading = (await page.evaluate(
        `${INSPECT_ACTIVE_FOCUS_SCRIPT}(${payload})`
      )) as FocusStepReading | null;
      if (!reading) continue;
      recordReading(reading);

      if (visitedOrder.includes(reading.selector)) {
        wrappedCount++;
        if (wrappedCount >= 2) break;
      } else {
        visitedOrder.push(reading.selector);
      }
    }

    // If the page scrolled while tabbing forward, send Shift+Tab presses back up
    if (init.isScrollable && maxScrollReached > 20) {
      const backSteps = Math.min(visitedOrder.length + 2, maxTabs);
      for (let step = 0; step < backSteps; step++) {
        await page.keyboard.press("Shift+Tab");
        const reading = (await page.evaluate(
          `${INSPECT_ACTIVE_FOCUS_SCRIPT}(${payload})`
        )) as FocusStepReading | null;
        recordReading(reading);
        if (stickyOcclusionSeen.size >= 3) break;
      }
    }

    // WCAG 2.4.11 real-Tab sticky-header scrollport check:
    // Position a focusable control just inside the top viewport band (behind any sticky/fixed header)
    // and press real Tab. With scroll-padding-top / scroll-margin-top Chromium scrolls it clear;
    // without it, the focused control stays occluded behind the sticky header!
    if (init.isScrollable && stickyOcclusionSeen.size === 0) {
      const setup = (await page.evaluate(FIND_STICKY_HEADER_TEST_TARGET_SCRIPT)) as {
        hasTarget: boolean;
      } | null;
      if (setup?.hasTarget) {
        await page.keyboard.press("Tab");
        const reading = (await page.evaluate(
          `${INSPECT_ACTIVE_FOCUS_SCRIPT}(${payload})`
        )) as FocusStepReading | null;
        recordReading(reading);
      }
    }
  } finally {
    await page.evaluate(RESTORE_FOCUS_STATE_SCRIPT);
  }

  return issues;
}
