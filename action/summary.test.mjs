import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { publicCounts } from "./summary.mjs";

const report = {
  tool: "uiproof", passed: true, target: "PRIVATE", errorCount: 0, warningCount: 1,
  privacySummary: { totalRedacted: 3, summary: "PRIVATE" }, captures: [{ text: "PRIVATE" }],
};

test("public reports have fixed keys and bounded integers for all five modes", () => {
  const cases = [
    ["check", {}, { redactions: 3, errors: 0, warnings: 1, captures: 1 }],
    ["matrix", { breakpoints: ["PRIVATE"] }, { redactions: 3, errors: 0, warnings: 1, breakpoints: 1 }],
    ["suite", { captureCount: 5, routeCount: 2 }, { redactions: 3, errors: 0, warnings: 1, routes: 2, captures: 5 }],
    ["diff", { comparisons: ["PRIVATE"], totalNew: 0, totalRemaining: 0, totalFixed: 2 },
      { redactions: 3, comparisons: 1, fixed: 2, remaining: 0, newIssues: 0 }],
    ["baseline-compare", { comparisons: ["PRIVATE"], failedVisualCount: 0, missingKeys: [], extraKeys: [] },
      { redactions: 3, errors: 0, comparisons: 1, visualFailures: 0, missing: 0, extra: 0 }],
  ];
  for (const [mode, extra, expected] of cases) {
    assert.deepEqual(publicCounts(mode, { ...report, ...extra }, 0), expected);
  }
});

test("malformed reports, empty results and failure mismatches cannot publish", () => {
  for (const errorCount of [null, "0\n::warning::PRIVATE", -1, 1.5, 1_000_001, NaN, Infinity, {}]) {
    assert.throws(() => publicCounts("check", { ...report, errorCount }, 0));
  }
  for (const change of [{ tool: "PRIVATE" }, { passed: false }, { captures: [] }, { captures: "1" }]) {
    assert.throws(() => publicCounts("check", { ...report, ...change }, 0));
  }
  assert.throws(() => publicCounts("check", report, 2));
  assert.equal(publicCounts("check", { ...report, passed: false, errorCount: 1 }, 1).errors, 1);
});

test("the default action uploads only a separate JSON file, even with existing workspace files", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "uiproof-action-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const workspace = path.join(dir, "workspace");
  const runner = path.join(dir, "runner");
  fs.mkdirSync(runner);
  fs.mkdirSync(path.join(workspace, ".uiproof"), { recursive: true });
  fs.writeFileSync(path.join(workspace, ".uiproof", "PRIVATE.txt"), "Do not copy this");
  fs.writeFileSync(path.join(workspace, "PRIVATE.html"),
    "<!doctype html><title>PRIVATE</title><p data-private>PRIVATE person@example.invalid</p>");
  fs.writeFileSync(path.join(workspace, "uiproof.config.json"), '{"privacy":false}');
  const action = fileURLToPath(new URL("gate.mjs", import.meta.url));
  const log = path.join(dir, "summary.md");
  const out = path.join(dir, "outputs");
  function run(extra) {
    fs.writeFileSync(out, "");
    fs.writeFileSync(log, "");
    const result = spawnSync(process.execPath, [action], { cwd: workspace, encoding: "utf8", env: {
      ...process.env, GITHUB_WORKSPACE: workspace, RUNNER_TEMP: runner, GITHUB_OUTPUT: out, GITHUB_STEP_SUMMARY: log,
      INPUT_TARGET: "PRIVATE.html", INPUT_VIEWPORTS: "mobile", INPUT_OUT_DIR: ".uiproof", ...extra,
    } });
    const text = fs.readFileSync(out, "utf8");
    const messages = result.stdout + result.stderr + fs.readFileSync(log, "utf8");
    assert.doesNotMatch(messages + text, /PRIVATE|person@example|::warning::/);
    return { status: result.status, messages, outputs: Object.fromEntries(text.trim().split("\n").filter(Boolean).map(s => s.split("="))) };
  }
  for (const extra of [{ INPUT_TARGET: "../PRIVATE.html" }, { INPUT_CONFIG: "uiproof.config.json" },
    { INPUT_UPLOAD_FULL_REPORT: "TRUE" }, { INPUT_ARTIFACT_NAME: "x\n::warning::PRIVATE" }]) {
    const r = run(extra);
    assert.equal(r.status, 2);
    assert.deepEqual(r.outputs, {});
  }
  for (const enabled of [false, true]) {
    const r = run(enabled ? { INPUT_UPLOAD_FULL_REPORT: "true" } : {});
    assert.equal(r.status, 0, r.messages);
    const outputs = r.outputs;
    const summary = outputs["summary-file"];
    assert.equal(path.basename(summary), "summary.json");
    assert.equal(path.dirname(path.dirname(summary)), runner);
    assert.ok(fs.existsSync(outputs["markdown-path"]));
    assert.equal(outputs["passed"], outputs["gate-exit"] === "0" ? "true" : "false");
    const counts = JSON.parse(fs.readFileSync(summary, "utf8"));
    assert.deepEqual(Object.keys(counts).sort(), ["captures", "errors", "redactions", "warnings"]);
    assert.equal(counts.captures, 1);
    assert.ok(counts.redactions > 0);
    if (enabled) {
      const full = outputs["full-report-dir"];
      assert.equal(full, path.join(path.dirname(summary), "reports"));
      assert.ok(fs.existsSync(path.join(full, "PR_PROOF.md")));
      assert.ok(fs.readdirSync(full).some(f => f.endsWith(".png")));
      assert.ok(!fs.existsSync(path.join(full, "PRIVATE.txt")));
    } else {
      assert.equal(outputs["full-report-dir"], undefined);
    }
  }
  fs.copyFileSync(new URL("../examples/demo-app/before-broken.html", import.meta.url),
    path.join(workspace, "PRIVATE.html"));
  const failed = run({ INPUT_STEPS: "click:#open-upgrade-modal" });
  assert.equal(failed.status, 0, failed.messages);
  assert.equal(failed.outputs["gate-exit"], "1");
  assert.equal(failed.outputs.passed, "false");
  assert.equal(failed.outputs["full-report-dir"], undefined);
  assert.ok(JSON.parse(fs.readFileSync(failed.outputs["summary-file"], "utf8")).errors > 0);
});

test("workflow pins uploads and requires explicit consent for a full report", () => {
  const action = fs.readFileSync(new URL("../action.yml", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  assert.match(action, /upload-full-report:\n.*\n.*\n    default: "false"/);
  assert.equal((action.match(/uses: actions\/upload-artifact@[a-f0-9]{40}/g) || []).length, 2);
  assert.equal((action.match(/retention-days: 3/g) || []).length, 2);
  assert.match(action, /path: \$\{\{ steps\.run-uiproof\.outputs\.summary-file \}\}/);
  assert.match(action, /inputs.upload-full-report == 'true' && steps.run-uiproof.outputs.full-report-dir != ''/);
  assert.doesNotMatch(action, /path: .*inputs\.out-dir|cat .*GITHUB_STEP_SUMMARY/);
});
