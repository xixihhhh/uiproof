import fs from "node:fs";
import path from "node:path";
import { withBrowser } from "../src/browser.js";
import { loadConfigFile } from "../src/config.js";
import { formatDiffForConsole } from "../src/format/console-formatter.js";
import { runDiff } from "../src/runner/diff-runner.js";

const ROOT = path.resolve(import.meta.dirname, "..");
const DEMO_DIR = path.join(ROOT, "examples", "demo-app");
const ASSETS_DIR = path.join(ROOT, "docs", "assets");

async function main() {
  fs.mkdirSync(ASSETS_DIR, { recursive: true });
  const cfg = loadConfigFile(path.join(DEMO_DIR, "uiproof.config.json"));
  const tmpOut = path.join(ROOT, ".uiproof-gen");

  const proofStripPath = path.join(ASSETS_DIR, "proof-strip.png");
  const htmlReportPath = path.join(ASSETS_DIR, "demo-report.html");

  const report = await runDiff({
    before: path.join(DEMO_DIR, "before-broken.html"),
    after: path.join(DEMO_DIR, "after-fixed.html"),
    viewports: cfg?.viewports,
    themes: cfg?.themes,
    steps: cfg?.steps,
    privacy: true,
    outDir: tmpOut,
    proofStripPath,
    htmlReportPath,
    title: "uiproof · Acme Cloud Billing PR #412 Proof Strip",
  });

  console.log(formatDiffForConsole(report));

  // Generate 1280x640 GitHub Social Preview PNG embedding the real proof-strip.png
  const proofStripB64 = fs.readFileSync(proofStripPath).toString("base64");
  const socialHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 1280px;
    height: 640px;
    overflow: hidden;
    background: radial-gradient(circle at 12% 18%, #172554 0%, #070b14 55%, #020617 100%);
    color: #f8fafc;
    font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif;
    display: grid;
    grid-template-columns: 1.05fr 0.95fr;
    gap: 28px;
    padding: 46px 52px;
    align-items: center;
    -webkit-font-smoothing: antialiased;
  }
  .left {
    display: flex;
    flex-direction: column;
    gap: 18px;
  }
  .badge-row {
    display: flex;
    gap: 10px;
    align-items: center;
  }
  .pill {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 12.5px;
    font-weight: 700;
    padding: 6px 12px;
    border-radius: 999px;
  }
  .pill-shield {
    background: rgba(14, 165, 233, 0.16);
    border: 1px solid rgba(56, 189, 248, 0.45);
    color: #bae6fd;
  }
  .pill-mit {
    background: rgba(16, 185, 129, 0.16);
    border: 1px solid rgba(52, 211, 153, 0.45);
    color: #6ee7b7;
  }
  .title-line {
    display: flex;
    align-items: center;
    gap: 14px;
  }
  .logo {
    width: 52px;
    height: 52px;
    border-radius: 14px;
    background: linear-gradient(135deg, #2563eb 0%, #10b981 100%);
    display: grid;
    place-items: center;
    font-weight: 900;
    font-size: 24px;
    color: #fff;
    letter-spacing: -0.04em;
    box-shadow: 0 12px 28px rgba(37, 99, 235, 0.35);
  }
  h1 {
    font-size: 54px;
    font-weight: 900;
    letter-spacing: -0.04em;
    line-height: 1;
  }
  .tagline {
    font-size: 21.5px;
    font-weight: 600;
    line-height: 1.38;
    color: #cbd5e1;
    max-width: 585px;
  }
  .tagline strong { color: #ffffff; }
  .checks {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
    margin-top: 6px;
  }
  .chk {
    background: rgba(15, 23, 42, 0.8);
    border: 1px solid rgba(148, 163, 184, 0.22);
    border-radius: 10px;
    padding: 11px 14px;
    font-size: 13.5px;
    font-weight: 600;
    color: #e2e8f0;
  }
  .chk span {
    display: block;
    font-family: ui-monospace, Menlo, monospace;
    font-size: 11.5px;
    font-weight: 500;
    color: #38bdf8;
    margin-top: 2px;
  }
  .cmd {
    margin-top: 4px;
    background: #020617;
    border: 1px solid rgba(148, 163, 184, 0.25);
    border-radius: 10px;
    padding: 12px 16px;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 13.5px;
    color: #a7f3d0;
  }
  .right {
    position: relative;
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .preview-frame {
    width: 100%;
    border-radius: 14px;
    overflow: hidden;
    border: 1px solid rgba(148, 163, 184, 0.32);
    box-shadow: 0 28px 70px rgba(0, 0, 0, 0.65);
    background: #090e1a;
  }
  .preview-frame img {
    display: block;
    width: 100%;
    height: auto;
    max-height: 540px;
    object-fit: cover;
    object-position: top center;
  }
</style>
</head>
<body>
  <div class="left">
    <div class="badge-row">
      <span class="pill pill-shield">🛡 Post-PixelLeak Privacy Shield ON</span>
      <span class="pill pill-mit">MIT · MCP · CLI</span>
    </div>
    <div class="title-line">
      <div class="logo">ui</div>
      <h1>uiproof</h1>
    </div>
    <p class="tagline">
      Stop letting Coding Agents lie that <strong>“the modal is centered”</strong> — or leak internal screenshots to public repos.
    </p>
    <div class="checks">
      <div class="chk">Interactive Browser Probe<span>dx/dy modal · overflow · z-index</span></div>
      <div class="chk">&lt;400-Token Agent Output<span>vs 40k vision tokens</span></div>
      <div class="chk">Auto PII Redaction<span>emails · API keys · JWTs · phones</span></div>
      <div class="chk">Before / After / Diff Proof<span>Retina PNG + offline HTML report</span></div>
    </div>
    <div class="cmd">$ npx uiproof diff before.html after.html --steps "click:#open-modal"</div>
  </div>
  <div class="right">
    <div class="preview-frame">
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

  // Clean up temporary directory
  fs.rmSync(tmpOut, { recursive: true, force: true });

  console.log(`\nGenerated real assets:`);
  console.log(`  - ${proofStripPath}`);
  console.log(`  - ${htmlReportPath}`);
  console.log(`  - ${socialOut}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
