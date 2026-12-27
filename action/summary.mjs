// Only values constructed here may cross into the public artifact or step summary.
// Never spread a report or echo a target, selector, path, message or Markdown field.
function count(value) {
  if (!Number.isSafeInteger(value) || value < 0 || value > 1_000_000) {
    throw new Error("Invalid count");
  }
  return value;
}

function length(items) {
  if (!Array.isArray(items)) throw new Error("Expected a list");
  return count(items.length);
}

export function publicCounts(mode, report, status) {
  if (report.tool !== "uiproof" || ![0, 1].includes(status) || report.passed !== (status === 0)) {
    throw new Error("No consistent gate result");
  }
  const result = { redactions: count(report.privacySummary.totalRedacted) };
  if (mode === "diff") {
    result.comparisons = length(report.comparisons);
    result.fixed = count(report.totalFixed);
    result.remaining = count(report.totalRemaining);
    result.newIssues = count(report.totalNew);
    if (!result.comparisons) throw new Error("No comparisons");
  } else {
    result.errors = count(report.errorCount);
    if (mode === "baseline-compare") {
      result.comparisons = length(report.comparisons);
      result.visualFailures = count(report.failedVisualCount);
      result.missing = length(report.missingKeys);
      result.extra = length(report.extraKeys);
      if (!result.comparisons && !result.missing && !result.extra) throw new Error("No baseline data");
    } else {
      result.warnings = count(report.warningCount);
      if (mode === "check") result.captures = length(report.captures);
      if (mode === "matrix") result.breakpoints = length(report.breakpoints);
      if (mode === "suite") {
        result.routes = count(report.routeCount);
        result.captures = count(report.captureCount);
      }
      if (!result.captures && !result.breakpoints) throw new Error("No measurements");
    }
  }
  return result;
}
