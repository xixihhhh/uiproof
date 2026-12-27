import fs from "node:fs";
import { writeCaptureReport } from "../visual/capture-report.js";
import path from "node:path";
import type { Browser, CDPSession } from "playwright-core";
import { withBrowser } from "../browser.js";
import { installVitalsObserver, resolveVitals } from "../checks/vitals.js";
import { checkDarkText, rememberThemeText, snapshotThemeText } from "../checks/theme-text.js";
import {
  DEFAULT_VIEWPORTS,
  UIPROOF_VERSION,
  formatStepLabel,
  normalizeTargetUrl,
} from "../config.js";
import { mergePrivacyAudits } from "../privacy/patterns.js";
import { applyPrivacyShield, restorePrivacyShield } from "../privacy/shield.js";
import { runStressProbe } from "../stress/stress-probe.js";
import type {
  CheckIssue,
  CheckOptions,
  CheckReport,
  RuntimeLogEntry,
  ScenarioCapture,
  StepAction,
  ThemeMode,
  ThemeSummary,
  ViewportSpec,
} from "../types.js";
import { renderDualThemeProofPng } from "../visual/compositor.js";
import {
  applyCdpColorScheme,
  collectMaskRegions,
  createConfiguredContext,
  executeStep,
  mergeIssues,
  runAllProbes,
} from "./context.js";

function sanitizeFilename(input: string): string {
  return input.replace(/[^a-z0-9._-]+/gi, "-").replace(/^-+|-+$/g, "") || "capture";
}

