export type ThemeMode = "light" | "dark";

export interface ViewportSpec {
  name: string;
  width: number;
  height: number;
  isMobile?: boolean;
  deviceScaleFactor?: number;
}

export interface CookieSpec {
  name: string;
  value: string;
  url?: string;
  domain?: string;
  path?: string;
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: "Strict" | "Lax" | "None";
  expires?: number;
}

export interface AuthConfig {
  cookies?: CookieSpec[];
  headers?: Record<string, string>;
  localStorage?: Record<string, string>;
  storageState?: string;
}

export interface ProbeFlags {
  wcagContrast?: boolean;
  keyboardFocus?: boolean;
  fontLoad?: boolean;
}

export type StepAction =
  | { type: "click"; selector: string; waitAfterMs?: number; label?: string }
  | { type: "dblclick"; selector: string; waitAfterMs?: number; label?: string }
  | { type: "fill"; selector: string; value: string; waitAfterMs?: number; label?: string }
  | { type: "select"; selector: string; value: string | string[]; waitAfterMs?: number; label?: string }
  | { type: "hover"; selector: string; waitAfterMs?: number; label?: string }
  | { type: "press"; key: string; selector?: string; waitAfterMs?: number; label?: string }
  | { type: "scroll"; selector?: string; x?: number; y?: number; waitAfterMs?: number; label?: string }
  | { type: "wait"; ms: number; label?: string }
  | { type: "waitForTimeout"; ms: number; label?: string }
  | { type: "waitForSelector"; selector: string; timeoutMs?: number; label?: string }
  | {
      type: "checkpoint";
      name: string;
      label?: string;
      centerSelectors?: string[];
      maskSelectors?: string[];
    };

export type CheckKind =
  | "horizontal-overflow"
  | "modal-centering"
  | "overflow-clipping"
  | "pointer-occlusion"
  | "cls"
  | "dark-text-missing"
  | "broken-media"
  | "runtime-error"
  | "touch-target-or-overlap"
  | "stress-regression"
  | "wcag-contrast"
  | "keyboard-focus"
  | "font-load";

export type IssueSeverity = "error" | "warning";

