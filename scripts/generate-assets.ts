import fs from "node:fs";
import path from "node:path";
import { withBrowser } from "../src/browser.js";
import { UIPROOF_VERSION, loadConfigFile } from "../src/config.js";
import { formatDiffForConsole } from "../src/format/console-formatter.js";
import { runDiff } from "../src/runner/diff-runner.js";
import { runSuite } from "../src/runner/suite-runner.js";

const ROOT = path.resolve(import.meta.dirname, "..");
const DEMO_DIR = path.join(ROOT, "examples", "demo-app");
const ASSETS_DIR = path.join(ROOT, "docs", "assets");

const BRAND_MARK_SVG = `<svg width="36" height="36" viewBox="0 0 24 24" fill="none" aria-hidden="true">
  <path d="M3 8V4.5A1.5 1.5 0 0 1 4.5 3H8M16 3h3.5A1.5 1.5 0 0 1 21 4.5V8M21 16v3.5a1.5 1.5 0 0 1-1.5 1.5H16M8 21H4.5A1.5 1.5 0 0 1 3 19.5V16" stroke="#0C0C0E" stroke-width="1.75" stroke-linecap="square"/>
  <path d="M12 7v2.5M12 14.5V17M7 12h2.5M14.5 12H17" stroke="#52525B" stroke-width="1.5" stroke-linecap="square"/>
  <circle cx="12" cy="12" r="2.1" fill="#DC2626"/>
</svg>`;

