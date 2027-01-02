import fs from "node:fs";
import path from "node:path";
import { Command } from "commander";
import {
  compareBaseline,
  listBaselines,
  resolveBaselineDir,
  saveBaseline,
  updateBaseline,
} from "./baseline/manager.js";
import {
  DEFAULT_TOUCH_TARGET_MIN_PX,
  UIPROOF_VERSION,
  loadConfigFile,
  parseMaskOption,
  parseStepsOption,
  parseThemesOption,
  parseViewportsOption,
  parseWidthsOption,
  resolveConfigFilePath,
} from "./config.js";
import {
  formatBaselineCompareForAgent,
  formatCheckForAgent,
  formatDiffForAgent,
  formatMatrixForAgent,
  formatSuiteForAgent,
} from "./format/agent-formatter.js";
import {
  formatBaselineCompareForConsole,
  formatBaselineManifestForConsole,
  formatBaselineUpdateForConsole,
  formatCheckForConsole,
  formatDiffForConsole,
  formatMatrixForConsole,
  formatSuiteForConsole,
} from "./format/console-formatter.js";
import { renderPrGuide } from "./format/pr-guide.js";
import {
  type AnyProofReport,
  generatePrMarkdown,
  writePrMarkdown,
} from "./format/pr-markdown.js";
import { startMcpServer } from "./mcp/server.js";
import { runCheck } from "./runner/check-runner.js";
import { runDiff } from "./runner/diff-runner.js";
import { runMatrix } from "./runner/matrix-runner.js";
import { runSuite } from "./runner/suite-runner.js";
import type { VitalsOptions } from "./types.js";

function stripBase64<T>(data: T): T {
  return JSON.parse(
    JSON.stringify(data, (k, v) =>
      k === "screenshotBase64" || k === "diffImageBase64" ? undefined : v
    )
  ) as T;
}

function vitalsOptions(opts: { vitals?: boolean; maxCls?: string }, cfg?: VitalsOptions | null): VitalsOptions {
  if (opts.maxCls !== undefined && (!opts.maxCls.trim() || !Number.isFinite(Number(opts.maxCls)) || Number(opts.maxCls) < 0)) {
    throw new Error("--max-cls must be a finite, non-negative number.");
  }
  return {
    vitals: opts.vitals ?? cfg?.vitals,
    maxCls: opts.maxCls !== undefined ? Number(opts.maxCls) : cfg?.maxCls,
    clsThreshold: cfg?.clsThreshold,
    vitalsWaitMs: cfg?.vitalsWaitMs,
  };
}

const program = new Command();

program
  .name("uiproof")
  .description(
    "Local-first interactive visual verification, WCAG AA / focus probing, golden baselines & Post-PixelLeak PR proof gate"
  )
  .version(UIPROOF_VERSION);

