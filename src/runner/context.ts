import fs from "node:fs";
import path from "node:path";
import type { Browser, BrowserContext, CDPSession, Page } from "playwright-core";
import { runKeyboardFocusProbe } from "../checks/focus.js";
import { runFontLoadProbe } from "../checks/fonts.js";
import { runDomProbe } from "../checks/probe.js";
import { runWcagContrastProbe } from "../checks/wcag.js";
import type {
  AuthConfig,
  CheckIssue,
  IssueSeverity,
  LayoutMetrics,
  MaskRegion,
  ProbeFlags,
  RuntimeLogEntry,
  StepAction,
  ThemeMode,
  ViewportSpec,
  WebVitals,
} from "../types.js";

export function mergeAuthConfigs(base?: AuthConfig, override?: AuthConfig): AuthConfig | undefined {
  if (!base && !override) return undefined;
  return {
    storageState: override?.storageState ?? base?.storageState,
    headers:
      base?.headers || override?.headers
        ? { ...(base?.headers ?? {}), ...(override?.headers ?? {}) }
        : undefined,
    localStorage:
      base?.localStorage || override?.localStorage
        ? { ...(base?.localStorage ?? {}), ...(override?.localStorage ?? {}) }
        : undefined,
    cookies:
      base?.cookies || override?.cookies
        ? [...(base?.cookies ?? []), ...(override?.cookies ?? [])]
        : undefined,
  };
}

/**
 * Creates a Playwright BrowserContext configured with viewport, theme, and optional
 * auth injection (`storageState`, `headers`, `cookies`, `localStorage`).
 */
export async function createConfiguredContext(
  browser: Browser,
  viewport: ViewportSpec,
  theme: ThemeMode,
  targetUrl: string,
  auth?: AuthConfig,
  baseDir = process.cwd()
): Promise<BrowserContext> {
  const contextOptions: Parameters<Browser["newContext"]>[0] = {
    viewport: { width: viewport.width, height: viewport.height },
    deviceScaleFactor: viewport.deviceScaleFactor ?? 2,
    hasTouch: Boolean(viewport.isMobile || viewport.width <= 500),
    colorScheme: theme,
  };

  if (auth?.headers && Object.keys(auth.headers).length > 0) {
    contextOptions.extraHTTPHeaders = auth.headers;
  }

  if (auth?.storageState) {
    const resolvedState = path.isAbsolute(auth.storageState)
      ? auth.storageState
      : path.resolve(baseDir, auth.storageState);
    if (!fs.existsSync(resolvedState)) {
      throw new Error(`Configured auth.storageState file not found: ${resolvedState}`);
    }
    contextOptions.storageState = resolvedState;
  }

  const context = await browser.newContext(contextOptions);

  if (auth?.cookies && auth.cookies.length > 0) {
    const isHttp = /^https?:\/\//i.test(targetUrl);
    const normalizedCookies = auth.cookies
      .map((c) => {
        if (!c.url && !c.domain && isHttp) {
          return { ...c, url: targetUrl };
        }
        return c;
      })
      .filter((c) => Boolean(c.url || c.domain));

    if (normalizedCookies.length > 0) {
      await context.addCookies(normalizedCookies);
    }
  }

  if (auth?.localStorage && Object.keys(auth.localStorage).length > 0) {
    const entries = auth.localStorage;
    await context.addInitScript((kv: Record<string, string>) => {
      try {
        for (const [k, v] of Object.entries(kv)) {
          window.localStorage.setItem(k, v);
        }
      } catch {
        // Ignore SecurityError on opaque origins
      }
    }, entries);
  }

  return context;
}

/**
 * Emulates prefers-color-scheme directly via Chrome DevTools Protocol
 * `Emulation.setEmulatedMedia`. Caller must retain the returned CDPSession
 * for the lifetime of the page and detach it on teardown (detaching resets
 * CDP emulation overrides in Chromium).
 */
export async function applyCdpColorScheme(
  context: BrowserContext,
  page: Page,
  theme: ThemeMode
): Promise<CDPSession> {
  const cdp = await context.newCDPSession(page);
  await setCdpColorScheme(cdp, theme);
  return cdp;
}

/**
 * Updates `prefers-color-scheme` on an active CDP session.
 */
export async function setCdpColorScheme(cdp: CDPSession, theme: ThemeMode): Promise<void> {
  await cdp.send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-color-scheme", value: theme }],
  });
}

/**
 * Executes a single non-checkpoint interaction DSL step on a live Playwright Page.
 */
