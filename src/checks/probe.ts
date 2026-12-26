import type { Page } from "playwright-core";
import type {
  CheckIssue,
  IssueSeverity,
  LayoutMetrics,
  RuntimeLogEntry,
  ViewportSpec,
} from "../types.js";

export interface ProbeConfig {
  viewport: ViewportSpec;
  centerSelectors?: string[];
  centerTolerancePx?: number;
  clsThreshold?: number;
  touchTargetMinPx?: number;
  touchTargetSeverity?: IssueSeverity;
  checkTouchTargets?: boolean;
  runtimeLogs: RuntimeLogEntry[];
}

export interface ProbeResult {
  title: string;
  clsScore: number;
  layoutMetrics: LayoutMetrics;
  issues: CheckIssue[];
}

const CLS_INIT_SCRIPT = `(() => {
  window.__uiproofCls = 0;
  window.__uiproofClsEntries = [];
  try {
    const observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (!entry.hadRecentInput && typeof entry.value === "number") {
          window.__uiproofCls = (window.__uiproofCls || 0) + entry.value;
          window.__uiproofClsEntries.push({
            value: entry.value,
            startTime: entry.startTime,
          });
        }
      }
    });
    observer.observe({ type: "layout-shift", buffered: true });
  } catch (_) {}
})();`;

