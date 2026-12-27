import type {
  BaselineCompareReport,
  BaselineManifest,
  BaselineUpdateReport,
  CheckReport,
  DiffReport,
  MatrixReport,
  SuiteReport,
  ScenarioCapture,
} from "../types.js";

const useColor = Boolean(process.stdout.isTTY && !process.env.NO_COLOR);
const c = {
  bold: (s: string) => (useColor ? `\x1b[1m${s}\x1b[0m` : s),
  dim: (s: string) => (useColor ? `\x1b[2m${s}\x1b[0m` : s),
  green: (s: string) => (useColor ? `\x1b[32m${s}\x1b[0m` : s),
  red: (s: string) => (useColor ? `\x1b[31m${s}\x1b[0m` : s),
  yellow: (s: string) => (useColor ? `\x1b[33m${s}\x1b[0m` : s),
  cyan: (s: string) => (useColor ? `\x1b[36m${s}\x1b[0m` : s),
};

function vitalsLine(cap: ScenarioCapture) {
  const v = cap.vitals;
  return v ? `CLS ${v.cls.toFixed(5)} / ${v.maxCls} · LCP ${v.lcpMs === null ? "—" : Math.round(v.lcpMs) + "ms"} · ${v.longTasks.count} long tasks` : "";
}

export function formatCheckForConsole(report: CheckReport): string {
  const lines: string[] = [];
  const badge = report.passed ? c.green("✓ PASS") : c.red("✕ FAIL");
  lines.push(`${c.bold("uiproof")} ${badge} ${c.dim(`(${report.target})`)}`);
  lines.push(`${c.cyan("🛡 Privacy Shield:")} ${report.privacySummary.summary}`);
  if (report.themeResults && report.themeResults.length > 1) {
    const themeParts = report.themeResults.map((tr) => {
      const st = tr.passed ? c.green("PASS") : c.red(`${tr.errorCount} ERR`);
      const darkNote =
        tr.darkModeContrastFailures > 0
          ? c.red(` (${tr.darkModeContrastFailures} dark-mode contrast)`)
          : "";
      return `${tr.theme}=${st}${darkNote}`;
    });
    lines.push(`${c.cyan("◐ Themes:")} ${themeParts.join("  |  ")}`);
  }
  lines.push("");

  for (const cap of report.captures) {
    const errors = cap.issues.filter((i) => i.severity === "error");
    const warnings = cap.issues.filter((i) => i.severity === "warning");
    const vpStatus = errors.length === 0 ? c.green("PASS") : c.red(`${errors.length} ERR`);
    const cpLabel = cap.checkpointName ? ` [${cap.checkpointName}]` : "";
    lines.push(
      `  ${c.bold(`${cap.viewport.name} (${cap.viewport.width}×${cap.viewport.height}, ${cap.theme})${cpLabel}`)} [${vpStatus}] ${c.dim(`step="${cap.stepLabel}" CLS=${cap.clsScore.toFixed(3)} ${cap.durationMs}ms`)}`
    );
    if (cap.vitals) lines.push("    " + vitalsLine(cap));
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
  const darkNote =
    (report.darkModeContrastFailureCount ?? 0) > 0
      ? ` (${c.red(`${report.darkModeContrastFailureCount} dark-mode WCAG contrast failure(s)`)})`
      : "";
  lines.push(
    `Summary: ${report.errorCount} error(s), ${report.warningCount} warning(s) across ${report.captures.length} capture(s)${darkNote}.`
  );
  if (report.htmlReportPath) lines.push("Proof Studio · " + report.htmlReportPath);
  if (report.proofSheetPath) {
    lines.push(`Dual-Theme Proof Sheet PNG: ${report.proofSheetPath}`);
  }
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
    const cp = cmp.checkpointName ? ` · ${cmp.checkpointName}` : "";
    const maskInfo = cmp.maskedPixels ? ` (${cmp.maskedPixels.toLocaleString()} px masked)` : "";
    lines.push(
      `  ${c.bold(`${cmp.viewport.name} (${cmp.viewport.width}×${cmp.viewport.height}${cp})`)} — ${cmp.diffPercent}% pixels changed${maskInfo}`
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

export function formatSuiteForConsole(report: SuiteReport): string {
  const lines: string[] = [];
  const badge = report.passed ? c.green("✓ PASS") : c.red("✕ FAIL");
  lines.push(
    `${c.bold("uiproof suite")} ${badge} ${c.dim(`(${report.routeCount} route(s), ${report.captureCount} capture(s), ${report.durationMs}ms)`)}`
  );
  lines.push(`${c.cyan("🛡 Privacy Shield:")} ${report.privacySummary.summary}`);
  lines.push("");

  for (const route of report.routes) {
    const rBadge = route.passed ? c.green("PASS") : c.red(`${route.errorCount} ERR`);
    lines.push(`  ${c.bold(route.routeName)} [${rBadge}] ${c.dim(route.url)}`);
    for (const cap of route.captures) {
      const errs = cap.issues.filter((i) => i.severity === "error");
      const capBadge = errs.length === 0 ? c.green("OK") : c.red(`${errs.length} ERR`);
      const cp = cap.checkpointName ? `checkpoint=${cap.checkpointName}` : `step=${cap.stepLabel}`;
      lines.push(
        `    • ${cap.viewport.name}(${cap.viewport.width}×${cap.viewport.height}, ${cap.theme}) ${cp} [${capBadge}]`
      );
      if (cap.vitals) lines.push("      " + vitalsLine(cap));
      for (const issue of errs) {
        lines.push(`      ${c.red("✕")} [${issue.kind}] ${issue.selector} — ${issue.summary}`);
      }
    }
  }

  lines.push("");
  lines.push(`Summary: ${report.errorCount} error(s), ${report.warningCount} warning(s).`);
  if (report.htmlReportPath) lines.push("Proof Studio · " + report.htmlReportPath);
  return lines.join("\n");
}

export function formatBaselineManifestForConsole(manifest: BaselineManifest, dir: string): string {
  const lines: string[] = [
    `${c.bold("uiproof baseline save")} ${c.green("✓ SAVED")} ${c.dim(`(${manifest.name})`)}`,
    `Location: ${dir}`,
    `Entries: ${manifest.entries.length} snapshot(s) with SHA-256 manifest`,
    "",
  ];
  for (const e of manifest.entries) {
    lines.push(
      `  • ${c.bold(e.key)} (${e.width}×${e.height}) sha256=${c.dim(e.sha256.slice(0, 12))} — ${e.privacySummary}`
    );
  }
  return lines.join("\n");
}

export function formatBaselineUpdateForConsole(report: BaselineUpdateReport): string {
  const lines: string[] = [
    `${c.bold("uiproof baseline update")} ${c.green("✓ UPDATED")} ${c.dim(`(${report.name})`)}`,
    `Location: ${report.baselineDir}`,
    `Changed: ${report.updatedKeys.length} | Unchanged: ${report.unchangedKeys.length} | Added: ${report.addedKeys.length} | Removed: ${report.removedKeys.length}`,
  ];
  return lines.join("\n");
}

export function formatBaselineCompareForConsole(report: BaselineCompareReport): string {
  const lines: string[] = [];
  const badge = report.passed ? c.green("✓ PASS") : c.red("✕ FAIL");
  lines.push(
    `${c.bold("uiproof baseline compare")} ${badge} ${c.dim(`(baseline="${report.name}", threshold<=${report.threshold}%)`)}`
  );
  lines.push(`${c.cyan("🛡 Privacy Shield:")} ${report.privacySummary.summary}`);
  lines.push(
    `Avg diff: ${report.overallDiffPercent}% | Visual failures: ${report.failedVisualCount} | Probe errors: ${report.errorCount} | SHA-256 integrity: ${report.integrityPassed ? c.green("OK") : c.red("MISMATCH")}`
  );
  lines.push("");

  for (const cmp of report.comparisons) {
    const itemBadge = cmp.passed ? c.green("PASS") : c.red("FAIL");
    const maskStr = cmp.maskedPixels > 0 ? ` (${cmp.maskedPixels.toLocaleString()} px masked)` : "";
    lines.push(
      `  • ${c.bold(cmp.key)} [${itemBadge}] diff=${cmp.diffPercent}% (max ${cmp.threshold}%)${maskStr} errors=${cmp.errorCount}`
    );
  }
  if (report.missingKeys.length > 0) {
    lines.push(`  ${c.red("Missing keys:")} ${report.missingKeys.join(", ")}`);
  }
  if (report.proofStripPath) lines.push(`\nProof strip PNG: ${report.proofStripPath}`);
  if (report.htmlReportPath) lines.push(`Interactive HTML: ${report.htmlReportPath}`);
  return lines.join("\n");
}

export function formatMatrixForConsole(report: MatrixReport): string {
  const lines: string[] = [];
  const badge = report.passed ? c.green("✓ PASS") : c.red("✕ FAIL");
  lines.push(
    `${c.bold("uiproof matrix")} ${badge} ${c.dim(`(${report.widths.map((w) => `${w}px`).join(", ")} · themes=${report.themes.join(",")} · ${report.durationMs}ms)`)}`
  );
  lines.push(`${c.cyan("🛡 Privacy Shield:")} ${report.privacySummary.summary}`);
  lines.push(
    `Breakpoints: ${report.breakpoints.filter((b) => b.passed).length}/${report.breakpoints.length} passed | Overflow: ${
      report.overflowBreakpointCount > 0 ? c.red(String(report.overflowBreakpointCount)) : "0"
    } | Touch <${report.touchTargetMinPx}px: ${
      report.smallTouchTargetCount > 0 ? c.yellow(String(report.smallTouchTargetCount)) : "0"
    } | WCAG AA: ${
      report.wcagContrastErrorCount > 0 ? c.red(String(report.wcagContrastErrorCount)) : "0"
    }`
  );
  lines.push("");

  for (const bp of report.breakpoints) {
    const bpBadge = !bp.passed
      ? c.red(`${bp.errorCount} ERR`)
      : bp.warningCount > 0
        ? c.yellow(`PASS (${bp.warningCount} WARN)`)
        : c.green("PASS");
    const ovStr = bp.hasHorizontalOverflow
      ? c.red(`overflow=+${bp.horizontalOverflowPx}px`)
      : c.green("overflow=0px");
    const touchStr = bp.touchTargetChecked
      ? bp.smallTouchTargetCount > 0
        ? c.yellow(`touch<${bp.touchTargetMinPx}px=${bp.smallTouchTargetCount}`)
        : c.green(`touch>=${bp.touchTargetMinPx}px`)
      : c.dim("pointer");
    lines.push(
      `  ${c.bold(`${bp.label.padEnd(6)} ${bp.category.padEnd(7)} (${bp.viewport.width}×${bp.viewport.height}, ${bp.theme})`)} [${bpBadge}] ${ovStr} ${touchStr} ${c.dim(`scrollW=${bp.scrollWidth}/${bp.innerWidth} CLS=${bp.clsScore.toFixed(3)}`)}`
    );
    for (const issue of bp.capture.issues) {
      const icon = issue.severity === "error" ? c.red("✕") : c.yellow("!");
      lines.push(`    ${icon} [${issue.kind}] ${c.bold(issue.selector)} — ${issue.summary}`);
      lines.push(`      ${c.dim(`fix: ${issue.fixHint}`)}`);
    }
  }

  lines.push("");
  if (report.htmlReportPath) lines.push("Proof Studio · " + report.htmlReportPath);
  if (report.proofSheetPath) {
    lines.push(`Responsive Matrix Proof Sheet PNG: ${report.proofSheetPath}`);
  }
  lines.push(
    `Summary: ${report.errorCount} error(s), ${report.warningCount} warning(s) across ${report.breakpoints.length} breakpoint capture(s).`
  );
  return lines.join("\n");
}