export async function runCapturesForScenario(
  browser: Browser,
  url: string,
  viewport: ViewportSpec,
  theme: ThemeMode,
  options: CheckOptions,
  filePrefix?: string,
  routeName?: string
): Promise<ScenarioCapture[]> {
  const vitals = resolveVitals(options);
  const timeoutMs = options.timeoutMs ?? 15_000;
  const steps = options.steps ?? [];
  const privacyEnabled = options.privacy !== false; // Post-PixelLeak Privacy Shield ON by default!
  const hasExplicitCheckpoints = steps.some((s) => s.type === "checkpoint");

  const context = await createConfiguredContext(
    browser,
    viewport,
    theme,
    url,
    options.auth,
    options.baseDir
  );

  const runtimeLogs: RuntimeLogEntry[] = [];
  const captures: ScenarioCapture[] = [];
  let cdpSession: CDPSession | undefined;

  try {
    const page = await context.newPage();
    // Explicitly apply prefers-color-scheme via CDP Emulation.setEmulatedMedia
    cdpSession = await applyCdpColorScheme(context, page, theme);
    await installVitalsObserver(page, vitals.enabled);

    page.on("pageerror", (err) => {
      runtimeLogs.push({ level: "pageerror", message: err.message });
    });
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        runtimeLogs.push({ level: "console-error", message: msg.text() });
      }
    });
    page.on("response", (res) => {
      if (res.status() >= 400) {
        runtimeLogs.push({
          level: "http-error",
          status: res.status(),
          url: res.url(),
          message: `HTTP ${res.status()} ${res.url()}`,
        });
      }
    });

    const captureSnapshot = async (params: {
      startedAt: number;
      checkpointName?: string;
      stepLabel: string;
      preIssues: CheckIssue[];
      extraCenterSelectors?: string[];
      extraMaskSelectors?: string[];
      runFocusInPost: boolean;
      restorePrivacyAfter: boolean;
    }): Promise<ScenarioCapture> => {
      const mergedCenters = [
        ...(options.centerSelectors ?? []),
        ...(params.extraCenterSelectors ?? []),
      ];
      const mergedMasks = Array.from(
        new Set([...(options.maskSelectors ?? []), ...(params.extraMaskSelectors ?? [])])
      );

      if (vitals.enabled) await page.waitForTimeout(vitals.wait);
      const textSnapshot = options.themes?.length === 2 ? await snapshotThemeText(page) : undefined;
      const postProbe = await runAllProbes(page, {
        viewport,
        theme,
        centerSelectors: mergedCenters,
        centerTolerancePx: options.centerTolerancePx,
        clsThreshold: vitals.threshold,
        vitals: vitals.enabled,
        touchTargetMinPx: options.touchTargetMinPx,
        touchTargetSeverity: options.touchTargetSeverity,
        checkTouchTargets: options.checkTouchTargets,
        runtimeLogs,
        probes: options.probes,
        includeKeyboardFocus: params.runFocusInPost,
      });

      // A stronger shift can replace the initial peak and change its attributed element.
      const prior = params.preIssues.filter(issue =>
        issue.kind !== "cls" || postProbe.clsScore < Number(issue.metrics?.clsScore)
      );
      const combinedIssues = prior.length ? mergeIssues(prior, postProbe.issues) : postProbe.issues;

      if (options.stress) {
        const stressIssues = await runStressProbe(page, viewport, options.stressSelectors);
        combinedIssues.push(...stressIssues);
      }

      const dpr = viewport.deviceScaleFactor ?? 2;
      const maskRegions = await collectMaskRegions(page, mergedMasks, dpr);

      // Post-PixelLeak Privacy Shield runs BEFORE screenshot rasterization!
      const privacy = await applyPrivacyShield(page, {
        enabled: privacyEnabled,
        maskCurrency: options.maskCurrency,
        redactSelectors: options.redactSelectors,
      });

      let screenshotPath: string | undefined;
      let screenshotBase64: string | undefined;

      if (options.saveScreenshots !== false) {
        const buf = await page.screenshot({ fullPage: false, type: "png" });
        screenshotBase64 = buf.toString("base64");

        if (options.outDir) {
          fs.mkdirSync(options.outDir, { recursive: true });
          const cpSlug = params.checkpointName ? `-${sanitizeFilename(params.checkpointName)}` : "";
          const routeSlug = routeName ? `${sanitizeFilename(routeName)}-` : "";
          const prefixSlug = filePrefix ? `${sanitizeFilename(filePrefix)}-` : "";
          const safeName = `${prefixSlug}${routeSlug}${sanitizeFilename(viewport.name)}-${theme}${cpSlug}.png`;
          screenshotPath = path.resolve(options.outDir, safeName);
          fs.writeFileSync(screenshotPath, buf);
        }
      }

      if (params.restorePrivacyAfter && privacyEnabled) {
        await restorePrivacyShield(page);
      }

      const capture: ScenarioCapture = {
        routeName,
        checkpointName: params.checkpointName,
        viewport,
        theme,
        stepLabel: params.stepLabel,
        url: page.url() || url,
        title: postProbe.title,
        clsScore: postProbe.clsScore,
        vitals: postProbe.vitals,
        layoutMetrics: postProbe.layoutMetrics,
        issues: combinedIssues,
        privacy,
        runtimeLogs: [...runtimeLogs],
        maskRegions: maskRegions.length > 0 ? maskRegions : undefined,
        screenshotPath,
        screenshotBase64,
        durationMs: Date.now() - params.startedAt,
      };
      if (textSnapshot) rememberThemeText(capture, textSnapshot);
      return capture;
    };

    const navStarted = Date.now();
    await page.goto(url, { waitUntil: "load", timeout: timeoutMs });
    await page.waitForTimeout(120);

    if (hasExplicitCheckpoints) {
      // Multi-checkpoint execution path: run steps sequentially and capture at every checkpoint
      const executedSoFar: StepAction[] = [];
      for (let i = 0; i < steps.length; i++) {
        const step = steps[i]!;
        if (step.type === "checkpoint") {
          const moreStepsRemain = i < steps.length - 1;
          const cpCapture = await captureSnapshot({
            startedAt: navStarted,
            checkpointName: step.name,
            stepLabel: step.label || step.name,
            preIssues: [],
            extraCenterSelectors: step.centerSelectors,
            extraMaskSelectors: step.maskSelectors,
            runFocusInPost: true,
            restorePrivacyAfter: moreStepsRemain,
          });
          captures.push(cpCapture);
        } else {
          await executeStep(page, step, timeoutMs);
          executedSoFar.push(step);
        }
      }
      // If steps existed AFTER the final checkpoint, do not discard them unless user only wanted named checkpoints
      if (captures.length === 0 || (vitals.enabled && steps.at(-1)?.type !== "checkpoint")) {
        captures.push(
          await captureSnapshot({
            startedAt: navStarted,
            stepLabel: formatStepLabel(executedSoFar),
            preIssues: [],
            runFocusInPost: true,
            restorePrivacyAfter: false,
          })
        );
      }
    } else {
      // Single-capture flow (backward-compatible with v0.1.x):
      // When interactive steps exist, probe initial state first (including keyboard-focus)
      // so pre-modal occlusion & sticky-header focus issues aren't masked by an open modal backdrop.
      let preIssues: CheckIssue[] = [];
      if (steps.length > 0) {
        const preProbe = await runAllProbes(page, {
          viewport,
          theme,
          centerSelectors: options.centerSelectors,
          centerTolerancePx: options.centerTolerancePx,
          clsThreshold: vitals.threshold,
          vitals: vitals.enabled,
          touchTargetMinPx: options.touchTargetMinPx,
          touchTargetSeverity: options.touchTargetSeverity,
          checkTouchTargets: options.checkTouchTargets,
          runtimeLogs: [],
          probes: options.probes,
          includeKeyboardFocus: true,
        });
        preIssues = preProbe.issues;

        for (const step of steps) {
          if (step.type !== "checkpoint") {
            await executeStep(page, step, timeoutMs);
          }
        }
        await page.waitForTimeout(120);
      }

      const cap = await captureSnapshot({
        startedAt: navStarted,
        stepLabel: formatStepLabel(steps),
        preIssues,
        // Keyboard focus already swept main page before modal opened when steps.length > 0
        runFocusInPost: steps.length === 0,
        restorePrivacyAfter: false,
      });
      captures.push(cap);
    }

    return captures;
  } finally {
    if (cdpSession) {
      await cdpSession.detach().catch(() => {});
    }
    await context.close();
  }
}

