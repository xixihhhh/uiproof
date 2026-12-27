import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  compareBaseline,
  listBaselines,
  saveBaseline,
  updateBaseline,
} from "../src/baseline/manager.js";
import { writePrMarkdown } from "../src/format/pr-markdown.js";
import { runSuite } from "../src/runner/suite-runner.js";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "uiproof-suite-bl-"));
let server: http.Server;
let baseUrl = "";
let clockText = "10:00:01 UTC";
let accentColor = "#0C0C0E";

function renderAppPage(route: string, authInfo: { header?: string; cookie?: string }): string {
  if (route === "/auth-check") {
    return `<!doctype html><html lang="en"><head><meta charset="utf-8" /><title>Auth Check</title><style>
      body { font-family: sans-serif; background: #F7F6F2; color: #0C0C0E; padding: 24px; }
      code { font-family: monospace; }
    </style></head><body>
      <h1>Authenticated Workspace</h1>
      <p id="hdr">Header: ${authInfo.header ?? "missing"}</p>
      <p id="ck">Cookie: ${authInfo.cookie ?? "missing"}</p>
      <p id="ls">LS: pending</p>
      <p id="secret">alice@corp.internal</p>
      <script>
        document.getElementById("ls").textContent = "LS: " + (localStorage.getItem("uiproof_ls_token") || "missing");
      </script>
    </body></html>`;
  }

  if (route === "/dsl-flow") {
    return `<!doctype html><html lang="en"><head><meta charset="utf-8" /><title>DSL Flow</title><style>
      * { box-sizing: border-box; }
      body { font-family: sans-serif; background: #F7F6F2; color: ${accentColor}; padding: 24px; min-height: 1400px; }
      button, input, select { min-height: 40px; padding: 6px 12px; font-size: 14px; }
      button:focus-visible, input:focus-visible, select:focus-visible { outline: 2px solid #DC2626; outline-offset: 2px; }
      .live-clock { display: inline-block; padding: 4px 10px; background: #111113; color: #FAFAFA; font-family: monospace; }
      #status-box { margin-top: 16px; padding: 12px; background: #FFFFFF; border: 1px solid #CEC9BE; }
      #done-banner { display: none; margin-top: 12px; padding: 10px 14px; background: #15803D; color: #FFFFFF; font-weight: 700; }
      #done-banner.visible { display: block; }
    </style></head><body>
      <h1>Interactive DSL Playground</h1>
      <span class="live-clock">${clockText}</span>
      <div style="display:flex; gap:10px; flex-wrap:wrap; margin-top:14px;">
        <input id="note-input" type="text" placeholder="Enter note" aria-label="Note" />
        <select id="plan-select" aria-label="Plan">
          <option value="starter">Starter</option>
          <option value="enterprise">Enterprise</option>
        </select>
        <button id="dbl-btn" type="button">Double Click Me</button>
        <button id="hover-btn" type="button">Hover Me</button>
        <button id="submit-btn" type="button">Submit</button>
      </div>
      <div id="status-box">
        <span id="state-text">initial</span>
      </div>
      <div id="done-banner">Submitted!</div>
      <p style="margin-top:16px;">Contact: ops@acme.internal</p>
      <script>
        const state = { dbl: false, hovered: false, key: "", plan: "starter", note: "" };
        const sync = () => {
          document.getElementById("state-text").textContent =
            [state.note, state.plan, state.dbl ? "dbl" : "", state.hovered ? "hovered" : "", state.key].filter(Boolean).join("|");
        };
        document.getElementById("note-input").addEventListener("input", (e) => { state.note = e.target.value; sync(); });
        document.getElementById("plan-select").addEventListener("change", (e) => { state.plan = e.target.value; sync(); });
        document.getElementById("dbl-btn").addEventListener("dblclick", () => { state.dbl = true; sync(); });
        document.getElementById("hover-btn").addEventListener("mouseenter", () => { state.hovered = true; sync(); });
        document.addEventListener("keydown", (e) => { if (e.key === "k") { state.key = "key-k"; sync(); } });
        document.getElementById("submit-btn").addEventListener("click", () => {
          document.getElementById("done-banner").classList.add("visible");
        });
      </script>
    </body></html>`;
  }

  return "<!doctype html><html><body>Not found</body></html>";
}

