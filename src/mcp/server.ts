import path from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import {
  UIPROOF_VERSION,
  parseStepsOption,
  parseThemesOption,
  parseViewportsOption,
} from "../config.js";
import { formatCheckForAgent, formatDiffForAgent } from "../format/agent-formatter.js";
import { runCheck } from "../runner/check-runner.js";
import { runDiff } from "../runner/diff-runner.js";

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

  // Tool 1: uiproof_check
  server.tool(
    "uiproof_check",
    "Run deterministic geometric & runtime UI checks (horizontal overflow, modal centering & transform conflicts, overflow clipping, pointer occlusion, CLS, broken media, mobile touch targets) across viewports with Post-PixelLeak Privacy Shield ON by default. Returns <400-token repair payload + local screenshot paths.",
    {
      target: z.string().describe("URL (http://localhost:3000) or local HTML file path"),
      viewports: z
        .string()
        .optional()
        .describe("Comma-separated presets or WxH (default: 'desktop,mobile')"),
      themes: z.string().optional().describe("Comma-separated themes: 'light', 'dark', or 'light,dark'"),
      steps: z
        .string()
        .optional()
        .describe("Interactive steps separated by ';;' (e.g. 'click:#open-modal;;wait:200')"),
      privacy: z.boolean().optional().describe("Enable Post-PixelLeak Privacy Shield (default: true)"),
      maskCurrency: z.boolean().optional().describe("Also mask currency figures ($1,234.56)"),
      outDir: z.string().optional().describe("Local directory for redacted screenshots (default: .uiproof)"),
    },
    async (args) => {
      const report = await runCheck({
        target: args.target,
        viewports: parseViewportsOption(args.viewports),
        themes: parseThemesOption(args.themes),
        steps: parseStepsOption(args.steps),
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
              errorCount: compactJson.errorCount,
              warningCount: compactJson.warningCount,
              privacy: compactJson.privacySummary.summary,
              screenshots: compactJson.captures
                .map((c) => c.screenshotPath)
                .filter(Boolean),
            })}`,
          },
        ],
      };
    }
  );

  // Tool 2: uiproof_diff
  server.tool(
    "uiproof_diff",
    "Compare BEFORE vs AFTER UI targets across viewports & interactive steps. Generates a local Retina Before/After/Diff Contact-Sheet Strip PNG (proof-strip.png) and self-contained offline interactive HTML report (report.html), with Post-PixelLeak Privacy Shield active.",
    {
      before: z.string().describe("Before URL or local HTML file path"),
      after: z.string().describe("After URL or local HTML file path"),
      viewports: z.string().optional().describe("Comma-separated viewports (default: 'desktop,mobile')"),
      themes: z.string().optional().describe("Comma-separated themes (default: 'light')"),
      steps: z.string().optional().describe("Interactive steps separated by ';;'"),
      privacy: z.boolean().optional().describe("Enable Post-PixelLeak Privacy Shield (default: true)"),
      outDir: z.string().optional().describe("Output directory (default: .uiproof)"),
      title: z.string().optional().describe("Optional title for the proof strip & HTML report"),
    },
    async (args) => {
      const report = await runDiff({
        before: args.before,
        after: args.after,
        viewports: parseViewportsOption(args.viewports),
        themes: parseThemesOption(args.themes),
        steps: parseStepsOption(args.steps),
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
    "Click/fill/hover an interactive trigger (modal, drawer, popover, dropdown, tab) and verify its exact post-interaction geometry (dx/dy centering offset, Tailwind/Framer transform conflicts, viewport clipping, z-index occlusion).",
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
      outDir: z.string().optional().describe("Optional local output directory for screenshots"),
    },
    async (args) => {
      const report = await runCheck({
        target: args.target,
        viewports: parseViewportsOption(args.viewports),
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
      stressSelectors: z
        .array(z.string())
        .optional()
        .describe("Optional CSS selectors to inject worst-case strings into"),
      steps: z.string().optional().describe("Optional steps to run before stress probing"),
    },
    async (args) => {
      const report = await runCheck({
        target: args.target,
        viewports: parseViewportsOption(args.viewports),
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

  return server;
}

export async function startMcpServer(): Promise<void> {
  const server = createUiproofMcpServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}