program
  .command("check")
  .alias("prove")
  .description(
    "Run deterministic geometric, dual-theme light/dark CDP, WCAG 2.1 AA contrast, keyboard focus, font-load & runtime checks"
  )
  .argument("<target>", "URL (e.g. http://localhost:3000) or local HTML file")
  .option("-v, --viewports <list>", "Viewports (e.g. desktop,mobile or 1440x900,390x844)")
  .option("-t, --themes <list>", "Color schemes via CDP Emulation.setEmulatedMedia (light, dark, or light,dark)")
  .option(
    "-s, --steps <steps...>",
    "Interactive DSL steps (click, dblclick, fill, select, hover, press, scroll, waitForSelector, waitForTimeout, checkpoint)"
  )
  .option("-c, --config <path>", "Path to uiproof.config.json")
  .option("--center <selectors...>", "Extra selectors that must be centered in viewport")
  .option("--mask <selectors...>", "CSS selectors for dynamic regions (clocks, avatars, counters)")
  .option("--touch-target-min <px>", "Minimum mobile touch target size in px (default: 32)")
  .option("--no-wcag", "Disable WCAG 2.1 AA color contrast probe")
  .option("--no-focus", "Disable real keyboard Tab focus & sticky-header occlusion probe")
  .option("--no-fonts", "Disable document.fonts load & fallback probe")
  .option("--stress", "Run non-destructive worst-case data stress probe", false)
  .option("--mask-currency", "Mask currency amounts in Privacy Shield", false)
  .option("--redact <selectors...>", "Additional CSS selectors to redact before screenshot")
  .option("--no-privacy", "Disable Post-PixelLeak Privacy Shield (not recommended)")
  .option("-o, --out <dir>", "Directory to save redacted screenshots, theme proof sheet & check-report.json")
  .option("--sheet <path>", "Custom output path for dual-theme proof sheet PNG (when --themes light,dark)")
  .option("--title <text>", "Custom title for dual-theme proof sheet PNG")
  .option("-f, --format <mode>", "Output format: console | agent | json", "console")
  .option("--json", "Shorthand for --format json", false)
  .option("--vitals", "Observe CLS sources, LCP and long tasks through each checkpoint")
  .option("--max-cls <score>", "Fail above this CLS score (default 0.1, enables --vitals)")
  .option("--chrome <path>", "Explicit Chrome/Chromium executable path")
  .action(async (target: string, opts) => {
    try {
      const cfgPath = resolveConfigFilePath(opts.config);
      const cfg = loadConfigFile(opts.config);
      const format = opts.json ? "json" : opts.format;
      const viewports = opts.viewports
        ? parseViewportsOption(opts.viewports)
        : cfg?.viewports ?? parseViewportsOption(undefined);
      const themes = opts.themes
        ? parseThemesOption(opts.themes)
        : cfg?.themes ?? ["light"];
      const steps = opts.steps
        ? parseStepsOption(opts.steps)
        : cfg?.steps ?? [];
      const maskSelectors = Array.from(
        new Set([...(cfg?.maskSelectors ?? []), ...parseMaskOption(opts.mask)])
      );
      const touchTargetMinPx =
        opts.touchTargetMin !== undefined ? Number(opts.touchTargetMin) : undefined;
      if (touchTargetMinPx !== undefined && (!Number.isFinite(touchTargetMinPx) || touchTargetMinPx < 1)) {
        throw new Error(`Invalid --touch-target-min "${opts.touchTargetMin}". Expected a positive number.`);
      }

      const report = await runCheck({
        target,
        viewports,
        themes,
        steps,
        auth: cfg?.auth,
        privacy: opts.privacy !== false && (cfg?.privacy ?? true),
        maskCurrency: Boolean(opts.maskCurrency || cfg?.maskCurrency),
        redactSelectors: opts.redact ?? cfg?.redactSelectors,
        maskSelectors,
        centerSelectors: opts.center ?? cfg?.centerSelectors,
        touchTargetMinPx,
        probes: {
          wcagContrast: opts.wcag !== false && (cfg?.probes?.wcagContrast ?? true),
          keyboardFocus: opts.focus !== false && (cfg?.probes?.keyboardFocus ?? true),
          fontLoad: opts.fonts !== false && (cfg?.probes?.fontLoad ?? true),
        },
        stress: Boolean(opts.stress || cfg?.stress),
        stressSelectors: cfg?.stressSelectors,
        outDir: opts.out,
        proofSheetPath: opts.sheet,
        title: opts.title,
        saveScreenshots: Boolean(opts.out || opts.sheet),
        executablePath: opts.chrome,
        ...vitalsOptions(opts, cfg),
        centerTolerancePx: cfg?.centerTolerancePx,
        baseDir: cfgPath ? path.dirname(cfgPath) : process.cwd(),
      });

      if (opts.out) {
        fs.mkdirSync(opts.out, { recursive: true });
        fs.writeFileSync(
          path.resolve(opts.out, "check-report.json"),
          JSON.stringify(stripBase64(report), null, 2) + "\n",
          "utf8"
        );
      }

      if (format === "json") {
        console.log(JSON.stringify(stripBase64(report), null, 2));
      } else if (format === "agent") {
        console.log(formatCheckForAgent(report));
      } else {
        console.log(formatCheckForConsole(report));
      }

      process.exitCode = report.passed ? 0 : 1;
    } catch (err) {
      console.error(`uiproof check failed: ${err instanceof Error ? err.message : String(err)}`);
      process.exitCode = 2;
    }
  });

