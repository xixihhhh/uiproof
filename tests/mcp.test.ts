import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "..");
const DEMO_DIR = path.join(ROOT, "examples", "demo-app");
const BEFORE_HTML = path.join(DEMO_DIR, "before-broken.html");
const AFTER_HTML = path.join(DEMO_DIR, "after-fixed.html");
const DEMO_CFG = path.join(DEMO_DIR, "uiproof.config.json");

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "uiproof-mcp-"));
let client: Client;

function extractText(result: Awaited<ReturnType<Client["callTool"]>>): string {
  const blocks = (result.content ?? []) as Array<{ type: string; text?: string }>;
  return blocks
    .filter((b) => b.type === "text" && typeof b.text === "string")
    .map((b) => b.text)
    .join("\n");
}

beforeAll(async () => {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [path.join(ROOT, "dist", "cli.js"), "mcp"],
    cwd: ROOT,
  });
  client = new Client({ name: "uiproof-test-client", version: "0.3.0" });
  await client.connect(transport);
});

afterAll(async () => {
  await client.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("built-in 8-tool stdio MCP server", () => {
  it("lists all 8 uiproof tools over real stdio JSON-RPC", async () => {
    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name).sort();
    expect(names).toEqual([
      "uiproof_audit_a11y",
      "uiproof_baseline_compare",
      "uiproof_check",
      "uiproof_diff",
      "uiproof_matrix",
      "uiproof_probe_interaction",
      "uiproof_run_suite",
      "uiproof_stress_test",
    ]);
    for (const tool of tools) {
      expect(typeof tool.annotations?.title).toBe("string");
      expect((tool.annotations?.title ?? "").length).toBeGreaterThan(0);
      expect(typeof tool.annotations?.readOnlyHint).toBe("boolean");
      expect(typeof tool.annotations?.destructiveHint).toBe("boolean");
      expect(typeof tool.annotations?.idempotentHint).toBe("boolean");
      expect(typeof tool.annotations?.openWorldHint).toBe("boolean");
    }
  });

  it("executes uiproof_audit_a11y over real stdio JSON-RPC and catches WCAG + focus bugs", async () => {
    const failRes = await client.callTool({
      name: "uiproof_audit_a11y",
      arguments: {
        target: BEFORE_HTML,
        viewports: "desktop",
      },
    });
    const failText = extractText(failRes);
    expect(failText).toContain("UIPROOF FAIL");
    expect(failText).toContain("[wcag-contrast]");
    expect(failText).toContain("[keyboard-focus]");
    expect(failText).toContain('"wcagContrastErrors":1');

    const passRes = await client.callTool({
      name: "uiproof_audit_a11y",
      arguments: {
        target: AFTER_HTML,
        viewports: "desktop",
      },
    });
    const passText = extractText(passRes);
    expect(passText).toContain("UIPROOF PASS");
    expect(passText).toContain('"passed":true');
  });

  it("executes uiproof_baseline_compare (save + compare) over real stdio JSON-RPC", async () => {
    const blRoot = path.join(tmpDir, "mcp-baselines");

    const saveRes = await client.callTool({
      name: "uiproof_baseline_compare",
      arguments: {
        name: "mcp-demo",
        action: "save",
        target: AFTER_HTML,
        viewports: "desktop",
        baselineRootDir: blRoot,
      },
    });
    expect(extractText(saveRes)).toContain("UIPROOF BASELINE SAVED");

    const cmpRes = await client.callTool({
      name: "uiproof_baseline_compare",
      arguments: {
        name: "mcp-demo",
        action: "compare",
        target: AFTER_HTML,
        viewports: "desktop",
        threshold: 0.5,
        baselineRootDir: blRoot,
      },
    });
    const cmpText = extractText(cmpRes);
    expect(cmpText).toContain("UIPROOF BASELINE PASS");
    expect(cmpText).toContain('"integrityPassed":true');
  });

  it("executes uiproof_run_suite over real stdio JSON-RPC against multi-checkpoint demo config", async () => {
    const res = await client.callTool({
      name: "uiproof_run_suite",
      arguments: {
        configPath: DEMO_CFG,
      },
    });
    const text = extractText(res);
    expect(text).toContain("UIPROOF SUITE PASS");
    expect(text).toContain('"routeCount":1');
    expect(text).toContain('"captureCount":4');
  });

  it("executes uiproof_check over real stdio JSON-RPC with <400-token repair payload", async () => {
    const res = await client.callTool({
      name: "uiproof_check",
      arguments: {
        target: AFTER_HTML,
        viewports: "desktop",
        steps: "click:#open-upgrade-modal",
        outDir: path.join(tmpDir, "mcp-check"),
      },
    });
    const text = extractText(res);
    expect(text).toContain("UIPROOF PASS");
    expect(text).toContain('"passed":true');
  });

  it("executes dual-theme uiproof_check (--themes light,dark) over stdio MCP and catches dark contrast failure", async () => {
    const darkHtml = path.join(tmpDir, "mcp-dark.html");
    fs.writeFileSync(
      darkHtml,
      `<!doctype html><html lang="en"><head><meta charset="utf-8" /><style>
        body { background: #FFFFFF; color: #0F172A; padding: 24px; font-family: sans-serif; }
        @media (prefers-color-scheme: dark) { body { background: #09090B; color: #FAFAFA; } }
        #bad-dark { color: #1F2937; font-size: 14px; }
      </style></head><body><h1>MCP Theme Check</h1><p id="bad-dark">Invisible in dark mode</p></body></html>`,
      "utf8"
    );

    const outDir = path.join(tmpDir, "mcp-dual");
    const res = await client.callTool({
      name: "uiproof_check",
      arguments: {
        target: darkHtml,
        viewports: "desktop",
        themes: "light,dark",
        outDir,
      },
    });
    const text = extractText(res);
    expect(text).toContain("UIPROOF FAIL");
    expect(text).toContain("THEMES: light=PASS(0err) dark=FAIL");
    expect(text).toContain('"darkModeContrastFailureCount":1');
    expect(fs.existsSync(path.join(outDir, "theme-proof-sheet.png"))).toBe(true);
  });

  it("executes uiproof_matrix over real stdio JSON-RPC and composites 4-Viewport Responsive Proof Sheet PNG", async () => {
    const matrixOut = path.join(tmpDir, "mcp-matrix");
    const res = await client.callTool({
      name: "uiproof_matrix",
      arguments: {
        target: AFTER_HTML,
        widths: "375,768,1280,1440",
        themes: "light",
        outDir: matrixOut,
      },
    });
    const text = extractText(res);
    expect(text).toContain("UIPROOF MATRIX PASS");
    expect(text).toContain("widths=375,768,1280,1440");
    expect(text).toContain('"overflowBreakpointCount":0');
    const sheetPath = path.join(matrixOut, "matrix-proof-sheet.png");
    expect(fs.existsSync(sheetPath)).toBe(true);
    expect(fs.statSync(sheetPath).size).toBeGreaterThan(20_000);
  });
});
