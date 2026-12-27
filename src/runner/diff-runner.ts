import fs from "node:fs";
import path from "node:path";
import { withBrowser } from "../browser.js";
import { DEFAULT_VIEWPORTS, UIPROOF_VERSION } from "../config.js";
import { mergePrivacyAudits } from "../privacy/patterns.js";
import type {
  CheckIssue,
  DiffOptions,
  DiffReport,
  ThemeMode,
  ViewportDiffResult,
} from "../types.js";
import { renderProofStripPng } from "../visual/compositor.js";
import { writeInteractiveHtmlReport } from "../visual/html-report.js";
import { comparePngBuffers } from "../visual/pixel-diff.js";
import { runCheckWithBrowser } from "./check-runner.js";

function issueKey(issue: CheckIssue): string {
  return `${issue.kind}::${issue.selector}::${String(issue.metrics?.focusIssueType ?? "")}`;
}

export async function runDiff(options: DiffOptions): Promise<DiffReport> {
  const outDir = options.outDir ? path.resolve(options.outDir) : path.resolve(".uiproof");
  fs.mkdirSync(outDir, { recursive: true });

  const viewports = options.viewports?.length ? options.viewports : DEFAULT_VIEWPORTS;
  const themes: ThemeMode[] = options.themes?.length ? options.themes : ["light"];
  const pixelThreshold = options.pixelThreshold ?? 0.12;

  return withBrowser({ executablePath: options.executablePath }, async (browser) => {
    const sharedOpts = {
      viewports,
      themes,
      steps: options.steps,
      auth: options.auth,
      privacy: options.privacy,
      maskCurrency: options.maskCurrency,
      redactSelectors: options.redactSelectors,
      maskSelectors: options.maskSelectors,
      probes: options.probes,
      stress: options.stress,
      stressSelectors: options.stressSelectors,
      centerSelectors: options.centerSelectors,
      outDir,
      saveScreenshots: true,
      timeoutMs: options.timeoutMs,
      clsThreshold: options.clsThreshold,
      maxCls: options.maxCls,
      vitals: options.vitals,
      vitalsWaitMs: options.vitalsWaitMs,
      centerTolerancePx: options.centerTolerancePx,
      baseDir: options.baseDir,
    };

    const beforeReport = await runCheckWithBrowser(
      browser,
      { ...sharedOpts, target: options.before },
      "before"
    );
    const afterReport = await runCheckWithBrowser(
      browser,
      { ...sharedOpts, target: options.after },
      "after"
    );

    const comparisons: ViewportDiffResult[] = [];
    let totalFixed = 0;
    let totalRemaining = 0;
    let totalNew = 0;
    let diffSum = 0;

    const pairCount = Math.min(beforeReport.captures.length, afterReport.captures.length);
    for (let i = 0; i < pairCount; i++) {
      const before = beforeReport.captures[i]!;
      const after = afterReport.captures[i]!;

      const beforeBuf = Buffer.from(before.screenshotBase64 ?? "", "base64");
      const afterBuf = Buffer.from(after.screenshotBase64 ?? "", "base64");
      const combinedMasks = [...(before.maskRegions ?? []), ...(after.maskRegions ?? [])];
      const px = comparePngBuffers(beforeBuf, afterBuf, pixelThreshold, combinedMasks);

      const cpSlug = before.checkpointName ? `-${before.checkpointName.replace(/[^a-z0-9_-]+/gi, "-")}` : "";
      const diffImagePath = path.resolve(
        outDir,
        `diff-${before.viewport.name}-${before.theme}${cpSlug}.png`
      );
      fs.writeFileSync(diffImagePath, px.diffPngBuffer);

      const beforeErrors = before.issues.filter((e) => e.severity === "error");
      const afterErrors = after.issues.filter((e) => e.severity === "error");

      const beforeMap = new Map(beforeErrors.map((e) => [issueKey(e), e]));
      const afterMap = new Map(afterErrors.map((e) => [issueKey(e), e]));

      const fixedIssues: CheckIssue[] = [];
      const remainingIssues: CheckIssue[] = [];
      const newIssues: CheckIssue[] = [];

      for (const [k, issue] of beforeMap.entries()) {
        if (afterMap.has(k)) {
          remainingIssues.push(afterMap.get(k)!);
        } else {
          fixedIssues.push(issue);
        }
      }
      for (const [k, issue] of afterMap.entries()) {
        if (!beforeMap.has(k)) {
          newIssues.push(issue);
        }
      }

      totalFixed += fixedIssues.length;
      totalRemaining += remainingIssues.length;
      totalNew += newIssues.length;
      diffSum += px.diffPercent;

      comparisons.push({
        routeName: before.routeName,
        checkpointName: before.checkpointName,
        viewport: before.viewport,
        theme: before.theme,
        stepLabel: before.stepLabel,
        before,
        after,
        diffPixels: px.diffPixels,
        totalPixels: px.totalPixels,
        maskedPixels: px.maskedPixels,
        diffPercent: px.diffPercent,
        diffImageBase64: px.diffPngBuffer.toString("base64"),
        diffImagePath,
        fixedIssues,
        remainingIssues,
        newIssues,
      });
    }

    const overallDiffPercent = comparisons.length
      ? Number((diffSum / comparisons.length).toFixed(2))
      : 0;

    const privacySummary = mergePrivacyAudits(afterReport.captures.map((c) => c.privacy));

    const report: DiffReport = {
      tool: "uiproof",
      version: UIPROOF_VERSION,
      timestamp: new Date().toISOString(),
      beforeTarget: options.before,
      afterTarget: options.after,
      passed: totalRemaining === 0 && totalNew === 0,
      overallDiffPercent,
      totalFixed,
      totalRemaining,
      totalNew,
      privacySummary,
      comparisons,
    };

    const proofStripTarget = options.proofStripPath ?? path.resolve(outDir, "proof-strip.png");
    const htmlReportTarget = options.htmlReportPath ?? path.resolve(outDir, "report.html");

    report.proofStripPath = await renderProofStripPng(
      browser,
      report,
      proofStripTarget,
      options.title
    );
    report.htmlReportPath = writeInteractiveHtmlReport(report, htmlReportTarget, options.title);

    return report;
  });
}
