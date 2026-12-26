export type ThemeMode = "light" | "dark";

export interface ViewportSpec {
  name: string;
  width: number;
  height: number;
  isMobile?: boolean;
  deviceScaleFactor?: number;
}

export type StepAction =
  | { type: "click"; selector: string; waitAfterMs?: number; label?: string }
  | { type: "fill"; selector: string; value: string; waitAfterMs?: number; label?: string }
  | { type: "hover"; selector: string; waitAfterMs?: number; label?: string }
  | { type: "press"; key: string; selector?: string; waitAfterMs?: number; label?: string }
  | { type: "wait"; ms: number; label?: string }
  | { type: "waitForSelector"; selector: string; timeoutMs?: number; label?: string };

export type CheckKind =
  | "horizontal-overflow"
  | "modal-centering"
  | "overflow-clipping"
  | "pointer-occlusion"
  | "cls"
  | "broken-media"
  | "runtime-error"
  | "touch-target-or-overlap"
  | "stress-regression";

export type IssueSeverity = "error" | "warning";

export interface BoundingBox {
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

export interface ScenarioCapture {
  viewport: ViewportSpec;
  theme: ThemeMode;
  stepLabel: string;
  url: string;
  title: string;
  clsScore: number;
  issues: CheckIssue[];
  privacy: PrivacyAudit;
  runtimeLogs: RuntimeLogEntry[];
  screenshotPath?: string;
  screenshotBase64?: string;
  durationMs: number;
}

export interface CheckOptions {
  target: string;
  viewports?: ViewportSpec[];
  themes?: ThemeMode[];
  steps?: StepAction[];
  privacy?: boolean;
  maskCurrency?: boolean;
  redactSelectors?: string[];
  stress?: boolean;
  stressSelectors?: string[];
  centerSelectors?: string[];
  outDir?: string;
  saveScreenshots?: boolean;
  executablePath?: string;
  timeoutMs?: number;
  clsThreshold?: number;
  centerTolerancePx?: number;
}

export interface CheckReport {
  tool: "uiproof";
  version: string;
  timestamp: string;
  target: string;
  passed: boolean;
  errorCount: number;
  warningCount: number;
  privacySummary: PrivacyAudit;
  captures: ScenarioCapture[];
}

export interface DiffOptions {
  before: string;
  after: string;
  viewports?: ViewportSpec[];
  themes?: ThemeMode[];
  steps?: StepAction[];
  privacy?: boolean;
  maskCurrency?: boolean;
  redactSelectors?: string[];
  stress?: boolean;
  stressSelectors?: string[];
  centerSelectors?: string[];
  outDir?: string;
  proofStripPath?: string;
  htmlReportPath?: string;
  executablePath?: string;
  timeoutMs?: number;
  clsThreshold?: number;
  centerTolerancePx?: number;
  pixelThreshold?: number;
  title?: string;
}

export interface ViewportDiffResult {
  viewport: ViewportSpec;
  theme: ThemeMode;
  stepLabel: string;
  before: ScenarioCapture;
  after: ScenarioCapture;
  diffPixels: number;
  totalPixels: number;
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

export interface UiproofConfigFile {
  viewports?: ViewportSpec[];
  themes?: ThemeMode[];
  steps?: StepAction[];
  privacy?: boolean;
  maskCurrency?: boolean;
  redactSelectors?: string[];
  centerSelectors?: string[];
  stress?: boolean;
  stressSelectors?: string[];
  clsThreshold?: number;
  centerTolerancePx?: number;
}
