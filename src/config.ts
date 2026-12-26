import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { StepAction, ThemeMode, UiproofConfigFile, ViewportSpec } from "./types.js";

export const UIPROOF_VERSION = "0.1.1";

export const DEFAULT_VIEWPORTS: ViewportSpec[] = [
  { name: "desktop", width: 1440, height: 900, isMobile: false, deviceScaleFactor: 2 },
  { name: "mobile", width: 390, height: 844, isMobile: true, deviceScaleFactor: 2 },
];

export const NAMED_VIEWPORTS: Record<string, ViewportSpec> = {
  desktop: { name: "desktop", width: 1440, height: 900, isMobile: false, deviceScaleFactor: 2 },
  laptop: { name: "laptop", width: 1280, height: 800, isMobile: false, deviceScaleFactor: 2 },
  tablet: { name: "tablet", width: 768, height: 1024, isMobile: true, deviceScaleFactor: 2 },
  mobile: { name: "mobile", width: 390, height: 844, isMobile: true, deviceScaleFactor: 2 },
  "mobile-se": { name: "mobile-se", width: 375, height: 667, isMobile: true, deviceScaleFactor: 2 },
};

export function normalizeTargetUrl(target: string, cwd = process.cwd()): string {
  const trimmed = target.trim();
  if (/^https?:\/\//i.test(trimmed) || /^file:\/\//i.test(trimmed)) {
    return trimmed;
  }
  const absPath = path.isAbsolute(trimmed) ? trimmed : path.resolve(cwd, trimmed);
  if (!fs.existsSync(absPath)) {
    throw new Error(`Target file not found: ${absPath}`);
  }
  return pathToFileURL(absPath).href;
}

export function parseViewportsOption(input?: string): ViewportSpec[] {
  if (!input || !input.trim()) {
    return DEFAULT_VIEWPORTS;
  }
  const specs: ViewportSpec[] = [];
  for (const raw of input.split(",").map((s) => s.trim()).filter(Boolean)) {
    const named = NAMED_VIEWPORTS[raw.toLowerCase()];
    if (named) {
      specs.push({ ...named });
      continue;
    }
    const match = /^(?:([a-z0-9_-]+)=)?(\d+)x(\d+)$/i.exec(raw);
    if (!match) {
      throw new Error(
        `Invalid viewport "${raw}". Use named presets (desktop, mobile, tablet, laptop) or WxH (e.g. 1440x900, mobile=390x844).`
      );
    }
    const width = Number(match[2]);
    const height = Number(match[3]);
    const name = match[1] || `${width}x${height}`;
    specs.push({
      name,
      width,
      height,
      isMobile: width <= 500,
      deviceScaleFactor: 2,
    });
  }
  return specs.length > 0 ? specs : DEFAULT_VIEWPORTS;
}

export function parseThemesOption(input?: string): ThemeMode[] {
  if (!input || !input.trim()) {
    return ["light"];
  }
  const out: ThemeMode[] = [];
  for (const raw of input.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean)) {
    if (raw === "light" || raw === "dark") {
      if (!out.includes(raw)) out.push(raw);
    } else {
      throw new Error(`Invalid theme "${raw}". Supported themes: light, dark.`);
    }
  }
  return out.length > 0 ? out : ["light"];
}

/**
 * Parses compact CLI step strings such as:
 *   "click:#open-modal"
 *   "fill:#email=test@example.com"
 *   "hover:.menu-trigger"
 *   "press:Escape"
 *   "wait:300"
 *   "waitFor:[role='dialog']"
 * Multiple steps can be passed via repeated flags or separated by ";;".
 */
export function parseStepsOption(rawSteps?: string | string[]): StepAction[] {
  if (!rawSteps) return [];
  const items = (Array.isArray(rawSteps) ? rawSteps : [rawSteps])
    .flatMap((entry) => entry.split(";;"))
    .map((s) => s.trim())
    .filter(Boolean);

  const steps: StepAction[] = [];
  for (const item of items) {
    // Allow inline JSON array or object for advanced callers
    if (item.startsWith("[") || item.startsWith("{")) {
      const parsed = JSON.parse(item) as StepAction | StepAction[];
      if (Array.isArray(parsed)) {
        steps.push(...parsed);
      } else {
        steps.push(parsed);
      }
      continue;
    }

    const colonIdx = item.indexOf(":");
    if (colonIdx === -1) {
      // Shorthand: bare selector implies click
      steps.push({ type: "click", selector: item, waitAfterMs: 200 });
      continue;
    }
    const verb = item.slice(0, colonIdx).trim().toLowerCase();
    const rest = item.slice(colonIdx + 1).trim();

    switch (verb) {
      case "click":
        steps.push({ type: "click", selector: rest, waitAfterMs: 250 });
        break;
      case "hover":
        steps.push({ type: "hover", selector: rest, waitAfterMs: 150 });
        break;
      case "fill": {
        const eqIdx = rest.indexOf("=");
        if (eqIdx === -1) {
          throw new Error(`Invalid fill step "${item}". Expected "fill:<selector>=<value>".`);
        }
        steps.push({
          type: "fill",
          selector: rest.slice(0, eqIdx).trim(),
          value: rest.slice(eqIdx + 1),
          waitAfterMs: 150,
        });
        break;
      }
      case "press":
        steps.push({ type: "press", key: rest, waitAfterMs: 150 });
        break;
      case "wait": {
        const ms = Number(rest);
        if (!Number.isFinite(ms) || ms < 0) {
          throw new Error(`Invalid wait duration in "${item}".`);
        }
        steps.push({ type: "wait", ms });
        break;
      }
      case "waitfor":
      case "waitforselector":
        steps.push({ type: "waitForSelector", selector: rest, timeoutMs: 5000 });
        break;
      default:
        throw new Error(
          `Unknown step action "${verb}" in "${item}". Supported: click, fill, hover, press, wait, waitFor.`
        );
    }
  }
  return steps;
}

export function loadConfigFile(configPath?: string, cwd = process.cwd()): UiproofConfigFile | null {
  const candidates = configPath
    ? [path.isAbsolute(configPath) ? configPath : path.resolve(cwd, configPath)]
    : [path.resolve(cwd, "uiproof.config.json")];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      const content = fs.readFileSync(candidate, "utf8");
      return JSON.parse(content) as UiproofConfigFile;
    }
  }
  return null;
}

export function formatStepLabel(steps: StepAction[]): string {
  if (!steps.length) return "initial";
  return steps
    .map((s) => {
      if (s.label) return s.label;
      switch (s.type) {
        case "click":
          return `click ${s.selector}`;
        case "fill":
          return `fill ${s.selector}`;
        case "hover":
          return `hover ${s.selector}`;
        case "press":
          return `press ${s.key}`;
        case "wait":
          return `wait ${s.ms}ms`;
        case "waitForSelector":
          return `waitFor ${s.selector}`;
      }
    })
    .join(" → ");
}
