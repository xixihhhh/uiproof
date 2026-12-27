import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("points local MCP clients at the same versioned release as server.json", () => {
  const read = (file: string) => JSON.parse(readFileSync(new URL("../" + file, import.meta.url), "utf8"));
  const { name, version } = read("package.json");
  const server = read("server.json");
  expect(server.name).toBe("io.github.xixihhhh/" + name);
  expect(server.version).toBe(version);
  expect(server.description.length).toBeGreaterThan(0);
  expect(server.description.length).toBeLessThanOrEqual(100);
  const key = "io.modelcontextprotocol.registry/publisher-provided";
  expect(Object.keys(server._meta)).toEqual([key]);
  const release = server._meta[key];
  expect(release.sha256).toMatch(/^[a-f0-9]{64}$/);
  expect(release.releaseUrl).toBe(
    `https://github.com/xixihhhh/${name}/releases/download/v${version}/${name}-${version}.tgz`
  );
  for (const entry of [
    read(".claude-plugin/marketplace.json").plugins[0],
    read(".agents/plugins/marketplace.json").plugins[0],
    read(".claude-plugin/plugin.json"),
  ]) {
    expect(entry.name).toBe(name);
    expect(entry.version).toBe(version);
    expect(entry.mcpServers[name]).toEqual({
      command: "npx",
      args: ["-y", "--package", release.releaseUrl, name, "mcp"],
    });
  }
});
