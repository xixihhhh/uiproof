import fs from "node:fs";
import { writeCaptureReport } from "../visual/capture-report.js";
import path from "node:path";
import type { Browser } from "playwright-core";
import { withBrowser } from "../browser.js";
import {
  DEFAULT_VIEWPORTS,
  UIPROOF_VERSION,
  loadConfigFile,
  resolveConfigFilePath,
  resolveRouteTarget,
} from "../config.js";
import { mergePrivacyAudits } from "../privacy/patterns.js";
import type {
  RouteRunResult,
  RouteSpec,
  ScenarioCapture,
  SuiteOptions,
  SuiteReport,
  ThemeMode,
  UiproofConfigFile,
} from "../types.js";
import { checkDarkText } from "../checks/theme-text.js";
import { runCapturesForScenario, summarizeByTheme } from "./check-runner.js";
import { mergeAuthConfigs } from "./context.js";

function resolveSuiteConfig(options: SuiteOptions): {
  config: UiproofConfigFile;
  configPath?: string;
  baseDir: string;
} {
  if (options.config) {
    const baseDir = options.configPath ? path.dirname(path.resolve(options.configPath)) : process.cwd();
    return { config: options.config, configPath: options.configPath, baseDir };
  }
  const resolved = resolveConfigFilePath(options.configPath);
  if (!resolved) {
    throw new Error(
      `Suite configuration file not found (${options.configPath ?? "uiproof.config.json"}). Run \`uiproof init\` or pass --config.`
    );
  }
  const loaded = loadConfigFile(resolved);
  if (!loaded) {
    throw new Error(`Failed to read suite config: ${resolved}`);
  }
  return { config: loaded, configPath: resolved, baseDir: path.dirname(resolved) };
}

export async function runSuiteWithBrowser(
  browser: Browser,
  options: SuiteOptions
): Promise<SuiteReport> {
  const started = Date.now();
  const { config, configPath, baseDir } = resolveSuiteConfig(options);
  const baseUrl = options.baseUrl ?? config.baseUrl;

  let routes: RouteSpec[] = config.routes ? [...config.routes] : [];
  if (routes.length === 0) {
    if (baseUrl) {
      routes = [{ name: "default", path: baseUrl, steps: config.steps }];
    } else {
      throw new Error(
        `Suite config has no "routes" array and no "baseUrl". Add at least one entry in "routes".`
      );
    }
  }

  if (options.routeFilter && options.routeFilter.length > 0) {
    const allow = new Set(options.routeFilter.map((r) => r.trim()));
    routes = routes.filter((r) => allow.has(r.name));
    if (routes.length === 0) {
      throw new Error(
        `No routes matched filter [${options.routeFilter.join(", ")}].`
      );
    }
  }

  const routeResults: RouteRunResult[] = [];
  const allPrivacyAudits = [];
  let totalErrors = 0;
  let totalWarnings = 0;
  let totalCaptures = 0;

  for (const route of routes) {
    const routeTargetRaw = route.url ?? route.path ?? "/";
    const url = resolveRouteTarget(routeTargetRaw, baseUrl, baseDir);
    const viewports = route.viewports?.length
      ? route.viewports
      : config.viewports?.length
        ? config.viewports
        : DEFAULT_VIEWPORTS;
    const themes: ThemeMode[] = options.themes?.length ? options.themes : route.themes?.length
      ? route.themes
      : config.themes?.length
        ? config.themes
        : ["light"];
    const steps = route.steps ?? config.steps ?? [];
    const auth = mergeAuthConfigs(config.auth, route.auth);
    const privacy = options.privacy !== undefined ? options.privacy : config.privacy !== false;
    const maskCurrency = Boolean(options.maskCurrency || config.maskCurrency);
    const redactSelectors = Array.from(
      new Set([...(config.redactSelectors ?? []), ...(route.redactSelectors ?? [])])
    );
    const maskSelectors = Array.from(
      new Set([
        ...(config.maskSelectors ?? []),
        ...(route.maskSelectors ?? []),
        ...(options.maskSelectors ?? []),
      ])
    );
    const centerSelectors = Array.from(
      new Set([...(config.centerSelectors ?? []), ...(route.centerSelectors ?? [])])
    );
    const probes = {
      ...(config.probes ?? {}),
      ...(route.probes ?? {}),
      ...(options.probes ?? {}),
    };

    const routeCaptures: ScenarioCapture[] = [];
    for (const theme of themes) {
      for (const viewport of viewports) {
        const caps = await runCapturesForScenario(
          browser,
          url,
          viewport,
          theme,
          {
            target: url,
            viewports: [viewport],
            themes,
            steps,
            auth,
            privacy,
            maskCurrency,
            redactSelectors,
            maskSelectors,
            centerSelectors,
            probes,
            stress: route.stress ?? config.stress,
            stressSelectors: route.stressSelectors ?? config.stressSelectors,
            outDir: options.outDir,
            saveScreenshots: options.saveScreenshots ?? Boolean(options.outDir),
            timeoutMs: options.timeoutMs,
            vitals: options.vitals ?? route.vitals ?? config.vitals,
            vitalsWaitMs: options.vitalsWaitMs ?? route.vitalsWaitMs ?? config.vitalsWaitMs,
            maxCls: options.maxCls ?? route.maxCls ?? config.maxCls,
            clsThreshold: options.clsThreshold ?? route.clsThreshold ?? config.clsThreshold,
            centerTolerancePx: config.centerTolerancePx,
            baseDir,
          },
          undefined,
          route.name
        );
        routeCaptures.push(...caps);
      }
    }

    checkDarkText(routeCaptures);
    let rErrors = 0;
    let rWarnings = 0;
    for (const cap of routeCaptures) {
      allPrivacyAudits.push(cap.privacy);
      for (const issue of cap.issues) {
        if (issue.severity === "error") rErrors++;
        else rWarnings++;
      }
    }

    totalErrors += rErrors;
    totalWarnings += rWarnings;
    totalCaptures += routeCaptures.length;

    routeResults.push({
      routeName: route.name,
      url,
      passed: rErrors === 0,
      errorCount: rErrors,
      warningCount: rWarnings,
      captures: routeCaptures,
    });
  }

  const captures = routeResults.flatMap(r => r.captures);
  const report: SuiteReport = {
    themeResults: summarizeByTheme(captures, [...new Set(captures.map(c => c.theme))]),
    tool: "uiproof",
    version: UIPROOF_VERSION,
    timestamp: new Date().toISOString(),
    configPath,
    baseUrl,
    passed: totalErrors === 0,
    routeCount: routeResults.length,
    captureCount: totalCaptures,
    errorCount: totalErrors,
    warningCount: totalWarnings,
    privacySummary: mergePrivacyAudits(allPrivacyAudits),
    routes: routeResults,
    durationMs: Date.now() - started,
  };

  if (options.outDir) {
    fs.mkdirSync(options.outDir, { recursive: true });
    report.htmlReportPath = writeCaptureReport(options.outDir, captures);
    const stripped = JSON.parse(
      JSON.stringify(report, (k, v) =>
        k === "screenshotBase64" || k === "diffImageBase64" ? undefined : v
      )
    );
    fs.writeFileSync(
      path.resolve(options.outDir, "suite-report.json"),
      JSON.stringify(stripped, null, 2) + "\n",
      "utf8"
    );
  }

  return report;
}

export async function runSuite(options: SuiteOptions): Promise<SuiteReport> {
  return withBrowser({ executablePath: options.executablePath }, (browser) =>
    runSuiteWithBrowser(browser, options)
  );
}
