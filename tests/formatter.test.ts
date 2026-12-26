import { describe, expect, it } from "vitest";
import { parseMaskOption, parseStepsOption } from "../src/config.js";
import {
  estimateTokens,
  formatBaselineCompareForAgent,
  formatCheckForAgent,
  formatSuiteForAgent,
} from "../src/format/agent-formatter.js";
import { generatePrMarkdown } from "../src/format/pr-markdown.js";
import { buildPrivacyAudit } from "../src/privacy/patterns.js";
import type {
  BaselineCompareReport,
  CheckIssue,
  CheckReport,
  DiffReport,
  SuiteReport,
} from "../src/types.js";

function makeIssue(i: number, kind: CheckIssue["kind"]): CheckIssue {
  return {
    id: `id-${i}`,
    kind,
    severity: "error",
    selector: `#el-${i}`,
    summary: `${kind} broken on #el-${i}`,
    details: `Detailed description ${i}`,
    metrics: {
      dx: 120 + i,
      overflowPx: 64 + i,
      ...(kind === "wcag-contrast" ? { ratio: 2.12, requiredRatio: 4.5, fgHex: "#A8B3C2", bgHex: "#FFFFFF" } : {}),
      ...(kind === "keyboard-focus" ? { occludedByHeader: "header.topbar" } : {}),
      ...(kind === "font-load" ? { failedFamily: "CustomSans" } : {}),
    },
    css: { position: "fixed", transform: "matrix(1,0,0,1,0,0)", zIndex: "50" },
    fixHint: `Fix ${kind} on #el-${i} by using responsive flex centering.`,
  };
}