program
  .command("matrix")
  .description(
    "Capture a responsive breakpoint matrix (default: 375,768,1280,1440) in ONE Chromium session, checking overflow, touch targets (<44x44) & WCAG AA contrast, and composite a labeled 4-Viewport Responsive Proof Sheet PNG"
  )
  .argument("<target>", "URL (e.g. http://localhost:3000) or local HTML file")
  .option("-w, --widths <list>", "Comma-separated breakpoint widths in px (default: 375,768,1280,1440)", "375,768,1280,1440")
  .option("-t, --themes <list>", "Color schemes via CDP Emulation.setEmulatedMedia (light, dark, or light,dark)")
  .option("-s, --steps <steps...>", "Optional interactive DSL steps to execute before capturing each breakpoint")
  .option("-c, --config <path>", "Path to uiproof.config.json (for auth & probe defaults)")
  .option("--touch-target-min <px>", `Minimum touch target dimension on mobile/tablet widths (default: ${DEFAULT_TOUCH_TARGET_MIN_PX})`, String(DEFAULT_TOUCH_TARGET_MIN_PX))
  .option("--strict-touch", "Treat undersized touch targets (<44x44px) as failing errors", false)
  .option("--center <selectors...>", "Extra selectors that must be centered in viewport")
  .option("--mask <selectors...>", "CSS selectors for dynamic regions")
  .option("--no-wcag", "Disable WCAG 2.1 AA color contrast probe")
  .option("--no-focus", "Disable real keyboard Tab focus probe")
  .option("--no-fonts", "Disable document.fonts load probe")
  .option("--mask-currency", "Mask currency amounts in Privacy Shield", false)
  .option("--redact <selectors...>", "Additional CSS selectors to redact before screenshot")
  .option("--no-privacy", "Disable Post-PixelLeak Privacy Shield (not recommended)")
  .option("-o, --out <dir>", "Output directory for proof sheet PNG, screenshots & matrix-report.json", ".uiproof")
  .option("--sheet <path>", "Custom output path for the Responsive Proof Sheet PNG")
  .option("--title <text>", "Custom title for the Responsive Proof Sheet PNG")
  .option("-f, --format <mode>", "Output format: console | agent | json", "console")
  .option("--json", "Shorthand for --format json", false)
  .option("--vitals", "Observe CLS sources, LCP and long tasks through each checkpoint")
  .option("--max-cls <score>", "Fail above this CLS score (default 0.1, enables --vitals)")
  .option("--chrome <path>", "Explicit Chrome/Chromium executable path")
  .action(async (target: string, opts) => {
    try {
      const cfgPath = resolveConfigFilePath(opts.config);
      const cfg = loadConfigFile(opts.config);
      const format = opts.json ? "json" : opts.format;
      const viewports = parseWidthsOption(opts.widths);
      const themes = opts.themes
        ? parseThemesOption(opts.themes)
        : cfg?.themes ?? ["light"];
      const steps = opts.steps
        ? parseStepsOption(opts.steps)
        : cfg?.steps ?? [];
      const maskSelectors = Array.from(
        new Set([...(cfg?.maskSelectors ?? []), ...parseMaskOption(opts.mask)])
      );
      const touchTargetMinPx = Number(opts.touchTargetMin);
      if (!Number.isFinite(touchTargetMinPx) || touchTargetMinPx < 1) {
        throw new Error(`Invalid --touch-target-min "${opts.touchTargetMin}". Expected a positive number.`);
      }

      const report = await runMatrix({
        target,
        widths: viewports,
        themes,
        steps,
        auth: cfg?.auth,
        privacy: opts.privacy !== false && (cfg?.privacy ?? true),
        maskCurrency: Boolean(opts.maskCurrency || cfg?.maskCurrency),
        redactSelectors: opts.redact ?? cfg?.redactSelectors,
        maskSelectors,
        centerSelectors: opts.center ?? cfg?.centerSelectors,
        touchTargetMinPx,
        strictTouchTargets: Boolean(opts.strictTouch),
        probes: {
          wcagContrast: opts.wcag !== false && (cfg?.probes?.wcagContrast ?? true),
          keyboardFocus: opts.focus !== false && (cfg?.probes?.keyboardFocus ?? true),
          fontLoad: opts.fonts !== false && (cfg?.probes?.fontLoad ?? true),
        },
        outDir: opts.out,
        proofSheetPath: opts.sheet,
        saveScreenshots: true,
        title: opts.title,
        executablePath: opts.chrome,
        ...vitalsOptions(opts, cfg),
        centerTolerancePx: cfg?.centerTolerancePx,
        baseDir: cfgPath ? path.dirname(cfgPath) : process.cwd(),
      });

      if (format === "json") {
        console.log(JSON.stringify(stripBase64(report), null, 2));
      } else if (format === "agent") {
        console.log(formatMatrixForAgent(report));
      } else {
        console.log(formatMatrixForConsole(report));
      }

      process.exitCode = report.passed ? 0 : 1;
    } catch (err) {
      console.error(`uiproof matrix failed: ${err instanceof Error ? err.message : String(err)}`);
      process.exitCode = 2;
    }
  });

