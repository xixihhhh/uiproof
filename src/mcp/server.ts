import path from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import {
  compareBaseline,
  saveBaseline,
  updateBaseline,
} from "../baseline/manager.js";
import {
  DEFAULT_TOUCH_TARGET_MIN_PX,
  UIPROOF_VERSION,
  parseMaskOption,
  parseStepsOption,
  parseThemesOption,
  parseViewportsOption,
  parseWidthsOption,
} from "../config.js";
import {
  formatBaselineCompareForAgent,
  formatCheckForAgent,
  formatDiffForAgent,
  formatMatrixForAgent,
  formatSuiteForAgent,
} from "../format/agent-formatter.js";
import { runCheck } from "../runner/check-runner.js";
import { runDiff } from "../runner/diff-runner.js";
import { runMatrix } from "../runner/matrix-runner.js";
import { runSuite } from "../runner/suite-runner.js";
import type { CheckIssue, UiproofConfigFile } from "../types.js";

function stripHeavyBase64<T>(obj: T): T {
  return JSON.parse(
    JSON.stringify(obj, (key, value) => {
      if (key === "screenshotBase64" || key === "diffImageBase64") return undefined;
      return value;
    })
  ) as T;
}

export function createUiproofMcpServer(): McpServer {
  const server = new McpServer({
    name: "uiproof",
    version: UIPROOF_VERSION,
  });

  const vitalsInputs = {
    vitals: z.boolean().optional().describe("Collect layout shifts, LCP and long tasks at each checkpoint"),
    maxCls: z.number().nonnegative().optional().describe("Fail above this CLS score (default 0.1)"),
  };

  // Tool 1: uiproof_check
  server.tool(
    "uiproof_check",
    "Run deterministic geometric, dual-theme light/dark CDP (prefers-color-scheme), WCAG 2.1 AA contrast, real keyboard Tab focus & sticky-header occlusion, font-load, and runtime UI checks across viewports with Post-PixelLeak Privacy Shield ON by default. Returns <400-token repair payload + per-theme results + local screenshot/proof sheet paths.",
    {
      ...vitalsInputs,
      target: z.string().describe("URL (http://localhost:3000) or local HTML file path"),
      viewports: z
        .string()
        .optional()
        .describe("Comma-separated presets or WxH (default: 'desktop,mobile')"),
      themes: z
        .string()
        .optional()
        .describe("Comma-separated CDP emulated themes: 'light', 'dark', or 'light,dark'"),
      steps: z
        .string()
        .optional()
        .describe("Interactive DSL steps separated by ';;' (click, dblclick, fill, select, hover, press, scroll, waitForSelector, waitForTimeout, checkpoint)"),
      maskSelectors: z
        .array(z.string())
        .optional()
        .describe("Optional CSS selectors for dynamic regions (clocks, avatars, counters)"),
      privacy: z.boolean().optional().describe("Enable Post-PixelLeak Privacy Shield (default: true)"),
      maskCurrency: z.boolean().optional().describe("Also mask currency figures ($1,234.56)"),
      outDir: z.string().optional().describe("Local directory for redacted screenshots & dual-theme proof sheet (default: .uiproof)"),
    },
    {
      title: "Check UI Layout & Contrast",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    async (args) => {
      const report = await runCheck({
        vitals: args.vitals,
        maxCls: args.maxCls,
        target: args.target,
        viewports: parseViewportsOption(args.viewports),
        themes: parseThemesOption(args.themes),
        steps: parseStepsOption(args.steps),
        maskSelectors: args.maskSelectors,
        privacy: args.privacy ?? true,
        maskCurrency: args.maskCurrency ?? false,
        outDir: args.outDir ? path.resolve(args.outDir) : path.resolve(".uiproof"),
        saveScreenshots: true,
      });

      const agentSummary = formatCheckForAgent(report);
      const compactJson = stripHeavyBase64(report);

      return {
        content: [
          {
            type: "text",
            text: `${agentSummary}\n\nJSON_META=${JSON.stringify({
              passed: compactJson.passed,
              htmlReportPath: report.htmlReportPath,
              themes: compactJson.themes,
              errorCount: compactJson.errorCount,
              warningCount: compactJson.warningCount,
              darkModeContrastFailureCount: compactJson.darkModeContrastFailureCount ?? 0,
              themeResults: (compactJson.themeResults ?? []).map((t) => ({
                theme: t.theme,
                passed: t.passed,
                errorCount: t.errorCount,
                warningCount: t.warningCount,
                wcagContrastErrors: t.wcagContrastErrors,
                darkModeContrastFailures: t.darkModeContrastFailures,
              })),
              privacy: compactJson.privacySummary.summary,
              proofSheetPath: compactJson.proofSheetPath,
              screenshots: compactJson.captures.map((c) => c.screenshotPath).filter(Boolean),
            })}`,
          },
        ],
      };
    }
  );

  // Tool 2: uiproof_diff
  server.tool(
    "uiproof_diff",
    "Compare BEFORE vs AFTER UI targets across viewports & interactive steps with optional dynamic --mask exclusion. Generates a local Retina Before/After/Diff Contact-Sheet Strip PNG (proof-strip.png) and 3-mode offline Interactive Proof Studio HTML (report.html), with Post-PixelLeak Privacy Shield active.",
    {
      before: z.string().describe("Before URL or local HTML file path"),
      after: z.string().describe("After URL or local HTML file path"),
      viewports: z.string().optional().describe("Comma-separated viewports (default: 'desktop,mobile')"),
      themes: z.string().optional().describe("Comma-separated themes (default: 'light')"),
      steps: z.string().optional().describe("Interactive steps separated by ';;'"),
      maskSelectors: z
        .array(z.string())
        .optional()
        .describe("CSS selectors to mask during pixel diff (e.g. ['.live-clock', '.avatar'])"),
      privacy: z.boolean().optional().describe("Enable Post-PixelLeak Privacy Shield (default: true)"),
      outDir: z.string().optional().describe("Output directory (default: .uiproof)"),
      title: z.string().optional().describe("Optional title for the proof strip & HTML report"),
    },
    {
      title: "Diff Before & After UI",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    async (args) => {
      const report = await runDiff({
        before: args.before,
        after: args.after,
        viewports: parseViewportsOption(args.viewports),
        themes: parseThemesOption(args.themes),
        steps: parseStepsOption(args.steps),
        maskSelectors: args.maskSelectors,
        privacy: args.privacy ?? true,
        outDir: args.outDir ? path.resolve(args.outDir) : path.resolve(".uiproof"),
        title: args.title,
      });

      return {
        content: [
          {
            type: "text",
            text: formatDiffForAgent(report),
          },
        ],
      };
    }
  );

  // Tool 3: uiproof_probe_interaction
  server.tool(
    "uiproof_probe_interaction",
    "Run interaction DSL steps (click, dblclick, fill, select, hover, press, scroll, waitForSelector, waitForTimeout) and verify exact post-interaction geometry (dx/dy centering offset, Tailwind/Framer transform conflicts, viewport clipping, z-index occlusion).",
    {
      target: z.string().describe("URL or local HTML file path"),
      steps: z
        .string()
        .describe("Required interaction steps separated by ';;' (e.g. 'click:#open-upgrade-modal')"),
      centerSelectors: z
        .array(z.string())
        .optional()
        .describe("Additional CSS selectors that must be centered in viewport after interaction"),
      viewports: z.string().optional().describe("Comma-separated viewports (default: 'desktop,mobile')"),
      themes: z.string().optional().describe("Comma-separated themes: 'light', 'dark', or 'light,dark'"),
      outDir: z.string().optional().describe("Optional local output directory for screenshots"),
    },
    {
      title: "Probe UI Interaction",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    async (args) => {
      const report = await runCheck({
        target: args.target,
        viewports: parseViewportsOption(args.viewports),
        themes: parseThemesOption(args.themes),
        steps: parseStepsOption(args.steps),
        centerSelectors: args.centerSelectors,
        privacy: true,
        outDir: args.outDir ? path.resolve(args.outDir) : path.resolve(".uiproof"),
        saveScreenshots: Boolean(args.outDir),
      });

      return {
        content: [
          {
            type: "text",
            text: formatCheckForAgent(report),
          },
        ],
      };
    }
  );

  // Tool 4: uiproof_stress_test
  server.tool(
    "uiproof_stress_test",
    "Non-destructively inject worst-case data (super-long CJK/Latin names, unbreakable emails, $9,999,999,999.99, long badges) into the UI to detect layout overflow and clipping regressions before users hit them.",
    {
      target: z.string().describe("URL or local HTML file path"),
      viewports: z.string().optional().describe("Comma-separated viewports (default: 'desktop,mobile')"),
      themes: z.string().optional().describe("Comma-separated themes: 'light', 'dark', or 'light,dark'"),
      stressSelectors: z
        .array(z.string())
        .optional()
        .describe("Optional CSS selectors to inject worst-case strings into"),
      steps: z.string().optional().describe("Optional steps to run before stress probing"),
    },
    {
      title: "Stress-Test UI Layout",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    async (args) => {
      const report = await runCheck({
        target: args.target,
        viewports: parseViewportsOption(args.viewports),
        themes: parseThemesOption(args.themes),
        steps: parseStepsOption(args.steps),
        stress: true,
        stressSelectors: args.stressSelectors,
        privacy: true,
        saveScreenshots: false,
      });

      return {
        content: [
          {
            type: "text",
            text: formatCheckForAgent(report),
          },
        ],
      };
    }
  );

  // Tool 5: uiproof_audit_a11y
  server.tool(
    "uiproof_audit_a11y",
    "Run deep deterministic Accessibility & Typography probes in real Chromium: WCAG 2.1 AA color contrast with alpha-composited DOM background chain (<4.5:1 body / <3.0:1 large), real keyboard Tab focus & sticky-header occlusion, and document.fonts load/fallback integrity.",
    {
      target: z.string().describe("URL or local HTML file path"),
      viewports: z.string().optional().describe("Comma-separated viewports (default: 'desktop,mobile')"),
      themes: z.string().optional().describe("Comma-separated themes (default: 'light')"),
      steps: z.string().optional().describe("Optional interaction steps separated by ';;'"),
      wcagContrast: z.boolean().optional().describe("Run WCAG 2.1 AA contrast probe (default: true)"),
      keyboardFocus: z.boolean().optional().describe("Run real Tab focus & sticky-header occlusion probe (default: true)"),
      fontLoad: z.boolean().optional().describe("Run document.fonts load & fallback probe (default: true)"),
    },
    {
      title: "Audit UI Accessibility",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    async (args) => {
      const report = await runCheck({
        target: args.target,
        viewports: parseViewportsOption(args.viewports),
        themes: parseThemesOption(args.themes),
        steps: parseStepsOption(args.steps),
        probes: {
          wcagContrast: args.wcagContrast ?? true,
          keyboardFocus: args.keyboardFocus ?? true,
          fontLoad: args.fontLoad ?? true,
        },
        privacy: true,
        saveScreenshots: false,
      });

      const a11yKinds = new Set<CheckIssue["kind"]>([
        "wcag-contrast",
        "keyboard-focus",
        "font-load",
      ]);
      const filteredCaptures = report.captures.map((cap) => ({
        ...cap,
        issues: cap.issues.filter((i) => a11yKinds.has(i.kind)),
      }));
      const a11yErrors = filteredCaptures.reduce(
        (sum, c) => sum + c.issues.filter((i) => i.severity === "error").length,
        0
      );
      const a11yWarnings = filteredCaptures.reduce(
        (sum, c) => sum + c.issues.filter((i) => i.severity === "warning").length,
        0
      );
      const a11yReport = {
        ...report,
        passed: a11yErrors === 0,
        errorCount: a11yErrors,
        warningCount: a11yWarnings,
        captures: filteredCaptures,
      };

      const allIssues = filteredCaptures.flatMap((c) => c.issues);
      const darkModeContrastFailures = filteredCaptures
        .filter((c) => c.theme === "dark")
        .flatMap((c) => c.issues)
        .filter((i) => i.kind === "wcag-contrast" && i.severity === "error").length;

      return {
        content: [
          {
            type: "text",
            text: `${formatCheckForAgent(a11yReport)}\n\nA11Y_META=${JSON.stringify({
              passed: a11yReport.passed,
              themes: a11yReport.themes,
              wcagContrastErrors: allIssues.filter((i) => i.kind === "wcag-contrast").length,
              darkModeContrastFailures,
              keyboardFocusErrors: allIssues.filter((i) => i.kind === "keyboard-focus").length,
              fontLoadErrors: allIssues.filter((i) => i.kind === "font-load").length,
            })}`,
          },
        ],
      };
    }
  );

  // Tool 6: uiproof_baseline_compare
  server.tool(
    "uiproof_baseline_compare",
    "Local zero-SaaS Golden Baseline snapshot gate (.uiproof/baselines/<name>/ with SHA-256 manifest, --threshold, and --mask dynamic exclusion). Supports comparing against a saved baseline (default) or saving/updating it.",
    {
      name: z.string().describe("Baseline snapshot name (e.g. 'main', 'billing-modal')"),
      target: z.string().optional().describe("URL or local HTML file path"),
      configPath: z.string().optional().describe("Optional path to uiproof.config.json suite"),
      action: z
        .enum(["compare", "save", "update"])
        .optional()
        .describe("Baseline operation: compare (default), save, or update"),
      baselineRootDir: z
        .string()
        .optional()
        .describe("Optional root directory for baselines (default: .uiproof/baselines)"),
      viewports: z.string().optional().describe("Comma-separated viewports"),
      themes: z.string().optional().describe("Comma-separated themes"),
      steps: z.string().optional().describe("Optional interaction steps separated by ';;'"),
      maskSelectors: z
        .array(z.string())
        .optional()
        .describe("CSS selectors to mask during pixel diff"),
      threshold: z
        .number()
        .optional()
        .describe("Max allowed diff percentage before failing (default: 0.5)"),
      outDir: z.string().optional().describe("Optional output dir for diff PNGs & HTML studio"),
    },
    {
      title: "Compare or Update Golden Baseline",
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
      openWorldHint: true,
    },
    async (args) => {
      const action = args.action ?? "compare";
      const common = {
        name: args.name,
        target: args.target,
        configPath: args.configPath,
        baselineRootDir: args.baselineRootDir,
        viewports: args.viewports ? parseViewportsOption(args.viewports) : undefined,
        themes: args.themes ? parseThemesOption(args.themes) : undefined,
        steps: args.steps ? parseStepsOption(args.steps) : undefined,
        maskSelectors: args.maskSelectors,
        threshold: args.threshold,
        outDir: args.outDir ? path.resolve(args.outDir) : undefined,
        privacy: true,
      };

      if (action === "save") {
        const manifest = await saveBaseline(common);
        return {
          content: [
            {
              type: "text",
              text: `UIPROOF BASELINE SAVED | name=${manifest.name} entries=${manifest.entries.length} | target=${manifest.target}\nJSON_META=${JSON.stringify({
                name: manifest.name,
                entries: manifest.entries.map((e) => ({ key: e.key, sha256: e.sha256 })),
              })}`,
            },
          ],
        };
      }

      if (action === "update") {
        const updated = await updateBaseline(common);
        return {
          content: [
            {
              type: "text",
              text: `UIPROOF BASELINE UPDATED | name=${updated.name} changed=${updated.updatedKeys.length} unchanged=${updated.unchangedKeys.length} added=${updated.addedKeys.length}\nJSON_META=${JSON.stringify({
                name: updated.name,
                updatedKeys: updated.updatedKeys,
                unchangedKeys: updated.unchangedKeys,
                addedKeys: updated.addedKeys,
              })}`,
            },
          ],
        };
      }

      const report = await compareBaseline(common);
      return {
        content: [
          {
            type: "text",
            text: `${formatBaselineCompareForAgent(report)}\n\nJSON_META=${JSON.stringify({
              passed: report.passed,
              visualPassed: report.visualPassed,
              integrityPassed: report.integrityPassed,
              overallDiffPercent: report.overallDiffPercent,
              threshold: report.threshold,
              failedVisualCount: report.failedVisualCount,
              errorCount: report.errorCount,
            })}`,
          },
        ],
      };
    }
  );

  // Tool 7: uiproof_run_suite
  server.tool(
    "uiproof_run_suite",
    "Run a multi-route, multi-checkpoint declarative verification suite from uiproof.config.json (or inline JSON config) with auth injection (cookies, headers, localStorage, storageState) and full interaction DSL.",
    {
      ...vitalsInputs,
      themes: z.string().optional().describe("Override all route color schemes, e.g. light,dark"),
      configPath: z
        .string()
        .optional()
        .describe("Path to uiproof.config.json (defaults to ./uiproof.config.json)"),
      configJson: z
        .string()
        .optional()
        .describe("Optional inline JSON string matching uiproof.config.json schema"),
      baseUrl: z.string().optional().describe("Optional baseUrl override"),
      routes: z
        .array(z.string())
        .optional()
        .describe("Optional subset of route names to run"),
      mask: z
        .string()
        .optional()
        .describe("Optional comma-separated CSS selectors to mask"),
      outDir: z.string().optional().describe("Optional output directory for screenshots & suite-report.json"),
      privacy: z.boolean().optional().describe("Enable Post-PixelLeak Privacy Shield (default: true)"),
    },
    {
      title: "Run UI Verification Suite",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    async (args) => {
      const parsedConfig = args.configJson
        ? (JSON.parse(args.configJson) as UiproofConfigFile)
        : undefined;

      const report = await runSuite({
        vitals: args.vitals,
        maxCls: args.maxCls,
        themes: args.themes ? parseThemesOption(args.themes) : undefined,
        configPath: args.configPath,
        config: parsedConfig,
        baseUrl: args.baseUrl,
        routeFilter: args.routes,
        maskSelectors: args.mask ? parseMaskOption(args.mask) : undefined,
        outDir: args.outDir ? path.resolve(args.outDir) : undefined,
        saveScreenshots: Boolean(args.outDir),
        privacy: args.privacy ?? true,
      });

      return {
        content: [
          {
            type: "text",
            text: `${formatSuiteForAgent(report)}\n\nJSON_META=${JSON.stringify({
              passed: report.passed,
              htmlReportPath: report.htmlReportPath,
              routeCount: report.routeCount,
              captureCount: report.captureCount,
              errorCount: report.errorCount,
              warningCount: report.warningCount,
              privacy: report.privacySummary.summary,
            })}`,
          },
        ],
      };
    }
  );

  // Tool 8: uiproof_matrix
  server.tool(
    "uiproof_matrix",
    "Run a Responsive Breakpoint Matrix Proof across multiple widths (default: 375,768,1280,1440) and optional dual-theme (light,dark) in ONE headless Chromium session. Checks horizontal overflow (scrollWidth > innerWidth), touch targets (<44x44px on mobile/tablet), WCAG 2.1 AA contrast & layout probes, and composites a labeled 4-Viewport Responsive Proof Sheet PNG.",
    {
      target: z.string().describe("URL (http://localhost:3000) or local HTML file path"),
      widths: z
        .string()
        .optional()
        .describe("Comma-separated widths in px (default: '375,768,1280,1440')"),
      themes: z
        .string()
        .optional()
        .describe("Comma-separated CDP emulated themes: 'light', 'dark', or 'light,dark' (default: 'light')"),
      steps: z.string().optional().describe("Optional interaction steps separated by ';;'"),
      touchTargetMinPx: z
        .number()
        .optional()
        .describe(`Minimum touch target size in px on mobile/tablet widths (default: ${DEFAULT_TOUCH_TARGET_MIN_PX})`),
      strictTouchTargets: z
        .boolean()
        .optional()
        .describe("Treat undersized touch targets as failing errors (default: false)"),
      maskSelectors: z
        .array(z.string())
        .optional()
        .describe("Optional CSS selectors for dynamic regions"),
      privacy: z.boolean().optional().describe("Enable Post-PixelLeak Privacy Shield (default: true)"),
      outDir: z
        .string()
        .optional()
        .describe("Output directory for matrix-proof-sheet.png & matrix-report.json (default: .uiproof)"),
      title: z.string().optional().describe("Optional title for the Responsive Proof Sheet PNG"),
    },
    {
      title: "Run Responsive Matrix Proof",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    async (args) => {
      const report = await runMatrix({
        target: args.target,
        widths: parseWidthsOption(args.widths),
        themes: parseThemesOption(args.themes),
        steps: parseStepsOption(args.steps),
        touchTargetMinPx: args.touchTargetMinPx ?? DEFAULT_TOUCH_TARGET_MIN_PX,
        strictTouchTargets: args.strictTouchTargets ?? false,
        maskSelectors: args.maskSelectors,
        privacy: args.privacy ?? true,
        outDir: args.outDir ? path.resolve(args.outDir) : path.resolve(".uiproof"),
        saveScreenshots: true,
        title: args.title,
      });

      return {
        content: [
          {
            type: "text",
            text: `${formatMatrixForAgent(report)}\n\nJSON_META=${JSON.stringify({
              passed: report.passed,
              widths: report.widths,
              themes: report.themes,
              errorCount: report.errorCount,
              warningCount: report.warningCount,
              overflowBreakpointCount: report.overflowBreakpointCount,
              smallTouchTargetCount: report.smallTouchTargetCount,
              wcagContrastErrorCount: report.wcagContrastErrorCount,
              darkModeContrastFailureCount: report.darkModeContrastFailureCount,
              proofSheetPath: report.proofSheetPath,
              breakpoints: report.breakpoints.map((b) => ({
                label: b.label,
                category: b.category,
                width: b.viewport.width,
                height: b.viewport.height,
                theme: b.theme,
                passed: b.passed,
                horizontalOverflowPx: b.horizontalOverflowPx,
                smallTouchTargetCount: b.smallTouchTargetCount,
                wcagContrastErrors: b.wcagContrastErrors,
                darkModeContrastFailures: b.darkModeContrastFailures,
              })),
            })}`,
          },
        ],
      };
    }
  );

  return server;
}

export async function startMcpServer(): Promise<void> {
  const server = createUiproofMcpServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}