export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface MaskRegion {
  selector: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ComputedCssSnapshot {
  position?: string;
  transform?: string;
  translate?: string;
  overflow?: string;
  overflowX?: string;
  overflowY?: string;
  zIndex?: string;
  display?: string;
  width?: string;
  maxWidth?: string;
  color?: string;
  backgroundColor?: string;
  fontSize?: string;
  fontWeight?: string;
  fontFamily?: string;
  outline?: string;
}

export interface CheckIssue {
  id: string;
  kind: CheckKind;
  severity: IssueSeverity;
  selector: string;
  summary: string;
  details: string;
  metrics?: Record<string, number | string | boolean>;
  box?: BoundingBox;
  css?: ComputedCssSnapshot;
  fixHint: string;
}

export type PrivacyCategory =
  | "email"
  | "phone"
  | "api-key"
  | "jwt"
  | "password"
  | "currency"
  | "explicit-selector";

export interface PrivacyRedactionItem {
  category: PrivacyCategory;
  count: number;
}

export interface PrivacyAudit {
  enabled: boolean;
  totalRedacted: number;
  breakdown: PrivacyRedactionItem[];
  summary: string;
}

export interface RuntimeLogEntry {
  level: "pageerror" | "console-error" | "http-error";
  message: string;
  url?: string;
  status?: number;
}

export interface LayoutMetrics {
  scrollWidth: number;
  innerWidth: number;
  clientWidth: number;
  horizontalOverflowPx: number;
  hasHorizontalOverflow: boolean;
}

export interface VitalsOptions {
  vitals?: boolean;
  maxCls?: number;
  /** Backwards-compatible threshold used even when full diagnostics are disabled. */
  clsThreshold?: number;
  vitalsWaitMs?: number;
}

export interface ShiftSource {
  selector: string;
  previousRect: BoundingBox;
  currentRect: BoundingBox;
  dx: number;
  dy: number;
}

export interface WebVitals {
  cls: number;
  maxCls: number;
  shifts: { startTime: number; value: number; sources: ShiftSource[] }[];
  shiftCount: number;
  excludedRecentInput: number;
  lcpMs: number | null;
  lcpSelector?: string;
  longTasks: { count: number; totalMs: number; longestMs: number };
  observedMs: number;
  supported: string[];
}

export interface ScenarioCapture {
  vitals?: WebVitals;
  routeName?: string;
  checkpointName?: string;
  viewport: ViewportSpec;
  theme: ThemeMode;
  stepLabel: string;
  url: string;
  title: string;
  clsScore: number;
  layoutMetrics?: LayoutMetrics;
  issues: CheckIssue[];
  privacy: PrivacyAudit;
  runtimeLogs: RuntimeLogEntry[];
  maskRegions?: MaskRegion[];
  screenshotPath?: string;
  screenshotBase64?: string;
  durationMs: number;
}

export interface ThemeSummary {
  theme: ThemeMode;
  passed: boolean;
  errorCount: number;
  warningCount: number;
  wcagContrastErrors: number;
  darkModeContrastFailures: number;
  captureCount: number;
  screenshots: string[];
  issues: CheckIssue[];
}

export interface CheckOptions extends VitalsOptions {
  target: string;
  viewports?: ViewportSpec[];
  themes?: ThemeMode[];
  steps?: StepAction[];
  auth?: AuthConfig;
  privacy?: boolean;
  maskCurrency?: boolean;
  redactSelectors?: string[];
  maskSelectors?: string[];
  probes?: ProbeFlags;
  stress?: boolean;
  stressSelectors?: string[];
  centerSelectors?: string[];
  touchTargetMinPx?: number;
  touchTargetSeverity?: IssueSeverity;
  checkTouchTargets?: boolean;
  outDir?: string;
  proofSheetPath?: string;
  saveScreenshots?: boolean;
  title?: string;
  executablePath?: string;
  timeoutMs?: number;
  centerTolerancePx?: number;
  baseDir?: string;
}

export interface CheckReport {
  htmlReportPath?: string;
  tool: "uiproof";
  version: string;
  timestamp: string;
  target: string;
  passed: boolean;
  themes?: ThemeMode[];
  errorCount: number;
  warningCount: number;
  darkModeContrastFailureCount?: number;
  privacySummary: PrivacyAudit;
  themeResults?: ThemeSummary[];
  captures: ScenarioCapture[];
  proofSheetPath?: string;
}

export type BreakpointCategory = "mobile" | "tablet" | "laptop" | "desktop";

export interface MatrixOptions extends VitalsOptions {
  target: string;
  widths?: Array<number | ViewportSpec>;
  themes?: ThemeMode[];
  steps?: StepAction[];
  auth?: AuthConfig;
  privacy?: boolean;
  maskCurrency?: boolean;
  redactSelectors?: string[];
  maskSelectors?: string[];
  probes?: ProbeFlags;
  centerSelectors?: string[];
  touchTargetMinPx?: number;
  strictTouchTargets?: boolean;
  outDir?: string;
  proofSheetPath?: string;
  saveScreenshots?: boolean;
  title?: string;
  executablePath?: string;
  timeoutMs?: number;
  centerTolerancePx?: number;
  baseDir?: string;
}

export interface MatrixBreakpointResult {
  label: string;
  category: BreakpointCategory;
  viewport: ViewportSpec;
  theme: ThemeMode;
  passed: boolean;
  errorCount: number;
  warningCount: number;
  scrollWidth: number;
  innerWidth: number;
  horizontalOverflowPx: number;
  hasHorizontalOverflow: boolean;
  touchTargetChecked: boolean;
  touchTargetMinPx: number;
  smallTouchTargetCount: number;
  wcagContrastErrors: number;
  darkModeContrastFailures: number;
  clsScore: number;
  screenshotPath?: string;
  capture: ScenarioCapture;
}

export interface MatrixReport {
  htmlReportPath?: string;
  tool: "uiproof";
  version: string;
  timestamp: string;
  target: string;
  passed: boolean;
  widths: number[];
  themes: ThemeMode[];
  touchTargetMinPx: number;
  errorCount: number;
  warningCount: number;
  overflowBreakpointCount: number;
  smallTouchTargetCount: number;
  wcagContrastErrorCount: number;
  darkModeContrastFailureCount: number;
  privacySummary: PrivacyAudit;
  themeResults: ThemeSummary[];
  breakpoints: MatrixBreakpointResult[];
  proofSheetPath?: string;
  durationMs: number;
}

export interface DiffOptions extends VitalsOptions {
  before: string;
  after: string;
  viewports?: ViewportSpec[];
  themes?: ThemeMode[];
  steps?: StepAction[];
  auth?: AuthConfig;
  privacy?: boolean;
  maskCurrency?: boolean;
  redactSelectors?: string[];
  maskSelectors?: string[];
  probes?: ProbeFlags;
  stress?: boolean;
  stressSelectors?: string[];
  centerSelectors?: string[];
  outDir?: string;
  proofStripPath?: string;
  htmlReportPath?: string;
  executablePath?: string;
  timeoutMs?: number;
  centerTolerancePx?: number;
  pixelThreshold?: number;
  title?: string;
  baseDir?: string;
}

export interface ViewportDiffResult {
  routeName?: string;
  checkpointName?: string;
  viewport: ViewportSpec;
  theme: ThemeMode;
  stepLabel: string;
  before: ScenarioCapture;
  after: ScenarioCapture;
  diffPixels: number;
  totalPixels: number;
  maskedPixels?: number;
  diffPercent: number;
  diffImageBase64?: string;
  diffImagePath?: string;
  fixedIssues: CheckIssue[];
  remainingIssues: CheckIssue[];
  newIssues: CheckIssue[];
}

export interface DiffReport {
  tool: "uiproof";
  version: string;
  timestamp: string;
  beforeTarget: string;
  afterTarget: string;
  passed: boolean;
  overallDiffPercent: number;
  totalFixed: number;
  totalRemaining: number;
  totalNew: number;
  privacySummary: PrivacyAudit;
  comparisons: ViewportDiffResult[];
  proofStripPath?: string;
  htmlReportPath?: string;
}

export interface RouteSpec extends VitalsOptions {
  name: string;
  path?: string;
  url?: string;
  viewports?: ViewportSpec[];
  themes?: ThemeMode[];
  steps?: StepAction[];
  auth?: AuthConfig;
  centerSelectors?: string[];
  maskSelectors?: string[];
  redactSelectors?: string[];
  probes?: ProbeFlags;
  stress?: boolean;
  stressSelectors?: string[];
}

export interface UiproofConfigFile extends VitalsOptions {
  baseUrl?: string;
  auth?: AuthConfig;
  viewports?: ViewportSpec[];
  themes?: ThemeMode[];
  steps?: StepAction[];
  privacy?: boolean;
  maskCurrency?: boolean;
  redactSelectors?: string[];
  maskSelectors?: string[];
  centerSelectors?: string[];
  probes?: ProbeFlags;
  stress?: boolean;
  stressSelectors?: string[];
  centerTolerancePx?: number;
  baselineDir?: string;
  diffThreshold?: number;
  routes?: RouteSpec[];
}

export interface SuiteOptions extends VitalsOptions {
  themes?: ThemeMode[];
  configPath?: string;
  config?: UiproofConfigFile;
  baseUrl?: string;
  routeFilter?: string[];
  privacy?: boolean;
  maskCurrency?: boolean;
  maskSelectors?: string[];
  probes?: ProbeFlags;
  outDir?: string;
  saveScreenshots?: boolean;
  executablePath?: string;
  timeoutMs?: number;
}

export interface RouteRunResult {
  routeName: string;
  url: string;
  passed: boolean;
  errorCount: number;
  warningCount: number;
  captures: ScenarioCapture[];
}

export interface SuiteReport {
  themeResults?: ThemeSummary[];
  htmlReportPath?: string;
  tool: "uiproof";
  version: string;
  timestamp: string;
  configPath?: string;
  baseUrl?: string;
  passed: boolean;
  routeCount: number;
  captureCount: number;
  errorCount: number;
  warningCount: number;
  privacySummary: PrivacyAudit;
  routes: RouteRunResult[];
  durationMs: number;
}

export interface BaselineEntry {
  key: string;
  routeName?: string;
  checkpointName?: string;
  viewport: ViewportSpec;
  theme: ThemeMode;
  stepLabel: string;
  file: string;
  sha256: string;
  width: number;
  height: number;
  maskSelectors: string[];
  maskRegions?: MaskRegion[];
  errorCount: number;
  privacySummary: string;
}

export interface BaselineManifest {
  tool: "uiproof";
  version: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  target: string;
  maskSelectors: string[];
  entries: BaselineEntry[];
}

export interface BaselineComparisonItem {
  vitals?: WebVitals;
  key: string;
  routeName?: string;
  checkpointName?: string;
  viewport: ViewportSpec;
  theme: ThemeMode;
  stepLabel: string;
  baselineFile: string;
  baselineSha256: string;
  currentSha256: string;
  integrityValid: boolean;
  diffPixels: number;
  totalPixels: number;
  maskedPixels: number;
  diffPercent: number;
  threshold: number;
  visualPassed: boolean;
  errorCount: number;
  passed: boolean;
  diffImagePath?: string;
  currentScreenshotPath?: string;
  issues: CheckIssue[];
}

export interface BaselineCompareReport {
  tool: "uiproof";
  version: string;
  timestamp: string;
  name: string;
  baselineDir: string;
  target: string;
  threshold: number;
  passed: boolean;
  visualPassed: boolean;
  integrityPassed: boolean;
  overallDiffPercent: number;
  totalEntries: number;
  failedVisualCount: number;
  errorCount: number;
  privacySummary: PrivacyAudit;
  comparisons: BaselineComparisonItem[];
  missingKeys: string[];
  extraKeys: string[];
  proofStripPath?: string;
  htmlReportPath?: string;
}

export interface BaselineUpdateReport {
  tool: "uiproof";
  version: string;
  timestamp: string;
  name: string;
  baselineDir: string;
  target: string;
  totalEntries: number;
  updatedKeys: string[];
  unchangedKeys: string[];
  addedKeys: string[];
  removedKeys: string[];
  manifest: BaselineManifest;
}
