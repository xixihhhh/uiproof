import fs from "node:fs";
import path from "node:path";
import type { Browser, Page } from "playwright-core";
import { withBrowser } from "../browser.js";
import { installClsObserver, runDomProbe } from "../checks/probe.js";
import {
  DEFAULT_VIEWPORTS,
  UIPROOF_VERSION,
  formatStepLabel,
  normalizeTargetUrl,
} from "../config.js";
import { mergePrivacyAudits } from "../privacy/patterns.js";
import { applyPrivacyShield } from "../privacy/shield.js";
import { runStressProbe } from "../stress/stress-probe.js";
import type {
  CheckIssue,
  CheckOptions,
  CheckReport,
  RuntimeLogEntry,
  ScenarioCapture,
  StepAction,
  ThemeMode,
  ViewportSpec,
} from "../types.js";

async function executeSteps(page: Page, steps: StepAction[], timeoutMs: number): Promise<void> {
  for (const step of steps) {
    switch (step.type) {
      case "click":
        await page.locator(step.selector).first().click({ timeout: timeoutMs });
        if (step.waitAfterMs) await page.waitForTimeout(step.waitAfterMs);
        break;
      case "fill":
        await page.locator(step.selector).first().fill(step.value, { timeout: timeoutMs });
        if (step.waitAfterMs) await page.waitForTimeout(step.waitAfterMs);
        break;
      case "hover":
        await page.locator(step.selector).first().hover({ timeout: timeoutMs });
        if (step.waitAfterMs) await page.waitForTimeout(step.waitAfterMs);
        break;
      case "press":
        if (step.selector) {
          await page.locator(step.selector).first().press(step.key, { timeout: timeoutMs });
        } else {
          await page.keyboard.press(step.key);
        }
        if (step.waitAfterMs) await page.waitForTimeout(step.waitAfterMs);
        break;
      case "wait":
        await page.waitForTimeout(step.ms);
        break;
      case "waitForSelector":
        await page.waitForSelector(step.selector, {
          state: "visible",
          timeout: step.timeoutMs ?? timeoutMs,
        });
        break;
    }
  }
}

function mergeIssues(preIssues: CheckIssue[], postIssues: CheckIssue[]): CheckIssue[] {
  const byKey = new Map<string, CheckIssue>();
  // Prefer post-interaction measurements when the same kind+selector fires in both phases
  for (const issue of preIssues) {
    byKey.set(`${issue.kind}::${issue.selector}`, issue);
  }
  for (const issue of postIssues) {
    byKey.set(`${issue.kind}::${issue.selector}`, issue);
  }
  return Array.from(byKey.values());
}

export async function runCaptureWithBrowser(
  browser: Browser,
  url: string,
  viewport: ViewportSpec,
  theme: ThemeMode,
  options: CheckOptions,
  filePrefix?: string
): Promise<ScenarioCapture> {
  const started = Date.now();
  const timeoutMs = options.timeoutMs ?? 15_000;
  const steps = options.steps ?? [];
  const privacyEnabled = options.privacy !== false; // Post-PixelLeak Privacy Shield ON by default!

  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    deviceScaleFactor: viewport.deviceScaleFactor ?? 2,
    hasTouch: Boolean(viewport.isMobile || viewport.width <= 500),
    colorScheme: theme,
  });

  const runtimeLogs: RuntimeLogEntry[] = [];

  try {
    const page = await context.newPage();
    await installClsObserver(page);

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

    await page.goto(url, { waitUntil: "load", timeout: timeoutMs });
    await page.waitForTimeout(120);

    let preIssues: CheckIssue[] = [];
    if (steps.length > 0) {
      // Probe initial state first so pre-interaction issues (e.g. occluded buttons) aren't hidden by a later modal backdrop
      const preProbe = await runDomProbe(page, {
        viewport,
        centerSelectors: options.centerSelectors,
        centerTolerancePx: options.centerTolerancePx,
        clsThreshold: options.clsThreshold,
        runtimeLogs: [],
      });
      preIssues = preProbe.issues;

      await executeSteps(page, steps, timeoutMs);
      await page.waitForTimeout(120);
    }

    const postProbe = await runDomProbe(page, {
      viewport,
      centerSelectors: options.centerSelectors,
      centerTolerancePx: options.centerTolerancePx,
      clsThreshold: options.clsThreshold,
      runtimeLogs,
    });

    const combinedIssues =
      steps.length > 0 ? mergeIssues(preIssues, postProbe.issues) : postProbe.issues;

    if (options.stress) {
      const stressIssues = await runStressProbe(page, viewport, options.stressSelectors);
      combinedIssues.push(...stressIssues);
    }

    // Apply Post-PixelLeak Privacy Shield AFTER geometric measurements, BEFORE capturing screenshot!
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
        const safeName = `${filePrefix ? `${filePrefix}-` : ""}${viewport.name}-${theme}.png`;
        screenshotPath = path.resolve(options.outDir, safeName);
        fs.writeFileSync(screenshotPath, buf);
      }
    }

    return {
      viewport,
      theme,
      stepLabel: formatStepLabel(steps),
      url,
      title: postProbe.title,
      clsScore: postProbe.clsScore,
      issues: combinedIssues,
      privacy,
      runtimeLogs,
      screenshotPath,
      screenshotBase64,
      durationMs: Date.now() - started,
    };
  } finally {
    await context.close();
  }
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
      const cap = await runCaptureWithBrowser(browser, url, viewport, theme, options, filePrefix);
      captures.push(cap);
    }
  }

  let errorCount = 0;
  let warningCount = 0;
  for (const cap of captures) {
    for (const issue of cap.issues) {
      if (issue.severity === "error") errorCount++;
      else warningCount++;
    }
  }

  return {
    tool: "uiproof",
    version: UIPROOF_VERSION,
    timestamp: new Date().toISOString(),
    target: options.target,
    passed: errorCount === 0,
    errorCount,
    warningCount,
    privacySummary: mergePrivacyAudits(captures.map((c) => c.privacy)),
    captures,
  };
}

export async function runCheck(options: CheckOptions): Promise<CheckReport> {
  return withBrowser({ executablePath: options.executablePath }, (browser) =>
    runCheckWithBrowser(browser, options)
  );
}
