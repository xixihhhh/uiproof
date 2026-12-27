import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { runCheck, withBrowser, generatePrMarkdown, estimateTokens, formatSuiteForAgent } from "../src/index.js";
import type { SuiteReport } from "../src/types.js";
import { installVitalsObserver, readVitals, resolveVitals } from "../src/checks/vitals.js";

const fixture = path.resolve("examples/demo-app/vitals.html");
const config = path.resolve("examples/demo-app/vitals.yaml");
const viewport = { name: "order", width: 960, height: 700, deviceScaleFactor: 1 };
const root = path.resolve(".uiproof");
fs.mkdirSync(root, { recursive: true });
const dir = fs.mkdtempSync(path.join(root, "test-vitals-"));
afterAll(() => fs.rmSync(dir, { force: true, recursive: true }));

function cli(expected: number, ...args: string[]) {
  const result = spawnSync(process.execPath, ["dist/cli.js", ...args, "--json"], {
    encoding: "utf8", timeout: 35_000,
  });
  expect(result.status, result.stderr + result.stdout.slice(0, 400)).toBe(expected);
  return expected === 2 ? result.stderr : JSON.parse(result.stdout);
}

describe("layout stability and paired themes in Chromium", () => {
  it("captures actual load shifts, LCP, long tasks and sources, with CLI threshold overrides", () => {
    const args = ["check", fixture + "#jump", "--viewports", "960x700", "--vitals"];
    const measured = cli(1, ...args).captures[0];
    const { vitals } = measured;
    expect(measured.issues).toContainEqual(expect.objectContaining({ kind: "cls", selector: "#order" }));
    expect(vitals.cls).toBeGreaterThan(0.1);
    expect(vitals.lcpMs).toBeGreaterThan(0);
    expect(vitals.longTasks.longestMs).toBeGreaterThanOrEqual(80);
    const source = vitals.shifts[0].sources[0];
    expect(source.selector).toBe("#order");
    expect(source.dy).toBe(238);
    expect(source.currentRect.y - source.previousRect.y).toBe(source.dy);
    expect(cli(0, ...args, "--max-cls", "1").captures[0].vitals.maxCls).toBe(1);
    expect(cli(2, ...args, "--max-cls", "-0.1")).toContain("--max-cls");
    expect(() => resolveVitals({ maxCls: NaN })).toThrow("max-cls");
  });

  it("excludes input-associated shifts and catches a later jump during interaction", async () => {
    for (const mode of ["recent", "late"]) {
      const r = await runCheck({
        target: fixture + "#" + mode, viewports: [viewport],
        steps: [{ type: "click", selector: "#review" }, { type: "checkpoint", name: "review" }],
        vitals: true, saveScreenshots: false,
      });
      const v = r.captures[0]!.vitals!;
      if (mode === "recent") {
        expect(v.cls).toBe(0);
        expect(v.excludedRecentInput).toBeGreaterThan(0);
        expect(r.passed).toBe(true);
      } else {
        expect(v.cls).toBeGreaterThan(0.1);
        expect(r.passed).toBe(false);
      }
    }
  });

  it("uses peak session windows instead of summing unrelated bursts", async () => {
    await withBrowser({}, async browser => {
      const page = await browser.newPage({ viewport });
      await installVitalsObserver(page, true);
      await page.goto(pathToFileURL(fixture).href);
      await page.waitForTimeout(180);
      await page.evaluate("document.querySelector('#banner').style.height='200px'");
      await page.waitForTimeout(1150);
      const first = await readVitals(page, 0.1, true);
      await page.evaluate("document.querySelector('#banner').style.height='150px'");
      await page.waitForTimeout(130);
      const both = await readVitals(page, 0.1, true);
      expect(first.cls).toBeGreaterThan(0);
      expect(both.shiftCount).toBe(2);
      expect(both.shifts).toHaveLength(1);
      expect(both.cls).toBe(first.cls);
    });
  });

  it("honors YAML, reports a dark-only omission and contrast failure, and switches offline", async () => {
    const out = path.join(dir, "suite");
    const report: SuiteReport = cli(1, "suite", config, "--themes", "dark,light", "--out", out);
    expect(report.captureCount).toBe(6);
    expect(report.routes[0]!.captures.every(c => c.vitals?.cls === 0)).toBe(true);
    const [dark, light] = report.routes[2]!.captures;
    expect(dark!.theme).toBe("dark");
    expect(dark!.issues.map(i => i.kind)).toEqual(expect.arrayContaining(["dark-text-missing", "wcag-contrast"]));
    expect(light!.issues).toHaveLength(0);
    expect(new Set(report.routes.flatMap(r => r.captures.map(c => c.screenshotPath))).size).toBe(6);
    expect(generatePrMarkdown(report)).toContain("#order");
    expect(generatePrMarkdown(report)).toContain("Web Vitals");
    const agent = formatSuiteForAgent(report);
    expect(estimateTokens(agent)).toBeLessThan(400);
    expect(agent).toContain("[cls]");
    await withBrowser({}, async browser => {
      const page = await browser.newPage({ offline: true, viewport: { width: 390, height: 844 } });
      const requests: string[] = [];
      page.on("request", req => { if (/^https?:/.test(req.url())) requests.push(req.url()); });
      await page.goto(pathToFileURL(report.htmlReportPath!).href);
      await page.locator('[data-tab="3"]').click();
      await page.locator('[data-theme-filter="dark"]').click();
      const panel = page.locator("[data-panel]:visible");
      expect(await panel.count()).toBe(1);
      expect(await panel.locator("aside").textContent()).toContain("#order");
      expect(await panel.locator("aside").textContent()).toContain("DARK");
      expect(await page.evaluate("document.documentElement.scrollWidth <= innerWidth")).toBe(true);
      expect(requests).toEqual([]);
    });
  });

  it("overrides route themes for a single two-theme baseline pass and compares only like keys", async () => {
    const cfg = path.join(dir, "routes.json");
    const out = path.join(dir, "compare");
    const routes = [{ name: "receipt", path: fixture, themes: ["light"] }];
    const write = () => fs.writeFileSync(cfg, JSON.stringify({ viewports: [viewport], routes }));
    write();
    const args = ["paired", "--dir", dir, "--config", cfg, "--themes", "light,dark"];
    const manifest = cli(0, "baseline", "save", ...args);
    expect(manifest.entries.map((e: { key: string }) => e.key)).toEqual(["receipt__order__light", "receipt__order__dark"]);
    const saved = cli(0, "baseline", "compare", ...args);
    expect(saved.overallDiffPercent).toBe(0);
    routes[0]!.path += "#dark-bug";
    write();
    const broken = cli(1, "baseline", "compare", ...args, "--out", out);
    expect(broken.comparisons[0].passed).toBe(true);
    expect(broken.comparisons[1].passed).toBe(false);
    expect(broken.comparisons[1].diffPixels).toBeGreaterThan(0);
    await withBrowser({}, async browser => {
      const page = await browser.newPage({ offline: true });
      await page.goto(pathToFileURL(broken.htmlReportPath).href);
      await page.locator('[data-theme-filter="dark"]').click();
      expect(await page.locator(".vp-tab:visible").count()).toBe(1);
      expect(await page.locator(".vp-panel.active").textContent()).toContain("dark-text-missing");
      await page.locator('[data-theme-filter="light"]').click();
      expect(await page.locator(".vp-panel.active").textContent()).not.toContain("dark-text-missing");
    });
  });
});
