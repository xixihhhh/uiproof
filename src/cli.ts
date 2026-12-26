import fs from "node:fs";
import path from "node:path";
import { Command } from "commander";
import {
  UIPROOF_VERSION,
  loadConfigFile,
  parseStepsOption,
  parseThemesOption,
  parseViewportsOption,
} from "./config.js";
import { formatCheckForAgent, formatDiffForAgent } from "./format/agent-formatter.js";
import { formatCheckForConsole, formatDiffForConsole } from "./format/console-formatter.js";
import { renderPrGuide } from "./format/pr-guide.js";
import { startMcpServer } from "./mcp/server.js";
import { runCheck } from "./runner/check-runner.js";
import { runDiff } from "./runner/diff-runner.js";

function stripBase64<T>(data: T): T {
  return JSON.parse(
    JSON.stringify(data, (k, v) =>
      k === "screenshotBase64" || k === "diffImageBase64" ? undefined : v
    )
  ) as T;
}

const program = new Command();

program
  .name("uiproof")
  .description(
    "Local-first interactive visual verification & Post-PixelLeak PR proof gate for Coding Agents"
  )
  .version(UIPROOF_VERSION);

program
  .command("check")
  .description("Run deterministic geometric, interaction & runtime checks on a URL or local HTML file")
  .argument("<target>", "URL (e.g. http://localhost:3000) or local HTML file")
  .option("-v, --viewports <list>", "Viewports (e.g. desktop,mobile or 1440x900,390x844)")
  .option("-t, --themes <list>", "Color schemes (light, dark, or light,dark)", "light")
  .option(
    "-s, --steps <steps...>",
    "Interactive steps (e.g. 'click:#open-modal' 'wait:200', or ';;'-separated)"
  )
  .option("-c, --config <path>", "Path to uiproof.config.json")
  .option("--center <selectors...>", "Extra selectors that must be centered in viewport")
  .option("--stress", "Run non-destructive worst-case data stress probe", false)
  .option("--mask-currency", "Mask currency amounts in Privacy Shield", false)
  .option("--redact <selectors...>", "Additional CSS selectors to redact before screenshot")
  .option("--no-privacy", "Disable Post-PixelLeak Privacy Shield (not recommended)")
  .option("-o, --out <dir>", "Directory to save redacted screenshots")
  .option("-f, --format <mode>", "Output format: console | agent | json", "console")
  .option("--json", "Shorthand for --format json", false)
  .option("--chrome <path>", "Explicit Chrome/Chromium executable path")
  .action(async (target: string, opts) => {
    try {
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

      const report = await runCheck({
        target,
        viewports,
        themes,
        steps,
        privacy: opts.privacy !== false && (cfg?.privacy ?? true),
        maskCurrency: Boolean(opts.maskCurrency || cfg?.maskCurrency),
        redactSelectors: opts.redact ?? cfg?.redactSelectors,
        centerSelectors: opts.center ?? cfg?.centerSelectors,
        stress: Boolean(opts.stress || cfg?.stress),
        stressSelectors: cfg?.stressSelectors,
        outDir: opts.out,
        saveScreenshots: Boolean(opts.out),
        executablePath: opts.chrome,
        clsThreshold: cfg?.clsThreshold,
        centerTolerancePx: cfg?.centerTolerancePx,
      });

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
  .command("diff")
  .description(
    "Compare BEFORE vs AFTER URLs/files and generate annotated proof-strip.png + offline report.html"
  )
  .argument("<before>", "Before URL or HTML file")
  .argument("<after>", "After URL or HTML file")
  .option("-v, --viewports <list>", "Viewports (default: desktop,mobile)")
  .option("-t, --themes <list>", "Color schemes (light, dark, or light,dark)", "light")
  .option("-s, --steps <steps...>", "Interactive steps (e.g. 'click:#open-modal')")
  .option("-c, --config <path>", "Path to uiproof.config.json")
  .option("--center <selectors...>", "Extra selectors that must be centered")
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
  .option("--chrome <path>", "Explicit Chrome/Chromium executable path")
  .action(async (before: string, after: string, opts) => {
    try {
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

      const report = await runDiff({
        before,
        after,
        viewports,
        themes,
        steps,
        privacy: opts.privacy !== false && (cfg?.privacy ?? true),
        maskCurrency: Boolean(opts.maskCurrency || cfg?.maskCurrency),
        redactSelectors: opts.redact ?? cfg?.redactSelectors,
        centerSelectors: opts.center ?? cfg?.centerSelectors,
        stress: Boolean(opts.stress || cfg?.stress),
        stressSelectors: cfg?.stressSelectors,
        outDir: opts.out,
        proofStripPath: opts.strip,
        htmlReportPath: opts.html,
        title: opts.title,
        executablePath: opts.chrome,
        clsThreshold: cfg?.clsThreshold,
        centerTolerancePx: cfg?.centerTolerancePx,
      });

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
  .command("pr-guide")
  .description("Print Post-PixelLeak safe PR screenshot & GitHub Actions artifact instructions")
  .action(() => {
    console.log(renderPrGuide());
  });

program
  .command("init")
  .description("Create a starter uiproof.config.json in the current directory")
  .action(() => {
    const dest = path.resolve(process.cwd(), "uiproof.config.json");
    if (fs.existsSync(dest)) {
      console.error(`uiproof.config.json already exists at ${dest}`);
      process.exitCode = 1;
      return;
    }
    const starter = {
      viewports: [
        { name: "desktop", width: 1440, height: 900, isMobile: false },
        { name: "mobile", width: 390, height: 844, isMobile: true },
      ],
      themes: ["light"],
      steps: [{ type: "click", selector: "#open-upgrade-modal", waitAfterMs: 250 }],
      privacy: true,
      maskCurrency: false,
      clsThreshold: 0.1,
      centerTolerancePx: 16,
    };
    fs.writeFileSync(dest, JSON.stringify(starter, null, 2) + "\n", "utf8");
    console.log(`Created ${dest}`);
  });

program
  .command("mcp")
  .description("Start the built-in stdio MCP server for Claude Code, Codex, and Cursor")
  .action(async () => {
    await startMcpServer();
  });

program.parseAsync(process.argv);
