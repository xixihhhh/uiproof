import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PNG } from "pngjs";
import { afterAll, describe, expect, it } from "vitest";
import { withBrowser } from "../src/browser.js";
import { runCheck } from "../src/runner/check-runner.js";
import { applyCdpColorScheme, setCdpColorScheme } from "../src/runner/context.js";
import { runMatrix } from "../src/runner/matrix-runner.js";

const ROOT = path.resolve(import.meta.dirname, "..");
const CLI_BIN = path.join(ROOT, "dist", "cli.js");
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "uiproof-v03-e2e-"));

const DARK_BROKEN_HTML = path.join(tmpDir, "dark-broken.html");
const DUAL_CLEAN_HTML = path.join(tmpDir, "dual-clean.html");
const MATRIX_BROKEN_HTML = path.join(tmpDir, "matrix-broken.html");
const MATRIX_CLEAN_HTML = path.join(tmpDir, "matrix-clean.html");

fs.writeFileSync(
  DARK_BROKEN_HTML,
  `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Dual-Theme Contrast Regression Fixture</title>
<style>
  :root {
    --bg: #FFFFFF;
    --surface: #F8FAFC;
    --ink: #0F172A;
    --muted: #475569;
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --bg: #09090B;
      --surface: #111113;
      --ink: #FAFAFA;
      --muted: #A1A1AA;
    }
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, sans-serif;
    background: var(--bg);
    color: var(--ink);
    padding: 32px;
    line-height: 1.5;
  }
  .card {
    max-width: 680px;
    background: var(--surface);
    border: 1px solid #3F3F46;
    border-radius: 10px;
    padding: 24px;
  }
  h1 { font-size: 24px; margin-bottom: 12px; }
  #dark-good-text { font-size: 15px; color: var(--muted); margin-bottom: 12px; }
  /* Classic dark-mode bug: hardcoded dark text looks great on white (#F8FAFC = 14.5:1)
     but becomes nearly invisible text-on-dark (#1F2937 on #111113 = 1.24:1) in dark mode! */
  #dark-broken-note { font-size: 14px; color: #1F2937; margin-bottom: 16px; }
  button {
    min-width: 120px;
    min-height: 44px;
    padding: 0 18px;
    background: #2563EB;
    color: #FFFFFF;
    border: 0;
    border-radius: 8px;
    font-size: 14px;
    font-weight: 600;
  }
  button:focus-visible { outline: 2px solid #F97316; outline-offset: 2px; }
</style>
</head>
<body>
  <main class="card">
    <h1>Theme Token Audit</h1>
    <p id="dark-good-text">Properly tokenized copy stays readable across both light and dark modes.</p>
    <p id="dark-broken-note">Hardcoded dark gray billing notice that fails WCAG AA in dark mode.</p>
    <p>Contact: security@acme-corp.internal</p>
    <button type="button" id="cta-btn">Save Settings</button>
  </main>
</body>
</html>`,
  "utf8"
);

fs.writeFileSync(
  DUAL_CLEAN_HTML,
  `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Dual-Theme Clean Fixture</title>
<style>
  :root {
    --bg: #F7F6F2;
    --surface: #FFFFFF;
    --ink: #0C0C0E;
    --muted: #57534E;
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --bg: #09090B;
      --surface: #111113;
      --ink: #FAFAFA;
      --muted: #D4D4D8;
    }
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, sans-serif;
    background: var(--bg);
    color: var(--ink);
    padding: 24px;
  }
  .card {
    max-width: 720px;
    background: var(--surface);
    padding: 24px;
    border-radius: 8px;
  }
  h1 { font-size: 24px; margin-bottom: 10px; }
  p { font-size: 14px; color: var(--muted); margin-bottom: 14px; }
  button {
    min-width: 120px;
    min-height: 44px;
    padding: 0 16px;
    background: #1D4ED8;
    color: #FFFFFF;
    border: 0;
    border-radius: 6px;
    font-size: 14px;
    font-weight: 600;
  }
  button:focus-visible { outline: 2px solid #EF4444; outline-offset: 2px; }
</style>
</head>
<body>
  <main class="card">
    <h1>Dual-Theme Verified Card</h1>
    <p>Every color token meets WCAG 2.1 AA in both light and dark themes.</p>
    <button type="button" id="ok-btn">Continue</button>
  </main>
</body>
</html>`,
  "utf8"
);

