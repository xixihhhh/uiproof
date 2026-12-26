import fs from "node:fs";
import path from "node:path";
import type { Browser } from "playwright-core";
import type { CheckIssue, DiffReport, ViewportDiffResult } from "../types.js";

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
    case "overflow-clipping":
      return `CLIPPED ${m.clippedPx ?? "?"}px`;
    case "broken-media":
      return `BROKEN IMG`;
    case "cls":
      return `CLS ${m.clsScore ?? "?"}`;
    case "touch-target-or-overlap":
      return m.minDimPx !== undefined ? `TARGET ${m.minDimPx}px` : `TEXT OVERLAP`;
    case "stress-regression":
      return `STRESS OVERFLOW`;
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
    return `
      <svg class="annot-svg" viewBox="0 0 ${vpWidth} ${vpHeight}" preserveAspectRatio="none">
        <rect x="8" y="8" width="${vpWidth - 16}" height="${vpHeight - 16}" rx="12"
          fill="none" stroke="#10b981" stroke-width="${Math.max(3, Math.round(vpWidth * 0.004))}"
          stroke-dasharray="10 6" opacity="0.65" />
      </svg>
    `;
  }

  const boxed = issues.filter((i) => i.box && i.box.width > 0 && i.box.height > 0);
  if (!boxed.length) return "";

  // Prioritize distinct check kinds first so every bug category gets a clean callout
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

  const strokeW = Math.max(3, Math.round(vpWidth * 0.0032));
  const fontSize = Math.max(14, Math.round(vpWidth * 0.016));
  const padX = Math.round(fontSize * 0.55);
  const labelH = Math.round(fontSize * 1.72);

  const placedLabels: Array<{ x: number; y: number; w: number; h: number }> = [];
  const seenLabels = new Set<string>();

  const elements = toDraw
    .map((issue) => {
      const raw = issue.box!;
      // Clamp visible box cleanly into viewport canvas so callouts never vanish off-edge
      const x = Math.max(4, Math.min(raw.x, vpWidth - 28));
      const y = Math.max(4, Math.min(raw.y, vpHeight - 28));
      const w = Math.max(24, Math.min(raw.x + raw.width, vpWidth - 4) - x);
      const h = Math.max(24, Math.min(raw.y + raw.height, vpHeight - 4) - y);

      const label = buildCalloutLabel(issue);
      const rectSvg = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="rgba(244, 63, 94, 0.14)" stroke="#f43f5e" stroke-width="${strokeW}" />`;

      // Avoid duplicate identical pills (e.g. two adjacent buttons occluded by the same overlay)
      if (seenLabels.has(label)) {
        return `<g>${rectSvg}</g>`;
      }
      seenLabels.add(label);

      const approxTextW = Math.min(vpWidth - 20, Math.round(label.length * fontSize * 0.61 + padX * 2));
      const labelX = Math.max(8, Math.min(x, vpWidth - approxTextW - 8));
      let labelY = y - labelH - 8 >= 8 ? y - labelH - 8 : Math.min(y + 8, vpHeight - labelH - 8);

      // Nudge downward if colliding with an already placed label
      for (let attempt = 0; attempt < 4; attempt++) {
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
          <rect x="${labelX}" y="${labelY}" width="${approxTextW}" height="${labelH}" rx="6"
            fill="#e11d48" stroke="#fecdd3" stroke-width="1.5" />
          <text x="${labelX + padX}" y="${labelY + Math.round(labelH * 0.68)}"
            fill="#ffffff" font-family="ui-monospace, SFMono-Regular, Menlo, monospace"
            font-size="${fontSize}" font-weight="700">${escapeHtml(label)}</text>
        </g>
      `;
    })
    .join("");

  return `<svg class="annot-svg" viewBox="0 0 ${vpWidth} ${vpHeight}" preserveAspectRatio="none">${elements}</svg>`;
}

