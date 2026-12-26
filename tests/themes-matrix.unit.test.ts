import { describe, expect, it } from "vitest";
import {
  DEFAULT_MATRIX_WIDTHS,
  DEFAULT_TOUCH_TARGET_MIN_PX,
  categorizeBreakpointWidth,
  defaultHeightForWidth,
  parseWidthsOption,
  viewportForWidth,
} from "../src/config.js";
import {
  estimateTokens,
  formatCheckForAgent,
  formatMatrixForAgent,
} from "../src/format/agent-formatter.js";
import {
  formatCheckForConsole,
  formatMatrixForConsole,
} from "../src/format/console-formatter.js";
import { generatePrMarkdown } from "../src/format/pr-markdown.js";
import { buildPrivacyAudit } from "../src/privacy/patterns.js";
import { summarizeByTheme } from "../src/runner/check-runner.js";
import type {
  CheckIssue,
  CheckReport,
  MatrixBreakpointResult,
  MatrixReport,
  ScenarioCapture,
} from "../src/types.js";
import {
  buildDualThemeProofHtml,
  buildResponsiveMatrixHtml,
} from "../src/visual/compositor.js";

function makeDarkWcagIssue(): CheckIssue {
  return {
    id: "wcag-1",
    kind: "wcag-contrast",
    severity: "error",
    selector: "#dark-caption",
    summary: "Dark-mode WCAG AA contrast 1.42:1 (< 4.5:1) on #dark-caption (#27272A on #09090B)",
    details:
      'In dark mode (prefers-color-scheme: dark), text "Muted note" (14px/400) has effective contrast 1.42:1.',
    metrics: {
      ratio: 1.42,
      requiredRatio: 4.5,
      fgHex: "#27272A",
      bgHex: "#09090B",
      theme: "dark",
      darkModeContrastFailure: true,
    },
    box: { x: 24, y: 120, width: 220, height: 22 },
    css: { color: "#27272A", backgroundColor: "#09090B", fontSize: "14px", fontWeight: "400" },
    fixHint: "Adjust dark-mode foreground color on #dark-caption from #27272A against #09090B to reach >= 4.5:1.",
  };
}

function makeTouchIssue(): CheckIssue {
  return {
    id: "touch-1",
    kind: "touch-target-or-overlap",
    severity: "warning",
    selector: "#tiny-btn",
    summary: "Small mobile touch target #tiny-btn (28×28px < 44×44px)",
    details: "Interactive control #tiny-btn measures 28×28px on touch viewport (375px).",
    metrics: {
      width: 28,
      height: 28,
      minDimPx: 28,
      requiredPx: 44,
      undersizedTouchTarget: true,
    },
    box: { x: 16, y: 64, width: 28, height: 28 },
    fixHint: "Increase padding or min-width/min-height to at least 44×44px on #tiny-btn.",
  };
}

function makeOverflowIssue(): CheckIssue {
  return {
    id: "overflow-1",
    kind: "horizontal-overflow",
    severity: "error",
    selector: ".rigid-table",
    summary: "Horizontal overflow +95px at 375px viewport",
    details: "Element .rigid-table extends 95px past viewport right edge (scrollWidth=470px > clientWidth=375px).",
    metrics: { overflowPx: 95, scrollWidth: 470, innerWidth: 375, clientWidth: 375 },
    box: { x: 0, y: 200, width: 470, height: 120 },
    fixHint: "Replace fixed width on .rigid-table with max-width: 100% / overflow-x-auto.",
  };
}

