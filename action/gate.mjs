import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { publicCounts } from "./summary.mjs";

const env = process.env;
const workspace = fs.realpathSync(env.GITHUB_WORKSPACE);
const cli = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
const root = fs.mkdtempSync(path.join(env.RUNNER_TEMP, "uiproof-"));
const reports = path.join(root, "reports");
const summaryFile = path.join(root, "summary.json");
const output = (key, value) => fs.appendFileSync(env.GITHUB_OUTPUT, key + "=" + value + "\n");
const summary = text => fs.appendFileSync(env.GITHUB_STEP_SUMMARY, "### UIProof\n\n" + text + "\n");

function workspacePath(input, createDirectory = false) {
  const parts = input.replace(/^\.\//, "").split("/");
  let current = workspace;
  for (const [i, part] of parts.entries()) {
    if (!part || part.endsWith(".") || /^\.git$/i.test(part) || /[\\:\r\n\0*?"<>|]/.test(part)) {
      throw new Error("Expected a safe workspace path");
    }
    current = path.join(current, part);
    if (createDirectory && !fs.existsSync(current)) fs.mkdirSync(current);
    const stat = fs.lstatSync(current);
    if (createDirectory || i < parts.length - 1) {
      if (!stat.isDirectory()) throw new Error("Invalid directory");
    } else if (!stat.isFile() || stat.nlink !== 1) throw new Error("Invalid input");
  }
  return current;
}

function target(input) {
  if (/^https?:\/\//i.test(input)) {
    const url = new URL(input);
    if (url.username || url.password) throw new Error("Credentials in target");
    return url.href;
  }
  if (!/\.html?$/i.test(input)) throw new Error("Expected a URL or HTML file");
  return workspacePath(input);
}

function runCli(args) {
  // Never expose the command files or print a page's error text in the runner log.
  const childEnv = {};
  for (const name of ["PATH", "SystemRoot", "PATHEXT", "HOME", "USERPROFILE", "LANG", "CI",
    "TMPDIR", "TMP", "TEMP", "LOCALAPPDATA", "PLAYWRIGHT_BROWSERS_PATH", "UIPROOF_CHROME_PATH"]) {
    if (env[name]) childEnv[name] = env[name];
  }
  return spawnSync(process.execPath, [cli, ...args], {
    env: childEnv, cwd: workspace, encoding: "utf8", timeout: 300000, maxBuffer: 32 * 1024 * 1024,
  });
}

function run() {
  const mode = env.INPUT_MODE || "check";
  const artifact = env.INPUT_ARTIFACT_NAME || "uiproof";
  if (!/^[\w-][\w.-]{0,100}$/.test(artifact)) throw new Error("Invalid artifact name");
  if (!["true", "false"].includes(env.INPUT_UPLOAD_FULL_REPORT ?? "false")) throw new Error("Invalid opt-in");
  if (/[\r\n*?\[\]{}!]/.test(root)) throw new Error("Unsafe temporary path");
  fs.mkdirSync(reports);
  const args = [];
  switch (mode) {
    case "check":
    case "matrix":
      args.push(mode, target(env.INPUT_TARGET));
      if (mode === "matrix") args.push("--widths=" + (env.INPUT_WIDTHS || "375,768,1280,1440"));
      break;
    case "diff":
      args.push(mode, target(env.INPUT_BEFORE), target(env.INPUT_AFTER));
      break;
    case "suite":
      if (!env.INPUT_CONFIG) throw new Error("A suite needs a config");
      args.push(mode);
      break;
    case "baseline-compare": {
      const name = env.INPUT_BASELINE_NAME || "main";
      if (!/^[\w-][\w.-]*$/.test(name)) throw new Error("Invalid baseline name");
      args.push("baseline", "compare", name);
      if (env.INPUT_TARGET) args.push(target(env.INPUT_TARGET));
      args.push("--threshold=" + (env.INPUT_THRESHOLD || "0.5"));
      break;
    }
    default:
      throw new Error("Unknown mode");
  }
  if (env.INPUT_CONFIG) {
    const config = workspacePath(env.INPUT_CONFIG);
    if (!config.endsWith(".json") || fs.statSync(config).size > 1024 * 1024 ||
        JSON.parse(fs.readFileSync(config, "utf8")).privacy === false) throw new Error("Invalid config");
    args.push("--config", config);
  } else {
    // An unrequested checkout config must not change privacy, auth or probe defaults.
    const empty = path.join(root, "empty.json");
    fs.writeFileSync(empty, "{}", { flag: "wx" });
    args.push("--config", empty);
  }
  if (!["true", "false"].includes(env.INPUT_VITALS || "false")) throw new Error("Invalid vitals setting");
  if (env.INPUT_VITALS === "true") args.push("--vitals");
  if (env.INPUT_MAX_CLS) args.push("--max-cls=" + env.INPUT_MAX_CLS);
  for (const key of ["viewports", "themes", "steps", "mask"]) {
    if (mode === "suite" && key !== "mask" && key !== "themes") continue;
    if (mode === "matrix" && key === "viewports") continue;
    const value = env["INPUT_" + key.toUpperCase()];
    if (value) args.push("--" + key + "=" + value);
  }

  const result = runCli([...args, "--out", reports, "--format", "json"]);
  const counts = publicCounts(mode, JSON.parse(result.stdout), result.status);
  const file = path.join(reports, (mode === "baseline-compare" ? "baseline" : mode) + "-report.json");
  const markdown = path.join(reports, "PR_PROOF.md");
  const md = runCli(["pr-markdown", "--input", file, "--artifact-name", artifact, "--out", markdown]);
  // pr-markdown mirrors the original verdict, including 1 for a completed failed check.
  if (md.status !== result.status || !fs.statSync(markdown).size) throw new Error("Report failed");

  // A local copy can be requested. Never upload an existing workspace directory.
  let local = reports;
  if (env.INPUT_OUT_DIR) {
    const parent = workspacePath(env.INPUT_OUT_DIR, true);
    local = fs.mkdtempSync(path.join(parent, "run-"));
  }
  for (const name of fs.readdirSync(reports)) {
    const from = path.join(reports, name);
    const stat = fs.lstatSync(from);
    if (!stat.isFile() || stat.nlink !== 1 || !/\.(png|html|md|json)$/.test(name)) {
      throw new Error("Unexpected file in the report");
    }
    if (local !== reports) fs.copyFileSync(from, path.join(local, name), fs.constants.COPYFILE_EXCL);
  }
  fs.writeFileSync(summaryFile, JSON.stringify(counts, null, 2) + "\n", { flag: "wx" });
  const rows = Object.entries(counts).map(([key, value]) => "| " + key + " | " + value + " |");
  summary([result.status ? "Failed" : "Passed", "", "| Measure | Count |", "|---|---:|", ...rows].join("\n"));
  output("passed", result.status === 0);
  output("gate-exit", result.status);
  output("artifact-name", artifact);
  output("artifacts-dir", local);
  output("markdown-path", path.join(local, "PR_PROOF.md"));
  output("summary-file", summaryFile);
  if (env.INPUT_UPLOAD_FULL_REPORT === "true") output("full-report-dir", reports);
}

try {
  run();
} catch {
  summary("No verified result. Check the mode, input files and browser setup.");
  console.error("::error::UIProof could not produce a verified result. Run locally for details.");
  process.exitCode = 2;
}
