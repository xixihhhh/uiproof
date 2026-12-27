import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { PNG } from "pngjs";
import type { Browser } from "playwright-core";
import { withBrowser } from "../browser.js";
import { DEFAULT_VIEWPORTS, UIPROOF_VERSION } from "../config.js";
import { mergePrivacyAudits } from "../privacy/patterns.js";
import { runCheckWithBrowser } from "../runner/check-runner.js";
import { runSuiteWithBrowser } from "../runner/suite-runner.js";
import type {
  AuthConfig,
  BaselineCompareReport,
  BaselineComparisonItem,
  BaselineEntry,
  BaselineManifest,
  BaselineUpdateReport,
  DiffReport,
  ProbeFlags,
  ScenarioCapture,
  StepAction,
  ThemeMode,
  UiproofConfigFile,
  ViewportDiffResult,
  ViewportSpec,
  VitalsOptions,
} from "../types.js";
import { renderProofStripPng } from "../visual/compositor.js";
import { writeInteractiveHtmlReport } from "../visual/html-report.js";
import { comparePngBuffers } from "../visual/pixel-diff.js";

export interface BaselineRunOptions extends VitalsOptions {
  name: string;
  target?: string;
  configPath?: string;
  config?: UiproofConfigFile;
  baseUrl?: string;
  baselineRootDir?: string;
  viewports?: ViewportSpec[];
  themes?: ThemeMode[];
  steps?: StepAction[];
  auth?: AuthConfig;
  privacy?: boolean;
  maskCurrency?: boolean;
  redactSelectors?: string[];
  maskSelectors?: string[];
  centerSelectors?: string[];
  probes?: ProbeFlags;
  threshold?: number; // Max allowed diffPercent (default 0.5%)
  pixelThreshold?: number; // Per-pixel color sensitivity (default 0.12)
  outDir?: string; // Optional output dir for diff PNGs & HTML report
  executablePath?: string;
  timeoutMs?: number;
  baseDir?: string;
}

