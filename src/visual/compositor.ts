import fs from "node:fs";
import path from "node:path";
import type { Browser } from "playwright-core";
import type { CheckIssue, DiffReport, ViewportDiffResult } from "../types.js";

const BRAND_MARK_SVG = `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">
  <path d="M3 8V4.5A1.5 1.5 0 0 1 4.5 3H8M16 3h3.5A1.5 1.5 0 0 1 21 4.5V8M21 16v3.5a1.5 1.5 0 0 1-1.5 1.5H16M8 21H4.5A1.5 1.5 0 0 1 3 19.5V16" stroke="#FAFAFA" stroke-width="1.75" stroke-linecap="square"/>
  <path d="M12 7v2.5M12 14.5V17M7 12h2.5M14.5 12H17" stroke="#A1A1AA" stroke-width="1.5" stroke-linecap="square"/>
  <circle cx="12" cy="12" r="2" fill="#EF4444"/>
</svg>`;

const SHIELD_ICON_SVG = `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
  <path d="M8 1.5L2.5 3.75V7.8c0 3.35 2.35 5.8 5.5 6.7 3.15-.9 5.5-3.35 5.5-6.7V3.75L8 1.5Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>
  <path d="M5.75 8.1l1.55 1.55 3.1-3.3" stroke="currentColor" stroke-width="1.4" stroke-linecap="square" stroke-linejoin="round"/>
</svg>`;

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function buildCalloutLabel(issue: CheckIssue): string {
  const m = issue.metrics ?? {};
  switch (issue.kind) {
    case "modal-centering": {
      const dx = typeof m.dx === "number" ? `${m.dx >= 0 ? "+" : ""}${m.dx}px` : "";
      const dy = typeof m.dy === "number" ? `${m.dy >= 0 ? "+" : ""}${m.dy}px` : "";
      const clipped =
        (typeof m.clippedRight === "number" && m.clippedRight > 2) ||
        (typeof m.clippedBottom === "number" && m.clippedBottom > 2) ||
        (typeof m.clippedLeft === "number" && m.clippedLeft > 2) ||
        (typeof m.clippedTop === "number" && m.clippedTop > 2);
      return `OFF-CENTER dx:${dx} dy:${dy}${clipped ? " · CLIPPED" : ""}`;
    }
    case "horizontal-overflow":
      return `OVERFLOW +${m.overflowPx ?? "?"}px`;
    case "pointer-occlusion":
      return `OCCLUDED by ${String(m.occludedBy ?? "overlay")}`;
    case "wcag-contrast":
      return `WCAG ${m.ratio ?? "?"}:1 (<${m.requiredRatio ?? 4.5}:1)`;
    case "keyboard-focus":
      return m.occludedByHeader
        ? `FOCUS OCCLUDED by ${String(m.occludedByHeader)}`
        : "NO FOCUS RING";
    case "font-load":
      return `FONT FAIL ${String(m.failedFamily ?? "")}`.trim();
    case "overflow-clipping":
      return `CLIPPED ${m.clippedPx ?? "?"}px`;
    case "broken-media":
      return "BROKEN IMG";
    case "cls":
      return `CLS ${m.clsScore ?? "?"}`;
    case "touch-target-or-overlap":
      return m.minDimPx !== undefined ? `TARGET ${m.minDimPx}px` : "TEXT OVERLAP";
    case "stress-regression":
      return "STRESS OVERFLOW";
    default:
      return issue.kind.toUpperCase();
  }
}