program
  .command("diff")
  .description(
    "Compare BEFORE vs AFTER targets and generate annotated proof-strip.png + 3-mode offline Proof Studio HTML"
  )
  .argument("<before>", "Before URL or HTML file")
  .argument("<after>", "After URL or HTML file")
  .option("-v, --viewports <list>", "Viewports (default: desktop,mobile)")
  .option("-t, --themes <list>", "Color schemes (light, dark, or light,dark)")
  .option("-s, --steps <steps...>", "Interactive DSL steps")
  .option("-c, --config <path>", "Path to uiproof.config.json")
  .option("--center <selectors...>", "Extra selectors that must be centered")
  .option("--mask <selectors...>", "CSS selectors to mask during pixel diff")
  .option("--no-wcag", "Disable WCAG 2.1 AA contrast probe")
  .option("--no-focus", "Disable real keyboard Tab focus probe")
  .option("--no-fonts", "Disable document.fonts load probe")
  .option("--stress", "Also run worst-case data stress probe", false)
  .option("--mask-currency", "Mask currency figures in Privacy Shield", false)
  .option("--redact <selectors...>", "Extra CSS selectors to redact")
  .option("--no-privacy", "Disable Post-PixelLeak Privacy Shield (not recommended)")
  .option("-o, --out <dir>", "Output directory for proof artifacts", ".uiproof")
  .option("--strip <path>", "Custom output path for proof-strip.png")
  .option("--html <path>", "Custom output path for interactive report.html")
  .option("--title <text>", "Custom header title for proof strip & HTML report")
  .option("-f, --format <mode>", "Output format: console | agent | json", "console")
  .option("--json", "Shorthand for --format json", false)
  .option("--vitals", "Observe CLS sources, LCP and long tasks through each checkpoint")
  .option("--max-cls <score>", "Fail above this CLS score (default 0.1, enables --vitals)")
  .option("--chrome <path>", "Explicit Chrome/Chromium executable path")
  .action(async (before: string, after: string, opts) => {
    try {
      const cfgPath = resolveConfigFilePath(opts.config);
      const cfg = loadConfigFile(opts.config);
      const format = opts.json ? "json" : opts.format;
      const viewports = opts.viewports
        ? parseViewportsOption(opts.viewports)
        : cfg?.viewports ?? parseViewportsOption(undefined);
      const themes = opts.themes
        ? parseThemesOption(opts.themes)
        : cfg?.themes ?? ["light"];
      const steps = opts.steps
        ? parseStepsOption(opts.steps)
        : cfg?.steps ?? [];
      const maskSelectors = Array.from(
        new Set([...(cfg?.maskSelectors ?? []), ...parseMaskOption(opts.mask)])
      );

      const report = await runDiff({
        before,
        after,
        viewports,
        themes,
        steps,
        auth: cfg?.auth,
        privacy: opts.privacy !== false && (cfg?.privacy ?? true),
        maskCurrency: Boolean(opts.maskCurrency || cfg?.maskCurrency),
        redactSelectors: opts.redact ?? cfg?.redactSelectors,
        maskSelectors,
        centerSelectors: opts.center ?? cfg?.centerSelectors,
        probes: {
          wcagContrast: opts.wcag !== false && (cfg?.probes?.wcagContrast ?? true),
          keyboardFocus: opts.focus !== false && (cfg?.probes?.keyboardFocus ?? true),
          fontLoad: opts.fonts !== false && (cfg?.probes?.fontLoad ?? true),
        },
        stress: Boolean(opts.stress || cfg?.stress),
        stressSelectors: cfg?.stressSelectors,
        outDir: opts.out,
        proofStripPath: opts.strip,
        htmlReportPath: opts.html,
        title: opts.title,
        executablePath: opts.chrome,
        ...vitalsOptions(opts, cfg),
        centerTolerancePx: cfg?.centerTolerancePx,
        baseDir: cfgPath ? path.dirname(cfgPath) : process.cwd(),
      });

      fs.writeFileSync(
        path.resolve(opts.out, "diff-report.json"),
        JSON.stringify(stripBase64(report), null, 2) + "\n",
        "utf8"
      );

      if (format === "json") {
        console.log(JSON.stringify(stripBase64(report), null, 2));
      } else if (format === "agent") {
        console.log(formatDiffForAgent(report));
      } else {
        console.log(formatDiffForConsole(report));
      }

      process.exitCode = report.passed ? 0 : 1;
    } catch (err) {
      console.error(`uiproof diff failed: ${err instanceof Error ? err.message : String(err)}`);
      process.exitCode = 2;
    }
  });

