import type {
  BaselineCompareReport,
  CheckIssue,
  CheckReport,
  DiffReport,
  MatrixReport,
  SuiteReport,
  ScenarioCapture,
} from "../types.js";

/**
 * Rough token estimator (~4 chars per token for compact ASCII/JSON output).
 */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

function vitalsLine(captures: ScenarioCapture[]): string[] {
  const worst = captures.filter(c => c.vitals).sort((a, b) => b.clsScore - a.clsScore)[0];
  if (!worst?.vitals) return [];
  const v = worst.vitals;
  return [`VITALS ${worst.viewport.name}/${worst.theme} CLS=${v.cls.toFixed(5)}/${v.maxCls} LCP=${v.lcpMs === null ? "n/a" : Math.round(v.lcpMs) + "ms"} longTasks=${v.longTasks.count}`];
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
    "occludedByHeader",
    "ratio",
    "requiredRatio",
    "fgHex",
    "bgHex",
    "darkModeContrastFailure",
    "failedFamily",
    "clsScore",
    "threshold",
    "minDimPx",
    "requiredPx",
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

const KIND_PRIORITY: Record<CheckIssue["kind"], number> = {
  "modal-centering": 1,
  "horizontal-overflow": 2,
  "pointer-occlusion": 3,
  "wcag-contrast": 4,
  "keyboard-focus": 5,
  "font-load": 6,
  "overflow-clipping": 7,
  "broken-media": 8,
  "runtime-error": 9,
  cls: 0,
  "dark-text-missing": 1,
  "touch-target-or-overlap": 11,
  "stress-regression": 12,
};

function orderDistinctKindsFirst<T extends { issue: CheckIssue }>(items: T[]): T[] {
  const sorted = [...items].sort(
    (a, b) => (KIND_PRIORITY[a.issue.kind] ?? 99) - (KIND_PRIORITY[b.issue.kind] ?? 99)
  );
  const firstPerKind: T[] = [];
  const extras: T[] = [];
  const seenKinds = new Set<string>();
  for (const item of sorted) {
    if (!seenKinds.has(item.issue.kind)) {
      seenKinds.add(item.issue.kind);
      firstPerKind.push(item);
    } else {
      extras.push(item);
    }
  }
  return [...firstPerKind, ...extras];
}

/**
 * Formats a CheckReport into an ultra-low-token (<400 tokens) structured repair payload
 * optimized for Claude Code, Codex, and Cursor to fix UI bugs in a single turn.
 */
export function formatCheckForAgent(report: CheckReport, maxTokenBudget = 380): string {
  const status = report.passed ? "PASS" : "FAIL";
  const darkWcag = report.darkModeContrastFailureCount ?? 0;
  const darkTag = darkWcag > 0 ? ` darkContrastFailures=${darkWcag}` : "";
  const lines: string[] = [
    `UIPROOF ${status} | errors=${report.errorCount} warnings=${report.warningCount}${darkTag} | target=${report.target}`,
    `PRIVACY: ${report.privacySummary.summary}`,
  ];
  lines.push(...vitalsLine(report.captures));
  if (report.themeResults && report.themeResults.length > 1) {
    const themeSummaryStr = report.themeResults
      .map(
        (t) =>
          `${t.theme}=${t.passed ? "PASS" : "FAIL"}(${t.errorCount}err${
            t.darkModeContrastFailures > 0 ? `,${t.darkModeContrastFailures}dark-wcag` : ""
          })`
      )
      .join(" ");
    lines.push(`THEMES: ${themeSummaryStr}`);
  }
  if (report.proofSheetPath) {
    lines.push(`PROOF_SHEET: ${report.proofSheetPath}`);
  }

  interface GroupedIssue {
    viewports: string[];
    issue: CheckIssue;
  }
  const grouped = new Map<string, GroupedIssue>();

  for (const cap of report.captures) {
    const cpPart = cap.checkpointName ? `@${cap.checkpointName}` : "";
    const vpTag = `${cap.viewport.name}${cpPart}(${cap.viewport.width}x${cap.viewport.height}${cap.theme === "dark" ? ",dark" : ""})`;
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
    lines.push("CHECKS: 0 geometric, WCAG AA, keyboard-focus, font, or runtime regressions detected.");
    return lines.join("\n").slice(0, maxTokenBudget * 4);
  }

  const ordered = orderDistinctKindsFirst(Array.from(grouped.values()));
  const maxChars = maxTokenBudget * 4;
  let emitted = 0;

  for (const { viewports, issue } of ordered) {
    const compactFix = issue.fixHint.length > 108 ? `${issue.fixHint.slice(0, 105)}...` : issue.fixHint;
    const omitCss = issue.kind === "wcag-contrast" || issue.kind === "font-load";
    const entry = [
      `- [${issue.severity.toUpperCase()}][${issue.kind}] ${viewports.join(",")} :: ${issue.selector}${formatMetricsCompact(issue.metrics)}${omitCss ? "" : formatCssCompact(issue.css)}`,
      `  fix: ${compactFix}`,
    ].join("\n");

    const candidate = [...lines, entry].join("\n");
    if (candidate.length > maxChars && emitted > 0) {
      const remaining = ordered.length - emitted;
      lines.push(
        `... +${remaining} more issue(s) truncated to stay within <400 token budget (run --json for full dump).`
      );
      break;
    }
    lines.push(entry);
    emitted++;
  }

  return lines.join("\n").slice(0, maxTokenBudget * 4);
}

/**
 * Formats a DiffReport into a compact (<400 tokens) verification/fix prompt for Coding Agents.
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
    const cp = cmp.checkpointName ? `@${cmp.checkpointName}` : "";
    const vpLine = `- ${cmp.viewport.name}${cp}(${cmp.viewport.width}x${cmp.viewport.height}) diff=${cmp.diffPercent}% fixed=${cmp.fixedIssues.length} remaining=${cmp.remainingIssues.length} new=${cmp.newIssues.length}`;
    if ([...lines, vpLine].join("\n").length > maxChars) break;
    lines.push(vpLine);

    const openOrdered = orderDistinctKindsFirst(
      [...cmp.remainingIssues, ...cmp.newIssues].map((issue) => ({ issue }))
    );
    for (const { issue: rem } of openOrdered.slice(0, 4)) {
      const l = `  OPEN  [${rem.kind}] ${rem.selector}${formatMetricsCompact(rem.metrics)}: ${rem.summary} -> ${rem.fixHint}`;
      if ([...lines, l].join("\n").length > maxChars) break;
      lines.push(l);
    }

    const fixedOrdered = orderDistinctKindsFirst(cmp.fixedIssues.map((issue) => ({ issue })));
    for (const { issue: fixed } of fixedOrdered.slice(0, 4)) {
      const l = `  FIXED [${fixed.kind}] ${fixed.selector}: ${fixed.summary}`;
      if ([...lines, l].join("\n").length > maxChars) break;
      lines.push(l);
    }
  }

  return lines.join("\n").slice(0, maxTokenBudget * 4);
}

/**
 * Formats a multi-route SuiteReport into a <400-token Coding Agent repair summary.
 */
export function formatSuiteForAgent(report: SuiteReport, maxTokenBudget = 380): string {
  const status = report.passed ? "PASS" : "FAIL";
  const lines: string[] = [
    `UIPROOF SUITE ${status} | routes=${report.routeCount} captures=${report.captureCount} errors=${report.errorCount} warnings=${report.warningCount}`,
    `PRIVACY: ${report.privacySummary.summary}`,
  ];

  lines.push(...vitalsLine(report.routes.flatMap(r => r.captures)));
  const maxChars = maxTokenBudget * 4;
  for (const route of report.routes) {
    const rLine = `- ROUTE ${route.routeName} [${route.passed ? "PASS" : "FAIL"}] captures=${route.captures.length} errors=${route.errorCount}`;
    if ([...lines, rLine].join("\n").length > maxChars) break;
    lines.push(rLine);

    const routeIssues = route.captures.flatMap((c) =>
      c.issues.map((issue) => ({
        tag: `${c.checkpointName ?? c.stepLabel}@${c.viewport.name}/${c.theme}`,
        issue,
      }))
    );
    const ordered = orderDistinctKindsFirst(routeIssues);
    for (const { tag, issue } of ordered.slice(0, 4)) {
      const l = `  [${issue.severity.toUpperCase()}][${issue.kind}] ${tag} :: ${issue.selector}${formatMetricsCompact(issue.metrics)} -> ${issue.fixHint}`;
      if ([...lines, l].join("\n").length > maxChars) {
        lines.push("... truncated to stay within <400 token budget.");
        return lines.join("\n").slice(0, maxTokenBudget * 4);
      }
      lines.push(l);
    }
  }

  return lines.join("\n").slice(0, maxTokenBudget * 4);
}

/**
 * Formats a BaselineCompareReport into a <400-token Coding Agent summary.
 */
export function formatBaselineCompareForAgent(
  report: BaselineCompareReport,
  maxTokenBudget = 380
): string {
  const status = report.passed ? "PASS" : "FAIL";
  const lines: string[] = [
    `UIPROOF BASELINE ${status} | name=${report.name} avgDiff=${report.overallDiffPercent}% (max ${report.threshold}%) | failedVisual=${report.failedVisualCount} errors=${report.errorCount}`,
    `PRIVACY: ${report.privacySummary.summary}`,
  ];
  if (!report.integrityPassed) {
    lines.push("INTEGRITY: SHA-256 mismatch detected in baseline manifest!");
  }
  if (report.missingKeys.length > 0) {
    lines.push(`MISSING_KEYS: ${report.missingKeys.join(", ")}`);
  }

  const maxChars = maxTokenBudget * 4;
  for (const cmp of report.comparisons) {
    const badge = cmp.passed ? "PASS" : "FAIL";
    const maskPart = cmp.maskedPixels > 0 ? ` maskedPx=${cmp.maskedPixels}` : "";
    const l = `- [${badge}] ${cmp.key} diff=${cmp.diffPercent}% (<= ${cmp.threshold}%)${maskPart} errors=${cmp.errorCount} sha256=${cmp.currentSha256.slice(0, 10)}`;
    if ([...lines, l].join("\n").length > maxChars) break;
    lines.push(l);
    for (const iss of cmp.issues.filter((i) => i.severity === "error").slice(0, 2)) {
      const il = `  [${iss.kind}] ${iss.selector}: ${iss.summary}`;
      if ([...lines, il].join("\n").length > maxChars) break;
      lines.push(il);
    }
  }

  return lines.join("\n").slice(0, maxTokenBudget * 4);
}

/**
 * Formats a MatrixReport into a compact (<400 tokens) structured repair payload for Coding Agents.
 */
export function formatMatrixForAgent(report: MatrixReport, maxTokenBudget = 380): string {
  const status = report.passed ? "PASS" : "FAIL";
  const darkTag =
    report.darkModeContrastFailureCount > 0
      ? ` darkContrast=${report.darkModeContrastFailureCount}`
      : "";
  const lines: string[] = [
    `UIPROOF MATRIX ${status} | widths=${report.widths.join(",")} themes=${report.themes.join(",")} | errors=${report.errorCount} warnings=${report.warningCount} overflow=${report.overflowBreakpointCount} touch<${report.touchTargetMinPx}=${report.smallTouchTargetCount} wcag=${report.wcagContrastErrorCount}${darkTag}`,
    `PRIVACY: ${report.privacySummary.summary}`,
  ];
  if (report.proofSheetPath) {
    lines.push(`PROOF_SHEET: ${report.proofSheetPath}`);
  }

  const maxChars = maxTokenBudget * 4;
  for (const bp of report.breakpoints) {
    const badge = !bp.passed ? "FAIL" : bp.warningCount > 0 ? "WARN" : "PASS";
    const touchPart = bp.touchTargetChecked ? ` touch<${bp.touchTargetMinPx}=${bp.smallTouchTargetCount}` : "";
    const darkPart = bp.darkModeContrastFailures > 0 ? ` darkWcag=${bp.darkModeContrastFailures}` : "";
    const bpLine = `- [${badge}] ${bp.label}(${bp.category},${bp.theme}) scrollW=${bp.scrollWidth}/${bp.innerWidth} ov=+${bp.horizontalOverflowPx}px${touchPart} wcag=${bp.wcagContrastErrors}${darkPart}`;
    if ([...lines, bpLine].join("\n").length > maxChars) break;
    lines.push(bpLine);
  }

  const allItems = report.breakpoints.flatMap((bp) =>
    bp.capture.issues.map((issue) => ({
      tag: `${bp.label}${bp.theme === "dark" ? ",dark" : ""}`,
      issue,
    }))
  );
  const dedup = new Map<string, { tags: string[]; issue: CheckIssue }>();
  for (const item of allItems) {
    const key = `${item.issue.kind}|${item.issue.selector}|${item.issue.summary}`;
    const existing = dedup.get(key);
    if (existing) {
      if (!existing.tags.includes(item.tag)) existing.tags.push(item.tag);
    } else {
      dedup.set(key, { tags: [item.tag], issue: item.issue });
    }
  }

  const ordered = orderDistinctKindsFirst(Array.from(dedup.values()));
  let emitted = 0;
  for (const { tags, issue } of ordered) {
    const compactFix =
      issue.fixHint.length > 96 ? `${issue.fixHint.slice(0, 93)}...` : issue.fixHint;
    const entry = `  [${issue.severity.toUpperCase()}][${issue.kind}] ${tags.join(",")} :: ${issue.selector}${formatMetricsCompact(issue.metrics)} -> ${compactFix}`;
    if ([...lines, entry].join("\n").length > maxChars && emitted > 0) {
      lines.push(`... +${ordered.length - emitted} more issue(s) truncated (<400 token budget; run --json).`);
      break;
    }
    lines.push(entry);
    emitted++;
  }

  return lines.join("\n").slice(0, maxTokenBudget * 4);
}