fs.writeFileSync(
  MATRIX_BROKEN_HTML,
  `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Responsive Matrix Regression Fixture</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, sans-serif;
    background: #F7F6F2;
    color: #0C0C0E;
    padding: 20px;
  }
  .toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 16px;
  }
  /* Fails <44x44 touch target on mobile 375px & tablet 768px */
  #tiny-icon-btn {
    width: 28px;
    height: 28px;
    background: #0C0C0E;
    color: #FFFFFF;
    border: 0;
    border-radius: 4px;
    font-size: 12px;
  }
  #ok-action-btn {
    min-width: 120px;
    min-height: 44px;
    padding: 0 16px;
    background: #1D4ED8;
    color: #FFFFFF;
    border: 0;
    border-radius: 6px;
    font-size: 14px;
  }
  button:focus-visible { outline: 2px solid #DC2626; outline-offset: 2px; }
  /* Rigid 460px banner causes horizontal overflow at 375px, fits cleanly at 768/1280/1440 */
  #rigid-banner {
    width: 460px;
    padding: 16px;
    background: #FFFFFF;
    border: 1px solid #CEC9BE;
    border-radius: 8px;
  }
</style>
</head>
<body>
  <div class="toolbar">
    <h1>Responsive Matrix Test</h1>
    <div style="display:flex; gap:10px; align-items:center;">
      <button id="tiny-icon-btn" type="button" aria-label="Menu">≡</button>
      <button id="ok-action-btn" type="button">Deploy</button>
    </div>
  </div>
  <section id="rigid-banner">
    <p>Account owner: alice.chen@acme-corp.internal</p>
    <p>Fixed 460px block overflows narrow mobile screens at 375px.</p>
  </section>
</body>
</html>`,
  "utf8"
);

