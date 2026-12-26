import type { CheckReport, DiffReport } from "../types.js";

const useColor = Boolean(process.stdout.isTTY && !process.env.NO_COLOR);
const c = {
  bold: (s: string) => (useColor ? `\x1b[1m${s}\x1b[0m` : s),
  dim: (s: string) => (useColor ? `\x1b[2m${s}\x1b[0m` : s),
  green: (s: string) => (useColor ? `\x1b[32m${s}\x1b[0m` : s),
  red: (s: string) => (useColor ? `\x1b[31m${s}\x1b[0m` : s),
  yellow: (s: string) => (useColor ? `\x1b[33m${s}\x1b[0m` : s),
  cyan: (s: string) => (useColor ? `\x1b[36m${s}\x1b[0m` : s),
};

export function formatCheckForConsole(report: CheckReport): string {
  const lines: string[] = [];
  const badge = report.passed ? c.green("✓ PASS") : c.red("✕ FAIL");
  lines.push(`${c.bold("uiproof")} ${badge} ${c.dim(`(${report.target})`)}`);
  lines.push(`${c.cyan("🛡 Privacy Shield:")} ${report.privacySummary.summary}`);
  lines.push("");

  for (const cap of report.captures) {
    const errors = cap.issues.filter((i) => i.severity === "error");
    const warnings = cap.issues.filter((i) => i.severity === "warning");
    const vpStatus = errors.length === 0 ? c.green("PASS") : c.red(`${errors.length} ERR`);
    lines.push(
      `  ${c.bold(`${cap.viewport.name} (${cap.viewport.width}×${cap.viewport.height}, ${cap.theme})`)} [${vpStatus}] ${c.dim(`step="${cap.stepLabel}" CLS=${cap.clsScore.toFixed(3)} ${cap.durationMs}ms`)}`
    );
    for (const issue of [...errors, ...warnings]) {
      const icon = issue.severity === "error" ? c.red("✕") : c.yellow("!");
      lines.push(`    ${icon} [${issue.kind}] ${c.bold(issue.selector)} — ${issue.summary}`);
      lines.push(`      ${c.dim(`fix: ${issue.fixHint}`)}`);
    }
    if (cap.screenshotPath) {
      lines.push(`    ${c.dim(`screenshot: ${cap.screenshotPath}`)}`);
    }
  }

  lines.push("");
  lines.push(
    `Summary: ${report.errorCount} error(s), ${report.warningCount} warning(s) across ${report.captures.length} capture(s).`
  );
  return lines.join("\n");
}

export function formatDiffForConsole(report: DiffReport): string {
  const lines: string[] = [];
  const badge = report.passed ? c.green("✓ PASS") : c.red("✕ FAIL");
  lines.push(`${c.bold("uiproof diff")} ${badge}`);
  lines.push(`${c.cyan("🛡 Privacy Shield:")} ${report.privacySummary.summary}`);
  lines.push(
    `Fixed: ${c.green(String(report.totalFixed))} | Remaining: ${
      report.totalRemaining > 0 ? c.red(String(report.totalRemaining)) : "0"
    } | New: ${report.totalNew > 0 ? c.red(String(report.totalNew)) : "0"} | Pixel diff: ${report.overallDiffPercent}%`
  );
  lines.push("");

  for (const cmp of report.comparisons) {
    lines.push(
      `  ${c.bold(`${cmp.viewport.name} (${cmp.viewport.width}×${cmp.viewport.height})`)} — ${cmp.diffPercent}% pixels changed`
    );
    for (const f of cmp.fixedIssues) {
      lines.push(`    ${c.green("✓ FIXED")} [${f.kind}] ${f.selector}: ${f.summary}`);
    }
    for (const o of [...cmp.remainingIssues, ...cmp.newIssues]) {
      lines.push(`    ${c.red("✕ OPEN ")} [${o.kind}] ${o.selector}: ${o.summary}`);
    }
  }

  if (report.proofStripPath || report.htmlReportPath) {
    lines.push("");
    if (report.proofStripPath) lines.push(`Proof strip PNG: ${report.proofStripPath}`);
    if (report.htmlReportPath) lines.push(`Interactive HTML: ${report.htmlReportPath}`);
  }

  return lines.join("\n");
}
