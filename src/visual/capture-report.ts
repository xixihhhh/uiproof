import fs from "node:fs";
import path from "node:path";
import type { ScenarioCapture } from "../types.js";
import { escapeHtml as esc } from "./html-report.js";

function vitalsPanel(cap: ScenarioCapture) {
  const v = cap.vitals;
  if (!v) return `<p>CLS ${cap.clsScore.toFixed(4)}</p>`;
  const shifts = v.shifts.map(shift => `<li>+${shift.value.toFixed(5)} at ${Math.round(shift.startTime)} ms
    ${shift.sources.map(s => `<div><code>${esc(s.selector)}</code> · Δx ${s.dx}px · Δy ${s.dy}px</div>`).join("")}</li>`).join("");
  return `<section class="vitals"><h3>Web Vitals</h3>
    <dl><dt>CLS · limit ${v.maxCls}</dt><dd class="${v.cls > v.maxCls ? "error" : ""}">${v.cls.toFixed(5)}</dd>
    <dt>Largest contentful paint</dt><dd>${v.lcpMs === null ? "—" : Math.round(v.lcpMs) + " ms"}</dd>
    <dt>Long tasks</dt><dd>${v.supported.includes("longtask") ? v.longTasks.count + " · " + v.longTasks.totalMs + " ms" : "—"}</dd></dl>
    ${shifts ? `<h4>Largest shifts in the peak window</h4><ul>${shifts}</ul>` : ""}
    <small>${Math.round(v.observedMs)} ms observed · ${v.excludedRecentInput} shifts excluded after input</small></section>`;
}

