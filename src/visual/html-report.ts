import fs from "node:fs";
import path from "node:path";
import type { CheckIssue, DiffReport } from "../types.js";
import { formatDiffForAgent } from "../format/agent-formatter.js";

const BRAND_MARK_SVG = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
  <path d="M3 8V4.5A1.5 1.5 0 0 1 4.5 3H8M16 3h3.5A1.5 1.5 0 0 1 21 4.5V8M21 16v3.5a1.5 1.5 0 0 1-1.5 1.5H16M8 21H4.5A1.5 1.5 0 0 1 3 19.5V16" stroke="currentColor" stroke-width="1.75" stroke-linecap="square"/>
  <path d="M12 7v2.5M12 14.5V17M7 12h2.5M14.5 12H17" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" opacity="0.5"/>
  <circle cx="12" cy="12" r="2" fill="#DC2626"/>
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

function renderIssueRow(issue: CheckIssue, status: "FIXED" | "OPEN" | "NEW"): string {
  const badgeClass = status === "FIXED" ? "badge-pass" : "badge-fail";
  const cssStr = issue.css
    ? Object.entries(issue.css)
        .map(([k, v]) => `${k}: ${v}`)
        .join("; ")
    : "—";
  return `
    <tr>
      <td><span class="badge ${badgeClass}">${status}</span></td>
      <td><code>${escapeHtml(issue.kind)}</code></td>
      <td><code>${escapeHtml(issue.selector)}</code></td>
      <td>
        <div class="issue-summary">${escapeHtml(issue.summary)}</div>
        <div class="issue-details">${escapeHtml(issue.details)}</div>
      </td>
      <td><code class="css-snap">${escapeHtml(cssStr)}</code></td>
      <td class="fix-hint">${escapeHtml(issue.fixHint)}</td>
    </tr>
  `;
}

/**
 * Generates a 100% self-contained, zero-CDN, offline interactive HTML Proof Report
 * in the 2026 Gallery Proof-Sheet aesthetic (Warm Alabaster Paper default + Obsidian Dark Toggle).
 */