export function summarizeByTheme(
  captures: ScenarioCapture[],
  themes: ThemeMode[]
): ThemeSummary[] {
  return themes.map((theme) => {
    const themeCaps = captures.filter((c) => c.theme === theme);
    const issues = themeCaps.flatMap((c) => c.issues);
    const errorCount = issues.filter((i) => i.severity === "error").length;
    const warningCount = issues.filter((i) => i.severity === "warning").length;
    const wcagContrastErrors = issues.filter(
      (i) => i.kind === "wcag-contrast" && i.severity === "error"
    ).length;
    const darkModeContrastFailures = theme === "dark" ? wcagContrastErrors : 0;
    const screenshots = themeCaps
      .map((c) => c.screenshotPath)
      .filter((p): p is string => Boolean(p));

    return {
      theme,
      passed: errorCount === 0,
      errorCount,
      warningCount,
      wcagContrastErrors,
      darkModeContrastFailures,
      captureCount: themeCaps.length,
      screenshots,
      issues,
    };
  });
}

export async function runCaptureWithBrowser(
  browser: Browser,
  url: string,
  viewport: ViewportSpec,
  theme: ThemeMode,
  options: CheckOptions,
  filePrefix?: string
): Promise<ScenarioCapture> {
  const results = await runCapturesForScenario(browser, url, viewport, theme, options, filePrefix);
  return results[results.length - 1]!;
}

export async function runCheckWithBrowser(
  browser: Browser,
  options: CheckOptions,
  filePrefix?: string
): Promise<CheckReport> {
  const url = normalizeTargetUrl(options.target);
  const viewports = options.viewports?.length ? options.viewports : DEFAULT_VIEWPORTS;
  const themes: ThemeMode[] = options.themes?.length ? options.themes : ["light"];

  const captures: ScenarioCapture[] = [];
  for (const theme of themes) {
    for (const viewport of viewports) {
      const scenarioCaptures = await runCapturesForScenario(
        browser,
        url,
        viewport,
        theme,
        options,
        filePrefix
      );
      captures.push(...scenarioCaptures);
    }
  }

  checkDarkText(captures);
  let errorCount = 0;
  let warningCount = 0;
  for (const cap of captures) {
    for (const issue of cap.issues) {
      if (issue.severity === "error") errorCount++;
      else warningCount++;
    }
  }

  const themeResults = summarizeByTheme(captures, themes);
  const darkModeContrastFailureCount = themeResults.reduce(
    (sum, r) => sum + r.darkModeContrastFailures,
    0
  );

  const report: CheckReport = {
    tool: "uiproof",
    version: UIPROOF_VERSION,
    timestamp: new Date().toISOString(),
    target: options.target,
    passed: errorCount === 0,
    themes,
    errorCount,
    warningCount,
    darkModeContrastFailureCount,
    privacySummary: mergePrivacyAudits(captures.map((c) => c.privacy)),
    themeResults,
    captures,
  };

  if (
    themes.length > 1 &&
    options.saveScreenshots !== false &&
    (options.proofSheetPath || options.outDir)
  ) {
    const targetSheet =
      options.proofSheetPath ?? path.resolve(options.outDir!, "theme-proof-sheet.png");
    report.proofSheetPath = await renderDualThemeProofPng(
      browser,
      report,
      targetSheet,
      options.title
    );
  }

  if (!filePrefix && options.outDir) {
    report.htmlReportPath = writeCaptureReport(options.outDir, captures, options.title);
  }
  return report;
}

export async function runCheck(options: CheckOptions): Promise<CheckReport> {
  return withBrowser({ executablePath: options.executablePath }, (browser) =>
    runCheckWithBrowser(browser, options)
  );
}