program
  .command("suite")
  .description("Run a multi-route, multi-checkpoint declarative verification suite from uiproof.config.json")
  .argument("[configPath]", "Path to uiproof.config.json (default: ./uiproof.config.json)")
  .option("-c, --config <path>", "Explicit path to uiproof.config.json")
  .option("--base-url <url>", "Override baseUrl in config")
  .option("-t, --themes <list>", "Override route color schemes (light, dark, or light,dark)")
  .option("--route <names...>", "Filter to specific route name(s)")
  .option("--mask <selectors...>", "Additional CSS selectors to mask")
  .option("--mask-currency", "Mask currency figures in Privacy Shield", false)
  .option("--no-privacy", "Disable Post-PixelLeak Privacy Shield (not recommended)")
  .option("-o, --out <dir>", "Output directory for redacted screenshots & suite-report.json")
  .option("-f, --format <mode>", "Output format: console | agent | json", "console")
  .option("--json", "Shorthand for --format json", false)
  .option("--vitals", "Observe CLS sources, LCP and long tasks through each checkpoint")
  .option("--max-cls <score>", "Fail above this CLS score (default 0.1, enables --vitals)")
  .option("--chrome <path>", "Explicit Chrome/Chromium executable path")
  .action(async (configArg: string | undefined, opts) => {
    try {
      const format = opts.json ? "json" : opts.format;
      const report = await runSuite({
        configPath: opts.config ?? configArg,
        baseUrl: opts.baseUrl,
        routeFilter: opts.route,
        themes: opts.themes ? parseThemesOption(opts.themes) : undefined,
        ...vitalsOptions(opts),
        maskSelectors: parseMaskOption(opts.mask),
        maskCurrency: Boolean(opts.maskCurrency),
        privacy: opts.privacy !== false,
        outDir: opts.out,
        saveScreenshots: Boolean(opts.out),
        executablePath: opts.chrome,
      });

      if (format === "json") {
        console.log(JSON.stringify(stripBase64(report), null, 2));
      } else if (format === "agent") {
        console.log(formatSuiteForAgent(report));
      } else {
        console.log(formatSuiteForConsole(report));
      }

      process.exitCode = report.passed ? 0 : 1;
    } catch (err) {
      console.error(`uiproof suite failed: ${err instanceof Error ? err.message : String(err)}`);
      process.exitCode = 2;
    }
  });

const baselineCmd = program
  .command("baseline")
  .description("Manage local Golden Baseline snapshots (.uiproof/baselines/<name>/) with SHA-256 manifests");

