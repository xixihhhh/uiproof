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

describe("real Chromium E2E against examples/demo-app", () => {
  it("catches all 3 real UI bugs on before-broken.html and redacts PII before capture", async () => {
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
    expect(report.errorCount).toBeGreaterThanOrEqual(3);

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

    // Post-PixelLeak Privacy Shield redaction audit
    expect(report.privacySummary.enabled).toBe(true);
    expect(report.privacySummary.totalRedacted).toBeGreaterThanOrEqual(6);
    const cats = new Set(report.privacySummary.breakdown.map((b) => b.category));
    expect(cats.has("email")).toBe(true);
    expect(cats.has("api-key")).toBe(true);
    expect(cats.has("phone")).toBe(true);

    // Low-token agent output includes all 3 bug kinds
    const agentText = formatCheckForAgent(report);
    expect(agentText).toContain("[modal-centering]");
    expect(agentText).toContain("[pointer-occlusion]");
    expect(agentText).toContain("[horizontal-overflow]");
  });

  it("passes 100% of geometric & runtime checks on after-fixed.html while keeping PII redacted", async () => {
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

  it("generates real Retina proof-strip.png and offline interactive report.html via runDiff", async () => {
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
    expect(diff.totalFixed).toBeGreaterThanOrEqual(4);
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

    // Verify offline interactive HTML report is self-contained & contains swipe slider + privacy badge
    expect(diff.htmlReportPath).toBeTruthy();
    const html = fs.readFileSync(diff.htmlReportPath!, "utf8");
    expect(html).toContain("swipe-range");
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

    // After-fixed should remain error-free even when stress probe runs
    expect(report.errorCount).toBe(0);
    expect(report.captures).toHaveLength(1);
  });
});