export function buildInteractiveHtmlReport(report: DiffReport, title?: string): string {
  const agentPayload = formatDiffForAgent(report, 380);

  const tabsHtml = report.comparisons
    .map((cmp, idx) => {
      const openCount = cmp.remainingIssues.length + cmp.newIssues.length;
      return `
        <button class="vp-tab ${idx === 0 ? "active" : ""}" data-tab="${idx}" type="button">
          <span class="tab-dot ${openCount === 0 ? "dot-pass" : "dot-fail"}"></span>
          <span>${escapeHtml(cmp.viewport.name.toUpperCase())} ${cmp.viewport.width}×${cmp.viewport.height}</span>
          <span class="tab-meta">${cmp.diffPercent}%</span>
        </button>
      `;
    })
    .join("");

  const sectionsHtml = report.comparisons
    .map((cmp, idx) => {
      const beforeSrc = cmp.before.screenshotBase64
        ? `data:image/png;base64,${cmp.before.screenshotBase64}`
        : "";
      const afterSrc = cmp.after.screenshotBase64
        ? `data:image/png;base64,${cmp.after.screenshotBase64}`
        : "";
      const diffSrc = cmp.diffImageBase64
        ? `data:image/png;base64,${cmp.diffImageBase64}`
        : "";

      const rows = [
        ...cmp.fixedIssues.map((i) => renderIssueRow(i, "FIXED")),
        ...cmp.remainingIssues.map((i) => renderIssueRow(i, "OPEN")),
        ...cmp.newIssues.map((i) => renderIssueRow(i, "NEW")),
      ].join("");

      const runtimeLogs = [...cmp.before.runtimeLogs, ...cmp.after.runtimeLogs];
      const logsHtml = runtimeLogs.length
        ? runtimeLogs
            .map(
              (l) =>
                `<div class="log-line"><code>[${escapeHtml(l.level)}]</code> ${escapeHtml(l.message)}</div>`
            )
            .join("")
        : `<div class="log-empty">0 console errors · 0 uncaught exceptions · 0 HTTP 4xx/5xx responses.</div>`;

      const isMobile = cmp.viewport.width <= 500;
      const beforeErrs = cmp.before.issues.filter((i) => i.severity === "error").length;
      const afterErrs = cmp.after.issues.filter((i) => i.severity === "error").length;

      return `
        <div class="vp-panel ${idx === 0 ? "active" : ""}" data-panel="${idx}">
          <div class="toolbar">
            <div class="mode-group" role="tablist">
              <button class="mode-btn active" data-mode="swipe" data-target="${idx}" type="button">Swipe Compare</button>
              <button class="mode-btn" data-mode="side" data-target="${idx}" type="button">Side-by-Side</button>
              <button class="mode-btn" data-mode="diff" data-target="${idx}" type="button">Pixel Diff (${cmp.diffPercent}%)</button>
            </div>
            <div class="step-meta">
              <span>STEP <code>${escapeHtml(cmp.stepLabel)}</code></span>
              <span class="sep">/</span>
              <span>CLS <code>${cmp.before.clsScore.toFixed(3)} → ${cmp.after.clsScore.toFixed(3)}</code></span>
            </div>
          </div>

          <div class="stage-well">
            <div class="view-container view-swipe active" data-view="swipe-${idx}">
              <div class="swipe-stage ${isMobile ? "stage-mobile" : ""}" data-swipe="${idx}">
                <img class="swipe-img swipe-after" src="${afterSrc}" alt="After fixed state" draggable="false" />
                <div class="swipe-before-wrap" style="clip-path: inset(0 50% 0 0);">
                  <img class="swipe-img swipe-before" src="${beforeSrc}" alt="Before broken state" draggable="false" />
                </div>
                <div class="swipe-handle" style="left: 50%;">
                  <div class="swipe-knob" aria-hidden="true">
                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                      <path d="M5.5 4.5L2.5 8l3 3.5M10.5 4.5L13.5 8l-3 3.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="square"/>
                    </svg>
                  </div>
                </div>
                <span class="corner-tag tag-left">BEFORE · ${beforeErrs} ERR</span>
                <span class="corner-tag tag-right">AFTER · ${afterErrs} ERR</span>
                <input class="swipe-range" type="range" min="0" max="100" value="50" aria-label="Before and after comparison slider" data-range="${idx}" />
              </div>
            </div>

            <div class="view-container view-side" data-view="side-${idx}">
              <div class="side-grid ${isMobile ? "side-mobile" : ""}">
                <figure>
                  <figcaption><span class="fig-dot dot-fail"></span>BEFORE · ${beforeErrs} ERR</figcaption>
                  <img src="${beforeSrc}" alt="Before" />
                </figure>
                <figure>
                  <figcaption><span class="fig-dot ${afterErrs === 0 ? "dot-pass" : "dot-fail"}"></span>AFTER · ${afterErrs} ERR</figcaption>
                  <img src="${afterSrc}" alt="After" />
                </figure>
              </div>
            </div>

            <div class="view-container view-diff" data-view="diff-${idx}">
              <div class="diff-wrap ${isMobile ? "stage-mobile" : ""}">
                <img src="${diffSrc}" alt="Pixel diff heatmap" />
              </div>
            </div>
          </div>

          <div class="ledger-head">
            <h3>Geometric &amp; Interactive Findings Ledger</h3>
            <span class="ledger-count">${cmp.fixedIssues.length} fixed · ${cmp.remainingIssues.length + cmp.newIssues.length} open</span>
          </div>
          ${
            rows
              ? `<div class="table-wrap"><table>
                  <thead>
                    <tr>
                      <th>Status</th>
                      <th>Check</th>
                      <th>Selector</th>
                      <th>Measured Finding</th>
                      <th>Computed CSS</th>
                      <th>Repair Guidance</th>
                    </tr>
                  </thead>
                  <tbody>${rows}</tbody>
                </table></div>`
              : `<div class="empty-ok">All 8 deterministic geometric &amp; runtime checks passed on both captures.</div>`
          }

          <details class="log-drawer">
            <summary>Runtime Console &amp; Network Log (${runtimeLogs.length})</summary>
            <div class="log-body">${logsHtml}</div>
          </details>
        </div>
      `;
    })
    .join("");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(title || "uiproof · Interactive Visual Proof Report")}</title>
<script>
  (function() {
    try {
      var saved = localStorage.getItem("uiproof-theme");
      if (saved === "dark" || saved === "light") {
        document.documentElement.setAttribute("data-theme", saved);
      }
    } catch (_) {}
  })();