beforeAll(async () => {
  server = http.createServer((req, res) => {
    const urlPath = (req.url || "/").split("?")[0] || "/";
    const html = renderAppPage(urlPath, {
      header: String(req.headers["x-uiproof-auth"] || ""),
      cookie: String(req.headers["cookie"] || ""),
    });
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end(html);
  });

  await new Promise<void>((resolve) => {
    server.listen(Number(process.env.UIPROOF_TEST_PORT || 0), "127.0.0.1", () => resolve());
  });
  const addr = server.address();
  if (addr && typeof addr === "object") {
    baseUrl = `http://127.0.0.1:${addr.port}`;
  }
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("Declarative Multi-Route Suite Engine + Golden Baseline Manager", () => {
  it("injects cookies, headers, localStorage & storageState and executes full multi-checkpoint DSL", async () => {
    const storageStatePath = path.join(tmpDir, "storage-state.json");
    fs.writeFileSync(
      storageStatePath,
      JSON.stringify({
        cookies: [
          {
            name: "state_cookie",
            value: "from_storage_state",
            domain: "127.0.0.1",
            path: "/",
            expires: -1,
            httpOnly: false,
            secure: false,
            sameSite: "Lax",
          },
        ],
        origins: [],
      }),
      "utf8"
    );

    const suiteOut = path.join(tmpDir, "suite-out");
    const report = await runSuite({
      outDir: suiteOut,
      saveScreenshots: true,
      config: {
        baseUrl,
        auth: {
          headers: { "x-uiproof-auth": "bearer-test-123" },
          cookies: [{ name: "uiproof_session", value: "sess_xyz" }],
          localStorage: { uiproof_ls_token: "ls_ready_999" },
          storageState: storageStatePath,
        },
        viewports: [{ name: "desktop", width: 1024, height: 700, isMobile: false }],
        themes: ["light"],
        privacy: true,
        routes: [
          {
            name: "auth-route",
            path: "/auth-check",
            steps: [{ type: "checkpoint", name: "authed" }],
          },
          {
            name: "dsl-route",
            path: "/dsl-flow",
            steps: [
              { type: "checkpoint", name: "initial" },
              { type: "fill", selector: "#note-input", value: "release-v020" },
              { type: "select", selector: "#plan-select", value: "enterprise" },
              { type: "dblclick", selector: "#dbl-btn" },
              { type: "hover", selector: "#hover-btn" },
              { type: "press", key: "k" },
              { type: "scroll", y: 120 },
              { type: "waitForTimeout", ms: 40 },
              { type: "click", selector: "#submit-btn" },
              { type: "waitForSelector", selector: "#done-banner" },
              { type: "checkpoint", name: "submitted" },
            ],
          },
        ],
      },
    });

    expect(report.passed).toBe(true);
    expect(report.routeCount).toBe(2);
    expect(report.captureCount).toBe(3); // authed + initial + submitted
    expect(report.errorCount).toBe(0);
    expect(report.privacySummary.totalRedacted).toBeGreaterThanOrEqual(3);

    // Check suite-report.json persisted cleanly without base64 bloat
    const savedJson = JSON.parse(fs.readFileSync(path.join(suiteOut, "suite-report.json"), "utf8"));
    expect(savedJson.routeCount).toBe(2);
    expect(savedJson.routes[1].captures.map((c: { checkpointName: string }) => c.checkpointName)).toEqual([
      "initial",
      "submitted",
    ]);
  });

  it("supports routeFilter in runSuite to execute only requested routes", async () => {
    const report = await runSuite({
      routeFilter: ["auth-route"],
      config: {
        baseUrl,
        viewports: [{ name: "desktop", width: 1024, height: 700 }],
        routes: [
          { name: "auth-route", path: "/auth-check" },
          { name: "dsl-route", path: "/dsl-flow" },
        ],
      },
    });
    expect(report.routeCount).toBe(1);
    expect(report.routes[0]!.routeName).toBe("auth-route");
  });

  it("saves a local Golden Baseline with SHA-256 manifest and lists it", async () => {
    const blRoot = path.join(tmpDir, "baselines");
    clockText = "10:00:01 UTC";
    accentColor = "#0C0C0E";

    const manifest = await saveBaseline({
      name: "dsl-golden",
      target: `${baseUrl}/dsl-flow`,
      baselineRootDir: blRoot,
      viewports: [{ name: "desktop", width: 900, height: 600 }],
      maskSelectors: [".live-clock"],
      privacy: true,
    });

    expect(manifest.name).toBe("dsl-golden");
    expect(manifest.entries).toHaveLength(1);
    expect(manifest.entries[0]!.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(fs.existsSync(path.join(blRoot, "dsl-golden", "manifest.json"))).toBe(true);

    const listed = listBaselines(blRoot);
    expect(listed.some((b) => b.name === "dsl-golden")).toBe(true);
  });

  it("passes baseline compare with --mask even when dynamic clock changes", async () => {
    const blRoot = path.join(tmpDir, "baselines");
    clockText = "23:59:59 UTC"; // Volatile clock changed completely!
    accentColor = "#0C0C0E";

    const cmp = await compareBaseline({
      name: "dsl-golden",
      target: `${baseUrl}/dsl-flow`,
      baselineRootDir: blRoot,
      threshold: 0.1,
      outDir: path.join(tmpDir, "bl-compare-pass"),
    });

    expect(cmp.passed).toBe(true);
    expect(cmp.visualPassed).toBe(true);
    expect(cmp.integrityPassed).toBe(true);
    expect(cmp.overallDiffPercent).toBe(0);
    expect(cmp.comparisons[0]!.maskedPixels).toBeGreaterThan(0);
    expect(cmp.proofStripPath && fs.existsSync(cmp.proofStripPath)).toBe(true);
    expect(cmp.htmlReportPath && fs.existsSync(cmp.htmlReportPath)).toBe(true);
  });

  it("fails baseline compare when an unmasked visual change exceeds --threshold", async () => {
    const blRoot = path.join(tmpDir, "baselines");
    accentColor = "#991B1B"; // Visible unmasked UI color change (WCAG AA compliant >7:1)!

    const cmp = await compareBaseline({
      name: "dsl-golden",
      target: `${baseUrl}/dsl-flow`,
      baselineRootDir: blRoot,
      threshold: 0.01,
    });

    expect(cmp.visualPassed).toBe(false);
    expect(cmp.passed).toBe(false);
    expect(cmp.overallDiffPercent).toBeGreaterThan(0.01);
    expect(cmp.failedVisualCount).toBe(1);
  });

  it("updates an existing Golden Baseline and tracks changed SHA-256 hashes", async () => {
    const blRoot = path.join(tmpDir, "baselines");
    accentColor = "#991B1B";

    const upd = await updateBaseline({
      name: "dsl-golden",
      target: `${baseUrl}/dsl-flow`,
      baselineRootDir: blRoot,
    });

    expect(upd.updatedKeys).toContain("desktop__light");
    expect(upd.addedKeys).toHaveLength(0);

    // Subsequent compare against the newly updated baseline passes at 0% diff!
    const afterUpdate = await compareBaseline({
      name: "dsl-golden",
      target: `${baseUrl}/dsl-flow`,
      baselineRootDir: blRoot,
      threshold: 0.1,
    });
    expect(afterUpdate.passed).toBe(true);
    expect(afterUpdate.overallDiffPercent).toBe(0);
  });

  it("detects SHA-256 tampering on baseline PNG files", async () => {
    const blRoot = path.join(tmpDir, "baselines-tamper");
    accentColor = "#0C0C0E";

    const manifest = await saveBaseline({
      name: "tamper-test",
      target: `${baseUrl}/dsl-flow`,
      baselineRootDir: blRoot,
      viewports: [{ name: "desktop", width: 800, height: 500 }],
    });

    // Mutate manifest SHA-256 to simulate disk corruption / tampering
    const mPath = path.join(blRoot, "tamper-test", "manifest.json");
    manifest.entries[0]!.sha256 = "0".repeat(64);
    fs.writeFileSync(mPath, JSON.stringify(manifest, null, 2), "utf8");

    const cmp = await compareBaseline({
      name: "tamper-test",
      target: `${baseUrl}/dsl-flow`,
      baselineRootDir: blRoot,
    });
    expect(cmp.integrityPassed).toBe(false);
    expect(cmp.passed).toBe(false);
  });

  it("writes Post-PixelLeak compliant PR_PROOF.md to disk", async () => {
    const blRoot = path.join(tmpDir, "baselines");
    accentColor = "#991B1B";
    const cmp = await compareBaseline({
      name: "dsl-golden",
      target: `${baseUrl}/dsl-flow`,
      baselineRootDir: blRoot,
      threshold: 0.5,
    });
    const mdOut = path.join(tmpDir, "PR_PROOF.md");
    const written = writePrMarkdown(cmp, mdOut, { artifactName: "ci-private-proof" });
    const content = fs.readFileSync(written, "utf8");
    expect(content).toContain("Golden Baseline Comparison");
    expect(content).toContain("ci-private-proof");
    expect(content).not.toMatch(/!\[[^\]]*\]\(https?:\/\//i);
  });
});
