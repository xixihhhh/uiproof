import fs from "node:fs";
import path from "node:path";
import type {
  BaselineCompareReport,
  CheckIssue,
  CheckReport,
  DiffReport,
  MatrixReport,
  SuiteReport,
} from "../types.js";
import {
  formatBaselineCompareForAgent,
  formatCheckForAgent,
  formatDiffForAgent,
  formatMatrixForAgent,
  formatSuiteForAgent,
} from "./agent-formatter.js";

export type AnyProofReport =
  | DiffReport
  | CheckReport
  | SuiteReport
  | BaselineCompareReport
  | MatrixReport;

export interface PrMarkdownOptions {
  title?: string;
  artifactName?: string;
}

function isDiffReport(r: AnyProofReport): r is DiffReport {
  return "comparisons" in r && "beforeTarget" in r && "afterTarget" in r;
}

function isBaselineCompareReport(r: AnyProofReport): r is BaselineCompareReport {
  return "baselineDir" in r && "threshold" in r && "integrityPassed" in r;
}

function isSuiteReport(r: AnyProofReport): r is SuiteReport {
  return "routes" in r && "routeCount" in r;
}

function isMatrixReport(r: AnyProofReport): r is MatrixReport {
  return "breakpoints" in r && "widths" in r && "touchTargetMinPx" in r;
}

function countByKind(issues: CheckIssue[], kind: CheckIssue["kind"]): number {
  return issues.filter((i) => i.kind === kind && i.severity === "error").length;
}

function escapeCell(text: string): string {
  return text.replaceAll("|", "\\|").replaceAll("\n", " ");
}

/**
 * Generates a crisp, Post-PixelLeak-compliant PR_PROOF.md Markdown summary.
 * Contains no external image embeds. Check targets, selectors and text before sharing.
 */