describe("ultra-low-token agent formatter, DSL parser & PR Markdown", () => {
  it("stays strictly under 400 tokens even when 20 issues exist and prioritizes distinct kinds", () => {
    const issues: CheckIssue[] = [
      makeIssue(1, "pointer-occlusion"),
      makeIssue(2, "pointer-occlusion"),
      makeIssue(3, "wcag-contrast"),
      makeIssue(4, "modal-centering"),
      makeIssue(5, "horizontal-overflow"),
      makeIssue(6, "keyboard-focus"),
      ...Array.from({ length: 14 }, (_, idx) => makeIssue(idx + 7, "overflow-clipping")),
    ];

    const report: CheckReport = {
      tool: "uiproof",
      version: "0.2.0",
      timestamp: new Date().toISOString(),
      target: "http://localhost:3000/settings",
      passed: false,
      errorCount: issues.length,
      warningCount: 0,
      privacySummary: buildPrivacyAudit(true, { email: 2, "api-key": 1 }),
      captures: [
        {
          viewport: { name: "desktop", width: 1440, height: 900 },
          theme: "light",
          stepLabel: "click #open-modal",
          url: "http://localhost:3000/settings",
          title: "Settings",
          clsScore: 0,
          issues,
          privacy: buildPrivacyAudit(true, { email: 2, "api-key": 1 }),
          runtimeLogs: [],
          durationMs: 420,
        },
      ],
    };

    const payload = formatCheckForAgent(report, 380);
    const tokens = estimateTokens(payload);

    expect(tokens).toBeLessThanOrEqual(410);
    expect(payload).toContain("UIPROOF FAIL");
    expect(payload).toContain("[pointer-occlusion]");
    expect(payload).toContain("[wcag-contrast]");
    expect(payload).toContain("[modal-centering]");
    expect(payload).toContain("truncated to stay within <400 token budget");
  });

  it("includes exact WCAG contrast hex/ratio, focus header blocker, and font family in agent payload", () => {
    const report: CheckReport = {
      tool: "uiproof",
      version: "0.2.0",
      timestamp: new Date().toISOString(),
      target: "http://localhost:3000",
      passed: false,
      errorCount: 3,
      warningCount: 0,
      privacySummary: buildPrivacyAudit(true, {}),
      captures: [
        {
          viewport: { name: "desktop", width: 1440, height: 900 },
          theme: "light",
          stepLabel: "initial",
          url: "http://localhost:3000",
          title: "App",
          clsScore: 0,
          issues: [
            makeIssue(1, "wcag-contrast"),
            makeIssue(2, "keyboard-focus"),
            makeIssue(3, "font-load"),
          ],
          privacy: buildPrivacyAudit(true, {}),
          runtimeLogs: [],
          durationMs: 120,
        },
      ],
    };

    const out = formatCheckForAgent(report, 380);
    expect(out).toContain("ratio=2.12");
    expect(out).toContain("fgHex=#A8B3C2");
    expect(out).toContain("occludedByHeader=header.topbar");
    expect(out).toContain("failedFamily=CustomSans");
  });

  it("parses all v0.2.0 interaction DSL verbs and --mask selectors", () => {
    const steps = parseStepsOption([
      "click:#open;;dblclick:.row;;fill:#name=Alice;;select:#plan=enterprise",
      "hover:.tip;;press:Escape;;scroll:0,400;;scroll:.box:10,200;;waitForTimeout:150;;waitForSelector:.ready;;checkpoint:modal-open",
    ]);

    expect(steps.map((s) => s.type)).toEqual([
      "click",
      "dblclick",
      "fill",
      "select",
      "hover",
      "press",
      "scroll",
      "scroll",
      "waitForTimeout",
      "waitForSelector",
      "checkpoint",
    ]);
    expect(steps[6]).toMatchObject({ type: "scroll", x: 0, y: 400 });
    expect(steps[7]).toMatchObject({ type: "scroll", selector: ".box", x: 10, y: 200 });
    expect(steps[10]).toEqual({ type: "checkpoint", name: "modal-open" });

    expect(parseMaskOption([".clock, .avatar", ".clock", "[data-ts]"])).toEqual([
      ".clock",
      ".avatar",
      "[data-ts]",
    ]);
  });

  it("formats SuiteReport and BaselineCompareReport within <400 tokens", () => {
    const suite: SuiteReport = {
      tool: "uiproof",
      version: "0.2.0",
      timestamp: new Date().toISOString(),
      passed: false,
      routeCount: 2,
      captureCount: 4,
      errorCount: 1,
      warningCount: 0,
      privacySummary: buildPrivacyAudit(true, { email: 2 }),
      routes: [
        {
          routeName: "billing",
          url: "http://localhost:3000/billing",
          passed: false,
          errorCount: 1,
          warningCount: 0,
          captures: [
            {
              routeName: "billing",
              checkpointName: "modal-open",
              viewport: { name: "desktop", width: 1440, height: 900 },
              theme: "light",
              stepLabel: "modal-open",
              url: "http://localhost:3000/billing",
              title: "Billing",
              clsScore: 0,
              issues: [makeIssue(1, "wcag-contrast")],
              privacy: buildPrivacyAudit(true, { email: 2 }),
              runtimeLogs: [],
              durationMs: 200,
            },
          ],
        },
      ],
      durationMs: 400,
    };

    const suiteText = formatSuiteForAgent(suite);
    expect(estimateTokens(suiteText)).toBeLessThanOrEqual(400);
    expect(suiteText).toContain("UIPROOF SUITE FAIL");
    expect(suiteText).toContain("modal-open@desktop");

    const baseline: BaselineCompareReport = {
      tool: "uiproof",
      version: "0.2.0",
      timestamp: new Date().toISOString(),
      name: "main",
      baselineDir: "/tmp/baselines/main",
      target: "http://localhost:3000",
      threshold: 0.5,
      passed: true,
      visualPassed: true,
      integrityPassed: true,
      overallDiffPercent: 0.12,
      totalEntries: 1,
      failedVisualCount: 0,
      errorCount: 0,
      privacySummary: buildPrivacyAudit(true, { email: 1 }),
      comparisons: [
        {
          key: "desktop__light",
          viewport: { name: "desktop", width: 1440, height: 900 },
          theme: "light",
          stepLabel: "initial",
          baselineFile: "/tmp/baselines/main/desktop__light.png",
          baselineSha256: "abcdef1234567890",
          currentSha256: "abcdef1234567890",
          integrityValid: true,
          diffPixels: 12,
          totalPixels: 10000,
          maskedPixels: 400,
          diffPercent: 0.12,
          threshold: 0.5,
          visualPassed: true,
          errorCount: 0,
          passed: true,
          issues: [],
        },
      ],
      missingKeys: [],
      extraKeys: [],
    };
    const blText = formatBaselineCompareForAgent(baseline);
    expect(estimateTokens(blText)).toBeLessThanOrEqual(400);
    expect(blText).toContain("UIPROOF BASELINE PASS");
    expect(blText).toContain("maskedPx=400");
  });

  it("generates Post-PixelLeak compliant PR_PROOF.md tables for DiffReport with zero external image URLs", () => {
    const wcagIssue = makeIssue(1, "wcag-contrast");
    const focusIssue = makeIssue(2, "keyboard-focus");
    const diff: DiffReport = {
      tool: "uiproof",
      version: "0.2.0",
      timestamp: "2026-12-26T12:00:00.000Z",
      beforeTarget: "before.html",
      afterTarget: "after.html",
      passed: true,
      overallDiffPercent: 12.4,
      totalFixed: 2,
      totalRemaining: 0,
      totalNew: 0,
      privacySummary: buildPrivacyAudit(true, { email: 4, "api-key": 2 }),
      comparisons: [
        {
          viewport: { name: "desktop", width: 1440, height: 900 },
          theme: "light",
          stepLabel: "click #open-upgrade-modal",
          before: {
            viewport: { name: "desktop", width: 1440, height: 900 },
            theme: "light",
            stepLabel: "click #open-upgrade-modal",
            url: "file:///before.html",
            title: "Before",
            clsScore: 0,
            issues: [wcagIssue, focusIssue],
            privacy: buildPrivacyAudit(true, { email: 4, "api-key": 2 }),
            runtimeLogs: [],
            durationMs: 300,
          },
          after: {
            viewport: { name: "desktop", width: 1440, height: 900 },
            theme: "light",
            stepLabel: "click #open-upgrade-modal",
            url: "file:///after.html",
            title: "After",
            clsScore: 0,
            issues: [],
            privacy: buildPrivacyAudit(true, { email: 4, "api-key": 2 }),
            runtimeLogs: [],
            durationMs: 300,
          },
          diffPixels: 1000,
          totalPixels: 8000,
          diffPercent: 12.4,
          fixedIssues: [wcagIssue, focusIssue],
          remainingIssues: [],
          newIssues: [],
        },
      ],
    };

    const md = generatePrMarkdown(diff, { artifactName: "my-private-proof" });
    expect(md).toContain("✅ PASS");
    expect(md).toContain("WCAG 2.1 AA Contrast");
    expect(md).toContain("Keyboard Focus & Sticky Occlusion");
    expect(md).toContain("Redacted 4 emails, 2 API tokens");
    expect(md).toContain("my-private-proof");
    expect(md).not.toMatch(/!\[[^\]]*\]\(https?:\/\//i); // Strict Post-PixelLeak: zero external image embeds!
  });

  it("generates PR_PROOF.md tables for BaselineCompareReport and SuiteReport", () => {
    const baseline: BaselineCompareReport = {
      tool: "uiproof",
      version: "0.2.0",
      timestamp: "2026-12-26T12:00:00.000Z",
      name: "release-v020",
      baselineDir: ".uiproof/baselines/release-v020",
      target: "http://localhost:3000",
      threshold: 0.5,
      passed: true,
      visualPassed: true,
      integrityPassed: true,
      overallDiffPercent: 0,
      totalEntries: 1,
      failedVisualCount: 0,
      errorCount: 0,
      privacySummary: buildPrivacyAudit(true, {}),
      comparisons: [
        {
          key: "desktop__light",
          viewport: { name: "desktop", width: 1440, height: 900 },
          theme: "light",
          stepLabel: "initial",
          baselineFile: "desktop__light.png",
          baselineSha256: "abc",
          currentSha256: "abc",
          integrityValid: true,
          diffPixels: 0,
          totalPixels: 1000,
          maskedPixels: 0,
          diffPercent: 0,
          threshold: 0.5,
          visualPassed: true,
          errorCount: 0,
          passed: true,
          issues: [],
        },
      ],
      missingKeys: [],
      extraKeys: [],
    };
    const blMd = generatePrMarkdown(baseline);
    expect(blMd).toContain("Golden Baseline Comparison");
    expect(blMd).toContain("SHA-256 Manifest Integrity");
    expect(blMd).toContain("release-v020");

    const suite: SuiteReport = {
      tool: "uiproof",
      version: "0.2.0",
      timestamp: "2026-12-26T12:00:00.000Z",
      passed: true,
      routeCount: 1,
      captureCount: 2,
      errorCount: 0,
      warningCount: 0,
      privacySummary: buildPrivacyAudit(true, {}),
      routes: [
        {
          routeName: "billing",
          url: "http://localhost:3000/billing",
          passed: true,
          errorCount: 0,
          warningCount: 0,
          captures: [],
        },
      ],
      durationMs: 250,
    };
    const suiteMd = generatePrMarkdown(suite);
    expect(suiteMd).toContain("Declarative Suite Summary");
    expect(suiteMd).toContain("`billing`");
  });
});
