import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { loadConfigFile } from "../src/config.js";
import { formatCheckForAgent } from "../src/format/agent-formatter.js";
import { runCheck } from "../src/runner/check-runner.js";
import { runDiff } from "../src/runner/diff-runner.js";

const ROOT = path.resolve(import.meta.dirname, "..");
const DEMO_DIR = path.join(ROOT, "examples", "demo-app");
const BEFORE_HTML = path.join(DEMO_DIR, "before-broken.html");
const AFTER_HTML = path.join(DEMO_DIR, "after-fixed.html");
const DEMO_CFG = loadConfigFile(path.join(DEMO_DIR, "uiproof.config.json"))!;

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "uiproof-e2e-"));

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("real Chromium E2E against examples/demo-app & deep frontend probes", () => {
  it("catches all 5 real UI & a11y bugs on before-broken.html and redacts PII before capture", async () => {
    const report = await runCheck({
      target: BEFORE_HTML,
      viewports: DEMO_CFG.viewports,
      themes: DEMO_CFG.themes,
      steps: DEMO_CFG.steps,
      privacy: true,
      outDir: path.join(tmpDir, "before-check"),
      saveScreenshots: true,
    });

    expect(report.passed).toBe(false);
    expect(report.errorCount).toBeGreaterThanOrEqual(8);

    const allIssues = report.captures.flatMap((c) => c.issues);
    const kinds = new Set(allIssues.map((i) => i.kind));

    // Bug 1: Modal off-center + transform conflict
    expect(kinds.has("modal-centering")).toBe(true);
    const modalIssue = allIssues.find((i) => i.kind === "modal-centering");
    expect(modalIssue?.selector).toBe("#upgrade-modal");
    expect(modalIssue?.metrics?.transformConflict).toBe(true);

    // Bug 2: Pointer occlusion on #export-invoices-btn
    expect(kinds.has("pointer-occlusion")).toBe(true);
    const occlusionIssue = allIssues.find(
      (i) => i.kind === "pointer-occlusion" && i.selector === "#export-invoices-btn"
    );
    expect(occlusionIssue?.metrics?.occludedBy).toBe("div.promo-hitbox-overlay");

    // Bug 3: Mobile 390px horizontal overflow on #usage-metrics-card
    expect(kinds.has("horizontal-overflow")).toBe(true);
    const mobileCap = report.captures.find((c) => c.viewport.name === "mobile");
    const overflowIssue = mobileCap?.issues.find((i) => i.kind === "horizontal-overflow");
    expect(overflowIssue?.selector).toBe("#usage-metrics-card");
    expect(Number(overflowIssue?.metrics?.overflowPx)).toBeGreaterThan(100);

    // Bug 4: WCAG 2.1 AA low-contrast caption (#A8B3C2 on #FFFFFF)
    expect(kinds.has("wcag-contrast")).toBe(true);
    const wcagIssue = allIssues.find((i) => i.kind === "wcag-contrast");
    expect(wcagIssue?.selector).toBe("#renewal-disclaimer");
    expect(Number(wcagIssue?.metrics?.ratio)).toBeLessThan(4.5);
    expect(wcagIssue?.metrics?.fgHex).toBe("#A8B3C2");
    expect(wcagIssue?.metrics?.bgHex).toBe("#FFFFFF");

    // Bug 5: Real keyboard Tab focus (both missing :focus-visible AND sticky header occlusion!)
    expect(kinds.has("keyboard-focus")).toBe(true);
    const stickyIssue = allIssues.find(
      (i) => i.kind === "keyboard-focus" && i.metrics?.focusIssueType === "sticky-occlusion"
    );
    expect(stickyIssue?.selector).toBe("#open-upgrade-modal");
    expect(stickyIssue?.metrics?.occludedByHeader).toBe("header.topbar");

    const missingRingIssue = allIssues.find(
      (i) => i.kind === "keyboard-focus" && i.metrics?.focusIssueType === "missing-indicator"
    );
    expect(missingRingIssue).toBeTruthy();

    // Post-PixelLeak Privacy Shield redaction audit
    expect(report.privacySummary.enabled).toBe(true);
    expect(report.privacySummary.totalRedacted).toBeGreaterThanOrEqual(6);
    const cats = new Set(report.privacySummary.breakdown.map((b) => b.category));
    expect(cats.has("email")).toBe(true);
    expect(cats.has("api-key")).toBe(true);
    expect(cats.has("phone")).toBe(true);

    // Low-token agent output includes distinct bug kinds within budget
    const agentText = formatCheckForAgent(report);
    expect(agentText).toContain("[modal-centering]");
    expect(agentText).toContain("[pointer-occlusion]");
    expect(agentText).toContain("[wcag-contrast]");
  });

  it("passes 100% of geometric, WCAG AA, keyboard-focus & runtime checks on after-fixed.html", async () => {
    const report = await runCheck({
      target: AFTER_HTML,
      viewports: DEMO_CFG.viewports,
      themes: DEMO_CFG.themes,
      steps: DEMO_CFG.steps,
      privacy: true,
      saveScreenshots: true,
    });

    expect(report.passed).toBe(true);
    expect(report.errorCount).toBe(0);
    expect(report.warningCount).toBe(0);
    expect(report.privacySummary.enabled).toBe(true);
    expect(report.privacySummary.totalRedacted).toBeGreaterThanOrEqual(6);
  });

  it("generates Retina proof-strip.png and 3-mode offline Proof Studio HTML via runDiff", async () => {
    const diffOut = path.join(tmpDir, "diff-out");
    const diff = await runDiff({
      before: BEFORE_HTML,
      after: AFTER_HTML,
      viewports: DEMO_CFG.viewports,
      themes: DEMO_CFG.themes,
      steps: DEMO_CFG.steps,
      privacy: true,
      outDir: diffOut,
    });

    expect(diff.passed).toBe(true);
    expect(diff.totalFixed).toBeGreaterThanOrEqual(10);
    expect(diff.totalRemaining).toBe(0);
    expect(diff.totalNew).toBe(0);
    expect(diff.overallDiffPercent).toBeGreaterThan(1);

    // Verify proof-strip.png is a real, non-trivial PNG
    expect(diff.proofStripPath).toBeTruthy();
    const stripBytes = fs.readFileSync(diff.proofStripPath!);
    expect(stripBytes.byteLength).toBeGreaterThan(20_000);
    expect(stripBytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))).toBe(
      true
    );

    // Verify 2026 Offline Interactive Proof Studio contains all 3 modes + clickable highlighting + 1-click prompt
    expect(diff.htmlReportPath).toBeTruthy();
    const html = fs.readFileSync(diff.htmlReportPath!, "utf8");
    expect(html).toContain("Swipe Slider");
    expect(html).toContain("Onion-Skin Blend");
    expect(html).toContain("Side-by-Side");
    expect(html).toContain("onion-range");
    expect(html).toContain("finding-row is-clickable");
    expect(html).toContain("copy-agent-top-btn");
    expect(html).toContain("Copy Agent Fix Prompt");
    expect(html).toContain("Redacted");
    expect(html).not.toContain("https://cdn.");
    expect(html).not.toContain("elena.vance@acme-corp.internal");
    expect(html).not.toContain("sk-live-9f8a7b6c5d4e3f2a1b0c9d8e");
  });

  it("runs non-destructive worst-case data stress probe cleanly", async () => {
    const report = await runCheck({
      target: AFTER_HTML,
      viewports: [{ name: "mobile", width: 390, height: 844, isMobile: true }],
      stress: true,
      privacy: true,
      saveScreenshots: false,
    });

    expect(report.errorCount).toBe(0);
    expect(report.captures).toHaveLength(1);
  });

  it("detects failed @font-face declarations in real Chromium via font-load probe", async () => {
    const brokenFontHtml = path.join(tmpDir, "broken-font.html");
    fs.writeFileSync(
      brokenFontHtml,
      `<!doctype html><html><head><style>
        @font-face {
          font-family: "MissingDisplayFont";
          src: url("file:///nonexistent-uiproof-font-404.woff2") format("woff2");
        }
        body { font-family: "MissingDisplayFont", sans-serif; color: #0C0C0E; background: #F7F6F2; padding: 24px; }
      </style></head><body><h1>Headline using broken webfont</h1></body></html>`,
      "utf8"
    );

    const report = await runCheck({
      target: brokenFontHtml,
      viewports: [{ name: "desktop", width: 1280, height: 720 }],
      privacy: true,
      saveScreenshots: false,
    });

    expect(report.passed).toBe(false);
    const fontIssue = report.captures[0]!.issues.find((i) => i.kind === "font-load");
    expect(fontIssue).toBeTruthy();
    expect(fontIssue?.metrics?.failedFamily).toBe("MissingDisplayFont");
  });

  it("alpha-composites translucent nested DOM backgrounds in real Chromium WCAG probe", async () => {
    const alphaHtml = path.join(tmpDir, "alpha-contrast.html");
    fs.writeFileSync(
      alphaHtml,
      `<!doctype html><html><head><style>
        body { background: #111113; margin: 0; padding: 32px; font-family: sans-serif; }
        .glass { background: rgba(255, 255, 255, 0.2); padding: 24px; }
        #alpha-bad { color: rgba(255, 255, 255, 0.35); font-size: 14px; }
        #alpha-good { color: #FAFAFA; font-size: 14px; }
      </style></head><body>
        <div class="glass">
          <p id="alpha-bad">Too translucent on glass surface</p>
          <p id="alpha-good">High contrast white text on dark glass</p>
        </div>
      </body></html>`,
      "utf8"
    );

    const report = await runCheck({
      target: alphaHtml,
      viewports: [{ name: "desktop", width: 1280, height: 720 }],
      probes: { wcagContrast: true, keyboardFocus: false, fontLoad: false },
      privacy: true,
      saveScreenshots: false,
    });

    const wcagIssues = report.captures[0]!.issues.filter((i) => i.kind === "wcag-contrast");
    expect(wcagIssues.some((i) => i.selector === "#alpha-bad")).toBe(true);
    expect(wcagIssues.some((i) => i.selector === "#alpha-good")).toBe(false);
  });

  it("masks volatile dynamic elements via --mask so live clocks never cause diff flakes", async () => {
    const t1 = path.join(tmpDir, "clock-1.html");
    const t2 = path.join(tmpDir, "clock-2.html");
    const makeClockPage = (timeStr: string) => `<!doctype html><html><head><style>
      body { font-family: sans-serif; background: #F7F6F2; color: #0C0C0E; padding: 32px; }
      .live-clock { display: inline-block; padding: 6px 12px; background: #111113; color: #FAFAFA; font-family: monospace; }
    </style></head><body>
      <h1>Deployment Monitor</h1>
      <span class="live-clock">${timeStr}</span>
    </body></html>`;

    fs.writeFileSync(t1, makeClockPage("11:42:01 UTC"), "utf8");
    fs.writeFileSync(t2, makeClockPage("19:58:49 UTC"), "utf8");

    const unmasked = await runDiff({
      before: t1,
      after: t2,
      viewports: [{ name: "desktop", width: 800, height: 400 }],
      outDir: path.join(tmpDir, "clock-diff-unmasked"),
    });
    expect(unmasked.comparisons[0]!.diffPixels).toBeGreaterThan(0);

    const masked = await runDiff({
      before: t1,
      after: t2,
      viewports: [{ name: "desktop", width: 800, height: 400 }],
      maskSelectors: [".live-clock"],
      outDir: path.join(tmpDir, "clock-diff-masked"),
    });
    expect(masked.comparisons[0]!.diffPixels).toBe(0);
    expect(masked.comparisons[0]!.diffPercent).toBe(0);
    expect(masked.comparisons[0]!.maskedPixels).toBeGreaterThan(0);
  });
});