export function generatePrMarkdown(
  report: AnyProofReport,
  options: PrMarkdownOptions = {}
): string {
  const verdict = report.passed ? "PASS" : "FAIL";
  const badge = report.passed ? "✅ PASS" : "❌ FAIL";
  const heading = options.title || `uiproof Visual & Accessibility Proof Gate — ${badge}`;
  const artifactRef = options.artifactName || "uiproof-proof-artifacts";

  const lines: string[] = [
    `## ${heading}`,
    "",
    `> **Verdict:** \`${verdict}\` · **uiproof** \`v${report.version}\` · **Privacy Shield:** \`${report.privacySummary.summary}\``,
    "",
  ];

  if (isDiffReport(report)) {
    const afterAllIssues = report.comparisons.flatMap((c) => c.after.issues);
    const beforeAllIssues = report.comparisons.flatMap((c) => c.before.issues);
    const wcagBefore = countByKind(beforeAllIssues, "wcag-contrast");
    const wcagAfter = countByKind(afterAllIssues, "wcag-contrast");
    const focusBefore = countByKind(beforeAllIssues, "keyboard-focus");
    const focusAfter = countByKind(afterAllIssues, "keyboard-focus");
    const fontAfter = countByKind(afterAllIssues, "font-load");

    lines.push(
      "### Summary Deltas",
      "",
      "| Metric | Result |",
      "| :--- | :--- |",
      `| Verified Fixed | **${report.totalFixed}** |`,
      `| Remaining / New Regressions | **${report.totalRemaining + report.totalNew}** |`,
      `| Average Pixel Delta | \`${report.overallDiffPercent}%\` |`,
      `| WCAG 2.1 AA Contrast | ${wcagBefore} → **${wcagAfter}** (${wcagAfter === 0 ? "PASS" : "FAIL"}) |`,
      `| Keyboard Focus & Sticky Occlusion | ${focusBefore} → **${focusAfter}** (${focusAfter === 0 ? "PASS" : "FAIL"}) |`,
      `| Webfont Integrity | ${fontAfter === 0 ? "PASS (0 failed faces)" : `FAIL (${fontAfter} failed)`} |`,
      `| PII Redacted Before Capture | **${report.privacySummary.totalRedacted}** (${escapeCell(report.privacySummary.summary)}) |`,
      "",
      "### Viewport & Checkpoint Breakdown",
      "",
      "| Viewport | Checkpoint / Step | Pixel Diff | Errors (Before → After) | WCAG AA | Focus | CLS |",
      "| :--- | :--- | :---: | :---: | :---: | :---: | :---: |"
    );

    for (const cmp of report.comparisons) {
      const bErr = cmp.before.issues.filter((i) => i.severity === "error").length;
      const aErr = cmp.after.issues.filter((i) => i.severity === "error").length;
      const aWcag = countByKind(cmp.after.issues, "wcag-contrast");
      const aFocus = countByKind(cmp.after.issues, "keyboard-focus");
      const stepLabel = cmp.checkpointName ? `${cmp.checkpointName} (${cmp.stepLabel})` : cmp.stepLabel;
      lines.push(
        `| \`${cmp.viewport.name}\` ${cmp.viewport.width}×${cmp.viewport.height} (${cmp.theme}) | ${escapeCell(stepLabel)} | \`${cmp.diffPercent}%\` | ${bErr} → **${aErr}** | ${aWcag === 0 ? "✅" : `❌ ${aWcag}`} | ${aFocus === 0 ? "✅" : `❌ ${aFocus}`} | \`${cmp.before.clsScore.toFixed(3)} → ${cmp.after.clsScore.toFixed(3)}\` |`
      );
    }

    const fixedAll = report.comparisons.flatMap((c) => c.fixedIssues);
    const openAll = report.comparisons.flatMap((c) => [...c.remainingIssues, ...c.newIssues]);
    if (fixedAll.length > 0 || openAll.length > 0) {
      lines.push(
        "",
        "### Findings Ledger",
        "",
        "| Status | Probe | Selector | Finding |",
        "| :---: | :--- | :--- | :--- |"
      );
      const seen = new Set<string>();
      for (const issue of openAll) {
        const k = `OPEN|${issue.kind}|${issue.selector}`;
        if (seen.has(k)) continue;
        seen.add(k);
        lines.push(`| ❌ OPEN | \`${issue.kind}\` | \`${escapeCell(issue.selector)}\` | ${escapeCell(issue.summary)} |`);
      }
      for (const issue of fixedAll) {
        const k = `FIXED|${issue.kind}|${issue.selector}`;
        if (seen.has(k)) continue;
        seen.add(k);
        lines.push(`| ✅ FIXED | \`${issue.kind}\` | \`${escapeCell(issue.selector)}\` | ${escapeCell(issue.summary)} |`);
      }
    }

    lines.push(
      "",
      "<details>",
      "<summary>Low-Token Agent Fix / Verification Payload (&lt;400 tokens)</summary>",
      "",
      "```text",
      formatDiffForAgent(report, 380),
      "```",
      "",
      "</details>"
    );
  } else if (isBaselineCompareReport(report)) {
    lines.push(
      "### Golden Baseline Comparison",
      "",
      "| Metric | Result |",
      "| :--- | :--- |",
      `| Baseline Name | \`${escapeCell(report.name)}\` |`,
      `| Allowed Threshold | \`<= ${report.threshold}%\` |`,
      `| Average Pixel Delta | \`${report.overallDiffPercent}%\` |`,
      `| Visual Failures | **${report.failedVisualCount}** / ${report.totalEntries} |`,
      `| Probe Errors (Geometry / WCAG / Focus / Fonts) | **${report.errorCount}** |`,
      `| SHA-256 Manifest Integrity | ${report.integrityPassed ? "✅ Verified" : "❌ Mismatch"} |`,
      `| PII Redacted Before Capture | **${report.privacySummary.totalRedacted}** |`,
      "",
      "| Snapshot Key | Viewport | Pixel Diff | Masked Px | Probe Errors | Status |",
      "| :--- | :--- | :---: | :---: | :---: | :---: |"
    );
    for (const cmp of report.comparisons) {
      lines.push(
        `| \`${escapeCell(cmp.key)}\` | ${cmp.viewport.width}×${cmp.viewport.height} (${cmp.theme}) | \`${cmp.diffPercent}%\` | ${cmp.maskedPixels.toLocaleString()} | ${cmp.errorCount} | ${cmp.passed ? "✅ PASS" : "❌ FAIL"} |`
      );
    }

    lines.push(
      "",
      "<details>",
      "<summary>Low-Token Agent Payload (&lt;400 tokens)</summary>",
      "",
      "```text",
      formatBaselineCompareForAgent(report, 380),
      "```",
      "",
      "</details>"
    );
  } else if (isSuiteReport(report)) {
    const allIssues = report.routes.flatMap((r) => r.captures.flatMap((c) => c.issues));
    const wcagErrs = countByKind(allIssues, "wcag-contrast");
    const focusErrs = countByKind(allIssues, "keyboard-focus");
    const fontErrs = countByKind(allIssues, "font-load");

    lines.push(
      "### Declarative Suite Summary",
      "",
      "| Route | Captures | Errors | Warnings | WCAG AA | Focus | Fonts | Status |",
      "| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |"
    );
    for (const route of report.routes) {
      const rIssues = route.captures.flatMap((c) => c.issues);
      const rw = countByKind(rIssues, "wcag-contrast");
      const rf = countByKind(rIssues, "keyboard-focus");
      const rfn = countByKind(rIssues, "font-load");
      lines.push(
        `| \`${escapeCell(route.routeName)}\` | ${route.captures.length} | **${route.errorCount}** | ${route.warningCount} | ${rw === 0 ? "✅" : `❌ ${rw}`} | ${rf === 0 ? "✅" : `❌ ${rf}`} | ${rfn === 0 ? "✅" : `❌ ${rfn}`} | ${route.passed ? "✅ PASS" : "❌ FAIL"} |`
      );
    }
    lines.push(
      "",
      `Totals: **${report.routeCount}** routes · **${report.captureCount}** captures · **${wcagErrs}** WCAG errors · **${focusErrs}** focus errors · **${fontErrs}** font errors · **${report.privacySummary.totalRedacted}** PII redactions.`,
      "",
      "<details>",
      "<summary>Low-Token Agent Repair Payload (&lt;400 tokens)</summary>",
      "",
      "```text",
      formatSuiteForAgent(report, 380),
      "```",
      "",
      "</details>"
    );
  } else if (isMatrixReport(report)) {
    lines.push(
      "### Responsive Breakpoint Matrix",
      "",
      "| Breakpoint | Category | Theme | Scroll / Inner Width | Overflow | Touch Targets | WCAG AA | Status |",
      "| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |"
    );
    for (const bp of report.breakpoints) {
      const ovCell = bp.hasHorizontalOverflow ? `❌ +${bp.horizontalOverflowPx}px` : "✅ 0px";
      const touchCell = !bp.touchTargetChecked
        ? "—"
        : bp.smallTouchTargetCount === 0
          ? `✅ >=${bp.touchTargetMinPx}px`
          : `⚠️ ${bp.smallTouchTargetCount} <${bp.touchTargetMinPx}px`;
      const wcagCell =
        bp.wcagContrastErrors === 0
          ? "✅"
          : bp.darkModeContrastFailures > 0
            ? `❌ ${bp.wcagContrastErrors} (dark)`
            : `❌ ${bp.wcagContrastErrors}`;
      lines.push(
        `| \`${escapeCell(bp.label)}\` (${bp.viewport.width}×${bp.viewport.height}) | ${bp.category} | \`${bp.theme}\` | \`${bp.scrollWidth} / ${bp.innerWidth}\` | ${ovCell} | ${touchCell} | ${wcagCell} | ${bp.passed ? "✅ PASS" : "❌ FAIL"} |`
      );
    }
    lines.push(
      "",
      `Totals: **${report.breakpoints.filter((b) => b.passed).length}/${report.breakpoints.length}** breakpoints passed · **${report.overflowBreakpointCount}** overflow(s) · **${report.smallTouchTargetCount}** touch targets <${report.touchTargetMinPx}px · **${report.wcagContrastErrorCount}** WCAG AA (${report.darkModeContrastFailureCount} dark-mode) · **${report.privacySummary.totalRedacted}** PII redacted.`,
      "",
      "<details>",
      "<summary>Low-Token Agent Repair Payload (&lt;400 tokens)</summary>",
      "",
      "```text",
      formatMatrixForAgent(report, 380),
      "```",
      "",
      "</details>"
    );
  } else {
    const allIssues = report.captures.flatMap((c) => c.issues);
    const wcagErrs = countByKind(allIssues, "wcag-contrast");
    const focusErrs = countByKind(allIssues, "keyboard-focus");
    const fontErrs = countByKind(allIssues, "font-load");
    const darkContrastErrs = report.darkModeContrastFailureCount ?? 0;

    if (report.themeResults && report.themeResults.length > 1) {
      lines.push(
        "### Dual-Theme Summary (`prefers-color-scheme`)",
        "",
        "| Theme | Captures | Errors | Warnings | WCAG AA Contrast | Status |",
        "| :--- | :---: | :---: | :---: | :---: | :---: |"
      );
      for (const tr of report.themeResults) {
        lines.push(
          `| \`${tr.theme}\` | ${tr.captureCount} | **${tr.errorCount}** | ${tr.warningCount} | ${
            tr.wcagContrastErrors === 0 ? "✅" : `❌ ${tr.wcagContrastErrors}`
          } | ${tr.passed ? "✅ PASS" : "❌ FAIL"} |`
        );
      }
      lines.push("");
    }

    lines.push(
      "### Verification Summary",
      "",
      "| Viewport | Checkpoint / Step | Errors | Warnings | WCAG AA | Focus | Fonts | CLS |",
      "| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |"
    );
    for (const cap of report.captures) {
      const errs = cap.issues.filter((i) => i.severity === "error").length;
      const warns = cap.issues.filter((i) => i.severity === "warning").length;
      const cw = countByKind(cap.issues, "wcag-contrast");
      const cf = countByKind(cap.issues, "keyboard-focus");
      const cfn = countByKind(cap.issues, "font-load");
      lines.push(
        `| \`${cap.viewport.name}\` ${cap.viewport.width}×${cap.viewport.height} (${cap.theme}) | ${escapeCell(cap.checkpointName ?? cap.stepLabel)} | **${errs}** | ${warns} | ${cw === 0 ? "✅" : `❌ ${cw}`} | ${cf === 0 ? "✅" : `❌ ${cf}`} | ${cfn === 0 ? "✅" : `❌ ${cfn}`} | \`${cap.clsScore.toFixed(3)}\` |`
      );
    }
    lines.push(
      "",
      `Totals: **${report.errorCount}** errors · **${wcagErrs}** WCAG AA${darkContrastErrs > 0 ? ` (**${darkContrastErrs}** dark-mode)` : ""} · **${focusErrs}** keyboard-focus · **${fontErrs}** webfont · **${report.privacySummary.totalRedacted}** PII redacted before capture.`,
      "",
      "<details>",
      "<summary>Low-Token Agent Repair Payload (&lt;400 tokens)</summary>",
      "",
      "```text",
      formatCheckForAgent(report, 380),
      "```",
      "",
      "</details>"
    );
  }

  const snapshots = isDiffReport(report) ? report.comparisons.map(c => c.after)
    : isBaselineCompareReport(report) ? report.comparisons
    : isSuiteReport(report) ? report.routes.flatMap(r => r.captures)
    : isMatrixReport(report) ? report.breakpoints.map(b => b.capture)
    : report.captures;
  const measured = snapshots.filter(c => c.vitals);
  if (measured.length) {
    lines.push("", "### Web Vitals", "",
      "| Capture | CLS / limit | Largest shift source | LCP | Long tasks |",
      "| :--- | :---: | :--- | ---: | ---: |");
    for (const cap of measured) {
      const v = cap.vitals!;
      const source = v.shifts[0]?.sources[0];
      const label = [cap.routeName, cap.viewport.name, cap.theme, cap.checkpointName].filter(Boolean).join(" · ");
      const moved = source ? `${escapeCell(source.selector)} (Δx ${source.dx}px, Δy ${source.dy}px)` : "—";
      lines.push(`| ${escapeCell(label)} | ${v.cls > v.maxCls ? "**FAIL** " : ""}${v.cls.toFixed(5)} / ${v.maxCls} | ${moved} | ${v.lcpMs === null ? "—" : Math.round(v.lcpMs) + " ms"} | ${v.supported.includes("longtask") ? v.longTasks.count : "—"} |`);
    }
  }

  lines.push(
    "",
    "### Post-PixelLeak Artifact Handling",
    "",
    `- The action uploads counts only by default (artifact prefix: \`${artifactRef}\`).`,
    "- Full reports require explicit opt-in. Repository readers can download workflow artifacts.",
    "- Check screenshots, page content, targets and local paths before sharing.",
    ""
  );

  return lines.join("\n");
}

export function writePrMarkdown(
  report: AnyProofReport,
  outputPath: string,
  options: PrMarkdownOptions = {}
): string {
  const absOut = path.resolve(outputPath);
  fs.mkdirSync(path.dirname(absOut), { recursive: true });
  fs.writeFileSync(absOut, generatePrMarkdown(report, options), "utf8");
  return absOut;
}
