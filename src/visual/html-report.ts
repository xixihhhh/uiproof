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

export function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function escapeAttrJson(obj: unknown): string {
  return escapeHtml(JSON.stringify(obj));
}

function renderFindingRow(
  issue: CheckIssue,
  status: "FIXED" | "OPEN" | "NEW",
  panelIdx: number,
  findingIdx: number
): string {
  const badgeClass = status === "FIXED" ? "badge-pass" : "badge-fail";
  const cssStr = issue.css
    ? Object.entries(issue.css)
        .map(([k, v]) => `${k}: ${v}`)
        .join("; ")
    : "—";
  const hasBox = Boolean(issue.box && issue.box.width > 0 && issue.box.height > 0);
  const boxPayload = hasBox
    ? escapeAttrJson({
        ...issue.box,
        label: `${issue.kind} · ${issue.selector}`,
        status,
        summary: issue.summary,
      })
    : "";

  return `
    <tr class="finding-row ${hasBox ? "is-clickable" : ""}" data-panel-idx="${panelIdx}" data-finding-idx="${findingIdx}" ${
      hasBox ? `data-box="${boxPayload}" tabindex="0" role="button" aria-pressed="false"` : ""
    }>
      <td><span class="badge ${badgeClass}">${status}</span></td>
      <td><code>${escapeHtml(issue.kind)}</code></td>
      <td>
        <code>${escapeHtml(issue.selector)}</code>
        ${hasBox ? `<span class="pin-tag">LOCATE</span>` : ""}
      </td>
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
 * Generates a 100% self-contained, zero-CDN, offline 2026 Interactive Proof Studio HTML report
 * in the Swiss Gallery Proof-Sheet aesthetic (Warm Alabaster Paper #F7F6F2 + Obsidian Dark #09090B toggle).
 * Features 3 Comparison Modes (Swipe Slider | Onion-Skin Blend | Side-by-Side + Diff Heatmap),
 * Checkpoint/Viewport switcher, clickable finding highlighting, and 1-Click Copy Agent Fix Prompt (<400 tokens).
 */
export function buildInteractiveHtmlReport(report: DiffReport, title?: string): string {
  const agentPayload = formatDiffForAgent(report, 380);

  const uniqueCheckpoints = Array.from(
    new Set(report.comparisons.map((c) => c.checkpointName || c.stepLabel))
  );

  const checkpointPillsHtml =
    uniqueCheckpoints.length > 1
      ? `<div class="cp-filter-bar" role="group" aria-label="Checkpoint switcher">
          <span class="cp-label">CHECKPOINT</span>
          <button class="cp-pill active" data-cp-filter="all" type="button">All (${report.comparisons.length})</button>
          ${uniqueCheckpoints
            .map(
              (cp) =>
                `<button class="cp-pill" data-cp-filter="${escapeHtml(cp)}" type="button">${escapeHtml(cp)}</button>`
            )
            .join("")}
        </div>`
      : "";

  const themes = [...new Set(report.comparisons.map(c => c.theme))];
  const themePills = themes.length > 1
    ? `<div class="cp-filter-bar" role="group" aria-label="Captured theme">
        <span class="cp-label">THEME</span>
        <button type="button" class="cp-pill active" data-theme-filter="all" aria-pressed="true">All</button>
        ${themes.map(t => `<button type="button" class="cp-pill" data-theme-filter="${escapeHtml(t)}" aria-pressed="false">${t === "dark" ? "Dark" : "Light"}</button>`).join("")}
      </div>`
    : "";
  const tabsHtml = report.comparisons
    .map((cmp, idx) => {
      const openCount = cmp.remainingIssues.length + cmp.newIssues.length;
      const cpVal = cmp.checkpointName || cmp.stepLabel;
      const cpBadge = cmp.checkpointName ? ` · ${cmp.checkpointName}` : "";
      return `
        <button class="vp-tab ${idx === 0 ? "active" : ""}" data-tab="${idx}" data-capture-theme="${escapeHtml(cmp.theme)}" data-match="${escapeAttrJson([cmp.routeName, cmp.viewport.name, cpVal])}" data-cp="${escapeHtml(cpVal)}" type="button">
          <span class="tab-dot ${openCount === 0 ? "dot-pass" : "dot-fail"}"></span>
          <span class="theme-badge">${escapeHtml(cmp.theme.toUpperCase())}</span>
          <span>${cmp.routeName ? escapeHtml(cmp.routeName) + " · " : ""}${escapeHtml(cmp.viewport.name.toUpperCase())} ${cmp.viewport.width}×${cmp.viewport.height}${escapeHtml(cpBadge)}</span>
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

      const allFindings: Array<{ issue: CheckIssue; status: "FIXED" | "OPEN" | "NEW" }> = [
        ...cmp.remainingIssues.map((issue) => ({ issue, status: "OPEN" as const })),
        ...cmp.newIssues.map((issue) => ({ issue, status: "NEW" as const })),
        ...cmp.fixedIssues.map((issue) => ({ issue, status: "FIXED" as const })),
      ];

      const rows = allFindings
        .map((f, fIdx) => renderFindingRow(f.issue, f.status, idx, fIdx))
        .join("");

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
      const vpW = cmp.viewport.width;
      const vpH = cmp.viewport.height;

      return `
        <div class="vp-panel ${idx === 0 ? "active" : ""}" data-panel="${idx}" data-vp-w="${vpW}" data-vp-h="${vpH}">
          <div class="toolbar">
            <div class="mode-group" role="tablist" aria-label="Comparison modes">
              <button class="mode-btn active" data-mode="swipe" data-target="${idx}" type="button">Swipe Slider</button>
              <button class="mode-btn" data-mode="onion" data-target="${idx}" type="button">Onion-Skin Blend</button>
              <button class="mode-btn" data-mode="side" data-target="${idx}" type="button">Side-by-Side</button>
              <button class="mode-btn" data-mode="diff" data-target="${idx}" type="button">Pixel Diff (${cmp.diffPercent}%)</button>
            </div>
            <div class="toolbar-right">
              <button class="pin-all-btn" data-pin-all="${idx}" type="button">Pin All Findings</button>
              <button class="clear-pin-btn" data-clear-pin="${idx}" type="button" hidden>Clear Highlight</button>
              <div class="step-meta">
                <span>STEP <code>${escapeHtml(cmp.checkpointName ? `${cmp.checkpointName}` : cmp.stepLabel)}</code></span>
                <span class="sep" aria-hidden="true">/</span>
                <span>CLS <code>${report.beforeTarget.startsWith("baseline:") ? "" : cmp.before.clsScore.toFixed(3) + " → "}${cmp.after.clsScore.toFixed(3)}</code></span>
                ${cmp.after.vitals ? `<span>LCP ${cmp.after.vitals.lcpMs === null ? "—" : Math.round(cmp.after.vitals.lcpMs) + "ms"} · ${cmp.after.vitals.longTasks.count} long tasks</span>` : ""}
              </div>
            </div>
          </div>

          <div class="active-finding-bar" data-finding-bar="${idx}" hidden>
            <span class="af-dot"></span>
            <span class="af-text" data-finding-text="${idx}"></span>
            <button class="af-clear" data-clear-pin="${idx}" type="button">Dismiss</button>
          </div>

          <div class="stage-well">
            <!-- Mode 1: Swipe Slider -->
            <div class="view-container view-swipe active" data-view="swipe-${idx}">
              <div class="swipe-stage ${isMobile ? "stage-mobile" : ""}" data-swipe="${idx}">
                <img class="swipe-img swipe-after" src="${afterSrc}" alt="After fixed state" draggable="false" />
                <div class="swipe-before-wrap" style="clip-path: inset(0 50% 0 0);">
                  <img class="swipe-img swipe-before" src="${beforeSrc}" alt="Before broken state" draggable="false" />
                </div>
                <svg class="highlight-svg" data-highlight-svg="swipe-${idx}" viewBox="0 0 ${vpW} ${vpH}" preserveAspectRatio="none" aria-hidden="true"></svg>
                <div class="swipe-handle" style="left: 50%;">
                  <div class="swipe-knob" aria-hidden="true">
                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                      <path d="M5.5 4.5L2.5 8l3 3.5M10.5 4.5L13.5 8l-3 3.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="square"/>
                    </svg>
                  </div>
                </div>
                <span class="corner-tag tag-left">BEFORE · ${beforeErrs} ERR</span>
                <span class="corner-tag tag-right">AFTER · ${afterErrs} ERR</span>
                <input class="swipe-range" type="range" min="0" max="100" value="50" aria-label="Before and after swipe comparison slider" data-range="${idx}" />
              </div>
            </div>

            <!-- Mode 2: Onion-Skin Blend -->
            <div class="view-container view-onion" data-view="onion-${idx}">
              <div class="onion-controls">
                <span class="onion-label">BEFORE</span>
                <input class="onion-range" type="range" min="0" max="100" value="50" aria-label="Onion-skin opacity blend slider" data-onion-range="${idx}" />
                <span class="onion-label">AFTER</span>
                <span class="onion-readout" data-onion-readout="${idx}">50% AFTER</span>
                <div class="onion-presets">
                  <button class="preset-btn" data-onion-set="${idx}" data-val="0" type="button">0%</button>
                  <button class="preset-btn active" data-onion-set="${idx}" data-val="50" type="button">50%</button>
                  <button class="preset-btn" data-onion-set="${idx}" data-val="100" type="button">100%</button>
                  <button class="preset-btn" data-onion-flip="${idx}" type="button">Flip</button>
                </div>
              </div>
              <div class="onion-stage ${isMobile ? "stage-mobile" : ""}" data-onion-stage="${idx}">
                <img class="onion-base" src="${beforeSrc}" alt="Before base layer" draggable="false" />
                <img class="onion-top" data-onion-top="${idx}" src="${afterSrc}" alt="After blended layer" style="opacity: 0.5;" draggable="false" />
                <svg class="highlight-svg" data-highlight-svg="onion-${idx}" viewBox="0 0 ${vpW} ${vpH}" preserveAspectRatio="none" aria-hidden="true"></svg>
                <span class="corner-tag tag-left">ONION-SKIN BLEND</span>
                <span class="corner-tag tag-right" data-onion-badge="${idx}">AFTER 50%</span>
              </div>
            </div>

            <!-- Mode 3: Side-by-Side -->
            <div class="view-container view-side" data-view="side-${idx}">
              <div class="side-grid ${isMobile ? "side-mobile" : ""}">
                <figure>
                  <figcaption><span class="fig-dot dot-fail"></span>BEFORE · ${beforeErrs} ERR</figcaption>
                  <div class="side-frame">
                    <img src="${beforeSrc}" alt="Before" />
                    <svg class="highlight-svg" data-highlight-svg="side-before-${idx}" viewBox="0 0 ${vpW} ${vpH}" preserveAspectRatio="none" aria-hidden="true"></svg>
                  </div>
                </figure>
                <figure>
                  <figcaption><span class="fig-dot ${afterErrs === 0 ? "dot-pass" : "dot-fail"}"></span>AFTER · ${afterErrs} ERR</figcaption>
                  <div class="side-frame">
                    <img src="${afterSrc}" alt="After" />
                    <svg class="highlight-svg" data-highlight-svg="side-after-${idx}" viewBox="0 0 ${vpW} ${vpH}" preserveAspectRatio="none" aria-hidden="true"></svg>
                  </div>
                </figure>
              </div>
            </div>

            <!-- Pixel Diff Heatmap -->
            <div class="view-container view-diff" data-view="diff-${idx}">
              <div class="diff-wrap ${isMobile ? "stage-mobile" : ""}">
                <img src="${diffSrc}" alt="Pixel diff heatmap" />
              </div>
            </div>
          </div>

          <div class="ledger-head">
            <h3>Geometric, WCAG AA &amp; Focus Findings Ledger</h3>
            <span class="ledger-count">${cmp.fixedIssues.length} fixed · ${cmp.remainingIssues.length + cmp.newIssues.length} open · click any row to locate on stage</span>
          </div>
          ${
            rows
              ? `<div class="table-wrap"><table>
                  <thead>
                    <tr>
                      <th>Status</th>
                      <th>Probe</th>
                      <th>Selector</th>
                      <th>Measured Finding</th>
                      <th>Computed CSS</th>
                      <th>Repair Guidance</th>
                    </tr>
                  </thead>
                  <tbody>${rows}</tbody>
                </table></div>`
              : `<div class="empty-ok">All deterministic geometry, WCAG 2.1 AA contrast, keyboard focus, font, and runtime checks passed.</div>`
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
<title>${escapeHtml(title || "uiproof · Interactive Visual Proof Studio")}</title>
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
    --ink-2: #3F3F46;
    --muted: #57534E;
    --pass: #15803D;
    --pass-text: #166534;
    --pass-bg: rgba(21, 128, 61, 0.08);
    --pass-border: rgba(21, 128, 61, 0.30);
    --fail: #DC2626;
    --fail-text: #B91C1C;
    --fail-bg: rgba(220, 38, 38, 0.08);
    --fail-border: rgba(220, 38, 38, 0.30);
    --code-bg: #111113;
    --code-ink: #FAFAFA;
  }
  [data-theme="dark"] {
    --bg: #09090B;
    --surface: #111113;
    --well: #18181B;
    --border: rgba(255, 255, 255, 0.10);
    --border-strong: rgba(255, 255, 255, 0.20);
    --ink: #FAFAFA;
    --ink-2: #D4D4D8;
    --muted: #A1A1AA;
    --pass: #4ADE80;
    --pass-text: #4ADE80;
    --pass-bg: rgba(34, 197, 94, 0.12);
    --pass-border: rgba(34, 197, 94, 0.36);
    --fail: #F87171;
    --fail-text: #FCA5A5;
    --fail-bg: rgba(239, 68, 68, 0.14);
    --fail-border: rgba(239, 68, 68, 0.38);
    --code-bg: #09090B;
    --code-ink: #FAFAFA;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html { scroll-padding-top: 24px; }
  body {
    background: var(--bg);
    color: var(--ink);
    font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    line-height: 1.5;
    font-variant-numeric: tabular-nums;
    -webkit-font-smoothing: antialiased;
    padding: 20px 18px 64px;
  }
  button:focus-visible, input:focus-visible, summary:focus-visible, tr[tabindex]:focus-visible {
    outline: 2px solid var(--fail);
    outline-offset: 2px;
  }
  .wrap { max-width: 1280px; margin: 0 auto; }
  .sheet {
    background: var(--surface);
    border: 1px solid var(--border);
  }
  .topbar {
    display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px;
    padding: 13px 20px; border-bottom: 1px solid var(--border);
  }
  .brand { display: flex; align-items: center; gap: 11px; min-width: 0; }
  .mark-box {
    width: 34px; height: 34px; border: 1px solid var(--border-strong); background: var(--bg);
    display: grid; place-items: center; flex-shrink: 0; color: var(--ink);
  }
  .brand h1 { font-size: 15.5px; font-weight: 700; letter-spacing: -0.025em; }
  .brand p {
    font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 10.5px; color: var(--muted); text-transform: uppercase; letter-spacing: 0.06em;
  }
  .controls { display: flex; flex-wrap: wrap; gap: 7px; align-items: center; }
  .shield-tag {
    display: inline-flex; align-items: center; gap: 6px; padding: 0 9px; min-height: 34px;
    border: 1px solid var(--border); background: var(--bg); color: var(--ink-2);
    font-family: "JetBrains Mono", ui-monospace, Menlo, monospace; font-size: 10.5px; font-weight: 500;
  }
  .shield-tag svg { color: var(--pass); flex-shrink: 0; }
  .verdict {
    display: inline-flex; align-items: center; padding: 0 10px; min-height: 34px;
    font-family: "JetBrains Mono", ui-monospace, Menlo, monospace; font-size: 10.5px; font-weight: 700;
    letter-spacing: 0.07em;
  }
  .verdict-pass { background: var(--pass-bg); border: 1px solid var(--pass-border); color: var(--pass-text); }
  .verdict-fail { background: var(--fail-bg); border: 1px solid var(--fail-border); color: var(--fail-text); }
  .prompt-cta-btn {
    min-height: 34px; padding: 0 12px; border: 1px solid var(--ink); background: var(--ink);
    color: var(--bg); font-family: "JetBrains Mono", ui-monospace, Menlo, monospace; font-size: 10.5px;
    font-weight: 600; cursor: pointer; transition: opacity 150ms ease;
  }
  .prompt-cta-btn:hover { opacity: 0.88; }
  .theme-btn {
    min-height: 34px; padding: 0 11px; border: 1px solid var(--border-strong); background: var(--surface);
    color: var(--ink); font-family: "JetBrains Mono", ui-monospace, Menlo, monospace; font-size: 10.5px;
    font-weight: 600; cursor: pointer; transition: border-color 150ms ease, background 150ms ease;
  }
  .theme-btn:hover { background: var(--well); }

  /* Shared 1px hairline KPI ledger */
  .kpi-ledger {
    display: grid; grid-template-columns: repeat(4, 1fr);
    background: var(--border); gap: 1px; border-bottom: 1px solid var(--border);
  }
  @media (max-width: 720px) { .kpi-ledger { grid-template-columns: repeat(2, 1fr); } }
  .kpi-cell { background: var(--surface); padding: 14px 20px; }
  .kpi-label {
    font-family: "JetBrains Mono", ui-monospace, Menlo, monospace;
    font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.08em; color: var(--muted);
  }
  .kpi-val { font-size: 24px; font-weight: 700; letter-spacing: -0.03em; margin-top: 3px; }
  .val-pass { color: var(--pass-text); }
  .val-fail { color: var(--fail-text); }

  /* Checkpoint filter & viewport tab bar */
  .cp-filter-bar {
    display: flex; flex-wrap: wrap; align-items: center; gap: 6px;
    padding: 8px 18px; border-bottom: 1px solid var(--border); background: var(--bg);
  }
  .cp-label {
    font-family: "JetBrains Mono", ui-monospace, Menlo, monospace;
    font-size: 10.5px; font-weight: 700; letter-spacing: 0.08em; color: var(--muted); margin-right: 6px;
  }
  .cp-pill {
    min-height: 32px; padding: 0 11px; border: 1px solid var(--border-strong); background: var(--surface);
    color: var(--ink-2); font-family: "JetBrains Mono", ui-monospace, Menlo, monospace; font-size: 11px;
    font-weight: 600; cursor: pointer;
  }
  .cp-pill.active { background: var(--ink); color: var(--bg); border-color: var(--ink); }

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
  .vp-tab[hidden] { display: none; }
  .tab-dot { width: 7px; height: 7px; border-radius: 999px; }
  .dot-pass { background: var(--pass); }
  .dot-fail { background: var(--fail); }
  .tab-meta { color: var(--muted); font-weight: 500; }

  .vp-panel { display: none; padding: 20px 22px 24px; }
  .vp-panel.active { display: block; }
  .toolbar {
    display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px;
    margin-bottom: 14px;
  }
  .toolbar-right {
    display: flex; flex-wrap: wrap; align-items: center; gap: 10px;
  }
  .mode-group {
    display: inline-flex; flex-wrap: wrap; border: 1px solid var(--border-strong); background: var(--bg);
  }
  .mode-btn {
    border: 0; border-right: 1px solid var(--border); background: transparent; color: var(--ink-2);
    padding: 0 13px; min-height: 36px; font-size: 12px; font-weight: 600; cursor: pointer;
    transition: background 150ms ease, color 150ms ease;
  }
  .mode-btn:last-child { border-right: 0; }
  .mode-btn.active { background: var(--ink); color: var(--bg); }
  .pin-all-btn, .clear-pin-btn {
    min-height: 36px; padding: 0 11px; border: 1px solid var(--border-strong); background: var(--surface);
    color: var(--ink); font-family: "JetBrains Mono", ui-monospace, Menlo, monospace; font-size: 11px;
    font-weight: 600; cursor: pointer;
  }
  .pin-all-btn.active { border-color: var(--fail); color: var(--fail); background: var(--fail-bg); }
  .step-meta {
    display: flex; flex-wrap: wrap; align-items: center; gap: 8px;
    font-family: "JetBrains Mono", ui-monospace, Menlo, monospace; font-size: 11.5px; color: var(--muted);
  }
  .step-meta code { color: var(--ink); background: var(--well); padding: 2px 6px; border: 1px solid var(--border); }
  .sep { color: var(--border-strong); }

  .active-finding-bar {
    display: flex; align-items: center; gap: 10px; padding: 9px 14px; margin-bottom: 12px;
    border: 1px solid var(--fail-border); background: var(--fail-bg); color: var(--ink);
    font-family: "JetBrains Mono", ui-monospace, Menlo, monospace; font-size: 11.5px;
  }
  .active-finding-bar[hidden] { display: none; }
  .af-dot { width: 8px; height: 8px; border-radius: 999px; background: var(--fail); flex-shrink: 0; }
  .af-text { flex: 1; font-weight: 600; }
  .af-clear {
    min-height: 32px; padding: 0 10px; border: 1px solid var(--border-strong); background: var(--surface);
    color: var(--ink); font-family: "JetBrains Mono", ui-monospace, Menlo, monospace; font-size: 11px;
    font-weight: 600; cursor: pointer;
  }

  .stage-well {
    background: var(--well); border: 1px solid var(--border); padding: 16px;
  }
  .view-container { display: none; }
  .view-container.active { display: block; }
  .swipe-stage, .onion-stage {
    position: relative; width: 100%; margin: 0 auto; overflow: hidden;
    border: 1px solid var(--border-strong); background: #09090B; user-select: none;
  }
  .stage-mobile { max-width: 390px; }
  .swipe-img, .onion-base { display: block; width: 100%; height: auto; }
  .onion-top { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; pointer-events: none; }
  .swipe-before-wrap { position: absolute; inset: 0; }
  .highlight-svg {
    position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 4;
  }
  .swipe-handle {
    position: absolute; top: 0; bottom: 0; width: 1.5px; background: #0C0C0E;
    box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.85); pointer-events: none; z-index: 5;
  }
  .swipe-knob {
    position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%);
    width: 38px; height: 38px; border-radius: 999px; background: #0C0C0E;
    border: 1.5px solid #F7F6F2; color: #F7F6F2; display: grid; place-items: center;
    box-shadow: 0 4px 14px rgba(0, 0, 0, 0.28);
  }
  .swipe-range {
    position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: ew-resize; z-index: 6;
  }
  .corner-tag {
    position: absolute; top: 12px; padding: 4px 9px;
    font-family: "JetBrains Mono", ui-monospace, Menlo, monospace;
    font-size: 10.5px; font-weight: 700; letter-spacing: 0.06em; z-index: 3; pointer-events: none;
  }
  .tag-left { left: 12px; background: #B91C1C; color: #FFFFFF; }
  .tag-right { right: 12px; background: #15803D; color: #FFFFFF; }

  .onion-controls {
    display: flex; flex-wrap: wrap; align-items: center; gap: 10px;
    margin-bottom: 12px; padding: 10px 14px; background: var(--surface); border: 1px solid var(--border);
    font-family: "JetBrains Mono", ui-monospace, Menlo, monospace; font-size: 11px;
  }
  .onion-label { font-weight: 700; color: var(--ink-2); }
  .onion-range { flex: 1; min-width: 140px; accent-color: #DC2626; cursor: pointer; }
  .onion-readout { font-weight: 700; color: var(--ink); min-width: 82px; text-align: right; }
  .onion-presets { display: inline-flex; gap: 4px; }
  .preset-btn {
    min-height: 32px; padding: 0 10px; border: 1px solid var(--border-strong); background: var(--bg);
    color: var(--ink); font-family: "JetBrains Mono", ui-monospace, Menlo, monospace; font-size: 11px;
    font-weight: 600; cursor: pointer;
  }
  .preset-btn.active { background: var(--ink); color: var(--bg); border-color: var(--ink); }

  .side-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 16px; }
  @media (max-width: 720px) { .side-grid { grid-template-columns: 1fr; } }
  .side-mobile { max-width: 820px; margin: 0 auto; }
  .side-grid figure { border: 1px solid var(--border-strong); background: var(--surface); }
  .side-grid figcaption {
    display: flex; align-items: center; gap: 7px; padding: 8px 12px;
    font-family: "JetBrains Mono", ui-monospace, Menlo, monospace; font-size: 11px; font-weight: 700;
    border-bottom: 1px solid var(--border); color: var(--ink-2);
  }
  .side-frame { position: relative; }
  .fig-dot { width: 7px; height: 7px; border-radius: 999px; }
  .side-grid img, .diff-wrap img { display: block; width: 100%; height: auto; }
  .diff-wrap { margin: 0 auto; border: 1px solid var(--border-strong); background: #09090B; }

  .ledger-head {
    display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 12px;
    margin: 22px 0 10px;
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
  .finding-row.is-clickable { cursor: pointer; transition: background 120ms ease; }
  .finding-row.is-clickable:hover { background: var(--well); }
  .finding-row.is-selected { background: var(--fail-bg); }
  .pin-tag {
    display: inline-block; margin-left: 6px; padding: 1px 5px; border: 1px solid var(--border-strong);
    background: var(--bg); color: var(--ink-2); font-family: "JetBrains Mono", ui-monospace, Menlo, monospace;
    font-size: 9.5px; font-weight: 700; letter-spacing: 0.05em;
  }
  code { font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11.5px; }
  .badge {
    display: inline-block; padding: 2px 7px;
    font-family: "JetBrains Mono", ui-monospace, Menlo, monospace; font-size: 10px; font-weight: 700;
    letter-spacing: 0.06em;
  }
  .badge-pass { background: var(--pass-bg); border: 1px solid var(--pass-border); color: var(--pass-text); }
  .badge-fail { background: var(--fail-bg); border: 1px solid var(--fail-border); color: var(--fail-text); }
  .issue-summary { font-weight: 600; color: var(--ink); }
  .issue-details { font-size: 11.5px; color: var(--muted); margin-top: 2px; }
  .css-snap { color: var(--ink-2); word-break: break-word; }
  .fix-hint { color: var(--ink-2); }
  .empty-ok {
    padding: 14px 16px; background: var(--pass-bg); border: 1px solid var(--pass-border);
    color: var(--pass-text); font-size: 13px; font-weight: 600;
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
  .vp-tab[hidden]{display:none}
  .theme-badge{font-size:10px;letter-spacing:.07em;border:1px solid currentColor;padding:2px 5px;border-radius:4px}
</style>
</head>
<body>
  <div class="wrap">
    <div class="sheet">
      <header class="topbar">
        <div class="brand">
          <div class="mark-box">${BRAND_MARK_SVG}</div>
          <div>
            <h1>${escapeHtml(title || "uiproof / Interactive Visual Proof Studio")}</h1>
            <p>Offline 3-Mode Proof Studio · Zero External Network Calls</p>
          </div>
        </div>
        <div class="controls">
          <span class="shield-tag">${SHIELD_ICON_SVG}<span>${escapeHtml(report.privacySummary.summary)}</span></span>
          <span class="verdict ${report.passed ? "verdict-pass" : "verdict-fail"}">${report.passed ? "PASS" : "FAIL"}</span>
          <button class="prompt-cta-btn" id="copy-agent-top-btn" type="button">Copy Agent Fix Prompt</button>
          <button class="theme-btn" id="theme-toggle" type="button">Dark</button>
        </div>
      </header>

      <section class="kpi-ledger">
        <div class="kpi-cell"><div class="kpi-label">Verified Fixed</div><div class="kpi-val val-pass">${report.totalFixed}</div></div>
        <div class="kpi-cell"><div class="kpi-label">Remaining / New</div><div class="kpi-val ${report.totalRemaining + report.totalNew === 0 ? "val-pass" : "val-fail"}">${report.totalRemaining + report.totalNew}</div></div>
        <div class="kpi-cell"><div class="kpi-label">Avg Pixel Diff</div><div class="kpi-val">${report.overallDiffPercent}%</div></div>
        <div class="kpi-cell"><div class="kpi-label">PII Redacted</div><div class="kpi-val">${report.privacySummary.totalRedacted}</div></div>
      </section>

      ${themePills}
      ${checkpointPillsHtml}
      <div class="tabs-bar">${tabsHtml}</div>
      ${sectionsHtml}

      <section class="agent-section">
        <div class="agent-head">
          <strong>Low-Token Agent Fix Prompt (&lt;400 tokens)</strong>
          <button class="copy-btn" id="copy-agent-btn" type="button">Copy Agent Fix Prompt</button>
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

  function activateTab(id) {
    document.querySelectorAll('.vp-tab').forEach(b => b.classList.toggle('active', b.getAttribute('data-tab') === String(id)));
    document.querySelectorAll('.vp-panel').forEach(p => p.classList.toggle('active', p.getAttribute('data-panel') === String(id)));
  }

  document.querySelectorAll('.vp-tab').forEach(btn => {
    btn.addEventListener('click', () => activateTab(btn.getAttribute('data-tab')));
  });

  document.querySelectorAll('.cp-pill').forEach(pill => {
    pill.addEventListener('click', () => {
      const themeClick = pill.hasAttribute('data-theme-filter');
      const group = themeClick ? '[data-theme-filter]' : '[data-cp-filter]';
      document.querySelectorAll(group).forEach(p => {
        p.classList.toggle('active', p === pill);
        p.setAttribute('aria-pressed', String(p === pill));
      });
      let cp = document.querySelector('[data-cp-filter].active')?.dataset.cpFilter ?? 'all';
      let theme = document.querySelector('[data-theme-filter].active')?.dataset.themeFilter ?? 'all';
      const tabs = Array.from(document.querySelectorAll('.vp-tab'));
      const active = document.querySelector('.vp-tab.active');
      const matches = t => (cp === 'all' || t.dataset.cp === cp) &&
        (theme === 'all' || t.dataset.captureTheme === theme);
      if (!tabs.some(matches)) {
        // A route can opt in to only one theme. Drop the incompatible filter.
        const other = themeClick ? '[data-cp-filter]' : '[data-theme-filter]';
        document.querySelectorAll(other).forEach((p, i) => {
          p.classList.toggle('active', i === 0);
          p.setAttribute('aria-pressed', String(i === 0));
        });
        if (themeClick) cp = 'all'; else theme = 'all';
      }
      tabs.forEach(t => t.hidden = !matches(t));
      const visible = tabs.filter(matches);
      const next = visible.find(t => t === active) || visible.find(t => t.dataset.match === active?.dataset.match) || visible[0];
      if (next) activateTab(next.dataset.tab);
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

  function setOnionValue(idx, val) {
    const pct = Math.max(0, Math.min(100, Number(val)));
    const range = document.querySelector('[data-onion-range="' + idx + '"]');
    const topImg = document.querySelector('[data-onion-top="' + idx + '"]');
    const readout = document.querySelector('[data-onion-readout="' + idx + '"]');
    const badge = document.querySelector('[data-onion-badge="' + idx + '"]');
    if (range) range.value = String(pct);
    if (topImg) topImg.style.opacity = String(pct / 100);
    if (readout) readout.textContent = pct + '% AFTER';
    if (badge) badge.textContent = 'AFTER ' + pct + '%';
    document.querySelectorAll('[data-onion-set="' + idx + '"]').forEach(b => {
      b.classList.toggle('active', Number(b.getAttribute('data-val')) === pct);
    });
  }

  document.querySelectorAll('.onion-range').forEach(range => {
    const idx = range.getAttribute('data-onion-range');
    range.addEventListener('input', () => setOnionValue(idx, range.value));
  });

  document.querySelectorAll('[data-onion-set]').forEach(btn => {
    btn.addEventListener('click', () => {
      setOnionValue(btn.getAttribute('data-onion-set'), btn.getAttribute('data-val'));
    });
  });

  document.querySelectorAll('[data-onion-flip]').forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = btn.getAttribute('data-onion-flip');
      const range = document.querySelector('[data-onion-range="' + idx + '"]');
      const cur = range ? Number(range.value) : 50;
      setOnionValue(idx, cur >= 50 ? 0 : 100);
    });
  });

  function escapeSvg(text) {
    return String(text || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function renderHighlightBoxes(panelIdx, boxes, bannerText) {
    const panel = document.querySelector('.vp-panel[data-panel="' + panelIdx + '"]');
    if (!panel) return;
    const vpW = Number(panel.getAttribute('data-vp-w') || 1440);
    const vpH = Number(panel.getAttribute('data-vp-h') || 900);
    const strokeW = Math.max(3, Math.round(vpW * 0.0028));
    const fontSize = Math.max(13, Math.round(vpW * 0.0135));
    const labelH = Math.round(fontSize * 1.75);
    const padX = Math.round(fontSize * 0.55);

    const svgMarkup = boxes.map(box => {
      const x = Math.max(4, Math.min(box.x, vpW - 24));
      const y = Math.max(4, Math.min(box.y, vpH - 24));
      const w = Math.max(20, Math.min(box.x + box.width, vpW - 4) - x);
      const h = Math.max(20, Math.min(box.y + box.height, vpH - 4) - y);
      const label = box.label || 'FINDING';
      const approxW = Math.min(vpW - 16, Math.round(label.length * fontSize * 0.62 + padX * 2));
      const lx = Math.max(6, Math.min(x, vpW - approxW - 6));
      const ly = y - labelH - 6 >= 6 ? y - labelH - 6 : Math.min(y + h + 6, vpH - labelH - 6);
      return '<g>' +
        '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="2" fill="rgba(220,38,38,0.16)" stroke="#DC2626" stroke-width="' + strokeW + '" />' +
        '<rect x="' + lx + '" y="' + ly + '" width="' + approxW + '" height="' + labelH + '" rx="2" fill="#DC2626" />' +
        '<text x="' + (lx + padX) + '" y="' + (ly + Math.round(labelH * 0.68)) + '" fill="#FFFFFF" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="' + fontSize + '" font-weight="700">' + escapeSvg(label) + '</text>' +
      '</g>';
    }).join('');

    panel.querySelectorAll('.highlight-svg').forEach(svg => {
      svg.innerHTML = svgMarkup;
    });

    const bar = panel.querySelector('[data-finding-bar="' + panelIdx + '"]');
    const barText = panel.querySelector('[data-finding-text="' + panelIdx + '"]');
    const clearBtn = panel.querySelector('.clear-pin-btn[data-clear-pin="' + panelIdx + '"]');
    if (boxes.length > 0) {
      if (bar) bar.hidden = false;
      if (barText) barText.textContent = bannerText || (boxes.length + ' finding(s) highlighted on stage');
      if (clearBtn) clearBtn.hidden = false;
    } else {
      if (bar) bar.hidden = true;
      if (clearBtn) clearBtn.hidden = true;
    }
  }

  function clearPanelHighlights(panelIdx) {
    const panel = document.querySelector('.vp-panel[data-panel="' + panelIdx + '"]');
    if (!panel) return;
    panel.querySelectorAll('.finding-row.is-selected').forEach(r => {
      r.classList.remove('is-selected');
      r.setAttribute('aria-pressed', 'false');
    });
    const pinAllBtn = panel.querySelector('[data-pin-all="' + panelIdx + '"]');
    if (pinAllBtn) pinAllBtn.classList.remove('active');
    renderHighlightBoxes(panelIdx, [], '');
  }

  function selectFindingRow(row) {
    const panelIdx = row.getAttribute('data-panel-idx');
    const raw = row.getAttribute('data-box');
    if (!raw) return;
    const alreadySelected = row.classList.contains('is-selected');
    clearPanelHighlights(panelIdx);
    if (alreadySelected) return;
    try {
      const box = JSON.parse(raw);
      row.classList.add('is-selected');
      row.setAttribute('aria-pressed', 'true');
      renderHighlightBoxes(panelIdx, [box], '[' + box.status + '] ' + box.label + ' — ' + box.summary);
      const panel = document.querySelector('.vp-panel[data-panel="' + panelIdx + '"]');
      const stage = panel && panel.querySelector('.stage-well');
      if (stage) stage.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } catch (_) {}
  }

  document.querySelectorAll('.finding-row.is-clickable').forEach(row => {
    row.addEventListener('click', () => selectFindingRow(row));
    row.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        selectFindingRow(row);
      }
    });
  });

  document.querySelectorAll('[data-pin-all]').forEach(btn => {
    btn.addEventListener('click', () => {
      const panelIdx = btn.getAttribute('data-pin-all');
      const panel = document.querySelector('.vp-panel[data-panel="' + panelIdx + '"]');
      if (!panel) return;
      if (btn.classList.contains('active')) {
        clearPanelHighlights(panelIdx);
        return;
      }
      clearPanelHighlights(panelIdx);
      const boxes = [];
      panel.querySelectorAll('.finding-row[data-box]').forEach(r => {
        try { boxes.push(JSON.parse(r.getAttribute('data-box'))); } catch (_) {}
      });
      if (boxes.length > 0) {
        btn.classList.add('active');
        renderHighlightBoxes(panelIdx, boxes, 'Showing ' + boxes.length + ' boxed finding(s) on comparison stage');
      }
    });
  });

  document.querySelectorAll('[data-clear-pin]').forEach(btn => {
    btn.addEventListener('click', () => clearPanelHighlights(btn.getAttribute('data-clear-pin')));
  });

  async function copyAgentPrompt(triggerBtn, idleLabel) {
    const text = document.getElementById('agent-payload')?.textContent || '';
    try {
      await navigator.clipboard.writeText(text);
      triggerBtn.textContent = 'Copied (<400 tok)';
      setTimeout(() => { triggerBtn.textContent = idleLabel; }, 1600);
    } catch {
      triggerBtn.textContent = 'Copy manually';
    }
  }

  const copyBtn = document.getElementById('copy-agent-btn');
  if (copyBtn) copyBtn.addEventListener('click', () => copyAgentPrompt(copyBtn, 'Copy Agent Fix Prompt'));
  const copyTopBtn = document.getElementById('copy-agent-top-btn');
  if (copyTopBtn) copyTopBtn.addEventListener('click', () => copyAgentPrompt(copyTopBtn, 'Copy Agent Fix Prompt'));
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