baselineCmd
  .command("save")
  .description("Capture and save a new local Golden Baseline snapshot with SHA-256 manifest")
  .argument("<name>", "Baseline name (e.g. main, billing)")
  .argument("[target]", "Target URL or local HTML file (omit when using --config routes)")
  .option("-c, --config <path>", "Path to uiproof.config.json")
  .option("--dir <path>", "Custom baseline root directory (default: .uiproof/baselines)")
  .option("-v, --viewports <list>", "Viewports")
  .option("-t, --themes <list>", "Color schemes")
  .option("-s, --steps <steps...>", "Interactive DSL steps")
  .option("--mask <selectors...>", "CSS selectors to mask during comparisons")
  .option("--no-privacy", "Disable Privacy Shield (not recommended)")
  .option("--json", "Output manifest as JSON", false)
  .option("--vitals", "Observe CLS sources, LCP and long tasks through each checkpoint")
  .option("--max-cls <score>", "Fail above this CLS score (default 0.1, enables --vitals)")
  .option("--chrome <path>", "Explicit Chrome/Chromium executable path")
  .action(async (name: string, target: string | undefined, opts) => {
    try {
      const cfg = loadConfigFile(opts.config);
      const manifest = await saveBaseline({
        name,
        target,
        configPath: opts.config,
        config: !target && cfg ? cfg : undefined,
        baselineRootDir: opts.dir ?? cfg?.baselineDir,
        ...vitalsOptions(opts, target ? cfg : undefined),
        viewports: opts.viewports ? parseViewportsOption(opts.viewports) : cfg?.viewports,
        themes: opts.themes ? parseThemesOption(opts.themes) : target ? cfg?.themes : undefined,
        steps: opts.steps ? parseStepsOption(opts.steps) : cfg?.steps,
        auth: cfg?.auth,
        maskSelectors: Array.from(
          new Set([...(cfg?.maskSelectors ?? []), ...parseMaskOption(opts.mask)])
        ),
        privacy: opts.privacy !== false && (cfg?.privacy ?? true),
        executablePath: opts.chrome,
      });

      if (opts.json) {
        console.log(JSON.stringify(manifest, null, 2));
      } else {
        console.log(formatBaselineManifestForConsole(manifest, resolveBaselineDir(name, opts.dir ?? cfg?.baselineDir)));
      }
      process.exitCode = 0;
    } catch (err) {
      console.error(`uiproof baseline save failed: ${err instanceof Error ? err.message : String(err)}`);
      process.exitCode = 2;
    }
  });

baselineCmd
  .command("compare")
  .description("Compare current UI against a saved Golden Baseline with SHA-256 verification & --mask")
  .argument("<name>", "Baseline name")
  .argument("[target]", "Target URL or local HTML file (defaults to manifest target)")
  .option("-c, --config <path>", "Path to uiproof.config.json")
  .option("--dir <path>", "Custom baseline root directory (default: .uiproof/baselines)")
  .option("-v, --viewports <list>", "Viewports")
  .option("-t, --themes <list>", "Color schemes")
  .option("-s, --steps <steps...>", "Interactive DSL steps")
  .option("--mask <selectors...>", "CSS selectors to exclude from pixel diff")
  .option("--threshold <percent>", "Max allowed diff percentage (default: 0.5)", "0.5")
  .option("-o, --out <dir>", "Output dir for diff PNGs, proof-strip.png & report.html")
  .option("--no-privacy", "Disable Privacy Shield (not recommended)")
  .option("-f, --format <mode>", "Output format: console | agent | json", "console")
  .option("--json", "Shorthand for --format json", false)
  .option("--vitals", "Observe CLS sources, LCP and long tasks through each checkpoint")
  .option("--max-cls <score>", "Fail above this CLS score (default 0.1, enables --vitals)")
  .option("--chrome <path>", "Explicit Chrome/Chromium executable path")
  .action(async (name: string, target: string | undefined, opts) => {
    try {
      const cfg = loadConfigFile(opts.config);
      const format = opts.json ? "json" : opts.format;
      const threshold = Number(opts.threshold);
      if (!Number.isFinite(threshold) || threshold < 0) {
        throw new Error(`Invalid --threshold "${opts.threshold}". Expected a non-negative number.`);
      }

      const report = await compareBaseline({
        name,
        target,
        configPath: opts.config,
        config: !target && cfg ? cfg : undefined,
        baselineRootDir: opts.dir ?? cfg?.baselineDir,
        ...vitalsOptions(opts, target ? cfg : undefined),
        viewports: opts.viewports ? parseViewportsOption(opts.viewports) : undefined,
        themes: opts.themes ? parseThemesOption(opts.themes) : undefined,
        steps: opts.steps ? parseStepsOption(opts.steps) : cfg?.steps,
        auth: cfg?.auth,
        maskSelectors: parseMaskOption(opts.mask),
        threshold,
        outDir: opts.out,
        privacy: opts.privacy !== false && (cfg?.privacy ?? true),
        executablePath: opts.chrome,
      });

      if (opts.out) {
        fs.mkdirSync(opts.out, { recursive: true });
        fs.writeFileSync(
          path.resolve(opts.out, "baseline-report.json"),
          JSON.stringify(stripBase64(report), null, 2) + "\n",
          "utf8"
        );
      }

      if (format === "json") {
        console.log(JSON.stringify(stripBase64(report), null, 2));
      } else if (format === "agent") {
        console.log(formatBaselineCompareForAgent(report));
      } else {
        console.log(formatBaselineCompareForConsole(report));
      }

      process.exitCode = report.passed ? 0 : 1;
    } catch (err) {
      console.error(`uiproof baseline compare failed: ${err instanceof Error ? err.message : String(err)}`);
      process.exitCode = 2;
    }
  });