function renderRowHtml(cmp: ViewportDiffResult): string {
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

  const chipsHtml = [
    ...cmp.fixedIssues.map(
      (i) =>
        `<span class="delta-chip chip-fixed">✓ FIXED · ${escapeHtml(i.kind)} (${escapeHtml(i.selector)})</span>`
    ),
    ...cmp.remainingIssues.map(
      (i) =>
        `<span class="delta-chip chip-open">✕ OPEN · ${escapeHtml(i.kind)} (${escapeHtml(i.selector)})</span>`
    ),
    ...cmp.newIssues.map(
      (i) =>
        `<span class="delta-chip chip-open">! NEW · ${escapeHtml(i.kind)} (${escapeHtml(i.selector)})</span>`
    ),
  ].join("");

  return `
    <section class="vp-row">
      <div class="vp-header">
        <div class="vp-title-group">
          <span class="vp-badge">${escapeHtml(cmp.viewport.name.toUpperCase())}</span>
          <span class="vp-dim">${cmp.viewport.width} × ${cmp.viewport.height}</span>
          <span class="vp-step">${escapeHtml(cmp.stepLabel)}</span>
        </div>
        <div class="vp-metrics">
          <span class="metric-pill">${cmp.diffPercent}% pixel diff</span>
          <span class="metric-pill ${afterFailCount === 0 ? "pill-pass" : "pill-fail"}">
            ${beforeFailCount} errors → ${afterFailCount} errors
          </span>
        </div>
      </div>

      <div class="panels-grid ${isMobile ? "panels-mobile" : ""}">
        <div class="panel">
          <div class="panel-label">
            <span class="dot dot-fail"></span>
            <span>BEFORE</span>
            <span class="panel-sub">${beforeFailCount} failing check${beforeFailCount === 1 ? "" : "s"}</span>
          </div>
          <div class="${frameClass}" style="${aspectStyle}">
            ${beforeSrc ? `<img src="${beforeSrc}" alt="Before" />` : ""}
            ${renderAnnotationSvg(cmp.before.issues, cmp.viewport.width, cmp.viewport.height, "fail")}
          </div>
        </div>

        <div class="panel">
          <div class="panel-label">
            <span class="dot ${afterFailCount === 0 ? "dot-pass" : "dot-fail"}"></span>
            <span>AFTER</span>
            <span class="panel-sub ${afterFailCount === 0 ? "text-pass" : "text-fail"}">
              ${afterFailCount === 0 ? "ALL CHECKS PASS ±0px" : `${afterFailCount} open error${afterFailCount === 1 ? "" : "s"}`}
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
            <span>PIXEL DIFF</span>
            <span class="panel-sub">${cmp.diffPixels.toLocaleString()} px (${cmp.diffPercent}%)</span>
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
      ? `PASS · ${report.totalFixed} BUG${report.totalFixed === 1 ? "" : "S"} VERIFIED FIXED`
      : `PASS · 0 REGRESSIONS`
    : `FAIL · ${report.totalRemaining + report.totalNew} OPEN ISSUE${report.totalRemaining + report.totalNew === 1 ? "" : "S"}`;

  const rowsHtml = report.comparisons.map((cmp) => renderRowHtml(cmp)).join("");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 1440px;
    background: #070b14;
    color: #f1f5f9;
    font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif;
    padding: 28px;
    -webkit-font-smoothing: antialiased;
  }
  .sheet {
    background: linear-gradient(180deg, #0d1424 0%, #090e1a 100%);
    border: 1px solid rgba(148, 163, 184, 0.22);
    border-radius: 18px;
    overflow: hidden;
    box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55);
  }
  .header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 20px 26px;
    background: rgba(15, 23, 42, 0.92);
    border-bottom: 1px solid rgba(148, 163, 184, 0.16);
    gap: 16px;
  }
  .brand-row {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .logo-mark {
    width: 34px;
    height: 34px;
    border-radius: 9px;
    background: linear-gradient(135deg, #2563eb 0%, #10b981 100%);
    display: flex;
    align-items: center;
    justify-content: center;
    font-weight: 800;
    font-size: 16px;
    color: #fff;
    letter-spacing: -0.04em;
  }
  .brand-title {
    font-size: 20px;
    font-weight: 800;
    letter-spacing: -0.03em;
    color: #f8fafc;
  }
  .brand-sub {
    font-size: 12px;
    color: #94a3b8;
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
    padding: 7px 12px;
    border-radius: 999px;
    background: rgba(14, 165, 233, 0.14);
    border: 1px solid rgba(56, 189, 248, 0.35);
    color: #bae6fd;
    font-size: 12px;
    font-weight: 600;
  }
  .verdict-pill {
    padding: 7px 14px;
    border-radius: 999px;
    font-size: 12px;
    font-weight: 800;
    letter-spacing: 0.04em;
  }
  .verdict-pass {
    background: rgba(16, 185, 129, 0.18);
    border: 1px solid rgba(52, 211, 153, 0.45);
    color: #6ee7b7;
  }
  .verdict-fail {
    background: rgba(244, 63, 94, 0.18);
    border: 1px solid rgba(251, 113, 133, 0.45);
    color: #fda4af;
  }
  .content {
    padding: 22px 26px;
    display: flex;
    flex-direction: column;
    gap: 22px;
  }
  .vp-row {
    background: rgba(15, 23, 42, 0.62);
    border: 1px solid rgba(148, 163, 184, 0.15);
    border-radius: 14px;
    padding: 16px 18px;
  }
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
  }
  .vp-badge {
    background: rgba(99, 102, 241, 0.22);
    border: 1px solid rgba(129, 140, 248, 0.4);
    color: #c7d2fe;
    font-size: 11px;
    font-weight: 700;
    padding: 3px 9px;
    border-radius: 6px;
    letter-spacing: 0.06em;
  }
  .vp-dim {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 13px;
    font-weight: 600;
    color: #e2e8f0;
  }
  .vp-step {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 12px;
    color: #94a3b8;
    background: rgba(30, 41, 59, 0.85);
    padding: 3px 9px;
    border-radius: 6px;
  }
  .vp-metrics {
    display: flex;
    gap: 8px;
  }
  .metric-pill {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 11.5px;
    font-weight: 600;
    padding: 4px 10px;
    border-radius: 6px;
    background: rgba(30, 41, 59, 0.9);
    color: #cbd5e1;
    border: 1px solid rgba(148, 163, 184, 0.2);
  }
  .pill-pass {
    background: rgba(16, 185, 129, 0.16);
    color: #6ee7b7;
    border-color: rgba(52, 211, 153, 0.35);
  }
  .pill-fail {
    background: rgba(244, 63, 94, 0.16);
    color: #fda4af;
    border-color: rgba(251, 113, 133, 0.35);
  }
  .panels-grid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 14px;
  }
  .panels-mobile {
    grid-template-columns: repeat(3, 270px);
    justify-content: center;
    gap: 28px;
  }
  .panel {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .panel-label {
    display: flex;
    align-items: center;
    gap: 7px;
    font-size: 11.5px;
    font-weight: 700;
    letter-spacing: 0.05em;
    color: #cbd5e1;
  }
  .panel-sub {
    margin-left: auto;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-weight: 600;
    font-size: 11px;
    color: #94a3b8;
    letter-spacing: 0;
  }
  .text-pass { color: #34d399; }
  .text-fail { color: #fb7185; }
  .dot {
    width: 8px;
    height: 8px;
    border-radius: 999px;
  }
  .dot-fail { background: #f43f5e; }
  .dot-pass { background: #10b981; }
  .dot-diff { background: #f59e0b; }
  .frame-box {
    position: relative;
    width: 100%;
    border-radius: 10px;
    overflow: hidden;
    background: #020617;
    border: 1px solid rgba(148, 163, 184, 0.24);
  }
  .frame-mobile {
    border-radius: 18px;
    border: 2px solid rgba(148, 163, 184, 0.32);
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
    gap: 8px;
    margin-top: 12px;
    padding-top: 12px;
    border-top: 1px solid rgba(148, 163, 184, 0.12);
  }
  .delta-chip {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 11px;
    font-weight: 600;
    padding: 4px 10px;
    border-radius: 6px;
  }
  .chip-fixed {
    background: rgba(16, 185, 129, 0.14);
    border: 1px solid rgba(52, 211, 153, 0.35);
    color: #a7f3d0;
  }
  .chip-open {
    background: rgba(244, 63, 94, 0.14);
    border: 1px solid rgba(251, 113, 133, 0.35);
    color: #fecdd3;
  }
  .footer {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 13px 26px;
    background: rgba(2, 6, 23, 0.72);
    border-top: 1px solid rgba(148, 163, 184, 0.14);
    font-size: 11.5px;
    color: #94a3b8;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  }
</style>
</head>
<body>
  <div class="sheet">
    <header class="header">
      <div class="brand-row">
        <div class="logo-mark">ui</div>
        <div>
          <div class="brand-title">${escapeHtml(title || "uiproof · Interactive Visual Proof Strip")}</div>
          <div class="brand-sub">Deterministic geometric regression gate + Post-PixelLeak Privacy Shield</div>
        </div>
      </div>
      <div class="header-pills">
        <span class="shield-pill">🛡 ${escapeHtml(report.privacySummary.summary)}</span>
        <span class="verdict-pill ${report.passed ? "verdict-pass" : "verdict-fail"}">${escapeHtml(verdictText)}</span>
      </div>
    </header>

    <main class="content">
      ${rowsHtml}
    </main>

    <footer class="footer">
      <span>Generated 100% locally by uiproof v${escapeHtml(report.version)} · Zero cloud uploads · No external repos</span>
      <span>${escapeHtml(report.timestamp.slice(0, 19).replace("T", " "))} UTC</span>
    </footer>
  </div>
</body>
</html>`;
}

/**
 * Renders the crisp Retina Before/After/Diff Contact-Sheet Strip PNG using an offscreen
 * Playwright page inside the already-running browser (zero native C++ canvas/sharp deps!).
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
