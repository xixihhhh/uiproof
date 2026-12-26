export { UIPROOF_VERSION, DEFAULT_VIEWPORTS, NAMED_VIEWPORTS } from "./config.js";
export {
  loadConfigFile,
  resolveConfigFilePath,
  normalizeTargetUrl,
  resolveRouteTarget,
  parseStepsOption,
  parseThemesOption,
  parseViewportsOption,
  parseMaskOption,
  formatStepLabel,
} from "./config.js";
export {
  launchBrowser,
  withBrowser,
  resolveChromiumExecutable,
  getBrowserLaunchArgs,
} from "./browser.js";
export {
  evaluateModalCentering,
  evaluateOverflowClipping,
  computeIntersectionArea,
  computeOverlapRatio,
} from "./checks/geometry.js";
export {
  parseCssColor,
  compositeOver,
  rgbaToHex,
  relativeLuminance,
  contrastRatio,
  isWcagLargeText,
  evaluateContrast,
  runWcagContrastProbe,
} from "./checks/wcag.js";
export { runKeyboardFocusProbe } from "./checks/focus.js";
export { runFontLoadProbe } from "./checks/fonts.js";
export {
  PRIVACY_PATTERNS,
  redactSensitiveText,
  buildPrivacyAudit,
  mergePrivacyAudits,
} from "./privacy/patterns.js";
export { applyPrivacyShield, restorePrivacyShield } from "./privacy/shield.js";
export { WORST_CASE_STRINGS, runStressProbe } from "./stress/stress-probe.js";
export { comparePngBuffers } from "./visual/pixel-diff.js";
export { buildProofStripHtml, renderProofStripPng } from "./visual/compositor.js";
export { buildInteractiveHtmlReport, writeInteractiveHtmlReport } from "./visual/html-report.js";
export {
  estimateTokens,
  formatCheckForAgent,
  formatDiffForAgent,
  formatSuiteForAgent,
  formatBaselineCompareForAgent,
} from "./format/agent-formatter.js";
export {
  formatCheckForConsole,
  formatDiffForConsole,
  formatSuiteForConsole,
  formatBaselineManifestForConsole,
  formatBaselineUpdateForConsole,
  formatBaselineCompareForConsole,
} from "./format/console-formatter.js";
export { renderPrGuide } from "./format/pr-guide.js";
export { generatePrMarkdown, writePrMarkdown } from "./format/pr-markdown.js";
export {
  runCheck,
  runCheckWithBrowser,
  runCaptureWithBrowser,
  runCapturesForScenario,
} from "./runner/check-runner.js";
export { runDiff } from "./runner/diff-runner.js";
export { runSuite, runSuiteWithBrowser } from "./runner/suite-runner.js";
export {
  saveBaseline,
  compareBaseline,
  updateBaseline,
  listBaselines,
  loadBaselineManifest,
  resolveBaselineDir,
  buildBaselineEntryKey,
} from "./baseline/manager.js";
export { createUiproofMcpServer, startMcpServer } from "./mcp/server.js";
export type * from "./types.js";
