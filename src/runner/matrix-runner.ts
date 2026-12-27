import fs from "node:fs";
import path from "node:path";
import type { Browser } from "playwright-core";
import { withBrowser } from "../browser.js";
import {
  DEFAULT_TOUCH_TARGET_MIN_PX,
  UIPROOF_VERSION,
  categorizeBreakpointWidth,
  normalizeTargetUrl,
  parseWidthsOption,
} from "../config.js";
import { mergePrivacyAudits } from "../privacy/patterns.js";
import type {
  MatrixBreakpointResult,
  MatrixOptions,
  MatrixReport,
  ScenarioCapture,
  ThemeMode,
} from "../types.js";
import { writeCaptureReport } from "../visual/capture-report.js";
import { renderResponsiveMatrixPng } from "../visual/compositor.js";
import { checkDarkText } from "../checks/theme-text.js";
import { runCapturesForScenario, summarizeByTheme } from "./check-runner.js";

/**
 * Runs a Responsive Breakpoint Matrix Proof across all specified widths (default: 375,768,1280,1440)
 * and optional themes (light, dark, or light,dark) inside ONE shared headless Chromium session.
 */
export async function runMatrixWithBrowser(
  browser: Browser,
  options: MatrixOptions
): Promise<MatrixReport> {
  const started = Date.now();
  const url = normalizeTargetUrl(options.target);
  const viewports = parseWidthsOption(options.widths);
  const themes: ThemeMode[] = options.themes?.length ? options.themes : ["light"];
  const touchTargetMinPx = options.touchTargetMinPx ?? DEFAULT_TOUCH_TARGET_MIN_PX;
  const touchTargetSeverity = options.strictTouchTargets ? "error" : "warning";
  const shouldRenderSheet = Boolean(options.proofSheetPath || options.outDir);
  const needScreenshotBuffers = options.saveScreenshots !== false || shouldRenderSheet;

  const breakpoints: MatrixBreakpointResult[] = [];
  const allCaptures: ScenarioCapture[] = [];

  for (const theme of themes) {
    for (const viewport of viewports) {
      const touchTargetChecked = Boolean(viewport.isMobile || viewport.width <= 820);
      const caps = await runCapturesForScenario(
        browser,
        url,
        viewport,
        theme,
        {
          target: options.target,
          viewports: [viewport],
          themes,
          steps: options.steps,
          auth: options.auth,
          privacy: options.privacy,
          maskCurrency: options.maskCurrency,
          redactSelectors: options.redactSelectors,
          maskSelectors: options.maskSelectors,
          probes: options.probes,
          centerSelectors: options.centerSelectors,
          touchTargetMinPx,
          touchTargetSeverity,
          checkTouchTargets: touchTargetChecked,
          outDir: options.outDir,
          saveScreenshots: needScreenshotBuffers,
          timeoutMs: options.timeoutMs,
          clsThreshold: options.clsThreshold,
          maxCls: options.maxCls,
          vitals: options.vitals,
          vitalsWaitMs: options.vitalsWaitMs,
          centerTolerancePx: options.centerTolerancePx,
          baseDir: options.baseDir,
        },
        "matrix"
      );

      allCaptures.push(...caps);
    }
  }

  checkDarkText(allCaptures);
  for (const cap of allCaptures) {
    const { viewport, theme } = cap;
    const touchTargetChecked = Boolean(viewport.isMobile || viewport.width <= 820);

    const errorCount = cap.issues.filter((i) => i.severity === "error").length;
    const warningCount = cap.issues.filter((i) => i.severity === "warning").length;
    const wcagContrastErrors = cap.issues.filter(
      (i) => i.kind === "wcag-contrast" && i.severity === "error"
    ).length;
    const darkModeContrastFailures = theme === "dark" ? wcagContrastErrors : 0;
    const smallTouchTargetCount = cap.issues.filter(
      (i) => i.kind === "touch-target-or-overlap" && Boolean(i.metrics?.undersizedTouchTarget)
    ).length;

    const overflowIssue = cap.issues.find((i) => i.kind === "horizontal-overflow");
    const scrollWidth =
      cap.layoutMetrics?.scrollWidth ??
      (typeof overflowIssue?.metrics?.scrollWidth === "number"
        ? overflowIssue.metrics.scrollWidth
        : viewport.width);
    const innerWidth =
      cap.layoutMetrics?.innerWidth ??
      (typeof overflowIssue?.metrics?.innerWidth === "number"
        ? overflowIssue.metrics.innerWidth
        : viewport.width);
    const horizontalOverflowPx =
      cap.layoutMetrics?.horizontalOverflowPx ??
      (typeof overflowIssue?.metrics?.overflowPx === "number"
        ? overflowIssue.metrics.overflowPx
        : 0);
    const hasHorizontalOverflow =
      cap.layoutMetrics?.hasHorizontalOverflow ?? Boolean(overflowIssue);

    breakpoints.push({
      label: viewport.name,
      category: categorizeBreakpointWidth(viewport.width),
      viewport,
      theme,
      passed: errorCount === 0,
      errorCount,
      warningCount,
      scrollWidth,
      innerWidth,
      horizontalOverflowPx,
      hasHorizontalOverflow,
      touchTargetChecked,
      touchTargetMinPx,
      smallTouchTargetCount,
      wcagContrastErrors,
      darkModeContrastFailures,
      clsScore: cap.clsScore,
      screenshotPath: cap.screenshotPath,
      capture: cap,
    });
  }

  const errorCount = breakpoints.reduce((sum, b) => sum + b.errorCount, 0);
  const warningCount = breakpoints.reduce((sum, b) => sum + b.warningCount, 0);
  const overflowBreakpointCount = breakpoints.filter((b) => b.hasHorizontalOverflow).length;
  const smallTouchTargetCount = breakpoints.reduce((sum, b) => sum + b.smallTouchTargetCount, 0);
  const wcagContrastErrorCount = breakpoints.reduce((sum, b) => sum + b.wcagContrastErrors, 0);
  const darkModeContrastFailureCount = breakpoints.reduce(
    (sum, b) => sum + b.darkModeContrastFailures,
    0
  );
  const themeResults = summarizeByTheme(allCaptures, themes);

  const report: MatrixReport = {
    tool: "uiproof",
    version: UIPROOF_VERSION,
    timestamp: new Date().toISOString(),
    target: options.target,
    passed: errorCount === 0,
    widths: viewports.map((v) => v.width),
    themes,
    touchTargetMinPx,
    errorCount,
    warningCount,
    overflowBreakpointCount,
    smallTouchTargetCount,
    wcagContrastErrorCount,
    darkModeContrastFailureCount,
    privacySummary: mergePrivacyAudits(allCaptures.map((c) => c.privacy)),
    themeResults,
    breakpoints,
    durationMs: Date.now() - started,
  };

  if (shouldRenderSheet) {
    const sheetTarget =
      options.proofSheetPath ?? path.resolve(options.outDir!, "matrix-proof-sheet.png");
    report.proofSheetPath = await renderResponsiveMatrixPng(
      browser,
      report,
      sheetTarget,
      options.title
    );
  }

  if (options.outDir) {
    fs.mkdirSync(options.outDir, { recursive: true });
    report.htmlReportPath = writeCaptureReport(options.outDir, allCaptures, options.title);
    const stripped = JSON.parse(
      JSON.stringify(report, (k, v) =>
        k === "screenshotBase64" || k === "diffImageBase64" ? undefined : v
      )
    );
    fs.writeFileSync(
      path.resolve(options.outDir, "matrix-report.json"),
      JSON.stringify(stripped, null, 2) + "\n",
      "utf8"
    );
  }

  return report;
}

/**
 * Runs a Responsive Breakpoint Matrix Proof in a single freshly launched Chromium session
 * (reusing that browser across every breakpoint, theme, and proof-sheet composite, then closing cleanly).
 */
export async function runMatrix(options: MatrixOptions): Promise<MatrixReport> {
  return withBrowser({ executablePath: options.executablePath }, (browser) =>
    runMatrixWithBrowser(browser, options)
  );
}