export function buildCaptureReport(captures: ScenarioCapture[], title = "Proof Studio") {
  const pairs = new Map<string, number>();
  const themes = [...new Set(captures.map(c => c.theme))];
  const panels = captures.map((cap, i) => {
    const key = JSON.stringify([cap.routeName, cap.viewport, cap.checkpointName ?? cap.stepLabel]);
    if (!pairs.has(key)) pairs.set(key, pairs.size);
    const label = [cap.routeName, cap.viewport.name, cap.checkpointName ?? cap.stepLabel].filter(Boolean).join(" · ");
    const errors = cap.issues.filter(f => f.severity === "error").length;
    const findings = cap.issues.map(f => `<article>
      <strong class="${f.severity}">${esc(f.kind)}</strong> <code>${esc(f.selector)}</code>
      <p>${esc(f.summary)}</p><small>${esc(f.fixHint)}</small></article>`).join("");
    return {
      tab: `<button data-tab="${i}" data-pair="${pairs.get(key)}" data-theme="${esc(cap.theme)}" aria-pressed="${i === 0}">
        <span class="${errors ? "error" : "pass"}">${errors ? errors + (errors === 1 ? " error" : " errors") : "Pass"}</span>
        ${esc(label)} <b>${esc(cap.theme)}</b></button>`,
      panel: `<section data-panel="${i}" ${i ? "hidden" : ""}>
        <figure>${cap.screenshotBase64 ? `<img alt="${esc(label)} in ${esc(cap.theme)} mode" src="data:image/png;base64,${esc(cap.screenshotBase64)}">` : "No screenshot saved"}</figure>
        <aside><h2>${esc(label)}</h2>
        <small>${esc(cap.theme.toUpperCase())} · ${cap.viewport.width} × ${cap.viewport.height} · ${cap.privacy.totalRedacted} redactions</small>
        ${vitalsPanel(cap)}<h3>Findings · ${cap.issues.length}</h3>${findings || "<p>No issues detected.</p>"}</aside></section>`
    };
  });
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <meta name="robots" content="noindex"><link rel="icon" href="data:,">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
    <title>UIProof · ${esc(title)}</title>
    <style>
      *{box-sizing:border-box}body{margin:0;background:#f6f6f2;color:#19201f;font:15px/1.5 system-ui,sans-serif}
      main{max-width:1520px;margin:auto;padding:clamp(14px,3vw,48px)}
      header,nav,div[role=group]{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
      header{justify-content:space-between}h1{font-size:22px;letter-spacing:-.04em;margin:0}
      h1 span{font-weight:400;color:#54615f}nav{margin:22px 0}b{font:600 11px monospace;text-transform:uppercase}
      button{font:inherit;font-size:13px;color:inherit;background:white;border:1px solid #c9ceca;border-radius:7px;padding:8px 12px;cursor:pointer;overflow-wrap:anywhere}
      button:hover{border-color:#161b19}button[aria-pressed=true]{background:#19201f;color:white;border-color:#19201f}
      button:focus-visible{outline:3px solid #3882ba;outline-offset:3px}button span{margin-right:8px}button b{margin-left:8px}
      .pass{color:#00754e}.error{color:#b02718}.warning{color:#8e5306}button[aria-pressed=true] .pass{color:#91f1ca}button[aria-pressed=true] .error{color:#ffafa4}
      [data-panel]{display:grid;grid-template-columns:minmax(0,1fr) minmax(300px,31%);border:1px solid #d5dad4;border-radius:12px;background:white;overflow:hidden}
      [hidden]{display:none}figure{margin:0;background:#eceee9;padding:16px;display:flex;align-items:flex-start;justify-content:center}
      img{max-width:100%;max-height:82vh;object-fit:contain;box-shadow:0 2px 8px #1111}aside{padding:22px;overflow-wrap:anywhere}
      h2{font-size:18px;margin:0}h3{margin:24px 0 10px;font-size:16px}h4{margin:12px 0;font-size:14px}
      article{padding:14px 0;border-top:1px solid #e1e4de}p{margin:5px 0}code,small{color:#4d5c59}
      dl{display:grid;grid-template-columns:1fr auto;gap:5px;margin:0;font-variant-numeric:tabular-nums}
      dd{text-align:right;font-weight:600;margin:0}ul{padding-left:20px;font-size:14px}li{margin:6px 0}
      @media(max-width:780px){[data-panel]{grid-template-columns:1fr}img{max-height:55vh}}
    </style></head><body><main>
    <header><h1>UIProof <span>/ ${esc(title)}</span></h1>
    <div role="group" aria-label="Captured theme">
      ${["all", ...themes].map(t => `<button data-theme-filter="${esc(t)}" aria-pressed="${t === "all"}">${t === "all" ? "All" : t === "dark" ? "Dark" : "Light"}</button>`).join("")}
    </div></header>
    <nav aria-label="Captures">${panels.map(p => p.tab).join("")}</nav>
    <div aria-live="polite">${panels.map(p => p.panel).join("")}</div>
    </main><script>
    const tabs = Array.from(document.querySelectorAll("[data-tab]"));
    const filters = document.querySelectorAll("[data-theme-filter]");
    function select(tab) {
      tabs.forEach(t => t.setAttribute("aria-pressed", String(t === tab)));
      document.querySelectorAll("[data-panel]").forEach(p => p.hidden = p.dataset.panel !== tab.dataset.tab);
    }
    tabs.forEach(tab => tab.onclick = () => select(tab));
    filters.forEach(filter => filter.onclick = () => {
      const theme = filter.dataset.themeFilter;
      const active = tabs.find(t => t.getAttribute("aria-pressed") === "true");
      filters.forEach(b => b.setAttribute("aria-pressed", String(b === filter)));
      tabs.forEach(t => t.hidden = theme !== "all" && t.dataset.theme !== theme);
      const visible = tabs.filter(t => !t.hidden);
      select(visible.includes(active) ? active : visible.find(t => t.dataset.pair === active.dataset.pair) || visible[0]);
    });
    </script></body></html>`;
}

export function writeCaptureReport(outDir: string, captures: ScenarioCapture[], title?: string) {
  const dest = path.resolve(outDir, "report.html");
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(dest, buildCaptureReport(captures, title));
  return dest;
}