function sha256Hex(buf: Buffer): string {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function sanitizeKey(input: string): string {
  return input.replace(/[^a-z0-9._-]+/gi, "-").replace(/^-+|-+$/g, "") || "entry";
}

export function buildBaselineEntryKey(cap: ScenarioCapture): string {
  const parts = [
    cap.routeName ? sanitizeKey(cap.routeName) : undefined,
    cap.checkpointName ? sanitizeKey(cap.checkpointName) : undefined,
    sanitizeKey(cap.viewport.name),
    cap.theme,
  ].filter(Boolean);
  return parts.join("__");
}

export function resolveBaselineDir(name: string, rootDir?: string): string {
  const safeName = sanitizeKey(name);
  const baseRoot = rootDir
    ? path.resolve(rootDir)
    : path.resolve(process.cwd(), ".uiproof", "baselines");
  return path.join(baseRoot, safeName);
}

async function captureTargetOrSuite(
  browser: Browser,
  options: BaselineRunOptions
): Promise<{ targetLabel: string; captures: ScenarioCapture[] }> {
  const useSuite = Boolean(options.config?.routes?.length || (!options.target && (options.configPath || options.config?.baseUrl)));

  if (useSuite) {
    const suite = await runSuiteWithBrowser(browser, {
      configPath: options.configPath,
      themes: options.themes,
      vitals: options.vitals,
      maxCls: options.maxCls,
      clsThreshold: options.clsThreshold,
      vitalsWaitMs: options.vitalsWaitMs,
      config: options.config,
      baseUrl: options.baseUrl,
      privacy: options.privacy,
      maskCurrency: options.maskCurrency,
      maskSelectors: options.maskSelectors,
      probes: options.probes,
      saveScreenshots: true,
      timeoutMs: options.timeoutMs,
    });
    return {
      targetLabel: options.configPath ?? options.baseUrl ?? "suite",
      captures: suite.routes.flatMap((r) => r.captures),
    };
  }

  if (!options.target) {
    throw new Error("A target URL/file or suite config with routes is required for baseline commands.");
  }

  const report = await runCheckWithBrowser(browser, {
    target: options.target,
    viewports: options.viewports?.length ? options.viewports : DEFAULT_VIEWPORTS,
    themes: options.themes?.length ? options.themes : ["light"],
    steps: options.steps,
    vitals: options.vitals,
    maxCls: options.maxCls,
    clsThreshold: options.clsThreshold,
    vitalsWaitMs: options.vitalsWaitMs,
    auth: options.auth,
    privacy: options.privacy !== false,
    maskCurrency: options.maskCurrency,
    redactSelectors: options.redactSelectors,
    maskSelectors: options.maskSelectors,
    centerSelectors: options.centerSelectors,
    probes: options.probes,
    saveScreenshots: true,
    timeoutMs: options.timeoutMs,
    baseDir: options.baseDir,
  });

  return {
    targetLabel: options.target,
    captures: report.captures,
  };
}

function writeBaselineSnapshot(
  dir: string,
  name: string,
  targetLabel: string,
  captures: ScenarioCapture[],
  maskSelectors: string[],
  existingCreatedAt?: string
): BaselineManifest {
  fs.mkdirSync(dir, { recursive: true });
  const now = new Date().toISOString();
  const entries: BaselineEntry[] = [];
  const usedFiles = new Set<string>();
  if (new Set(captures.map(buildBaselineEntryKey)).size !== captures.length) {
    throw new Error("Baseline keys collide. Give each route, viewport and checkpoint a distinct name.");
  }

  for (const cap of captures) {
    const key = buildBaselineEntryKey(cap);
    const pngBuf = Buffer.from(cap.screenshotBase64 ?? "", "base64");
    const decoded = PNG.sync.read(pngBuf);
    const file = `${key}.png`;
    usedFiles.add(file);

    fs.writeFileSync(path.join(dir, file), pngBuf);

    entries.push({
      key,
      routeName: cap.routeName,
      checkpointName: cap.checkpointName,
      viewport: cap.viewport,
      theme: cap.theme,
      stepLabel: cap.stepLabel,
      file,
      sha256: sha256Hex(pngBuf),
      width: decoded.width,
      height: decoded.height,
      maskSelectors,
      maskRegions: cap.maskRegions,
      errorCount: cap.issues.filter((i) => i.severity === "error").length,
      privacySummary: cap.privacy.summary,
    });
  }

  // Remove stale PNG files that are no longer part of the manifest
  for (const existing of fs.readdirSync(dir)) {
    if (existing.endsWith(".png") && !usedFiles.has(existing)) {
      fs.unlinkSync(path.join(dir, existing));
    }
  }

  const manifest: BaselineManifest = {
    tool: "uiproof",
    version: UIPROOF_VERSION,
    name,
    createdAt: existingCreatedAt ?? now,
    updatedAt: now,
    target: targetLabel,
    maskSelectors,
    entries,
  };

  fs.writeFileSync(
    path.join(dir, "manifest.json"),
    JSON.stringify(manifest, null, 2) + "\n",
    "utf8"
  );

  return manifest;
}

export function loadBaselineManifest(name: string, rootDir?: string): {
  dir: string;
  manifest: BaselineManifest;
} {
  const dir = resolveBaselineDir(name, rootDir);
  const manifestPath = path.join(dir, "manifest.json");
  if (!fs.existsSync(manifestPath)) {
    throw new Error(
      `Golden baseline "${name}" not found at ${manifestPath}. Run \`uiproof baseline save ${name} <target>\` first.`
    );
  }
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as BaselineManifest;
  return { dir, manifest };
}

export function listBaselines(rootDir?: string): Array<{
  name: string;
  dir: string;
  updatedAt: string;
  entryCount: number;
  target: string;
}> {
  const baseRoot = rootDir
    ? path.resolve(rootDir)
    : path.resolve(process.cwd(), ".uiproof", "baselines");
  if (!fs.existsSync(baseRoot)) return [];

  const out: Array<{
    name: string;
    dir: string;
    updatedAt: string;
    entryCount: number;
    target: string;
  }> = [];

  for (const entry of fs.readdirSync(baseRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const manifestPath = path.join(baseRoot, entry.name, "manifest.json");
    if (!fs.existsSync(manifestPath)) continue;
    try {
      const m = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as BaselineManifest;
      out.push({
        name: m.name || entry.name,
        dir: path.join(baseRoot, entry.name),
        updatedAt: m.updatedAt,
        entryCount: m.entries.length,
        target: m.target,
      });
    } catch {
      // Ignore malformed folder
    }
  }
  return out;
}

/**
 * Captures and saves a new local Golden Baseline snapshot with SHA-256 manifest.
 */
export async function saveBaseline(options: BaselineRunOptions): Promise<BaselineManifest> {
  const dir = resolveBaselineDir(options.name, options.baselineRootDir);
  const existingPath = path.join(dir, "manifest.json");
  let existingCreatedAt: string | undefined;
  if (fs.existsSync(existingPath)) {
    try {
      existingCreatedAt = (JSON.parse(fs.readFileSync(existingPath, "utf8")) as BaselineManifest).createdAt;
    } catch {
      // ignore
    }
  }

  return withBrowser({ executablePath: options.executablePath }, async (browser) => {
    const { targetLabel, captures } = await captureTargetOrSuite(browser, options);
    return writeBaselineSnapshot(
      dir,
      options.name,
      targetLabel,
      captures,
      options.maskSelectors ?? [],
      existingCreatedAt
    );
  });
}

/**
 * Updates an existing Golden Baseline snapshot and returns exact SHA-256 change breakdown.
 */
export async function updateBaseline(options: BaselineRunOptions): Promise<BaselineUpdateReport> {
  const { dir, manifest: prev } = loadBaselineManifest(options.name, options.baselineRootDir);
  const mergedMasks = Array.from(
    new Set([...(prev.maskSelectors ?? []), ...(options.maskSelectors ?? [])])
  );
  const derivedViewports =
    options.viewports?.length
      ? options.viewports
      : Array.from(
          new Map(prev.entries.map((e) => [e.viewport.name, e.viewport])).values()
        );
  const derivedThemes =
    options.themes?.length
      ? options.themes
      : Array.from(new Set(prev.entries.map((e) => e.theme)));

  return withBrowser({ executablePath: options.executablePath }, async (browser) => {
    const { targetLabel, captures } = await captureTargetOrSuite(browser, {
      ...options,
      target: options.target ?? (prev.entries.some(e => e.routeName) ? undefined : prev.target),
      viewports: derivedViewports,
      themes: options.themes ?? (options.config?.routes?.some(r => r.themes?.length) ? undefined : derivedThemes),
      maskSelectors: mergedMasks,
    });

    const nextManifest = writeBaselineSnapshot(
      dir,
      options.name,
      targetLabel,
      captures,
      mergedMasks,
      prev.createdAt
    );

    const prevByKey = new Map(prev.entries.map((e) => [e.key, e]));
    const nextByKey = new Map(nextManifest.entries.map((e) => [e.key, e]));

    const updatedKeys: string[] = [];
    const unchangedKeys: string[] = [];
    const addedKeys: string[] = [];
    const removedKeys: string[] = [];

    for (const [k, entry] of nextByKey.entries()) {
      const old = prevByKey.get(k);
      if (!old) {
        addedKeys.push(k);
      } else if (old.sha256 !== entry.sha256) {
        updatedKeys.push(k);
      } else {
        unchangedKeys.push(k);
      }
    }
    for (const k of prevByKey.keys()) {
      if (!nextByKey.has(k)) removedKeys.push(k);
    }

    return {
      tool: "uiproof",
      version: UIPROOF_VERSION,
      timestamp: new Date().toISOString(),
      name: options.name,
      baselineDir: dir,
      target: targetLabel,
      totalEntries: nextManifest.entries.length,
      updatedKeys,
      unchangedKeys,
      addedKeys,
      removedKeys,
      manifest: nextManifest,
    };
  });
}

/**
 * Compares live target captures against a saved local Golden Baseline with SHA-256
 * integrity verification, configurable `--threshold` %, and `--mask` exclusion regions.
 */
export async function compareBaseline(options: BaselineRunOptions): Promise<BaselineCompareReport> {
  const { dir, manifest } = loadBaselineManifest(options.name, options.baselineRootDir);
  const threshold = options.threshold ?? 0.5;
  const pixelThreshold = options.pixelThreshold ?? 0.12;
  const mergedMasks = Array.from(
    new Set([...(manifest.maskSelectors ?? []), ...(options.maskSelectors ?? [])])
  );

  // Derive viewports/themes from manifest when caller did not override them
  const derivedViewports =
    options.viewports?.length
      ? options.viewports
      : Array.from(
          new Map(manifest.entries.map((e) => [e.viewport.name, e.viewport])).values()
        );
  const derivedThemes =
    options.themes?.length
      ? options.themes
      : Array.from(new Set(manifest.entries.map((e) => e.theme)));

  return withBrowser({ executablePath: options.executablePath }, async (browser) => {
    const { targetLabel, captures } = await captureTargetOrSuite(browser, {
      ...options,
      target: options.target ?? (manifest.entries.some(e => e.routeName) ? undefined : manifest.target),
      viewports: derivedViewports,
      themes: options.themes ?? (options.config?.routes?.some(r => r.themes?.length) ? undefined : derivedThemes),
      maskSelectors: mergedMasks,
    });

    const currentByKey = new Map(captures.map((c) => [buildBaselineEntryKey(c), c]));
    const manifestKeys = new Set(manifest.entries.map((e) => e.key));

    const comparisons: BaselineComparisonItem[] = [];
    const diffPairsForReport: ViewportDiffResult[] = [];
    const missingKeys: string[] = [];
    const extraKeys: string[] = [];

    for (const k of currentByKey.keys()) {
      if (!manifestKeys.has(k)) extraKeys.push(k);
    }

    if (options.outDir) {
      fs.mkdirSync(options.outDir, { recursive: true });
    }

    let diffSum = 0;
    let failedVisualCount = 0;
    let totalErrorCount = 0;
    let integrityPassed = true;

    for (const entry of manifest.entries) {
      const current = currentByKey.get(entry.key);
      if (!current) {
        missingKeys.push(entry.key);
        continue;
      }

      const baselineFilePath = path.join(dir, entry.file);
      if (!fs.existsSync(baselineFilePath)) {
        integrityPassed = false;
        missingKeys.push(entry.key);
        continue;
      }

      const baselineBuf = fs.readFileSync(baselineFilePath);
      const actualBaselineSha = sha256Hex(baselineBuf);
      const integrityValid = actualBaselineSha === entry.sha256;
      if (!integrityValid) integrityPassed = false;

      const currentBuf = Buffer.from(current.screenshotBase64 ?? "", "base64");
      const currentSha = sha256Hex(currentBuf);

      const combinedMasks = [
        ...(entry.maskRegions ?? []),
        ...(current.maskRegions ?? []),
      ];
      const px = comparePngBuffers(baselineBuf, currentBuf, pixelThreshold, combinedMasks);

      const visualPassed = px.diffPercent <= threshold;
      if (!visualPassed) failedVisualCount++;

      const capErrors = current.issues.filter((i) => i.severity === "error");
      totalErrorCount += capErrors.length;
      diffSum += px.diffPercent;

      let diffImagePath: string | undefined;
      let currentScreenshotPath: string | undefined;
      if (options.outDir) {
        diffImagePath = path.resolve(options.outDir, `baseline-diff-${entry.key}.png`);
        currentScreenshotPath = path.resolve(options.outDir, `baseline-current-${entry.key}.png`);
        fs.writeFileSync(diffImagePath, px.diffPngBuffer);
        fs.writeFileSync(currentScreenshotPath, currentBuf);
      }

      const itemPassed = integrityValid && visualPassed && capErrors.length === 0;

      comparisons.push({
        key: entry.key,
        routeName: entry.routeName,
        checkpointName: entry.checkpointName,
        viewport: entry.viewport,
        theme: entry.theme,
        stepLabel: current.stepLabel,
        vitals: current.vitals,
        baselineFile: baselineFilePath,
        baselineSha256: entry.sha256,
        currentSha256: currentSha,
        integrityValid,
        diffPixels: px.diffPixels,
        totalPixels: px.totalPixels,
        maskedPixels: px.maskedPixels,
        diffPercent: px.diffPercent,
        threshold,
        visualPassed,
        errorCount: capErrors.length,
        passed: itemPassed,
        diffImagePath,
        currentScreenshotPath,
        issues: current.issues,
      });

      if (options.outDir) {
        diffPairsForReport.push({
          routeName: entry.routeName,
          checkpointName: entry.checkpointName,
          viewport: entry.viewport,
          theme: entry.theme,
          stepLabel: current.stepLabel,
          before: {
            ...current,
            issues: [],
            screenshotPath: baselineFilePath,
            screenshotBase64: baselineBuf.toString("base64"),
          },
          after: current,
          diffPixels: px.diffPixels,
          totalPixels: px.totalPixels,
          maskedPixels: px.maskedPixels,
          diffPercent: px.diffPercent,
          diffImageBase64: px.diffPngBuffer.toString("base64"),
          diffImagePath,
          fixedIssues: [],
          remainingIssues: [],
          newIssues: capErrors,
        });
      }
    }

    const overallDiffPercent = comparisons.length
      ? Number((diffSum / comparisons.length).toFixed(2))
      : 0;
    const visualPassed = failedVisualCount === 0 && missingKeys.length === 0 && extraKeys.length === 0;
    const passed = integrityPassed && visualPassed && totalErrorCount === 0;
    const privacySummary = mergePrivacyAudits(captures.map((c) => c.privacy));

    let proofStripPath: string | undefined;
    let htmlReportPath: string | undefined;

    if (options.outDir && diffPairsForReport.length > 0) {
      const syntheticDiff: DiffReport = {
        tool: "uiproof",
        version: UIPROOF_VERSION,
        timestamp: new Date().toISOString(),
        beforeTarget: `baseline:${options.name}`,
        afterTarget: targetLabel,
        passed,
        overallDiffPercent,
        totalFixed: 0,
        totalRemaining: 0,
        totalNew: totalErrorCount,
        privacySummary,
        comparisons: diffPairsForReport,
      };
      proofStripPath = await renderProofStripPng(
        browser,
        syntheticDiff,
        path.resolve(options.outDir, "proof-strip.png"),
        `uiproof / Baseline "${options.name}" Comparison`
      );
      htmlReportPath = writeInteractiveHtmlReport(
        syntheticDiff,
        path.resolve(options.outDir, "report.html"),
        `uiproof / Baseline "${options.name}" Studio`
      );
    }

    return {
      tool: "uiproof",
      version: UIPROOF_VERSION,
      timestamp: new Date().toISOString(),
      name: options.name,
      baselineDir: dir,
      target: targetLabel,
      threshold,
      passed,
      visualPassed,
      integrityPassed,
      overallDiffPercent,
      totalEntries: manifest.entries.length,
      failedVisualCount,
      errorCount: totalErrorCount,
      privacySummary,
      comparisons,
      missingKeys,
      extraKeys,
      proofStripPath,
      htmlReportPath,
    };
  });
}