const DOM_PROBE_SCRIPT = `(({ vpWidth, vpHeight, checkTouchTargets, touchTargetMinPx, touchTargetSeverity, centerTolerance, extraCenters }) => {
  const issues = [];
  let issueSeq = 0;
  const nextId = (prefix) => prefix + "-" + (++issueSeq);

  function cssSelector(el) {
    if (el.id) return "#" + CSS.escape(el.id);
    const testId = el.getAttribute("data-testid") || el.getAttribute("data-uiproof");
    if (testId) return el.tagName.toLowerCase() + '[data-testid="' + testId + '"]';
    const classes = Array.from(el.classList)
      .filter((c) => !c.startsWith("uiproof-"))
      .slice(0, 2);
    const tag = el.tagName.toLowerCase();
    if (classes.length > 0) {
      return tag + "." + classes.map((c) => CSS.escape(c)).join(".");
    }
    const role = el.getAttribute("role");
    if (role) return tag + '[role="' + role + '"]';
    return tag;
  }

  function isVisible(el) {
    const style = window.getComputedStyle(el);
    if (
      style.display === "none" ||
      style.visibility === "hidden" ||
      parseFloat(style.opacity) === 0
    ) {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0.5 && rect.height > 0.5;
  }

  function snapshotCss(el) {
    const s = window.getComputedStyle(el);
    const out = {};
    if (s.position && s.position !== "static") out.position = s.position;
    if (s.transform && s.transform !== "none") out.transform = s.transform;
    if (s.translate && s.translate !== "none") out.translate = s.translate;
    if (s.overflow && s.overflow !== "visible") out.overflow = s.overflow;
    if (s.overflowX && s.overflowX !== "visible") out.overflowX = s.overflowX;
    if (s.zIndex && s.zIndex !== "auto") out.zIndex = s.zIndex;
    if (s.width) out.width = s.width;
    if (s.maxWidth && s.maxWidth !== "none") out.maxWidth = s.maxWidth;
    return out;
  }

  function toBox(rect) {
    return {
      x: Math.round(rect.left),
      y: Math.round(rect.top),
      width: Math.round(rect.width),
      height: Math.round(rect.height),
    };
  }

  // CHECK 1: Horizontal Overflow (scrollWidth > innerWidth / clientWidth)
  const docEl = document.documentElement;
  const docScrollW = Math.max(docEl.scrollWidth, document.body ? document.body.scrollWidth : 0);
  const docInnerW = window.innerWidth || vpWidth;
  const docClientW = docEl.clientWidth || docInnerW;
  const rootOverflowPx = Math.max(
    0,
    Math.round(Math.max(docScrollW - docClientW, docScrollW - docInnerW))
  );
  const layoutMetrics = {
    scrollWidth: Math.round(docScrollW),
    innerWidth: Math.round(docInnerW),
    clientWidth: Math.round(docClientW),
    horizontalOverflowPx: rootOverflowPx,
    hasHorizontalOverflow: rootOverflowPx > 2,
  };

  if (rootOverflowPx > 2) {
    const offenders = [];
    const allEls = document.querySelectorAll("body *");
    for (const el of allEls) {
      if (!isVisible(el)) continue;
      // Ignore fixed elements and their descendants (they don't expand documentElement.scrollWidth)
      let inFixed = false;
      let cur = el;
      while (cur && cur !== document.body && cur !== document.documentElement) {
        if (window.getComputedStyle(cur).position === "fixed") {
          inFixed = true;
          break;
        }
        cur = cur.parentElement;
      }
      if (inFixed) continue;
      const rect = el.getBoundingClientRect();
      const rightOverflow = rect.right - docClientW;
      const leftOverflow = -rect.left;
      const maxOut = Math.max(rightOverflow, leftOverflow);
      if (maxOut <= 2) continue;

      let clippedByScrollContainer = false;
      let anc = el.parentElement;
      while (anc && anc !== document.body && anc !== document.documentElement) {
        const as = window.getComputedStyle(anc);
        if (["hidden", "clip", "auto", "scroll"].includes(as.overflowX)) {
          const aRect = anc.getBoundingClientRect();
          if (aRect.right <= docClientW + 2 && aRect.left >= -2) {
            clippedByScrollContainer = true;
            break;
          }
        }
        anc = anc.parentElement;
      }
      if (clippedByScrollContainer) continue;

      offenders.push({ el, overflowPx: Math.round(maxOut), rect });
    }

    const specificOffenders = offenders
      .filter(
        (cand) =>
          !offenders.some(
            (other) =>
              other.el !== cand.el &&
              cand.el.contains(other.el) &&
              other.overflowPx >= cand.overflowPx - 4
          )
      )
      .sort((a, b) => b.overflowPx - a.overflowPx)
      .slice(0, 3);

    const primary = specificOffenders[0];
    const selector = primary ? cssSelector(primary.el) : "html";
    const box = primary
      ? toBox(primary.rect)
      : { x: 0, y: 0, width: docScrollW, height: Math.min(vpHeight, 120) };
    const css = primary
      ? snapshotCss(primary.el)
      : { overflowX: window.getComputedStyle(docEl).overflowX };

    issues.push({
      id: nextId("overflow"),
      kind: "horizontal-overflow",
      severity: "error",
      selector,
      summary: "Horizontal overflow +" + rootOverflowPx + "px at " + vpWidth + "px viewport",
      details:
        "Element " +
        selector +
        " extends " +
        (primary ? primary.overflowPx : rootOverflowPx) +
        "px past viewport right edge (scrollWidth=" +
        docScrollW +
        "px > clientWidth=" +
        docClientW +
        "px).",
      metrics: {
        overflowPx: rootOverflowPx,
        scrollWidth: docScrollW,
        innerWidth: docInnerW,
        clientWidth: docClientW,
      },
      box,
      css,
      fixHint:
        "Replace fixed width/min-width on " +
        selector +
        " with max-width: 100% / min-w-0 or wrap in an overflow-x-auto container.",
    });
  }

  // CHECK 2: Modal / Dialog Centering & Viewport Clipping
  const dialogSelectors = [
    '[role="dialog"]',
    '[role="alertdialog"]',
    "dialog[open]",
    "[data-uiproof-center]",
    '[aria-modal="true"]',
    ...extraCenters,
  ];
  const dialogCandidates = new Set();
  for (const sel of dialogSelectors) {
    try {
      for (const el of document.querySelectorAll(sel)) {
        if (!isVisible(el)) continue;
        const rect = el.getBoundingClientRect();
        const isFullScreenBackdrop =
          rect.width >= vpWidth - 4 && rect.height >= vpHeight - 4 && el.children.length > 0;
        if (isFullScreenBackdrop) {
          const innerPanel = Array.from(el.children).find((child) => {
            if (!isVisible(child)) return false;
            const cr = child.getBoundingClientRect();
            return cr.width < vpWidth - 8 || cr.height < vpHeight - 8;
          });
          if (innerPanel) {
            dialogCandidates.add(innerPanel);
            continue;
          }
        }
        dialogCandidates.add(el);
      }
    } catch (_) {}
  }

  const openDialogElements = Array.from(dialogCandidates);

  for (const dialog of openDialogElements) {
    const rect = dialog.getBoundingClientRect();
    const style = window.getComputedStyle(dialog);
    const elemCx = rect.left + rect.width / 2;
    const elemCy = rect.top + rect.height / 2;
    const dx = Math.round(elemCx - vpWidth / 2);
    const dy = Math.round(elemCy - vpHeight / 2);

    const clippedTop = Math.max(0, Math.round(-rect.top));
    const clippedLeft = Math.max(0, Math.round(-rect.left));
    const clippedRight = Math.max(0, Math.round(rect.right - vpWidth));
    const clippedBottom = Math.max(0, Math.round(rect.bottom - vpHeight));
    const isClipped = clippedTop > 2 || clippedLeft > 2 || clippedRight > 2 || clippedBottom > 2;
    const offCenter = Math.abs(dx) > centerTolerance || Math.abs(dy) > centerTolerance;

    if (offCenter || isClipped) {
      const sel = cssSelector(dialog);
      const nearHalfX = Math.abs(rect.left - vpWidth / 2) <= Math.max(24, rect.width * 0.15);
      const nearHalfY = Math.abs(rect.top - vpHeight / 2) <= Math.max(24, rect.height * 0.15);
      const hasMatrix = Boolean(style.transform && style.transform !== "none");
      const hasSeparateTranslate = Boolean(style.translate && style.translate !== "none");
      const transformConflict = nearHalfX || nearHalfY || (hasMatrix && hasSeparateTranslate);

      const clipReasons = [];
      if (clippedTop > 2) clipReasons.push("top -" + clippedTop + "px");
      if (clippedRight > 2) clipReasons.push("right +" + clippedRight + "px");
      if (clippedBottom > 2) clipReasons.push("bottom +" + clippedBottom + "px");
      if (clippedLeft > 2) clipReasons.push("left -" + clippedLeft + "px");

      const summaryParts = [];
      if (offCenter) {
        summaryParts.push(
          "off-center (dx:" + (dx >= 0 ? "+" : "") + dx + "px, dy:" + (dy >= 0 ? "+" : "") + dy + "px)"
        );
      }
      if (isClipped) summaryParts.push("clipped (" + clipReasons.join(", ") + ")");

      issues.push({
        id: nextId("modal"),
        kind: "modal-centering",
        severity: "error",
        selector: sel,
        summary: "Dialog " + sel + " " + summaryParts.join(" & "),
        details: transformConflict
          ? "Detected CSS transform/translate centering conflict on " +
            sel +
            ": box at (" +
            Math.round(rect.left) +
            ", " +
            Math.round(rect.top) +
            ") size " +
            Math.round(rect.width) +
            "×" +
            Math.round(rect.height) +
            ' with transform="' +
            style.transform +
            '".'
          : "Dialog " +
            sel +
            " bounding box (" +
            Math.round(rect.left) +
            ", " +
            Math.round(rect.top) +
            ", " +
            Math.round(rect.width) +
            "×" +
            Math.round(rect.height) +
            ") is not centered in " +
            vpWidth +
            "×" +
            vpHeight +
            " viewport.",
        metrics: {
          dx,
          dy,
          clippedRight,
          clippedBottom,
          clippedLeft,
          clippedTop,
          transformConflict,
        },
        box: toBox(rect),
        css: snapshotCss(dialog),
        fixHint: transformConflict
          ? "Center " +
            sel +
            " with a flex/grid viewport wrapper (fixed inset-0 flex items-center justify-center) instead of mixing left:50%/translate with CSS transform animations."
          : "Constrain max-width/max-height on " +
            sel +
            " and center within the viewport using fixed inset-0 flex items-center justify-center.",
      });
    }
  }

  // CHECK 3: Overflow-Hidden Clipping
  const clipCandidates = document.querySelectorAll(
    'button, a[href], input, select, [role="button"], h1, h2, h3, [data-uiproof-no-clip]'
  );
  let clipCount = 0;
  for (const el of clipCandidates) {
    if (clipCount >= 5) break;
    if (!isVisible(el)) continue;
    const rect = el.getBoundingClientRect();
    if (rect.bottom < 0 || rect.top > vpHeight) continue;

    const selfStyle = window.getComputedStyle(el);
    const isButtonLike =
      el.tagName === "BUTTON" || el.getAttribute("role") === "button" || el.tagName === "A";
    if (
      isButtonLike &&
      ["hidden", "clip"].includes(selfStyle.overflowX) &&
      selfStyle.textOverflow !== "ellipsis" &&
      el.scrollWidth > el.clientWidth + 6
    ) {
      const clippedPx = Math.round(el.scrollWidth - el.clientWidth);
      const sel = cssSelector(el);
      issues.push({
        id: nextId("clip"),
        kind: "overflow-clipping",
        severity: "error",
        selector: sel,
        summary: "Text clipped inside " + sel + " by " + clippedPx + "px",
        details:
          "Interactive element " +
          sel +
          " has overflow-x:" +
          selfStyle.overflowX +
          " with scrollWidth=" +
          el.scrollWidth +
          "px > clientWidth=" +
          el.clientWidth +
          "px.",
        metrics: { clippedPx },
        box: toBox(rect),
        css: snapshotCss(el),
        fixHint: "Allow wrapping, widen " + sel + ", or remove fixed width / overflow:hidden.",
      });
      clipCount++;
      continue;
    }

    let anc = el.parentElement;
    while (anc && anc !== document.body && anc !== document.documentElement) {
      const as = window.getComputedStyle(anc);
      const clipsX = as.overflowX === "hidden" || as.overflowX === "clip";
      const clipsY = as.overflowY === "hidden" || as.overflowY === "clip";
      if (clipsX || clipsY) {
        const aRect = anc.getBoundingClientRect();
        const cRight = clipsX ? Math.max(0, Math.round(rect.right - aRect.right)) : 0;
        const cLeft = clipsX ? Math.max(0, Math.round(aRect.left - rect.left)) : 0;
        const cBottom = clipsY ? Math.max(0, Math.round(rect.bottom - aRect.bottom)) : 0;
        const cTop = clipsY ? Math.max(0, Math.round(aRect.top - rect.top)) : 0;
        const maxClip = Math.max(cRight, cLeft, cBottom, cTop);

        if (maxClip > 6 && aRect.width > 12 && aRect.height > 12 && selfStyle.textOverflow !== "ellipsis") {
          const sel = cssSelector(el);
          const ancSel = cssSelector(anc);
          issues.push({
            id: nextId("clip"),
            kind: "overflow-clipping",
            severity: "error",
            selector: sel,
            summary: sel + " clipped by ancestor " + ancSel + " (" + maxClip + "px)",
            details:
              "Element " +
              sel +
              " overflows its overflow:" +
              as.overflow +
              " ancestor " +
              ancSel +
              " by " +
              maxClip +
              "px (right:" +
              cRight +
              ", bottom:" +
              cBottom +
              ", left:" +
              cLeft +
              ", top:" +
              cTop +
              ").",
            metrics: { clippedPx: maxClip, ancestor: ancSel },
            box: toBox(rect),
            css: snapshotCss(anc),
            fixHint:
              "Increase height/width or change overflow:hidden to overflow:visible/auto on " + ancSel + ".",
          });
          clipCount++;
          break;
        }
      }
      anc = anc.parentElement;
    }
  }

  // CHECK 4: Z-Index / Pointer Occlusion
  const interactiveEls = document.querySelectorAll(
    'button:not([disabled]), a[href], input:not([type="hidden"]):not([disabled]), select:not([disabled]), [role="button"]'
  );
  let occlusionCount = 0;
  for (const el of interactiveEls) {
    if (occlusionCount >= 5) break;
    if (!isVisible(el)) continue;
    const style = window.getComputedStyle(el);
    if (style.pointerEvents === "none") continue;

    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    if (cx < 2 || cy < 2 || cx > vpWidth - 2 || cy > vpHeight - 2) continue;

    if (openDialogElements.length > 0) {
      const insideDialog = openDialogElements.some((d) => d.contains(el));
      if (!insideDialog) {
        const hitsCheck = document.elementsFromPoint(cx, cy);
        const top = hitsCheck[0];
        if (
          top &&
          (openDialogElements.some((d) => d.contains(top) || top.contains(d)) ||
            top.hasAttribute("data-uiproof-backdrop") ||
            top.getAttribute("role") === "presentation" ||
            /backdrop|overlay|scrim/i.test(String(top.className || "")))
        ) {
          continue;
        }
      }
    }

    const hits = document.elementsFromPoint(cx, cy);
    const topEl = hits[0];
    if (!topEl) continue;

    const isSelfOrRelated = topEl === el || el.contains(topEl) || topEl.contains(el);
    if (!isSelfOrRelated) {
      const sel = cssSelector(el);
      const blockerSel = cssSelector(topEl);
      const blockerStyle = window.getComputedStyle(topEl);
      const elZ = style.zIndex;
      const blockerZ = blockerStyle.zIndex;

      issues.push({
        id: nextId("occlusion"),
        kind: "pointer-occlusion",
        severity: "error",
        selector: sel,
        summary: sel + " click occluded by " + blockerSel,
        details:
          "Center point (" +
          Math.round(cx) +
          ", " +
          Math.round(cy) +
          ") of interactive " +
          sel +
          " (z-index:" +
          elZ +
          ") hits " +
          blockerSel +
          " (z-index:" +
          blockerZ +
          ", pointer-events:" +
          blockerStyle.pointerEvents +
          ") instead.",
        metrics: {
          cx: Math.round(cx),
          cy: Math.round(cy),
          occludedBy: blockerSel,
          targetZIndex: elZ,
          blockerZIndex: blockerZ,
        },
        box: toBox(rect),
        css: snapshotCss(topEl),
        fixHint:
          "Add pointer-events: none to decorative overlay " +
          blockerSel +
          ", or raise z-index on " +
          sel +
          " above " +
          blockerSel +
          ".",
      });
      occlusionCount++;
    }
  }

  // CHECK 6a: Broken Media
  const imgs = document.querySelectorAll("img");
  for (const img of imgs) {
    const style = window.getComputedStyle(img);
    if (style.display === "none" || style.visibility === "hidden") continue;
    if (img.complete && img.naturalWidth === 0) {
      const sel = cssSelector(img);
      const rect = img.getBoundingClientRect();
      issues.push({
        id: nextId("media"),
        kind: "broken-media",
        severity: "error",
        selector: sel,
        summary: "Broken image " + sel + " (naturalWidth=0)",
        details: 'Image src="' + (img.getAttribute("src") || "") + '" failed to load (naturalWidth=0).',
        metrics: { src: img.getAttribute("src") || "" },
        box: rect.width > 0 && rect.height > 0 ? toBox(rect) : undefined,
        fixHint: "Verify image path/URL and asset availability for " + sel + ".",
      });
    }
  }

  // CHECK 7: Small Touch Targets (Mobile / Touch Widths) & Sibling Text Overlap
  if (checkTouchTargets) {
    let smallTargetCount = 0;
    const maxTouchIssues = touchTargetMinPx >= 44 ? 6 : 3;
    for (const el of interactiveEls) {
      if (smallTargetCount >= maxTouchIssues) break;
      if (!isVisible(el)) continue;
      const rect = el.getBoundingClientRect();
      if (rect.bottom < 0 || rect.top > vpHeight) continue;
      if (el.tagName === "A" && el.parentElement && el.parentElement.tagName === "P") continue;
      const wPx = Math.round(rect.width);
      const hPx = Math.round(rect.height);
      const minDim = Math.min(wPx, hPx);
      if (wPx < touchTargetMinPx || hPx < touchTargetMinPx) {
        const sel = cssSelector(el);
        issues.push({
          id: nextId("touch"),
          kind: "touch-target-or-overlap",
          severity: touchTargetSeverity || "warning",
          selector: sel,
          summary:
            "Small mobile touch target " +
            sel +
            " (" +
            wPx +
            "×" +
            hPx +
            "px < " +
            touchTargetMinPx +
            "×" +
            touchTargetMinPx +
            "px)",
          details:
            "Interactive control " +
            sel +
            " measures " +
            wPx +
            "×" +
            hPx +
            "px (min dimension " +
            minDim +
            "px < " +
            touchTargetMinPx +
            "px) on touch viewport (" +
            vpWidth +
            "px).",
          metrics: {
            width: wPx,
            height: hPx,
            minDimPx: minDim,
            requiredPx: touchTargetMinPx,
            undersizedTouchTarget: true,
          },
          box: toBox(rect),
          fixHint:
            "Increase padding or min-width/min-height to at least " +
            touchTargetMinPx +
            "×" +
            touchTargetMinPx +
            "px on " +
            sel +
            ".",
        });
        smallTargetCount++;
      }
    }
  }

  const textEls = Array.from(
    document.querySelectorAll("h1, h2, h3, h4, p, button, a, label, span")
  ).filter((el) => {
    if (!isVisible(el)) return false;
    if (el.children.length > 0) return false;
    return (el.textContent ? el.textContent.trim().length : 0) > 0;
  });

  const byParent = new Map();
  for (const el of textEls) {
    if (!el.parentElement) continue;
    const list = byParent.get(el.parentElement) || [];
    list.push(el);
    byParent.set(el.parentElement, list);
  }

  let overlapCount = 0;
  for (const siblings of byParent.values()) {
    if (overlapCount >= 3) break;
    if (siblings.length < 2 || siblings.length > 30) continue;
    for (let i = 0; i < siblings.length && overlapCount < 3; i++) {
      for (let j = i + 1; j < siblings.length && overlapCount < 3; j++) {
        const a = siblings[i];
        const b = siblings[j];
        const ra = a.getBoundingClientRect();
        const rb = b.getBoundingClientRect();
        const xOv = Math.max(0, Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left));
        const yOv = Math.max(0, Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top));
        if (xOv <= 4 || yOv <= 6) continue;
        const minArea = Math.min(ra.width * ra.height, rb.width * rb.height);
        const ratio = minArea > 0 ? (xOv * yOv) / minArea : 0;
        if (ratio > 0.25) {
          const selA = cssSelector(a);
          const selB = cssSelector(b);
          issues.push({
            id: nextId("overlap"),
            kind: "touch-target-or-overlap",
            severity: "error",
            selector: selA,
            summary:
              "Text overlap between " + selA + " and " + selB + " (" + Math.round(ratio * 100) + "%)",
            details:
              "Sibling text elements " +
              selA +
              " and " +
              selB +
              " collide by " +
              Math.round(xOv) +
              "×" +
              Math.round(yOv) +
              "px.",
            metrics: { overlapPercent: Math.round(ratio * 100), otherSelector: selB },
            box: toBox(ra),
            fixHint:
              "Add gap/margin or remove negative margins/absolute overlap between " +
              selA +
              " and " +
              selB +
              ".",
          });
          overlapCount++;
        }
      }
    }
  }

  const clsScore = Number((window.__uiproofCls || 0).toFixed(4));
  return {
    title: document.title || "",
    clsScore,
    layoutMetrics,
    issues,
  };
})`;

