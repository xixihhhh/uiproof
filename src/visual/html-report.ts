import fs from "node:fs";
import path from "node:path";
import type { CheckIssue, DiffReport } from "../types.js";
import { formatDiffForAgent } from "../format/agent-formatter.js";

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
 * with Before/After swipe slider, Pixel Diff heatmap toggle, geometric breakdown,
 * privacy redaction audit, and 1-click Copy Agent Repair Payload.
 */
export function buildInteractiveHtmlReport(report: DiffReport, title?: string): string {
  const agentPayload = formatDiffForAgent(report, 380);

  const tabsHtml = report.comparisons
    .map((cmp, idx) => {
      const openCount = cmp.remainingIssues.length + cmp.newIssues.length;
      return `
        <button class="vp-tab ${idx === 0 ? "active" : ""}" data-tab="${idx}" type="button">
          <span class="tab-dot ${openCount === 0 ? "dot-pass" : "dot-fail"}"></span>
          <span>${escapeHtml(cmp.viewport.name)} (${cmp.viewport.width}×${cmp.viewport.height})</span>
          <span class="tab-meta">${cmp.diffPercent}% diff</span>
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
        : `<div class="log-empty">0 console errors, 0 uncaught exceptions, 0 HTTP 4xx/5xx responses.</div>`;

      const isMobile = cmp.viewport.width <= 500;

      return `
        <div class="vp-panel ${idx === 0 ? "active" : ""}" data-panel="${idx}">
          <div class="toolbar">
            <div class="mode-group">
              <button class="mode-btn active" data-mode="swipe" data-target="${idx}" type="button">Swipe Compare</button>
              <button class="mode-btn" data-mode="side" data-target="${idx}" type="button">Side-by-Side</button>
              <button class="mode-btn" data-mode="diff" data-target="${idx}" type="button">Pixel Diff (${cmp.diffPercent}%)</button>
            </div>
            <div class="step-pill">Step: <code>${escapeHtml(cmp.stepLabel)}</code> · CLS: ${cmp.before.clsScore.toFixed(3)} → ${cmp.after.clsScore.toFixed(3)}</div>
          </div>

          <div class="view-container view-swipe active" data-view="swipe-${idx}">
            <div class="swipe-stage ${isMobile ? "stage-mobile" : ""}" data-swipe="${idx}">
              <img class="swipe-img swipe-after" src="${afterSrc}" alt="After fixed state" draggable="false" />
              <div class="swipe-before-wrap" style="clip-path: inset(0 50% 0 0);">
                <img class="swipe-img swipe-before" src="${beforeSrc}" alt="Before broken state" draggable="false" />
              </div>
              <div class="swipe-handle" style="left: 50%;">
                <div class="swipe-knob">⇄</div>
              </div>
              <span class="corner-tag tag-left">BEFORE (${cmp.before.issues.filter((i) => i.severity === "error").length} errors)</span>
              <span class="corner-tag tag-right">AFTER (${cmp.after.issues.filter((i) => i.severity === "error").length} errors)</span>
              <input class="swipe-range" type="range" min="0" max="100" value="50" aria-label="Before and after comparison slider" data-range="${idx}" />
            </div>
          </div>

          <div class="view-container view-side" data-view="side-${idx}">
            <div class="side-grid ${isMobile ? "side-mobile" : ""}">
              <figure>
                <figcaption>BEFORE · ${cmp.before.issues.filter((i) => i.severity === "error").length} errors</figcaption>
                <img src="${beforeSrc}" alt="Before" />
              </figure>
              <figure>
                <figcaption>AFTER · ${cmp.after.issues.filter((i) => i.severity === "error").length} errors</figcaption>
                <img src="${afterSrc}" alt="After" />
              </figure>
            </div>
          </div>

          <div class="view-container view-diff" data-view="diff-${idx}">
            <div class="diff-wrap ${isMobile ? "stage-mobile" : ""}">
              <img src="${diffSrc}" alt="Pixel diff map" />
            </div>
          </div>

          <h3 class="section-h">Geometric &amp; Interactive Verification Breakdown</h3>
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
              : `<div class="empty-ok">✓ All 8 deterministic geometric &amp; runtime checks passed on both snapshots.</div>`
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
<title>${escapeHtml(title || "uiproof Interactive Visual Proof Report")}</title>
<style>
  :root {
    --bg: #070b14;
    --surface: #0f172a;
    --surface-2: #162033;
    --border: rgba(148, 163, 184, 0.2);
    --text: #f1f5f9;
    --muted: #94a3b8;
    --pass: #10b981;
    --fail: #f43f5e;
    --accent: #38bdf8;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    background: var(--bg);
    color: var(--text);
    font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif;
    line-height: 1.5;
    padding: 28px 20px 64px;
  }
  .wrap { max-width: 1240px; margin: 0 auto; }
  .topbar {
    display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 16px;
    background: var(--surface); border: 1px solid var(--border); border-radius: 16px; padding: 20px 24px;
    margin-bottom: 18px;
  }
  .brand { display: flex; align-items: center; gap: 12px; }
  .mark {
    width: 38px; height: 38px; border-radius: 10px;
    background: linear-gradient(135deg, #2563eb, #10b981);
    display: grid; place-items: center; font-weight: 800; color: #fff; font-size: 17px;
  }
  .brand h1 { font-size: 20px; font-weight: 800; letter-spacing: -0.02em; }
  .brand p { font-size: 13px; color: var(--muted); }
  .status-pills { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
  .pill {
    padding: 6px 13px; border-radius: 999px; font-size: 12px; font-weight: 700;
    border: 1px solid var(--border); background: var(--surface-2);
  }
  .pill-shield { background: rgba(14, 165, 233, 0.14); border-color: rgba(56, 189, 248, 0.35); color: #bae6fd; }
  .pill-pass { background: rgba(16, 185, 129, 0.16); border-color: rgba(52, 211, 153, 0.4); color: #6ee7b7; }
  .pill-fail { background: rgba(244, 63, 94, 0.16); border-color: rgba(251, 113, 133, 0.4); color: #fda4af; }
  .kpi-grid {
    display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; margin-bottom: 18px;
  }
  .kpi {
    background: var(--surface); border: 1px solid var(--border); border-radius: 12px; padding: 14px 16px;
  }
  .kpi-label { font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; color: var(--muted); }
  .kpi-val { font-size: 24px; font-weight: 800; margin-top: 4px; font-variant-numeric: tabular-nums; }
  .tabs { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 14px; }
  .vp-tab {
    display: inline-flex; align-items: center; gap: 8px; padding: 9px 14px; border-radius: 10px;
    background: var(--surface); border: 1px solid var(--border); color: #cbd5e1;
    font-size: 13px; font-weight: 600; cursor: pointer;
  }
  .vp-tab.active { background: #1e293b; border-color: #38bdf8; color: #fff; }
  .tab-dot { width: 8px; height: 8px; border-radius: 999px; }
  .dot-pass { background: var(--pass); }
  .dot-fail { background: var(--fail); }
  .tab-meta { font-family: ui-monospace, Menlo, monospace; font-size: 11px; color: var(--muted); }
  .vp-panel {
    display: none; background: var(--surface); border: 1px solid var(--border);
    border-radius: 16px; padding: 20px;
  }
  .vp-panel.active { display: block; }
  .toolbar {
    display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 16px;
  }
  .mode-group { display: inline-flex; background: #090e1a; padding: 4px; border-radius: 10px; border: 1px solid var(--border); }
  .mode-btn {
    border: 0; background: transparent; color: var(--muted); padding: 7px 13px; border-radius: 7px;
    font-size: 12.5px; font-weight: 600; cursor: pointer;
  }
  .mode-btn.active { background: #1e293b; color: #fff; }
  .step-pill { font-size: 12px; color: var(--muted); }
  .step-pill code { color: #e2e8f0; background: #1e293b; padding: 2px 7px; border-radius: 5px; }
  .view-container { display: none; }
  .view-container.active { display: block; }
  .swipe-stage {
    position: relative; width: 100%; margin: 0 auto; border-radius: 12px; overflow: hidden;
    border: 1px solid rgba(148, 163, 184, 0.28); background: #020617; user-select: none;
  }
  .stage-mobile { max-width: 390px; }
  .swipe-img { display: block; width: 100%; height: auto; }
  .swipe-before-wrap { position: absolute; inset: 0; }
  .swipe-handle {
    position: absolute; top: 0; bottom: 0; width: 2px; background: #38bdf8;
    box-shadow: 0 0 12px rgba(56, 189, 248, 0.9); pointer-events: none;
  }
  .swipe-knob {
    position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%);
    width: 36px; height: 36px; border-radius: 999px; background: #0f172a;
    border: 2px solid #38bdf8; color: #fff; display: grid; place-items: center; font-weight: 800;
  }
  .swipe-range {
    position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: ew-resize; z-index: 5;
  }
  .corner-tag {
    position: absolute; top: 12px; padding: 4px 10px; border-radius: 6px; font-size: 11px;
    font-weight: 700; font-family: ui-monospace, Menlo, monospace; z-index: 4; pointer-events: none;
  }
  .tag-left { left: 12px; background: rgba(225, 29, 72, 0.9); color: #fff; }
  .tag-right { right: 12px; background: rgba(5, 150, 105, 0.9); color: #fff; }
  .side-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 16px; }
  .side-mobile { max-width: 820px; margin: 0 auto; }
  .side-grid figure { border: 1px solid var(--border); border-radius: 10px; overflow: hidden; background: #020617; }
  .side-grid figcaption { padding: 8px 12px; font-size: 12px; font-weight: 700; background: #162033; color: #cbd5e1; }
  .side-grid img, .diff-wrap img { display: block; width: 100%; height: auto; }
  .diff-wrap { margin: 0 auto; border: 1px solid var(--border); border-radius: 12px; overflow: hidden; background: #020617; }
  .section-h { font-size: 14px; font-weight: 700; margin: 22px 0 10px; color: #e2e8f0; }
  .table-wrap { overflow-x: auto; border: 1px solid var(--border); border-radius: 10px; }
  table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
  th, td { text-align: left; padding: 10px 12px; border-bottom: 1px solid rgba(148, 163, 184, 0.12); vertical-align: top; }
  th { background: #162033; color: #cbd5e1; font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; }
  code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11.5px; }
  .badge { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 10.5px; font-weight: 800; }
  .badge-pass { background: rgba(16, 185, 129, 0.18); color: #6ee7b7; }
  .badge-fail { background: rgba(244, 63, 94, 0.18); color: #fda4af; }
  .issue-summary { font-weight: 600; color: #f8fafc; }
  .issue-details { font-size: 11.5px; color: var(--muted); margin-top: 2px; }
  .css-snap { color: #93c5fd; word-break: break-word; }
  .fix-hint { color: #cbd5e1; }
  .empty-ok {
    padding: 14px 16px; border-radius: 10px; background: rgba(16, 185, 129, 0.12);
    border: 1px solid rgba(52, 211, 153, 0.3); color: #6ee7b7; font-size: 13px; font-weight: 600;
  }
  .log-drawer { margin-top: 16px; border: 1px solid var(--border); border-radius: 10px; padding: 10px 14px; background: #090e1a; }
  .log-drawer summary { cursor: pointer; font-size: 12.5px; font-weight: 600; color: #cbd5e1; }
  .log-body { margin-top: 10px; font-family: ui-monospace, Menlo, monospace; font-size: 11.5px; color: var(--muted); }
  .agent-box {
    margin-top: 20px; background: var(--surface); border: 1px solid var(--border); border-radius: 14px; padding: 16px 20px;
  }
  .agent-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; }
  .copy-btn {
    border: 1px solid rgba(56, 189, 248, 0.45); background: rgba(14, 165, 233, 0.15); color: #bae6fd;
    padding: 6px 12px; border-radius: 8px; font-size: 12px; font-weight: 600; cursor: pointer;
  }
  pre {
    background: #020617; border: 1px solid rgba(148, 163, 184, 0.15); border-radius: 10px;
    padding: 14px; overflow-x: auto; font-size: 12px; color: #e2e8f0;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  }
  footer { margin-top: 24px; text-align: center; font-size: 12px; color: var(--muted); }
</style>
</head>
<body>
  <div class="wrap">
    <header class="topbar">
      <div class="brand">
        <div class="mark">ui</div>
        <div>
          <h1>${escapeHtml(title || "uiproof Interactive Visual Proof Report")}</h1>
          <p>Offline-first Before/After verification · Zero external network calls</p>
        </div>
      </div>
      <div class="status-pills">
        <span class="pill pill-shield">🛡 ${escapeHtml(report.privacySummary.summary)}</span>
        <span class="pill ${report.passed ? "pill-pass" : "pill-fail"}">${report.passed ? "PASS" : "FAIL"}</span>
      </div>
    </header>

    <section class="kpi-grid">
      <div class="kpi"><div class="kpi-label">Bugs Verified Fixed</div><div class="kpi-val" style="color:#34d399">${report.totalFixed}</div></div>
      <div class="kpi"><div class="kpi-label">Remaining / New Errors</div><div class="kpi-val" style="color:${report.totalRemaining + report.totalNew === 0 ? "#34d399" : "#fb7185"}">${report.totalRemaining + report.totalNew}</div></div>
      <div class="kpi"><div class="kpi-label">Avg Pixel Diff</div><div class="kpi-val">${report.overallDiffPercent}%</div></div>
      <div class="kpi"><div class="kpi-label">PII Redacted</div><div class="kpi-val" style="color:#38bdf8">${report.privacySummary.totalRedacted}</div></div>
    </section>

    <div class="tabs">${tabsHtml}</div>
    ${sectionsHtml}

    <section class="agent-box">
      <div class="agent-head">
        <strong>Ultra-Low-Token Agent Proof Payload (&lt;400 tokens)</strong>
        <button class="copy-btn" id="copy-agent-btn" type="button">Copy Payload</button>
      </div>
      <pre id="agent-payload">${escapeHtml(agentPayload)}</pre>
    </section>

    <footer>Generated locally by uiproof v${escapeHtml(report.version)} at ${escapeHtml(report.timestamp)} · Post-PixelLeak Privacy Shield</footer>
  </div>

<script>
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
        copyBtn.textContent = 'Copied!';
        setTimeout(() => { copyBtn.textContent = 'Copy Payload'; }, 1500);
      } catch {
        copyBtn.textContent = 'Select & copy manually';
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