baselineCmd
  .command("update")
  .description("Re-capture and update an existing Golden Baseline snapshot & SHA-256 manifest")
  .argument("<name>", "Existing baseline name")
  .argument("[target]", "Target URL or local HTML file (defaults to manifest target)")
  .option("-c, --config <path>", "Path to uiproof.config.json")
  .option("--dir <path>", "Custom baseline root directory (default: .uiproof/baselines)")
  .option("-v, --viewports <list>", "Viewports")
  .option("-t, --themes <list>", "Color schemes")
  .option("-s, --steps <steps...>", "Interactive DSL steps")
  .option("--mask <selectors...>", "Additional CSS selectors to mask")
  .option("--no-privacy", "Disable Privacy Shield (not recommended)")
  .option("--json", "Output update summary as JSON", false)
  .option("--vitals", "Observe CLS sources, LCP and long tasks through each checkpoint")
  .option("--max-cls <score>", "Fail above this CLS score (default 0.1, enables --vitals)")
  .option("--chrome <path>", "Explicit Chrome/Chromium executable path")
  .action(async (name: string, target: string | undefined, opts) => {
    try {
      const cfg = loadConfigFile(opts.config);
      const report = await updateBaseline({
        name,
        target,
        configPath: opts.config,
        config: !target && cfg ? cfg : undefined,
        baselineRootDir: opts.dir ?? cfg?.baselineDir,
        ...vitalsOptions(opts, target ? cfg : undefined),
        viewports: opts.viewports ? parseViewportsOption(opts.viewports) : cfg?.viewports,
        themes: opts.themes ? parseThemesOption(opts.themes) : target ? cfg?.themes : undefined,
        steps: opts.steps ? parseStepsOption(opts.steps) : cfg?.steps,
        auth: cfg?.auth,
        maskSelectors: parseMaskOption(opts.mask),
        privacy: opts.privacy !== false && (cfg?.privacy ?? true),
        executablePath: opts.chrome,
      });

      if (opts.json) {
        console.log(JSON.stringify(report, null, 2));
      } else {
        console.log(formatBaselineUpdateForConsole(report));
      }
      process.exitCode = 0;
    } catch (err) {
      console.error(`uiproof baseline update failed: ${err instanceof Error ? err.message : String(err)}`);
      process.exitCode = 2;
    }
  });

baselineCmd
  .command("list")
  .description("List saved local Golden Baselines")
  .option("--dir <path>", "Custom baseline root directory (default: .uiproof/baselines)")
  .option("--json", "Output list as JSON", false)
  .action((opts) => {
    const items = listBaselines(opts.dir);
    if (opts.json) {
      console.log(JSON.stringify(items, null, 2));
      return;
    }
    if (items.length === 0) {
      console.log("No saved baselines found.");
      return;
    }
    for (const item of items) {
      console.log(`• ${item.name} (${item.entryCount} entries, updated ${item.updatedAt}) — ${item.target}`);
    }
  });