function renderAnnotationSvg(
  issues: CheckIssue[],
  vpWidth: number,
  vpHeight: number,
  mode: "fail" | "pass"
): string {
  if (mode === "pass") {
    const sw = Math.max(2, Math.round(vpWidth * 0.0028));
    return `
      <svg class="annot-svg" viewBox="0 0 ${vpWidth} ${vpHeight}" preserveAspectRatio="none">
        <rect x="6" y="6" width="${vpWidth - 12}" height="${vpHeight - 12}" rx="4"
          fill="none" stroke="#22C55E" stroke-width="${sw}"
          stroke-dasharray="8 6" opacity="0.65" />
      </svg>
    `;
  }

  const boxed = issues.filter(
    (i) =>
      i.box &&
      i.box.width > 0 &&
      i.box.height > 0 &&
      i.box.y < vpHeight - 8 &&
      i.box.y + i.box.height > 4
  );
  if (!boxed.length) return "";

  const ordered: CheckIssue[] = [];
  const seenKinds = new Set<string>();
  const rest: CheckIssue[] = [];
  for (const item of boxed) {
    if (!seenKinds.has(item.kind)) {
      seenKinds.add(item.kind);
      ordered.push(item);
    } else {
      rest.push(item);
    }
  }
  const toDraw = [...ordered, ...rest].slice(0, 6);

  const strokeW = Math.max(3, Math.round(vpWidth * 0.003));
  const fontSize = Math.max(14, Math.round(vpWidth * 0.015));
  const padX = Math.round(fontSize * 0.56);
  const labelH = Math.round(fontSize * 1.72);

  const placedLabels: Array<{ x: number; y: number; w: number; h: number }> = [];
  const seenLabels = new Set<string>();

  const elements = toDraw
    .map((issue) => {
      const raw = issue.box!;
      const x = Math.max(4, Math.min(raw.x, vpWidth - 28));
      const y = Math.max(4, Math.min(raw.y, vpHeight - 28));
      const w = Math.max(24, Math.min(raw.x + raw.width, vpWidth - 4) - x);
      const h = Math.max(24, Math.min(raw.y + raw.height, vpHeight - 4) - y);

      const label = buildCalloutLabel(issue);
      const rectSvg = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="rgba(220, 38, 38, 0.13)" stroke="#DC2626" stroke-width="${strokeW}" />`;

      if (seenLabels.has(label)) {
        return `<g>${rectSvg}</g>`;
      }
      seenLabels.add(label);

      const approxTextW = Math.min(vpWidth - 20, Math.round(label.length * fontSize * 0.61 + padX * 2));
      const labelX = Math.max(8, Math.min(x, vpWidth - approxTextW - 8));
      let labelY = y - labelH - 8 >= 8 ? y - labelH - 8 : Math.min(y + 8, vpHeight - labelH - 8);

      for (let attempt = 0; attempt < 5; attempt++) {
        const collides = placedLabels.some(
          (p) =>
            labelX < p.x + p.w + 4 &&
            labelX + approxTextW + 4 > p.x &&
            labelY < p.y + p.h + 4 &&
            labelY + labelH + 4 > p.y
        );
        if (!collides) break;
        labelY = Math.min(vpHeight - labelH - 8, labelY + labelH + 6);
      }
      placedLabels.push({ x: labelX, y: labelY, w: approxTextW, h: labelH });

      return `
        <g>
          ${rectSvg}
          <rect x="${labelX}" y="${labelY}" width="${approxTextW}" height="${labelH}" rx="3"
            fill="#DC2626" stroke="#FCA5A5" stroke-width="1" />
          <text x="${labelX + padX}" y="${labelY + Math.round(labelH * 0.68)}"
            fill="#FFFFFF" font-family="ui-monospace, SFMono-Regular, Menlo, monospace"
            font-size="${fontSize}" font-weight="700">${escapeHtml(label)}</text>
        </g>
      `;
    })
    .join("");

  return `<svg class="annot-svg" viewBox="0 0 ${vpWidth} ${vpHeight}" preserveAspectRatio="none">${elements}</svg>`;
}

function renderRowHtml(cmp: ViewportDiffResult, rowIndex: number): string {
  const beforeSrc = cmp.before.screenshotBase64
    ? `data:image/png;base64,${cmp.before.screenshotBase64}`
    : "";
  const afterSrc = cmp.after.screenshotBase64
    ? `data:image/png;base64,${cmp.after.screenshotBase64}`
    : "";
  const diffSrc = cmp.diffImageBase64
    ? `data:image/png;base64,${cmp.diffImageBase64}`
    : "";

  const isMobile = cmp.viewport.width <= 500;
  const aspectStyle = `aspect-ratio: ${cmp.viewport.width} / ${cmp.viewport.height};`;
  const frameClass = isMobile ? "frame-box frame-mobile" : "frame-box frame-desktop";

  const beforeFailCount = cmp.before.issues.filter((i) => i.severity === "error").length;
  const afterFailCount = cmp.after.issues.filter((i) => i.severity === "error").length;
  const seqNum = String(rowIndex + 1).padStart(2, "0");
  const stepText = cmp.checkpointName ? `${cmp.checkpointName} · ${cmp.stepLabel}` : cmp.stepLabel;

  const chipsHtml = [
    ...cmp.fixedIssues.map(
      (i) =>
        `<span class="delta-chip chip-fixed">FIXED · ${escapeHtml(i.kind)} · ${escapeHtml(i.selector)}</span>`
    ),
    ...cmp.remainingIssues.map(
      (i) =>
        `<span class="delta-chip chip-open">OPEN · ${escapeHtml(i.kind)} · ${escapeHtml(i.selector)}</span>`
    ),
    ...cmp.newIssues.map(
      (i) =>
        `<span class="delta-chip chip-open">NEW · ${escapeHtml(i.kind)} · ${escapeHtml(i.selector)}</span>`
    ),
  ].join("");

  return `
    <section class="vp-row">
      <div class="vp-header">
        <div class="vp-title-group">
          <span class="vp-seq">${seqNum}</span>
          <span class="vp-badge">${escapeHtml(cmp.viewport.name.toUpperCase())}</span>
          <span class="vp-dim">${cmp.viewport.width}×${cmp.viewport.height}</span>
          <span class="vp-divider">/</span>
          <span class="vp-step">${escapeHtml(stepText)}</span>
        </div>
        <div class="vp-metrics">
          ${cmp.maskedPixels ? `<span class="metric-cell">${cmp.maskedPixels.toLocaleString()} PX MASKED</span>` : ""}
          <span class="metric-cell">${cmp.diffPercent}% PX DIFF</span>
          <span class="metric-cell ${afterFailCount === 0 ? "cell-pass" : "cell-fail"}">
            ${beforeFailCount} ERR → ${afterFailCount} ERR
          </span>
        </div>
      </div>

      <div class="panels-grid ${isMobile ? "panels-mobile" : ""}">
        <div class="panel">
          <div class="panel-label">
            <span class="dot dot-fail"></span>
            <span class="panel-name">BEFORE</span>
            <span class="panel-sub text-fail">${beforeFailCount} FAILING</span>
          </div>
          <div class="${frameClass}" style="${aspectStyle}">
            ${beforeSrc ? `<img src="${beforeSrc}" alt="Before" />` : ""}
            ${renderAnnotationSvg(cmp.before.issues, cmp.viewport.width, cmp.viewport.height, "fail")}
          </div>
        </div>

        <div class="panel">
          <div class="panel-label">
            <span class="dot ${afterFailCount === 0 ? "dot-pass" : "dot-fail"}"></span>
            <span class="panel-name">AFTER</span>
            <span class="panel-sub ${afterFailCount === 0 ? "text-pass" : "text-fail"}">
              ${afterFailCount === 0 ? "VERIFIED ±0PX" : `${afterFailCount} OPEN`}
            </span>
          </div>
          <div class="${frameClass}" style="${aspectStyle}">
            ${afterSrc ? `<img src="${afterSrc}" alt="After" />` : ""}
            ${renderAnnotationSvg(
              cmp.after.issues,
              cmp.viewport.width,
              cmp.viewport.height,
              afterFailCount === 0 ? "pass" : "fail"
            )}
          </div>
        </div>

        <div class="panel">
          <div class="panel-label">
            <span class="dot dot-diff"></span>
            <span class="panel-name">PIXEL DIFF</span>
            <span class="panel-sub">${cmp.diffPixels.toLocaleString()} PX (${cmp.diffPercent}%)</span>
          </div>
          <div class="${frameClass}" style="${aspectStyle}">
            ${diffSrc ? `<img src="${diffSrc}" alt="Pixel diff" />` : ""}
          </div>
        </div>
      </div>

      ${chipsHtml ? `<div class="delta-strip">${chipsHtml}</div>` : ""}
    </section>
  `;
}

export function buildProofStripHtml(report: DiffReport, title?: string): string {
  const verdictText = report.passed
    ? report.totalFixed > 0
      ? `PASS · ${report.totalFixed} VERIFIED FIXED`
      : "PASS · 0 REGRESSIONS"
    : `FAIL · ${report.totalRemaining + report.totalNew} OPEN`;

  const rowsHtml = report.comparisons.map((cmp, idx) => renderRowHtml(cmp, idx)).join("");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 1440px;
    background: #09090B;
    color: #FAFAFA;
    font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    padding: 24px;
    font-variant-numeric: tabular-nums;
    -webkit-font-smoothing: antialiased;
  }
  .sheet {
    position: relative;
    background: #111113;
    border: 1px solid #27272A;
    border-radius: 6px;
    overflow: hidden;
  }
  .header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 18px 24px;
    background: #09090B;
    border-bottom: 1px solid #27272A;
    gap: 16px;
  }
  .brand-row {
    display: flex;
    align-items: center;
    gap: 14px;
  }
  .brand-mark {
    width: 34px;
    height: 34px;
    border: 1px solid #27272A;
    border-radius: 4px;
    background: #111113;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .brand-title {
    font-size: 16px;
    font-weight: 700;
    letter-spacing: -0.025em;
    color: #FAFAFA;
  }
  .brand-sub {
    font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 10.5px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #A1A1AA;
    margin-top: 2px;
  }
  .header-pills {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
    justify-content: flex-end;
  }
  .shield-pill {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding: 6px 11px;
    border-radius: 4px;
    background: #18181B;
    border: 1px solid #27272A;
    color: #D4D4D8;
    font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 11px;
    font-weight: 500;
  }
  .shield-pill svg { color: #22C55E; flex-shrink: 0; }
  .verdict-pill {
    padding: 6px 12px;
    border-radius: 4px;
    font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.06em;
  }
  .verdict-pass {
    background: rgba(34, 197, 94, 0.12);
    border: 1px solid rgba(34, 197, 94, 0.42);
    color: #4ADE80;
  }
  .verdict-fail {
    background: rgba(239, 68, 68, 0.14);
    border: 1px solid rgba(239, 68, 68, 0.45);
    color: #F87171;
  }
  .vp-row {
    padding: 20px 24px 22px;
    border-bottom: 1px solid #27272A;
    background: #111113;
  }
  .vp-row:last-child { border-bottom: 0; }
  .vp-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 14px;
  }
  .vp-title-group {
    display: flex;
    align-items: center;
    gap: 10px;
    font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
  }
  .vp-seq {
    font-size: 11px;
    color: #A1A1AA;
  }
  .vp-badge {
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.08em;
    color: #FAFAFA;
    background: #18181B;
    border: 1px solid #27272A;
    padding: 3px 8px;
    border-radius: 3px;
  }
  .vp-dim {
    font-size: 12px;
    font-weight: 600;
    color: #E4E4E7;
  }
  .vp-divider { color: #52525B; font-size: 12px; }
  .vp-step {
    font-size: 11.5px;
    color: #A1A1AA;
  }
  .vp-metrics {
    display: inline-flex;
    border: 1px solid #27272A;
    border-radius: 4px;
    overflow: hidden;
    background: #09090B;
  }
  .metric-cell {
    font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 11px;
    font-weight: 600;
    padding: 4px 10px;
    color: #A1A1AA;
    border-right: 1px solid #27272A;
  }
  .metric-cell:last-child { border-right: 0; }
  .cell-pass { color: #4ADE80; background: rgba(34, 197, 94, 0.08); }
  .cell-fail { color: #F87171; background: rgba(239, 68, 68, 0.1); }
  .panels-grid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 16px;
  }
  .panels-mobile {
    grid-template-columns: repeat(3, 276px);
    justify-content: center;
    gap: 32px;
  }
  .panel {
    display: flex;
    flex-direction: column;
    gap: 7px;
  }
  .panel-label {
    display: flex;
    align-items: center;
    gap: 7px;
    font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 10.5px;
    letter-spacing: 0.08em;
    color: #A1A1AA;
  }
  .panel-name { font-weight: 700; color: #E4E4E7; }
  .panel-sub {
    margin-left: auto;
    font-weight: 600;
    font-size: 10.5px;
    letter-spacing: 0.04em;
    color: #A1A1AA;
  }
  .text-pass { color: #4ADE80; }
  .text-fail { color: #F87171; }
  .dot {
    width: 7px;
    height: 7px;
    border-radius: 999px;
  }
  .dot-fail { background: #EF4444; }
  .dot-pass { background: #22C55E; }
  .dot-diff { background: #D97706; }
  .frame-box {
    position: relative;
    width: 100%;
    border-radius: 4px;
    overflow: hidden;
    background: #09090B;
    border: 1px solid #27272A;
  }
  .frame-mobile {
    border-radius: 14px;
    border: 1.5px solid #3F3F46;
  }
  .frame-box img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .annot-svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }
  .delta-strip {
    display: flex;
    flex-wrap: wrap;
    gap: 7px;
    margin-top: 14px;
    padding-top: 12px;
    border-top: 1px solid #1E1E22;
  }
  .delta-chip {
    font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 10.5px;
    font-weight: 600;
    padding: 4px 9px;
    border-radius: 3px;
  }
  .chip-fixed {
    background: rgba(34, 197, 94, 0.08);
    border: 1px solid rgba(34, 197, 94, 0.32);
    color: #86EFAC;
  }
  .chip-open {
    background: rgba(239, 68, 68, 0.1);
    border: 1px solid rgba(239, 68, 68, 0.36);
    color: #FCA5A5;
  }
  .footer {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 12px 24px;
    background: #09090B;
    border-top: 1px solid #27272A;
    font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 10.5px;
    letter-spacing: 0.05em;
    color: #A1A1AA;
  }
</style>
</head>
<body>
  <div class="sheet">
    <header class="header">
      <div class="brand-row">
        <div class="brand-mark">${BRAND_MARK_SVG}</div>
        <div>
          <div class="brand-title">${escapeHtml(title || "uiproof / Interactive Visual Proof Strip")}</div>
          <div class="brand-sub">Geometric · WCAG AA · Focus · Privacy Proof Gate · Zero Cloud Uploads</div>
        </div>
      </div>
      <div class="header-pills">
        <span class="shield-pill">${SHIELD_ICON_SVG}<span>${escapeHtml(report.privacySummary.summary)}</span></span>
        <span class="verdict-pill ${report.passed ? "verdict-pass" : "verdict-fail"}">${escapeHtml(verdictText)}</span>
      </div>
    </header>

    <main>
      ${rowsHtml}
    </main>

    <footer class="footer">
      <span>GENERATED LOCALLY · UIPROOF v${escapeHtml(report.version)} · POST-PIXELLEAK SHIELD ACTIVE</span>
      <span>${escapeHtml(report.timestamp.slice(0, 19).replace("T", " "))} UTC</span>
    </footer>
  </div>
</body>
</html>`;
}

/**
 * Renders the crisp Retina Before/After/Diff Contact-Sheet Strip PNG using an offscreen
 * Playwright page inside the already-running browser (zero native C++ canvas/sharp deps).
 */
export async function renderProofStripPng(
  browser: Browser,
  report: DiffReport,
  outputPath: string,
  title?: string
): Promise<string> {
  const absOut = path.resolve(outputPath);
  fs.mkdirSync(path.dirname(absOut), { recursive: true });

  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
  });
  try {
    const page = await context.newPage();
    const html = buildProofStripHtml(report, title);
    await page.setContent(html, { waitUntil: "load" });
    await page.screenshot({ path: absOut, fullPage: true, type: "png" });
    return absOut;
  } finally {
    await context.close();
  }
}
