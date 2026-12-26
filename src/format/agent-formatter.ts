import type { CheckReport, DiffReport, CheckIssue } from "../types.js";

/**
 * Rough token estimator (~4 chars per token for compact ASCII/JSON output).
 */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

function formatCssCompact(css?: CheckIssue["css"]): string {
  if (!css) return "";
  const pairs = Object.entries(css)
    .filter(([, v]) => Boolean(v))
    .slice(0, 4)
    .map(([k, v]) => `${k}:${v}`);
  return pairs.length ? ` css={${pairs.join("; ")}}` : "";
}

function formatMetricsCompact(metrics?: CheckIssue["metrics"]): string {
  if (!metrics) return "";
  const keys = [
    "dx",
    "dy",
    "overflowPx",
    "clippedPx",
    "occludedBy",
    "clsScore",
    "minDimPx",
    "deltaOverflowPx",
    "transformConflict",
  ];
  const parts: string[] = [];
  for (const k of keys) {
    if (metrics[k] !== undefined) {
      parts.push(`${k}=${metrics[k]}`);
    }
  }
  return parts.length ? ` [${parts.join(" ")}]` : "";
}

/**
 * Formats a CheckReport into an ultra-low-token (<400 tokens) structured repair payload
 * optimized for Claude Code, Codex, and Cursor to fix UI bugs in a single turn.
 */
export function formatCheckForAgent(report: CheckReport, maxTokenBudget = 380): string {
  const status = report.passed ? "PASS" : "FAIL";
  const lines: string[] = [
    `UIPROOF ${status} | errors=${report.errorCount} warnings=${report.warningCount} | target=${report.target}`,
    `PRIVACY: ${report.privacySummary.summary}`,
  ];

  // Deduplicate identical issues across themes/viewports while noting which viewports failed
  interface GroupedIssue {
    viewports: string[];
    issue: CheckIssue;
  }
  const grouped = new Map<string, GroupedIssue>();

  for (const cap of report.captures) {
    const vpTag = `${cap.viewport.name}(${cap.viewport.width}x${cap.viewport.height}${cap.theme === "dark" ? ",dark" : ""})`;
    for (const issue of cap.issues) {
      const key = `${issue.kind}|${issue.selector}|${issue.summary}`;
      const existing = grouped.get(key);
      if (existing) {
        if (!existing.viewports.includes(vpTag)) existing.viewports.push(vpTag);
      } else {
        grouped.set(key, { viewports: [vpTag], issue });
      }
    }
  }

  if (grouped.size === 0) {
    lines.push("CHECKS: 0 geometric/runtime regressions detected across all viewports.");
    return lines.join("\n");
  }

  // Prioritize one issue from each distinct check kind first so agents see every bug class inside <400 tokens
  const allGrouped = Array.from(grouped.values());
  const firstPerKind: GroupedIssue[] = [];
  const extras: GroupedIssue[] = [];
  const seenKinds = new Set<string>();
  for (const item of allGrouped) {
    if (!seenKinds.has(item.issue.kind)) {
      seenKinds.add(item.issue.kind);
      firstPerKind.push(item);
    } else {
      extras.push(item);
    }
  }
  const ordered = [...firstPerKind, ...extras];

  const maxChars = maxTokenBudget * 4;
  let emitted = 0;
  for (const { viewports, issue } of ordered) {
    const entry = [
      `- [${issue.severity.toUpperCase()}][${issue.kind}] ${viewports.join(",")} :: ${issue.selector}${formatMetricsCompact(issue.metrics)}${formatCssCompact(issue.css)}`,
      `  cause: ${issue.summary}`,
      `  fix: ${issue.fixHint}`,
    ].join("\n");

    const candidate = [...lines, entry].join("\n");
    if (candidate.length > maxChars && emitted > 0) {
      const remaining = ordered.length - emitted;
      lines.push(`... +${remaining} more issue(s) truncated to stay within <400 token budget (run --json for full dump).`);
      break;
    }
    lines.push(entry);
    emitted++;
  }

  return lines.join("\n");
}

/**
 * Formats a DiffReport into a compact (<400 tokens) verification summary for Coding Agents.
 */
export function formatDiffForAgent(report: DiffReport, maxTokenBudget = 380): string {
  const status = report.passed ? "PASS" : "FAIL";
  const lines: string[] = [
    `UIPROOF DIFF ${status} | fixed=${report.totalFixed} remaining=${report.totalRemaining} new=${report.totalNew} | pixelDiff=${report.overallDiffPercent}%`,
    `PRIVACY: ${report.privacySummary.summary}`,
  ];
  if (report.proofStripPath) lines.push(`PROOF_STRIP: ${report.proofStripPath}`);
  if (report.htmlReportPath) lines.push(`HTML_REPORT: ${report.htmlReportPath}`);

  const maxChars = maxTokenBudget * 4;
  for (const cmp of report.comparisons) {
    const vpLine = `- ${cmp.viewport.name}(${cmp.viewport.width}x${cmp.viewport.height}) diff=${cmp.diffPercent}% fixed=${cmp.fixedIssues.length} remaining=${cmp.remainingIssues.length} new=${cmp.newIssues.length}`;
    if ([...lines, vpLine].join("\n").length > maxChars) break;
    lines.push(vpLine);
    for (const fixed of cmp.fixedIssues.slice(0, 3)) {
      const l = `  FIXED [${fixed.kind}] ${fixed.selector}: ${fixed.summary}`;
      if ([...lines, l].join("\n").length > maxChars) break;
      lines.push(l);
    }
    for (const rem of [...cmp.remainingIssues, ...cmp.newIssues].slice(0, 3)) {
      const l = `  OPEN  [${rem.kind}] ${rem.selector}: ${rem.summary} -> ${rem.fixHint}`;
      if ([...lines, l].join("\n").length > maxChars) break;
      lines.push(l);
    }
  }

  return lines.join("\n");
}