export async function executeStep(
  page: Page,
  step: Exclude<StepAction, { type: "checkpoint" }>,
  timeoutMs: number
): Promise<void> {
  switch (step.type) {
    case "click":
      await page.locator(step.selector).first().click({ timeout: timeoutMs });
      if (step.waitAfterMs) await page.waitForTimeout(step.waitAfterMs);
      break;
    case "dblclick":
      await page.locator(step.selector).first().dblclick({ timeout: timeoutMs });
      if (step.waitAfterMs) await page.waitForTimeout(step.waitAfterMs);
      break;
    case "fill":
      await page.locator(step.selector).first().fill(step.value, { timeout: timeoutMs });
      if (step.waitAfterMs) await page.waitForTimeout(step.waitAfterMs);
      break;
    case "select":
      await page.locator(step.selector).first().selectOption(step.value, { timeout: timeoutMs });
      if (step.waitAfterMs) await page.waitForTimeout(step.waitAfterMs);
      break;
    case "hover":
      await page.locator(step.selector).first().hover({ timeout: timeoutMs });
      if (step.waitAfterMs) await page.waitForTimeout(step.waitAfterMs);
      break;
    case "press":
      if (step.selector) {
        await page.locator(step.selector).first().press(step.key, { timeout: timeoutMs });
      } else {
        await page.keyboard.press(step.key);
      }
      if (step.waitAfterMs) await page.waitForTimeout(step.waitAfterMs);
      break;
    case "scroll": {
      const targetX = step.x ?? 0;
      const targetY = step.y ?? 0;
      if (step.selector) {
        await page.locator(step.selector).first().evaluate(
          (el, coords: { x: number; y: number }) => {
            el.scrollTo({ left: coords.x, top: coords.y, behavior: "instant" });
          },
          { x: targetX, y: targetY }
        );
      } else {
        await page.evaluate(
          (coords: { x: number; y: number }) => {
            window.scrollTo({ left: coords.x, top: coords.y, behavior: "instant" });
          },
          { x: targetX, y: targetY }
        );
      }
      if (step.waitAfterMs) await page.waitForTimeout(step.waitAfterMs);
      break;
    }
    case "wait":
    case "waitForTimeout":
      await page.waitForTimeout(step.ms);
      break;
    case "waitForSelector":
      await page.waitForSelector(step.selector, {
        state: "visible",
        timeout: step.timeoutMs ?? timeoutMs,
      });
      break;
  }
}

/**
 * Collects scaled PNG-space bounding boxes for dynamic region selectors (`--mask`)
 * so volatile UI areas (clocks, avatars, live counters) can be excluded from pixel diff.
 */
export async function collectMaskRegions(
  page: Page,
  maskSelectors: string[] | undefined,
  deviceScaleFactor = 2
): Promise<MaskRegion[]> {
  if (!maskSelectors || maskSelectors.length === 0) return [];
  const raw = (await page.evaluate((selectors: string[]) => {
    const out: Array<{ selector: string; x: number; y: number; width: number; height: number }> = [];
    for (const sel of selectors) {
      try {
        for (const el of document.querySelectorAll(sel)) {
          const st = window.getComputedStyle(el);
          if (st.display === "none" || st.visibility === "hidden") continue;
          const r = el.getBoundingClientRect();
          if (r.width <= 0.5 || r.height <= 0.5) continue;
          out.push({
            selector: sel,
            x: Math.max(0, r.left),
            y: Math.max(0, r.top),
            width: r.width,
            height: r.height,
          });
        }
      } catch {
        // Ignore invalid selector
      }
    }
    return out;
  }, maskSelectors)) as MaskRegion[];

  return raw.map((r) => ({
    selector: r.selector,
    x: Math.round(r.x * deviceScaleFactor),
    y: Math.round(r.y * deviceScaleFactor),
    width: Math.round(r.width * deviceScaleFactor),
    height: Math.round(r.height * deviceScaleFactor),
  }));
}

export function mergeIssues(first: CheckIssue[], second: CheckIssue[]): CheckIssue[] {
  const byKey = new Map<string, CheckIssue>();
  const keyOf = (i: CheckIssue) =>
    `${i.kind}::${i.selector}::${String(i.metrics?.focusIssueType ?? "")}`;
  for (const issue of first) {
    byKey.set(keyOf(issue), issue);
  }
  for (const issue of second) {
    byKey.set(keyOf(issue), issue);
  }
  return Array.from(byKey.values());
}

export interface FullProbeParams {
  viewport: ViewportSpec;
  theme?: ThemeMode;
  centerSelectors?: string[];
  centerTolerancePx?: number;
  clsThreshold?: number;
  vitals?: boolean;
  touchTargetMinPx?: number;
  touchTargetSeverity?: IssueSeverity;
  checkTouchTargets?: boolean;
  runtimeLogs: RuntimeLogEntry[];
  probes?: ProbeFlags;
  includeKeyboardFocus?: boolean;
}

export async function runAllProbes(
  page: Page,
  params: FullProbeParams
): Promise<{
  title: string;
  clsScore: number;
  vitals?: WebVitals;
  layoutMetrics: LayoutMetrics;
  issues: CheckIssue[];
}> {
  const dom = await runDomProbe(page, {
    viewport: params.viewport,
    centerSelectors: params.centerSelectors,
    centerTolerancePx: params.centerTolerancePx,
    clsThreshold: params.clsThreshold,
    vitals: params.vitals,
    touchTargetMinPx: params.touchTargetMinPx,
    touchTargetSeverity: params.touchTargetSeverity,
    checkTouchTargets: params.checkTouchTargets,
    runtimeLogs: params.runtimeLogs,
  });

  const allIssues: CheckIssue[] = [...dom.issues];
  const flags = params.probes ?? {};

  if (flags.wcagContrast !== false) {
    const contrastIssues = await runWcagContrastProbe(
      page,
      params.viewport,
      params.theme ?? "light"
    );
    allIssues.push(...contrastIssues);
  }

  if (flags.fontLoad !== false) {
    const fontIssues = await runFontLoadProbe(page);
    allIssues.push(...fontIssues);
  }

  if (params.includeKeyboardFocus !== false && flags.keyboardFocus !== false) {
    const focusIssues = await runKeyboardFocusProbe(page, params.viewport);
    allIssues.push(...focusIssues);
  }

  return {
    title: dom.title,
    clsScore: dom.clsScore,
    vitals: dom.vitals,
    layoutMetrics: dom.layoutMetrics,
    issues: allIssues,
  };
}
