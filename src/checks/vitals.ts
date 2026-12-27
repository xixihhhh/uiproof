import type { Page } from "playwright-core";
import type { VitalsOptions, WebVitals } from "../types.js";

export function resolveVitals(options: VitalsOptions) {
  const threshold = options.maxCls ?? options.clsThreshold ?? 0.1;
  const enabled = options.vitals === true || options.maxCls !== undefined;
  const wait = options.vitalsWaitMs ?? 1000;
  if (options.vitals !== undefined && typeof options.vitals !== "boolean") {
    throw new Error("vitals must be true or false.");
  }
  if (!Number.isFinite(threshold) || threshold < 0) {
    throw new Error("--max-cls must be a finite, non-negative number.");
  }
  if (!Number.isInteger(wait) || wait < 0 || wait > 60_000) {
    throw new Error("vitalsWaitMs must be an integer from 0 to 60000.");
  }
  return { enabled, threshold, wait };
}

// This script runs in a fresh document, before the page can schedule its first layout.
// Capture rectangles immediately. LayoutShiftAttribution.node can disappear by the checkpoint.
const INIT = `(full => {
  const state = {
    cls: 0, shifts: [], shiftCount: 0, excludedRecentInput: 0, lcpMs: null,
    longTasks: { count: 0, totalMs: 0, longestMs: 0 }, supported: []
  };
  const observers = [];
  const describe = node => {
    let el = node instanceof Element ? node : node?.parentElement;
    if (!el) return "document";
    const parts = [];
    while (el && parts.length < 5) {
      if (el.id && /^[a-z][a-z0-9_-]{0,60}$/i.test(el.id)) {
        parts.unshift("#" + el.id);
        break;
      }
      let i = 1;
      for (let sibling = el.previousElementSibling; sibling; sibling = sibling.previousElementSibling) i++;
      parts.unshift(el.localName + ":nth-child(" + i + ")");
      el = el.parentElement;
    }
    return parts.join(" > ");
  };
  const rect = r => ({ x: r.x, y: r.y, width: r.width, height: r.height });
  let first = 0, last = -Infinity, score = 0;
  let burst = [];
  function observe(type, consume) {
    if (!globalThis.PerformanceObserver?.supportedEntryTypes?.includes(type)) return;
    const observer = new PerformanceObserver(list => list.getEntries().forEach(consume));
    observer.observe({ type, buffered: true });
    observers.push(() => observer.takeRecords().forEach(consume));
    state.supported.push(type);
  }
  observe("layout-shift", entry => {
    if (entry.hadRecentInput) {
      state.excludedRecentInput++;
      return;
    }
    const { startTime, value } = entry;
    if (!(value > 0)) return;
    // CLS is the largest session window, with gaps <1s and duration <5s.
    if (startTime - last >= 1000 || startTime - first >= 5000) {
      first = startTime;
      score = 0;
      burst = [];
    }
    last = startTime;
    score += value;
    state.shiftCount++;
    if (full) {
      const sources = Array.from(entry.sources || [], s => ({
        selector: describe(s.node), previousRect: rect(s.previousRect), currentRect: rect(s.currentRect),
        dx: s.currentRect.x - s.previousRect.x, dy: s.currentRect.y - s.previousRect.y
      }));
      burst.push({ startTime, value, sources });
      burst.sort((a, b) => b.value - a.value);
      if (burst.length > 10) burst.pop();
    }
    if (score > state.cls) {
      state.cls = score;
      state.shifts = burst.slice();
    }
  });
  if (full) {
    observe("largest-contentful-paint", e => {
      state.lcpMs = e.startTime;
      state.lcpSelector = describe(e.element);
    });
    observe("longtask", e => {
      state.longTasks.count++;
      state.longTasks.totalMs += e.duration;
      state.longTasks.longestMs = Math.max(state.longTasks.longestMs, e.duration);
    });
  }
  Object.defineProperty(window, "__uiproofVitals", { value: () => {
    observers.forEach(drain => drain());
    return { ...state, observedMs: performance.now() };
  } });
})`;

export async function installVitalsObserver(page: Page, full: boolean): Promise<void> {
  await page.addInitScript(`${INIT}(${full})`);
}

export async function readVitals(page: Page, maxCls: number, full: boolean): Promise<WebVitals> {
  const snapshot = await page.evaluate<Omit<WebVitals, "maxCls">>("window.__uiproofVitals?.()");
  if (!snapshot || (full && !snapshot.supported.includes("layout-shift"))) {
    throw new Error("This browser cannot measure layout shifts. Try a recent Chrome or Chromium.");
  }
  return { ...snapshot, maxCls };
}