async function main() {
  fs.mkdirSync(ASSETS_DIR, { recursive: true });
  const cfg = loadConfigFile(path.join(DEMO_DIR, "uiproof.config.json"));
  const tmpOut = path.join(ROOT, ".uiproof-gen");

  const suite = await runSuite({
    configPath: path.join(DEMO_DIR, "vitals.yaml"),
    outDir: path.join(tmpOut, "vitals"),
  });
  if (!suite.htmlReportPath || suite.routes[0]?.passed !== true || suite.passed) {
    throw new Error("Expected both a stable control and a failing vitals example.");
  }
  fs.writeFileSync(path.join(ASSETS_DIR, "vitals-report.html"),
    fs.readFileSync(suite.htmlReportPath, "utf8").replace(/[ \t]+$/gm, ""));
  const proofStripPath = path.join(ASSETS_DIR, "proof-strip.png");
  const htmlReportPath = path.join(ASSETS_DIR, "demo-report.html");

  const report = await runDiff({
    before: path.join(DEMO_DIR, "before-broken.html"),
    after: path.join(DEMO_DIR, "after-fixed.html"),
    viewports: cfg?.viewports,
    themes: ["light", "dark"],
    steps: cfg?.steps,
    privacy: true,
    outDir: tmpOut,
    proofStripPath,
    htmlReportPath,
    title: "uiproof / Acme Cloud Billing PR #412 Proof Studio",
  });

  // The fixture is reachable from the product page but has no independent search intent.
  const demo = fs.readFileSync(htmlReportPath, "utf8").replaceAll(proofStripPath, "proof-strip.png").replace(/[ \t]+$/gm, "");
  fs.writeFileSync(htmlReportPath, demo.replace("<title>", '<meta name="robots" content="noindex" />\n<link rel="icon" href="data:," />\n<title>'));

  console.log(formatDiffForConsole(report));

  // Generate 2026 Gallery Warm Alabaster 1280x640 GitHub Social Preview embedding the REAL upgraded proof-strip.png
  const proofStripB64 = fs.readFileSync(proofStripPath).toString("base64");
  const socialHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    position: relative;
    width: 1280px;
    height: 640px;
    overflow: hidden;
    background-color: #F7F6F2;
    background-image:
      linear-gradient(to right, rgba(12, 12, 14, 0.045) 1px, transparent 1px),
      linear-gradient(to bottom, rgba(12, 12, 14, 0.045) 1px, transparent 1px);
    background-size: 48px 48px;
    color: #0C0C0E;
    font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    padding: 44px 52px;
    display: grid;
    grid-template-columns: 1.02fr 0.98fr;
    gap: 40px;
    align-items: center;
    font-variant-numeric: tabular-nums;
    -webkit-font-smoothing: antialiased;
  }
  .reg-mark {
    position: absolute;
    font-family: "JetBrains Mono", ui-monospace, Menlo, monospace;
    font-size: 13px;
    color: #71717A;
    line-height: 1;
  }
  .rm-tl { top: 18px; left: 22px; }
  .rm-tr { top: 18px; right: 22px; }
  .rm-bl { bottom: 18px; left: 22px; }
  .rm-br { bottom: 18px; right: 22px; }
  .left {
    display: flex;
    flex-direction: column;
    gap: 18px;
  }
  .brand-line {
    display: flex;
    align-items: center;
    gap: 13px;
  }
  .brand-name {
    font-size: 24px;
    font-weight: 800;
    letter-spacing: -0.04em;
    color: #0C0C0E;
  }
  .brand-meta {
    margin-left: 4px;
    font-family: "JetBrains Mono", ui-monospace, Menlo, monospace;
    font-size: 11.5px;
    font-weight: 600;
    letter-spacing: 0.06em;
    color: #3F3F46;
    border: 1px solid #CEC9BE;
    background: #FFFFFF;
    padding: 4px 9px;
  }
  h1 {
    font-size: 50px;
    font-weight: 800;
    letter-spacing: -0.045em;
    line-height: 1.03;
    color: #0C0C0E;
  }
  .lead {
    font-size: 17px;
    font-weight: 500;
    line-height: 1.48;
    color: #3F3F46;
    max-width: 540px;
  }
  .spec-list {
    border-top: 1px solid #CEC9BE;
    border-bottom: 1px solid #CEC9BE;
    padding: 15px 0;
    display: flex;
    flex-direction: column;
    gap: 9px;
    font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 11.5px;
    letter-spacing: 0.02em;
  }
  .spec-row {
    display: flex;
    align-items: baseline;
    gap: 10px;
  }
  .spec-idx { color: #DC2626; font-weight: 700; }
  .spec-key { color: #0C0C0E; font-weight: 700; }
  .spec-val { color: #57534E; }
  .cmd-line {
    display: inline-flex;
    align-items: center;
    background: #FFFFFF;
    border: 1px solid #CEC9BE;
    padding: 10px 14px;
    font-family: "JetBrains Mono", ui-monospace, Menlo, monospace;
    font-size: 12px;
    color: #0C0C0E;
    width: fit-content;
  }
  .cmd-prompt { color: #DC2626; font-weight: 700; margin-right: 8px; }
  .right {
    height: 552px;
    background: #EFECE6;
    border: 1px solid #CEC9BE;
    padding: 12px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .right-caption {
    display: flex;
    justify-content: space-between;
    font-family: "JetBrains Mono", ui-monospace, Menlo, monospace;
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.08em;
    color: #3F3F46;
    text-transform: uppercase;
  }
  .right-caption .pass { color: #15803D; }
  .preview-well {
    flex: 1;
    overflow: hidden;
    background: #09090B;
    border: 1px solid #27272A;
  }
  .preview-well img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: top center;
  }
</style>
</head>
<body>
  <span class="reg-mark rm-tl" aria-hidden="true">+</span>
  <span class="reg-mark rm-tr" aria-hidden="true">+</span>
  <span class="reg-mark rm-bl" aria-hidden="true">+</span>
  <span class="reg-mark rm-br" aria-hidden="true">+</span>

  <div class="left">
    <div class="brand-line">
      ${BRAND_MARK_SVG}
      <span class="brand-name">uiproof</span>
      <span class="brand-meta">v${UIPROOF_VERSION} · MIT · 7-TOOL MCP</span>
    </div>
    <h1>Stop letting Coding Agents lie about UI.</h1>
    <p class="lead">Local-first interactive visual verification, WCAG AA &amp; focus probing, golden baselines, and Post-PixelLeak PR proof gate.</p>
    <div class="spec-list">
      <div class="spec-row"><span class="spec-idx">01</span><span class="spec-key">12 PROBES</span><span class="spec-val">dx/dy modal · WCAG AA · Tab focus · fonts · --mask</span></div>
      <div class="spec-row"><span class="spec-idx">02</span><span class="spec-key">LOCAL BASELINES</span><span class="spec-val">SHA-256 golden snapshots · 3-mode Proof Studio</span></div>
      <div class="spec-row"><span class="spec-idx">03</span><span class="spec-key">POST-PIXELLEAK</span><span class="spec-val">auto PII redaction · private CI action · &lt;400 tok</span></div>
    </div>
    <div class="cmd-line"><span class="cmd-prompt">$</span>uiproof diff before.html after.html --steps "click:#open-modal"</div>
  </div>

  <div class="right">
    <div class="right-caption">
      <span>FIG. 01 · REAL PROOF STRIP</span>
      <span class="pass">PASS · ${report.totalFixed} VERIFIED FIXED</span>
    </div>
    <div class="preview-well">
      <img src="data:image/png;base64,${proofStripB64}" alt="Real uiproof proof strip" />
    </div>
  </div>
</body>
</html>`;

  const socialOut = path.join(ASSETS_DIR, "social-preview.png");
  await withBrowser({}, async (browser) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 640 }, deviceScaleFactor: 1 });
    try {
      const page = await ctx.newPage();
      await page.setContent(socialHtml, { waitUntil: "load" });
      await page.screenshot({ path: socialOut, fullPage: false, type: "png" });
    } finally {
      await ctx.close();
    }
  });

  fs.rmSync(tmpOut, { recursive: true, force: true });

  console.log(`\nGenerated real 2026 Gallery Proof-Sheet assets (v${UIPROOF_VERSION}):`);
  console.log(`  - ${proofStripPath}`);
  console.log(`  - ${htmlReportPath}`);
  console.log(`  - ${socialOut}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