</script>
<style>
  :root {
    --bg: #F7F6F2;
    --surface: #FFFFFF;
    --well: #EFECE6;
    --border: #E2DFD7;
    --border-strong: #CEC9BE;
    --ink: #0C0C0E;
    --ink-2: #52525B;
    --muted: #71717A;
    --pass: #15803D;
    --pass-bg: rgba(21, 128, 61, 0.08);
    --pass-border: rgba(21, 128, 61, 0.28);
    --fail: #DC2626;
    --fail-bg: rgba(220, 38, 38, 0.08);
    --fail-border: rgba(220, 38, 38, 0.28);
    --code-bg: #111113;
    --code-ink: #FAFAFA;
  }
  [data-theme="dark"] {
    --bg: #09090B;
    --surface: #111113;
    --well: #18181B;
    --border: rgba(255, 255, 255, 0.09);
    --border-strong: rgba(255, 255, 255, 0.18);
    --ink: #FAFAFA;
    --ink-2: #A1A1AA;
    --muted: #71717A;
    --pass: #4ADE80;
    --pass-bg: rgba(34, 197, 94, 0.12);
    --pass-border: rgba(34, 197, 94, 0.34);
    --fail: #F87171;
    --fail-bg: rgba(239, 68, 68, 0.14);
    --fail-border: rgba(239, 68, 68, 0.36);
    --code-bg: #09090B;
    --code-ink: #E4E4E7;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    background: var(--bg);
    color: var(--ink);
    font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    line-height: 1.5;
    font-variant-numeric: tabular-nums;
    -webkit-font-smoothing: antialiased;
    padding: 24px 18px 64px;
  }
  .wrap { max-width: 1200px; margin: 0 auto; }
  .sheet {
    background: var(--surface);
    border: 1px solid var(--border);
  }
  .topbar {
    display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 16px;
    padding: 18px 22px; border-bottom: 1px solid var(--border);
  }
  .brand { display: flex; align-items: center; gap: 12px; min-width: 0; }
  .mark-box {
    width: 36px; height: 36px; border: 1px solid var(--border-strong); background: var(--bg);
    display: grid; place-items: center; flex-shrink: 0; color: var(--ink);
  }
  .brand h1 { font-size: 16px; font-weight: 700; letter-spacing: -0.025em; }
  .brand p {
    font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 11px; color: var(--muted); text-transform: uppercase; letter-spacing: 0.06em;
  }
  .controls { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
  .shield-tag {
    display: inline-flex; align-items: center; gap: 6px; padding: 0 11px; min-height: 36px;
    border: 1px solid var(--border); background: var(--bg); color: var(--ink-2);
    font-family: "JetBrains Mono", ui-monospace, Menlo, monospace; font-size: 11px; font-weight: 500;
  }
  .shield-tag svg { color: var(--pass); flex-shrink: 0; }
  .verdict {
    display: inline-flex; align-items: center; padding: 0 12px; min-height: 36px;
    font-family: "JetBrains Mono", ui-monospace, Menlo, monospace; font-size: 11px; font-weight: 700;
    letter-spacing: 0.07em;
  }
  .verdict-pass { background: var(--pass-bg); border: 1px solid var(--pass-border); color: var(--pass); }
  .verdict-fail { background: var(--fail-bg); border: 1px solid var(--fail-border); color: var(--fail); }
  .theme-btn {
    min-height: 36px; padding: 0 12px; border: 1px solid var(--border-strong); background: var(--surface);
    color: var(--ink); font-family: "JetBrains Mono", ui-monospace, Menlo, monospace; font-size: 11px;
    font-weight: 600; cursor: pointer; transition: border-color 150ms ease, background 150ms ease;
  }
  .theme-btn:hover { background: var(--well); }

  /* Shared 1px hairline KPI ledger */
  .kpi-ledger {
    display: grid; grid-template-columns: repeat(4, 1fr);
    background: var(--border); gap: 1px; border-bottom: 1px solid var(--border);
  }
  @media (max-width: 720px) { .kpi-ledger { grid-template-columns: repeat(2, 1fr); } }
  .kpi-cell { background: var(--surface); padding: 16px 20px; }
  .kpi-label {
    font-family: "JetBrains Mono", ui-monospace, Menlo, monospace;
    font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.08em; color: var(--muted);
  }
  .kpi-val { font-size: 26px; font-weight: 700; letter-spacing: -0.03em; margin-top: 4px; }
  .val-pass { color: var(--pass); }
  .val-fail { color: var(--fail); }

  /* Viewport tab bar */
  .tabs-bar {
    display: flex; flex-wrap: wrap; border-bottom: 1px solid var(--border); background: var(--bg);
  }
  .vp-tab {
    display: inline-flex; align-items: center; gap: 8px; padding: 0 18px; min-height: 44px;
    border: 0; border-right: 1px solid var(--border); background: transparent; color: var(--ink-2);
    font-family: "JetBrains Mono", ui-monospace, Menlo, monospace; font-size: 11.5px; font-weight: 600;
    cursor: pointer; transition: background 150ms ease, color 150ms ease;
  }
  .vp-tab:hover { background: var(--well); color: var(--ink); }
  .vp-tab.active { background: var(--surface); color: var(--ink); box-shadow: inset 0 -2px 0 var(--ink); }
  .tab-dot { width: 7px; height: 7px; border-radius: 999px; }
  .dot-pass { background: var(--pass); }
  .dot-fail { background: var(--fail); }
  .tab-meta { color: var(--muted); font-weight: 500; }

  .vp-panel { display: none; padding: 22px; }
  .vp-panel.active { display: block; }
  .toolbar {
    display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px;
    margin-bottom: 16px;
  }
  .mode-group {
    display: inline-flex; border: 1px solid var(--border-strong); background: var(--bg);
  }
  .mode-btn {
    border: 0; border-right: 1px solid var(--border); background: transparent; color: var(--ink-2);
    padding: 0 14px; min-height: 36px; font-size: 12.5px; font-weight: 600; cursor: pointer;
    transition: background 150ms ease, color 150ms ease;
  }
  .mode-btn:last-child { border-right: 0; }
  .mode-btn.active { background: var(--ink); color: var(--bg); }
  .step-meta {
    display: flex; flex-wrap: wrap; align-items: center; gap: 8px;
    font-family: "JetBrains Mono", ui-monospace, Menlo, monospace; font-size: 11.5px; color: var(--muted);
  }
  .step-meta code { color: var(--ink); background: var(--well); padding: 2px 6px; border: 1px solid var(--border); }
  .sep { color: var(--border-strong); }

  .stage-well {
    background: var(--well); border: 1px solid var(--border); padding: 18px;
  }
  .view-container { display: none; }
  .view-container.active { display: block; }
  .swipe-stage {
    position: relative; width: 100%; margin: 0 auto; overflow: hidden;
    border: 1px solid var(--border-strong); background: #09090B; user-select: none;
  }
  .stage-mobile { max-width: 390px; }
  .swipe-img { display: block; width: 100%; height: auto; }
  .swipe-before-wrap { position: absolute; inset: 0; }
  .swipe-handle {
    position: absolute; top: 0; bottom: 0; width: 1.5px; background: #0C0C0E;
    box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.8); pointer-events: none; z-index: 4;
  }
  .swipe-knob {
    position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%);
    width: 38px; height: 38px; border-radius: 999px; background: #0C0C0E;
    border: 1.5px solid #F7F6F2; color: #F7F6F2; display: grid; place-items: center;
    box-shadow: 0 4px 14px rgba(0, 0, 0, 0.28);
  }
  .swipe-range {
    position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: ew-resize; z-index: 5;
  }
  .corner-tag {
    position: absolute; top: 12px; padding: 4px 9px;
    font-family: "JetBrains Mono", ui-monospace, Menlo, monospace;
    font-size: 10.5px; font-weight: 700; letter-spacing: 0.06em; z-index: 3; pointer-events: none;
  }
  .tag-left { left: 12px; background: #DC2626; color: #FFFFFF; }
  .tag-right { right: 12px; background: #15803D; color: #FFFFFF; }
  .side-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 16px; }
  .side-mobile { max-width: 820px; margin: 0 auto; }
  .side-grid figure { border: 1px solid var(--border-strong); background: var(--surface); }
  .side-grid figcaption {
    display: flex; align-items: center; gap: 7px; padding: 8px 12px;
    font-family: "JetBrains Mono", ui-monospace, Menlo, monospace; font-size: 11px; font-weight: 700;
    border-bottom: 1px solid var(--border); color: var(--ink-2);
  }
  .fig-dot { width: 7px; height: 7px; border-radius: 999px; }
  .side-grid img, .diff-wrap img { display: block; width: 100%; height: auto; }
  .diff-wrap { margin: 0 auto; border: 1px solid var(--border-strong); background: #09090B; }

  .ledger-head {
    display: flex; justify-content: space-between; align-items: baseline; gap: 12px;
    margin: 24px 0 10px;
  }
  .ledger-head h3 { font-size: 14px; font-weight: 700; letter-spacing: -0.015em; }
  .ledger-count {
    font-family: "JetBrains Mono", ui-monospace, Menlo, monospace; font-size: 11px; color: var(--muted);
  }
  .table-wrap { overflow-x: auto; border: 1px solid var(--border); }
  table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
  th, td { text-align: left; padding: 11px 13px; border-bottom: 1px solid var(--border); vertical-align: top; }
  tr:last-child td { border-bottom: 0; }
  th {
    background: var(--bg); color: var(--muted);
    font-family: "JetBrains Mono", ui-monospace, Menlo, monospace;
    font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.07em;
  }
  code { font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11.5px; }
  .badge {
    display: inline-block; padding: 2px 7px;
    font-family: "JetBrains Mono", ui-monospace, Menlo, monospace; font-size: 10px; font-weight: 700;
    letter-spacing: 0.06em;
  }
  .badge-pass { background: var(--pass-bg); border: 1px solid var(--pass-border); color: var(--pass); }
  .badge-fail { background: var(--fail-bg); border: 1px solid var(--fail-border); color: var(--fail); }
  .issue-summary { font-weight: 600; color: var(--ink); }
  .issue-details { font-size: 11.5px; color: var(--muted); margin-top: 2px; }
  .css-snap { color: var(--ink-2); word-break: break-word; }
  .fix-hint { color: var(--ink-2); }
  .empty-ok {
    padding: 14px 16px; background: var(--pass-bg); border: 1px solid var(--pass-border);
    color: var(--pass); font-size: 13px; font-weight: 600;
  }
  .log-drawer { margin-top: 16px; border: 1px solid var(--border); background: var(--bg); }
  .log-drawer summary {
    cursor: pointer; padding: 10px 14px; font-size: 12px; font-weight: 600; color: var(--ink-2);
    font-family: "JetBrains Mono", ui-monospace, Menlo, monospace;
  }
  .log-body {
    padding: 10px 14px 14px; border-top: 1px solid var(--border);
    font-family: "JetBrains Mono", ui-monospace, Menlo, monospace; font-size: 11.5px; color: var(--muted);
  }
  .agent-section {
    border-top: 1px solid var(--border); padding: 20px 22px; background: var(--bg);
  }
  .agent-head {
    display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 10px;
    margin-bottom: 10px;
  }
  .agent-head strong {
    font-family: "JetBrains Mono", ui-monospace, Menlo, monospace;
    font-size: 11.5px; text-transform: uppercase; letter-spacing: 0.06em; color: var(--ink-2);
  }
  .copy-btn {
    min-height: 36px; padding: 0 13px; border: 1px solid var(--border-strong); background: var(--surface);
    color: var(--ink); font-family: "JetBrains Mono", ui-monospace, Menlo, monospace;
    font-size: 11px; font-weight: 600; cursor: pointer;
  }
  .copy-btn:hover { background: var(--well); }
  pre {
    background: var(--code-bg); color: var(--code-ink); border: 1px solid var(--border);
    padding: 14px 16px; overflow-x: auto; font-size: 12px; line-height: 1.55;
    font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
  }
  footer {
    margin-top: 18px; display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px;
    font-family: "JetBrains Mono", ui-monospace, Menlo, monospace; font-size: 11px; color: var(--muted);
  }
</style>
</head>
<body>
  <div class="wrap">
    <div class="sheet">
      <header class="topbar">
        <div class="brand">
          <div class="mark-box">${BRAND_MARK_SVG}</div>
          <div>
            <h1>${escapeHtml(title || "uiproof / Interactive Visual Proof Report")}</h1>
            <p>Offline Proof-Sheet · Zero External Network Calls</p>
          </div>
        </div>
        <div class="controls">
          <span class="shield-tag">${SHIELD_ICON_SVG}<span>${escapeHtml(report.privacySummary.summary)}</span></span>
          <span class="verdict ${report.passed ? "verdict-pass" : "verdict-fail"}">${report.passed ? "PASS" : "FAIL"}</span>
          <button class="theme-btn" id="theme-toggle" type="button">Dark</button>
        </div>
      </header>

      <section class="kpi-ledger">
        <div class="kpi-cell"><div class="kpi-label">Verified Fixed</div><div class="kpi-val val-pass">${report.totalFixed}</div></div>
        <div class="kpi-cell"><div class="kpi-label">Remaining / New</div><div class="kpi-val ${report.totalRemaining + report.totalNew === 0 ? "val-pass" : "val-fail"}">${report.totalRemaining + report.totalNew}</div></div>
        <div class="kpi-cell"><div class="kpi-label">Avg Pixel Diff</div><div class="kpi-val">${report.overallDiffPercent}%</div></div>
        <div class="kpi-cell"><div class="kpi-label">PII Redacted</div><div class="kpi-val">${report.privacySummary.totalRedacted}</div></div>
      </section>

      <div class="tabs-bar">${tabsHtml}</div>
      ${sectionsHtml}

      <section class="agent-section">
        <div class="agent-head">
          <strong>Low-Token Agent Proof Payload (&lt;400 tokens)</strong>
          <button class="copy-btn" id="copy-agent-btn" type="button">Copy Payload</button>
        </div>
        <pre id="agent-payload">${escapeHtml(agentPayload)}</pre>
      </section>
    </div>

    <footer>
      <span>GENERATED LOCALLY BY UIPROOF v${escapeHtml(report.version)} · POST-PIXELLEAK PRIVACY SHIELD</span>
      <span>${escapeHtml(report.timestamp.slice(0, 19).replace("T", " "))} UTC</span>
    </footer>
  </div>

<script>
  const themeBtn = document.getElementById('theme-toggle');
  const syncThemeLabel = () => {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    if (themeBtn) themeBtn.textContent = isDark ? 'Light' : 'Dark';
  };
  syncThemeLabel();
  if (themeBtn) {
    themeBtn.addEventListener('click', () => {
      const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      try { localStorage.setItem('uiproof-theme', next); } catch (_) {}
      syncThemeLabel();
    });
  }

  document.querySelectorAll('.vp-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-tab');
      document.querySelectorAll('.vp-tab').forEach(b => b.classList.toggle('active', b === btn));
      document.querySelectorAll('.vp-panel').forEach(p => p.classList.toggle('active', p.getAttribute('data-panel') === id));
    });
  });

  document.querySelectorAll('.mode-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const mode = btn.getAttribute('data-mode');
      const target = btn.getAttribute('data-target');
      const panel = document.querySelector('.vp-panel[data-panel="' + target + '"]');
      if (!panel) return;
      panel.querySelectorAll('.mode-btn').forEach(b => b.classList.toggle('active', b === btn));
      panel.querySelectorAll('.view-container').forEach(v => {
        v.classList.toggle('active', v.getAttribute('data-view') === mode + '-' + target);
      });
    });
  });

  document.querySelectorAll('.swipe-range').forEach(range => {
    const update = () => {
      const stage = range.closest('.swipe-stage');
      if (!stage) return;
      const pct = Number(range.value);
      const wrap = stage.querySelector('.swipe-before-wrap');
      const handle = stage.querySelector('.swipe-handle');
      if (wrap) wrap.style.clipPath = 'inset(0 ' + (100 - pct) + '% 0 0)';
      if (handle) handle.style.left = pct + '%';
    };
    range.addEventListener('input', update);
  });

  const copyBtn = document.getElementById('copy-agent-btn');
  if (copyBtn) {
    copyBtn.addEventListener('click', async () => {
      const text = document.getElementById('agent-payload')?.textContent || '';
      try {
        await navigator.clipboard.writeText(text);
        copyBtn.textContent = 'Copied';
        setTimeout(() => { copyBtn.textContent = 'Copy Payload'; }, 1500);
      } catch {
        copyBtn.textContent = 'Copy manually';
      }
    });
  }
</script>
</body>
</html>`;
}

export function writeInteractiveHtmlReport(
  report: DiffReport,
  outputPath: string,
  title?: string
): string {
  const absOut = path.resolve(outputPath);
  fs.mkdirSync(path.dirname(absOut), { recursive: true });
  fs.writeFileSync(absOut, buildInteractiveHtmlReport(report, title), "utf8");
  return absOut;
}