describe("v0.3.0 responsive breakpoint widths & dual-theme unit logic", () => {
  it("parses default matrix widths (375,768,1280,1440) with accurate heights & touch flags", () => {
    const defaults = parseWidthsOption();
    expect(defaults.map((v) => v.width)).toEqual([...DEFAULT_MATRIX_WIDTHS]);
    expect(defaults.map((v) => v.height)).toEqual([812, 1024, 800, 900]);
    expect(defaults.map((v) => v.isMobile)).toEqual([true, true, false, false]);
    expect(defaults.map((v) => v.name)).toEqual(["375px", "768px", "1280px", "1440px"]);
    expect(DEFAULT_TOUCH_TARGET_MIN_PX).toBe(44);
  });

  it("parses custom width strings, px suffixes, WxH, named presets, and numeric arrays", () => {
    const fromStr = parseWidthsOption("375px, 768x900, laptop, 1600");
    expect(fromStr.map((v) => ({ name: v.name, w: v.width, h: v.height, m: v.isMobile }))).toEqual([
      { name: "375px", w: 375, h: 812, m: true },
      { name: "768px", w: 768, h: 900, m: true },
      { name: "laptop", w: 1280, h: 800, m: false },
      { name: "1600px", w: 1600, h: 900, m: false },
    ]);

    const fromArr = parseWidthsOption([390, 1440]);
    expect(fromArr.map((v) => v.width)).toEqual([390, 1440]);
    expect(categorizeBreakpointWidth(375)).toBe("mobile");
    expect(categorizeBreakpointWidth(768)).toBe("tablet");
    expect(categorizeBreakpointWidth(1280)).toBe("laptop");
    expect(categorizeBreakpointWidth(1440)).toBe("desktop");
    expect(defaultHeightForWidth(400)).toBe(812);
    expect(viewportForWidth(1024).height).toBe(800);
  });

  it("rejects out-of-range or malformed matrix widths cleanly", () => {
    expect(() => parseWidthsOption("100")).toThrow(/Invalid breakpoint width/);
    expect(() => parseWidthsOption("9999")).toThrow(/Invalid breakpoint width/);
    expect(() => parseWidthsOption("not-a-width")).toThrow(/Invalid matrix width/);
  });

  it("summarizes dual-theme captures and flags dark-mode contrast failures explicitly", () => {
    const lightCap: ScenarioCapture = {
      viewport: { name: "desktop", width: 1440, height: 900 },
      theme: "light",
      stepLabel: "initial",
      url: "http://localhost:3000",
      title: "App",
      clsScore: 0,
      issues: [],
      privacy: buildPrivacyAudit(true, { email: 1 }),
      runtimeLogs: [],
      screenshotPath: "/tmp/desktop-light.png",
      durationMs: 120,
    };
    const darkCap: ScenarioCapture = {
      viewport: { name: "desktop", width: 1440, height: 900 },
      theme: "dark",
      stepLabel: "initial",
      url: "http://localhost:3000",
      title: "App",
      clsScore: 0,
      issues: [makeDarkWcagIssue()],
      privacy: buildPrivacyAudit(true, { email: 1 }),
      runtimeLogs: [],
      screenshotPath: "/tmp/desktop-dark.png",
      durationMs: 130,
    };

    const summary = summarizeByTheme([lightCap, darkCap], ["light", "dark"]);
    expect(summary).toHaveLength(2);
    expect(summary[0]).toMatchObject({
      theme: "light",
      passed: true,
      errorCount: 0,
      wcagContrastErrors: 0,
      darkModeContrastFailures: 0,
    });
    expect(summary[1]).toMatchObject({
      theme: "dark",
      passed: false,
      errorCount: 1,
      wcagContrastErrors: 1,
      darkModeContrastFailures: 1,
      screenshots: ["/tmp/desktop-dark.png"],
    });

    const report: CheckReport = {
      tool: "uiproof",
      version: "0.3.0",
      timestamp: "2026-12-26T15:00:00.000Z",
      target: "http://localhost:3000",
      passed: false,
      themes: ["light", "dark"],
      errorCount: 1,
      warningCount: 0,
      darkModeContrastFailureCount: 1,
      privacySummary: buildPrivacyAudit(true, { email: 2 }),
      themeResults: summary,
      captures: [lightCap, darkCap],
      proofSheetPath: "/tmp/theme-proof-sheet.png",
    };

    const agentText = formatCheckForAgent(report, 380);
    expect(estimateTokens(agentText)).toBeLessThanOrEqual(400);
    expect(agentText).toContain("darkContrastFailures=1");
    expect(agentText).toContain("THEMES: light=PASS(0err) dark=FAIL(1err,1dark-wcag)");
    expect(agentText).toContain("darkModeContrastFailure=true");
    expect(agentText).toContain("PROOF_SHEET: /tmp/theme-proof-sheet.png");

    const consoleText = formatCheckForConsole(report);
    expect(consoleText).toContain("light=PASS");
    expect(consoleText).toContain("1 dark-mode contrast");
    expect(consoleText).toContain("Dual-Theme Proof Sheet PNG");

    const prMd = generatePrMarkdown(report);
    expect(prMd).toContain("Dual-Theme Summary");
    expect(prMd).toContain("**1** dark-mode");
    expect(prMd).not.toMatch(/!\[[^\]]*\]\(https?:\/\//i);

    const dualHtml = buildDualThemeProofHtml(report);
    expect(dualHtml).toContain("Dual-Theme Light &amp; Dark Proof Sheet");
    expect(dualHtml).toContain("LIGHT: PASS");
    expect(dualHtml).toContain("DARK: 1 ERR");
    expect(dualHtml).toContain("DARK WCAG 1.42:1");
    expect(dualHtml).not.toContain("https://cdn.");
  });

  it("formats MatrixReport for agent (<400 tokens), console, PR Markdown, and Proof Sheet HTML", () => {
    const viewports = parseWidthsOption("375,768,1280,1440");
    const overflow = makeOverflowIssue();
    const touch = makeTouchIssue();
    const darkWcag = makeDarkWcagIssue();

    const makeBp = (
      vp: (typeof viewports)[number],
      issues: CheckIssue[],
      overflowPx = 0
    ): MatrixBreakpointResult => {
      const errCount = issues.filter((i) => i.severity === "error").length;
      const warnCount = issues.filter((i) => i.severity === "warning").length;
      const wcagErrs = issues.filter((i) => i.kind === "wcag-contrast").length;
      const touchCount = issues.filter((i) => i.metrics?.undersizedTouchTarget).length;
      return {
        label: vp.name,
        category: categorizeBreakpointWidth(vp.width),
        viewport: vp,
        theme: "light",
        passed: errCount === 0,
        errorCount: errCount,
        warningCount: warnCount,
        scrollWidth: vp.width + overflowPx,
        innerWidth: vp.width,
        horizontalOverflowPx: overflowPx,
        hasHorizontalOverflow: overflowPx > 2,
        touchTargetChecked: Boolean(vp.isMobile),
        touchTargetMinPx: 44,
        smallTouchTargetCount: touchCount,
        wcagContrastErrors: wcagErrs,
        darkModeContrastFailures: 0,
        clsScore: 0,
        capture: {
          viewport: vp,
          theme: "light",
          stepLabel: "initial",
          url: "http://localhost:3000",
          title: "Matrix Test",
          clsScore: 0,
          issues,
          privacy: buildPrivacyAudit(true, { email: 1 }),
          runtimeLogs: [],
          durationMs: 110,
        },
      };
    };

    const breakpoints: MatrixBreakpointResult[] = [
      makeBp(viewports[0]!, [overflow, touch], 95),
      makeBp(viewports[1]!, [touch], 0),
      makeBp(viewports[2]!, [darkWcag], 0),
      makeBp(viewports[3]!, [], 0),
    ];

    const matrixReport: MatrixReport = {
      tool: "uiproof",
      version: "0.3.0",
      timestamp: "2026-12-26T15:00:00.000Z",
      target: "http://localhost:3000",
      passed: false,
      widths: [375, 768, 1280, 1440],
      themes: ["light"],
      touchTargetMinPx: 44,
      errorCount: 2,
      warningCount: 2,
      overflowBreakpointCount: 1,
      smallTouchTargetCount: 2,
      wcagContrastErrorCount: 1,
      darkModeContrastFailureCount: 0,
      privacySummary: buildPrivacyAudit(true, { email: 4 }),
      themeResults: summarizeByTheme(
        breakpoints.map((b) => b.capture),
        ["light"]
      ),
      breakpoints,
      proofSheetPath: "/tmp/matrix-proof-sheet.png",
      durationMs: 920,
    };

    const agentOut = formatMatrixForAgent(matrixReport, 380);
    expect(estimateTokens(agentOut)).toBeLessThanOrEqual(400);
    expect(agentOut).toContain("UIPROOF MATRIX FAIL");
    expect(agentOut).toContain("widths=375,768,1280,1440");
    expect(agentOut).toContain("PROOF_SHEET: /tmp/matrix-proof-sheet.png");
    expect(agentOut).toContain("[horizontal-overflow]");

    const consoleOut = formatMatrixForConsole(matrixReport);
    expect(consoleOut).toContain("uiproof matrix");
    expect(consoleOut).toContain("375px");
    expect(consoleOut).toContain("1440px");
    expect(consoleOut).toContain("Responsive Matrix Proof Sheet PNG");

    const prMd = generatePrMarkdown(matrixReport);
    expect(prMd).toContain("Responsive Breakpoint Matrix");
    expect(prMd).toContain("`375px` (375×812)");
    expect(prMd).toContain("`1440px` (1440×900)");
    expect(prMd).toContain("❌ +95px");
    expect(prMd).not.toMatch(/!\[[^\]]*\]\(https?:\/\//i);

    const sheetHtml = buildResponsiveMatrixHtml(matrixReport);
    expect(sheetHtml).toContain("375px");
    expect(sheetHtml).toContain("768px");
    expect(sheetHtml).toContain("1280px");
    expect(sheetHtml).toContain("1440px");
    expect(sheetHtml).toContain("MOBILE");
    expect(sheetHtml).toContain("TABLET");
    expect(sheetHtml).toContain("LAPTOP");
    expect(sheetHtml).toContain("DESKTOP");
    expect(sheetHtml).toContain("OVERFLOW +95px");
    expect(sheetHtml).toContain("TOUCH 1 &lt;44px");
    expect(sheetHtml).toContain("PASS");
    expect(sheetHtml).toContain("FAIL");
  });
});