program
  .command("pr-markdown")
  .description("Generate Post-PixelLeak safe PR_PROOF.md summary tables (deltas, WCAG, focus, PII redactions)")
  .option("-i, --input <reportJson>", "Read an existing check/diff/suite/baseline JSON report")
  .option("--before <target>", "Live diff BEFORE URL/file")
  .option("--after <target>", "Live diff AFTER URL/file")
  .option("--target <target>", "Live single check URL/file")
  .option("-c, --config <path>", "Path to uiproof.config.json (or live suite)")
  .option("-v, --viewports <list>", "Viewports for live run")
  .option("-t, --themes <list>", "Themes for live run")
  .option("-s, --steps <steps...>", "Steps for live run")
  .option("--mask <selectors...>", "CSS selectors to mask")
  .option("--title <text>", "Custom PR Markdown heading")
  .option("--artifact-name <name>", "GitHub Actions artifact name prefix", "uiproof-proof-artifacts")
  .option("-o, --out <path>", "Write PR Markdown to file (e.g. PR_PROOF.md) instead of stdout")
  .option("--vitals", "Observe CLS sources, LCP and long tasks through each checkpoint")
  .option("--max-cls <score>", "Fail above this CLS score (default 0.1, enables --vitals)")
  .option("--chrome <path>", "Explicit Chrome/Chromium executable path")
  .action(async (opts) => {
    try {
      let report: AnyProofReport;
      if (opts.input) {
        const absIn = path.resolve(opts.input);
        report = JSON.parse(fs.readFileSync(absIn, "utf8")) as AnyProofReport;
      } else if (opts.before && opts.after) {
        const cfg = loadConfigFile(opts.config);
        report = await runDiff({
          before: opts.before,
          after: opts.after,
          viewports: opts.viewports ? parseViewportsOption(opts.viewports) : cfg?.viewports,
          themes: opts.themes ? parseThemesOption(opts.themes) : cfg?.themes,
          ...vitalsOptions(opts, cfg),
          steps: opts.steps ? parseStepsOption(opts.steps) : cfg?.steps,
          maskSelectors: parseMaskOption(opts.mask),
          privacy: true,
          executablePath: opts.chrome,
        });
      } else if (opts.target) {
        const cfg = loadConfigFile(opts.config);
        report = await runCheck({
          target: opts.target,
          viewports: opts.viewports ? parseViewportsOption(opts.viewports) : cfg?.viewports,
          themes: opts.themes ? parseThemesOption(opts.themes) : cfg?.themes,
          ...vitalsOptions(opts, cfg),
          steps: opts.steps ? parseStepsOption(opts.steps) : cfg?.steps,
          maskSelectors: parseMaskOption(opts.mask),
          privacy: true,
          saveScreenshots: false,
          executablePath: opts.chrome,
        });
      } else if (opts.config) {
        report = await runSuite({
          configPath: opts.config,
          themes: opts.themes ? parseThemesOption(opts.themes) : undefined,
          ...vitalsOptions(opts),
          maskSelectors: parseMaskOption(opts.mask),
          privacy: true,
          executablePath: opts.chrome,
        });
      } else {
        throw new Error(
          "Provide --input <report.json>, --before/--after, --target <url>, or --config <uiproof.config.json>."
        );
      }

      if (opts.out) {
        const written = writePrMarkdown(report, opts.out, {
          title: opts.title,
          artifactName: opts.artifactName,
        });
        console.log(`Wrote PR proof markdown to ${written}`);
      } else {
        console.log(
          generatePrMarkdown(report, {
            title: opts.title,
            artifactName: opts.artifactName,
          })
        );
      }
      process.exitCode = report.passed ? 0 : 1;
    } catch (err) {
      console.error(`uiproof pr-markdown failed: ${err instanceof Error ? err.message : String(err)}`);
      process.exitCode = 2;
    }
  });

program
  .command("pr-guide")
  .description("Print Post-PixelLeak safe PR screenshot & GitHub Actions artifact instructions")
  .action(() => {
    console.log(renderPrGuide());
  });

program
  .command("init")
  .description("Create a starter v0.4.1 uiproof.config.json in the current directory")
  .action(() => {
    const dest = path.resolve(process.cwd(), "uiproof.config.json");
    if (fs.existsSync(dest)) {
      console.error(`uiproof.config.json already exists at ${dest}`);
      process.exitCode = 1;
      return;
    }
    const starter = {
      baseUrl: "http://localhost:3000",
      viewports: [
        { name: "desktop", width: 1440, height: 900, isMobile: false },
        { name: "mobile", width: 390, height: 844, isMobile: true },
      ],
      themes: ["light"],
      privacy: true,
      maskCurrency: false,
      maskSelectors: [".live-clock", "[data-dynamic]"],
      probes: {
        wcagContrast: true,
        keyboardFocus: true,
        fontLoad: true,
      },
      clsThreshold: 0.1,
      centerTolerancePx: 16,
      routes: [
        {
          name: "home",
          path: "/",
          steps: [
            { type: "checkpoint", name: "initial" },
            { type: "click", selector: "#open-upgrade-modal", waitAfterMs: 250 },
            { type: "checkpoint", name: "modal-open" },
          ],
        },
      ],
    };
    fs.writeFileSync(dest, JSON.stringify(starter, null, 2) + "\n", "utf8");
    console.log(`Created ${dest}`);
  });

program
  .command("mcp")
  .description("Start the built-in 8-tool stdio MCP server for Claude Code, Codex, and Cursor")
  .action(async () => {
    await startMcpServer();
  });

program.parseAsync(process.argv);