fs.writeFileSync(
  MATRIX_CLEAN_HTML,
  `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Responsive Matrix Clean Fixture</title>
<style>
  :root {
    --bg: #F7F6F2;
    --surface: #FFFFFF;
    --ink: #0C0C0E;
    --muted: #57534E;
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --bg: #09090B;
      --surface: #111113;
      --ink: #FAFAFA;
      --muted: #D4D4D8;
    }
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, sans-serif;
    background: var(--bg);
    color: var(--ink);
    padding: 20px;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
    gap: 16px;
    max-width: 1200px;
    margin: 0 auto;
  }
  .card {
    background: var(--surface);
    border: 1px solid #3F3F46;
    border-radius: 8px;
    padding: 20px;
    min-width: 0;
  }
  h1 { font-size: 22px; margin-bottom: 12px; }
  p { font-size: 14px; color: var(--muted); margin-bottom: 14px; }
  button {
    min-width: 120px;
    min-height: 48px;
    padding: 0 18px;
    background: #1D4ED8;
    color: #FFFFFF;
    border: 0;
    border-radius: 8px;
    font-size: 14px;
    font-weight: 600;
  }
  button:focus-visible { outline: 2px solid #EF4444; outline-offset: 2px; }
</style>
</head>
<body>
  <main class="grid">
    <section class="card">
      <h1>Responsive Card A</h1>
      <p>Clean fluid grid with >=48px touch targets across all 4 breakpoints.</p>
      <button type="button" id="btn-a">Inspect</button>
    </section>
    <section class="card">
      <h1>Responsive Card B</h1>
      <p>Zero horizontal overflow from 375px up to 1440px in both light &amp; dark themes.</p>
      <button type="button" id="btn-b">Verify</button>
    </section>
  </main>
</body>
</html>`,
  "utf8"
);

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("v0.3.0 Real Chromium Dual-Theme CDP & Responsive Breakpoint Matrix E2E", () => {
  it("emulates prefers-color-scheme directly via CDP Emulation.setEmulatedMedia", async () => {
    await withBrowser({}, async (browser) => {
      const context = await browser.newContext({ viewport: { width: 800, height: 600 } });
      const page = await context.newPage();
      const cdp = await applyCdpColorScheme(context, page, "dark");
      try {
        await page.setContent("<!doctype html><html><body>Hello</body></html>");
        const isDark = await page.evaluate(() =>
          window.matchMedia("(prefers-color-scheme: dark)").matches
        );
        expect(isDark).toBe(true);

        await setCdpColorScheme(cdp, "light");
        const isLight = await page.evaluate(() =>
          window.matchMedia("(prefers-color-scheme: light)").matches
        );
        expect(isLight).toBe(true);
      } finally {
        await cdp.detach().catch(() => {});
        await context.close();
      }
    });
  });

  it("catches dark-mode text-on-dark WCAG AA contrast failure while light mode passes (--themes light,dark)", async () => {
    const outDir = path.join(tmpDir, "dual-broken-out");
    const report = await runCheck({
      target: DARK_BROKEN_HTML,
      viewports: [{ name: "desktop", width: 1280, height: 800, isMobile: false }],
      themes: ["light", "dark"],
      privacy: true,
      outDir,
      saveScreenshots: true,
    });

    expect(report.passed).toBe(false);
    expect(report.themes).toEqual(["light", "dark"]);
    expect(report.captures).toHaveLength(2);
    expect(report.darkModeContrastFailureCount).toBeGreaterThanOrEqual(1);

    const lightSummary = report.themeResults?.find((t) => t.theme === "light");
    const darkSummary = report.themeResults?.find((t) => t.theme === "dark");
    expect(lightSummary?.passed).toBe(true);
    expect(lightSummary?.errorCount).toBe(0);
    expect(darkSummary?.passed).toBe(false);
    expect(darkSummary?.darkModeContrastFailures).toBeGreaterThanOrEqual(1);

    const darkCap = report.captures.find((c) => c.theme === "dark")!;
    const wcagIssue = darkCap.issues.find((i) => i.kind === "wcag-contrast");
    expect(wcagIssue?.selector).toBe("#dark-broken-note");
    expect(wcagIssue?.metrics?.darkModeContrastFailure).toBe(true);
    expect(wcagIssue?.metrics?.theme).toBe("dark");
    expect(wcagIssue?.summary).toContain("Dark-mode WCAG AA contrast");
    expect(Number(wcagIssue?.metrics?.ratio)).toBeLessThan(2.0);
    expect(darkCap.issues.some((i) => i.selector === "#dark-good-text")).toBe(false);

    // Dual-theme proof sheet PNG generated cleanly
    expect(report.proofSheetPath && fs.existsSync(report.proofSheetPath)).toBe(true);
    const pngBytes = fs.readFileSync(report.proofSheetPath!);
    expect(pngBytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))).toBe(
      true
    );
    expect(pngBytes.byteLength).toBeGreaterThan(15_000);
    // Privacy Shield redacted email in both themes
    expect(report.privacySummary.totalRedacted).toBeGreaterThanOrEqual(2);
  });

  it("passes dual-theme proof cleanly when both light and dark tokens meet WCAG AA", async () => {
    const outDir = path.join(tmpDir, "dual-clean-out");
    const report = await runCheck({
      target: DUAL_CLEAN_HTML,
      viewports: [{ name: "desktop", width: 1280, height: 800, isMobile: false }],
      themes: ["light", "dark"],
      privacy: true,
      outDir,
      saveScreenshots: true,
    });

    expect(report.passed).toBe(true);
    expect(report.errorCount).toBe(0);
    expect(report.darkModeContrastFailureCount).toBe(0);
    expect(report.themeResults?.every((t) => t.passed)).toBe(true);
    expect(report.proofSheetPath && fs.existsSync(report.proofSheetPath)).toBe(true);
  });

  it("runs 4-viewport responsive matrix (375,768,1280,1440) in ONE Chromium session, catches 375px overflow & <44x44 touch targets, and composites Proof Sheet PNG", async () => {
    const outDir = path.join(tmpDir, "matrix-broken-out");
    const report = await runMatrix({
      target: MATRIX_BROKEN_HTML,
      outDir,
      privacy: true,
    });

    expect(report.widths).toEqual([375, 768, 1280, 1440]);
    expect(report.breakpoints).toHaveLength(4);
    expect(report.passed).toBe(false);
    expect(report.overflowBreakpointCount).toBe(1);
    expect(report.smallTouchTargetCount).toBeGreaterThanOrEqual(2);

    const bp375 = report.breakpoints.find((b) => b.viewport.width === 375)!;
    const bp768 = report.breakpoints.find((b) => b.viewport.width === 768)!;
    const bp1280 = report.breakpoints.find((b) => b.viewport.width === 1280)!;
    const bp1440 = report.breakpoints.find((b) => b.viewport.width === 1440)!;

    expect(bp375.hasHorizontalOverflow).toBe(true);
    expect(bp375.horizontalOverflowPx).toBeGreaterThan(50);
    expect(bp375.scrollWidth).toBeGreaterThan(bp375.innerWidth);
    expect(bp375.passed).toBe(false);
    expect(bp375.touchTargetChecked).toBe(true);
    expect(bp375.smallTouchTargetCount).toBeGreaterThanOrEqual(1);

    expect(bp768.hasHorizontalOverflow).toBe(false);
    expect(bp768.touchTargetChecked).toBe(true);
    expect(bp768.smallTouchTargetCount).toBeGreaterThanOrEqual(1);

    expect(bp1280.hasHorizontalOverflow).toBe(false);
    expect(bp1280.touchTargetChecked).toBe(false);
    expect(bp1280.passed).toBe(true);

    expect(bp1440.hasHorizontalOverflow).toBe(false);
    expect(bp1440.touchTargetChecked).toBe(false);
    expect(bp1440.passed).toBe(true);

    // Privacy Shield active across all 4 breakpoints
    expect(report.privacySummary.totalRedacted).toBeGreaterThanOrEqual(4);

    // Verify 4-Viewport Responsive Proof Sheet PNG is a real Retina PNG
    expect(report.proofSheetPath && fs.existsSync(report.proofSheetPath)).toBe(true);
    const sheetBuf = fs.readFileSync(report.proofSheetPath!);
    expect(sheetBuf.byteLength).toBeGreaterThan(25_000);
    const decoded = PNG.sync.read(sheetBuf);
    expect(decoded.width).toBe(2880); // 1440 * 2x Retina
    expect(decoded.height).toBeGreaterThan(1000);

    // Verify persisted matrix-report.json has zero base64 bloat
    const reportJson = fs.readFileSync(path.join(outDir, "matrix-report.json"), "utf8");
    expect(reportJson).not.toContain("screenshotBase64");
    const parsed = JSON.parse(reportJson);
    expect(parsed.widths).toEqual([375, 768, 1280, 1440]);
    expect(parsed.overflowBreakpointCount).toBe(1);
  });

  it("supports combined responsive matrix + dual-theme (light,dark) and --strict-touch", async () => {
    const outDir = path.join(tmpDir, "matrix-dual-clean");
    const clean = await runMatrix({
      target: MATRIX_CLEAN_HTML,
      widths: [375, 768, 1280, 1440],
      themes: ["light", "dark"],
      outDir,
      privacy: true,
    });

    expect(clean.passed).toBe(true);
    expect(clean.breakpoints).toHaveLength(8); // 4 widths x 2 themes
    expect(clean.overflowBreakpointCount).toBe(0);
    expect(clean.smallTouchTargetCount).toBe(0);
    expect(clean.wcagContrastErrorCount).toBe(0);
    expect(clean.proofSheetPath && fs.existsSync(clean.proofSheetPath)).toBe(true);

    // Strict touch mode converts <44x44 touch target into a failing error
    const strict = await runMatrix({
      target: MATRIX_BROKEN_HTML,
      widths: [768],
      strictTouchTargets: true,
      saveScreenshots: false,
    });
    expect(strict.passed).toBe(false);
    expect(strict.errorCount).toBeGreaterThanOrEqual(1);
    expect(strict.smallTouchTargetCount).toBeGreaterThanOrEqual(1);
  });

  it("exposes `uiproof --version`, `uiproof prove --themes light,dark`, and `uiproof matrix` via CLI", () => {
    const version = execFileSync(process.execPath, [CLI_BIN, "--version"], {
      encoding: "utf8",
    }).trim();
    expect(version).toBe("0.4.1");

    // `uiproof prove --themes light,dark --json` exits 1 on dark-mode contrast bug & returns JSON
    let proveExit = 0;
    let proveStdout = "";
    try {
      proveStdout = execFileSync(
        process.execPath,
        [
          CLI_BIN,
          "prove",
          DARK_BROKEN_HTML,
          "--viewports",
          "desktop",
          "--themes",
          "light,dark",
          "--json",
        ],
        { encoding: "utf8" }
      );
    } catch (err: unknown) {
      const e = err as { status?: number; stdout?: string };
      proveExit = e.status ?? 0;
      proveStdout = String(e.stdout ?? "");
    }
    expect(proveExit).toBe(1);
    const proveJson = JSON.parse(proveStdout);
    expect(proveJson.passed).toBe(false);
    expect(proveJson.themes).toEqual(["light", "dark"]);
    expect(proveJson.darkModeContrastFailureCount).toBeGreaterThanOrEqual(1);

    // `uiproof matrix` CLI on clean responsive page exits 0 & writes 4-viewport proof sheet PNG
    const cliMatrixOut = path.join(tmpDir, "cli-matrix-out");
    const matrixStdout = execFileSync(
      process.execPath,
      [
        CLI_BIN,
        "matrix",
        MATRIX_CLEAN_HTML,
        "--widths",
        "375,768,1280,1440",
        "--out",
        cliMatrixOut,
        "--format",
        "agent",
      ],
      { encoding: "utf8" }
    );
    expect(matrixStdout).toContain("UIPROOF MATRIX PASS");
    expect(matrixStdout).toContain("widths=375,768,1280,1440");
    expect(fs.existsSync(path.join(cliMatrixOut, "matrix-proof-sheet.png"))).toBe(true);
    expect(fs.existsSync(path.join(cliMatrixOut, "matrix-report.json"))).toBe(true);
  });
});
