import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "..");

describe("built-in stdio MCP server", () => {
  it("lists all 4 uiproof tools over real stdio JSON-RPC", async () => {
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [path.join(ROOT, "dist", "cli.js"), "mcp"],
      cwd: ROOT,
    });
    const client = new Client({ name: "uiproof-test-client", version: "0.1.0" });

    try {
      await client.connect(transport);
      const { tools } = await client.listTools();
      const names = tools.map((t) => t.name).sort();
      expect(names).toEqual([
        "uiproof_check",
        "uiproof_diff",
        "uiproof_probe_interaction",
        "uiproof_stress_test",
      ]);
    } finally {
      await client.close();
    }
  });
});