/**
 * Installs a buffered CLS PerformanceObserver before document scripts execute.
 */
export async function installClsObserver(page: Page): Promise<void> {
  await page.addInitScript(CLS_INIT_SCRIPT);
}

/**
 * Runs deterministic geometric & DOM runtime checks directly inside the active page.
 */
export async function runDomProbe(page: Page, config: ProbeConfig): Promise<ProbeResult> {
  const centerTolerancePx = config.centerTolerancePx ?? 16;
  const clsThreshold = config.clsThreshold ?? 0.1;
  const extraCenterSelectors = config.centerSelectors ?? [];
  const touchTargetMinPx = config.touchTargetMinPx ?? 32;
  const touchTargetSeverity = config.touchTargetSeverity ?? "warning";
  const checkTouchTargets =
    config.checkTouchTargets ?? Boolean(config.viewport.isMobile || config.viewport.width <= 500);

  const payload = {
    vpWidth: config.viewport.width,
    vpHeight: config.viewport.height,
    checkTouchTargets,
    touchTargetMinPx,
    touchTargetSeverity,
    centerTolerance: centerTolerancePx,
    extraCenters: extraCenterSelectors,
  };

  const raw = (await page.evaluate(
    `${DOM_PROBE_SCRIPT}(${JSON.stringify(payload)})`
  )) as ProbeResult;

  const issues: CheckIssue[] = [...raw.issues];

  // CHECK 5: CLS threshold
  if (raw.clsScore > clsThreshold) {
    issues.push({
      id: "cls-1",
      kind: "cls",
      severity: "error",
      selector: "document",
      summary: `High Cumulative Layout Shift (CLS=${raw.clsScore.toFixed(3)} > ${clsThreshold})`,
      details: `Measured unexpected layout shift score of ${raw.clsScore.toFixed(4)} during load and interaction.`,
      metrics: { clsScore: raw.clsScore, threshold: clsThreshold },
      fixHint: `Reserve explicit width/height or aspect-ratio for async media, fonts, and dynamic banners.`,
    });
  }

  // CHECK 6b: Console / Page / HTTP Errors
  for (let i = 0; i < config.runtimeLogs.length; i++) {
    const entry = config.runtimeLogs[i]!;
    issues.push({
      id: `runtime-${i + 1}`,
      kind: "runtime-error",
      severity: "error",
      selector: entry.url || "window",
      summary:
        entry.level === "http-error"
          ? `HTTP ${entry.status ?? "4xx/5xx"} on ${entry.url ?? "resource"}`
          : `${entry.level}: ${entry.message.slice(0, 100)}`,
      details: entry.message,
      metrics: {
        level: entry.level,
        ...(entry.status !== undefined ? { status: entry.status } : {}),
      },
      fixHint: `Inspect browser console / network failure and fix the failing script or endpoint.`,
    });
  }

  return {
    title: raw.title,
    clsScore: raw.clsScore,
    layoutMetrics: raw.layoutMetrics,
    issues,
  };
}
