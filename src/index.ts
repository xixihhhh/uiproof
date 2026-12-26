export { UIPROOF_VERSION, DEFAULT_VIEWPORTS, NAMED_VIEWPORTS } from "./config.js";
export {
  loadConfigFile,
  normalizeTargetUrl,
  parseStepsOption,
  parseThemesOption,
  parseViewportsOption,
  formatStepLabel,
} from "./config.js";
export { launchBrowser, withBrowser, resolveChromiumExecutable, getBrowserLaunchArgs } from "./browser.js";
export {
  evaluateModalCentering,
  evaluateOverflowClipping,
  computeIntersectionArea,
  computeOverlapRatio,
} from "./checks/geometry.js";
export {
  PRIVACY_PATTERNS,
  redactSensitiveText,
  buildPrivacyAudit,
  mergePrivacyAudits,
} from "./privacy/patterns.js";
export { applyPrivacyShield } from "./privacy/shield.js";
export { WORST_CASE_STRINGS, runStressProbe } from "./stress/stress-probe.js";
export { comparePngBuffers } from "./visual/pixel-diff.js";
export { buildProofStripHtml, renderProofStripPng } from "./visual/compositor.js";
export { buildInteractiveHtmlReport, writeInteractiveHtmlReport } from "./visual/html-report.js";
export {
  estimateTokens,
  formatCheckForAgent,
  formatDiffForAgent,
} from "./format/agent-formatter.js";
export { formatCheckForConsole, formatDiffForConsole } from "./format/console-formatter.js";
export { renderPrGuide } from "./format/pr-guide.js";
export { runCheck, runCheckWithBrowser } from "./runner/check-runner.js";
export { runDiff } from "./runner/diff-runner.js";
export { createUiproofMcpServer, startMcpServer } from "./mcp/server.js";
export type * from "./types.js";
