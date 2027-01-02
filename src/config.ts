import fs from "node:fs";
import { parse as parseYaml } from "yaml";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type {
  BreakpointCategory,
  StepAction,
  ThemeMode,
  UiproofConfigFile,
  ViewportSpec,
} from "./types.js";

export const UIPROOF_VERSION = "0.4.1";

export const DEFAULT_MATRIX_WIDTHS = [375, 768, 1280, 1440] as const;
export const DEFAULT_TOUCH_TARGET_MIN_PX = 44;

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
    // Local fixtures can address distinct states by fragment, like HTTP routes.
    const hash = trimmed.indexOf("#");
    if (hash > 0) {
      const file = path.resolve(cwd, trimmed.slice(0, hash));
      if (fs.existsSync(file)) {
        const url = pathToFileURL(file);
        url.hash = trimmed.slice(hash + 1);
        return url.href;
      }
    }
    throw new Error(`Target file not found: ${absPath}`);
  }
  return pathToFileURL(absPath).href;
}

export function resolveRouteTarget(
  routePathOrUrl: string,
  baseUrl?: string,
  baseDir = process.cwd()
): string {
  const trimmed = routePathOrUrl.trim();
  if (/^https?:\/\//i.test(trimmed) || /^file:\/\//i.test(trimmed)) {
    return trimmed;
  }
  if (baseUrl && /^https?:\/\//i.test(baseUrl.trim())) {
    return new URL(trimmed, baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`).href;
  }
  return normalizeTargetUrl(trimmed, baseDir);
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

export function categorizeBreakpointWidth(width: number): BreakpointCategory {
  if (width <= 480) return "mobile";
  if (width <= 899) return "tablet";
  if (width <= 1366) return "laptop";
  return "desktop";
}

export function defaultHeightForWidth(width: number): number {
  if (width <= 430) return 812;
  if (width <= 899) return 1024;
  if (width <= 1366) return 800;
  return 900;
}

export function viewportForWidth(width: number, height?: number, name?: string): ViewportSpec {
  if (!Number.isFinite(width) || width < 200 || width > 4096) {
    throw new Error(`Invalid breakpoint width "${width}". Expected a pixel width between 200 and 4096.`);
  }
  const roundedW = Math.round(width);
  const resolvedH = height !== undefined ? Math.round(height) : defaultHeightForWidth(roundedW);
  if (!Number.isFinite(resolvedH) || resolvedH < 200 || resolvedH > 4096) {
    throw new Error(`Invalid breakpoint height "${height}". Expected a pixel height between 200 and 4096.`);
  }
  return {
    name: name || `${roundedW}px`,
    width: roundedW,
    height: resolvedH,
    isMobile: roundedW <= 820,
    deviceScaleFactor: 2,
  };
}

/**
 * Parses responsive breakpoint widths for `uiproof matrix` (default: 375,768,1280,1440).
 * Supports bare widths ("375,768,1280,1440"), pixel suffix ("375px"), WxH ("375x812"),
 * named presets ("tablet"), or an array of numbers/ViewportSpecs.
 */
export function parseWidthsOption(input?: string | Array<number | ViewportSpec>): ViewportSpec[] {
  if (input === undefined || input === null) {
    return DEFAULT_MATRIX_WIDTHS.map((w) => viewportForWidth(w));
  }
  if (Array.isArray(input)) {
    if (input.length === 0) {
      return DEFAULT_MATRIX_WIDTHS.map((w) => viewportForWidth(w));
    }
    return input.map((item) =>
      typeof item === "number" ? viewportForWidth(item) : { ...item }
    );
  }
  if (!input.trim()) {
    return DEFAULT_MATRIX_WIDTHS.map((w) => viewportForWidth(w));
  }

  const specs: ViewportSpec[] = [];
  for (const raw of input.split(",").map((s) => s.trim()).filter(Boolean)) {
    const named = NAMED_VIEWPORTS[raw.toLowerCase()];
    if (named) {
      specs.push({ ...named });
      continue;
    }
    const widthOnly = /^(\d+)(?:px)?$/i.exec(raw);
    if (widthOnly) {
      specs.push(viewportForWidth(Number(widthOnly[1])));
      continue;
    }
    const wxh = /^(?:([a-z0-9_-]+)=)?(\d+)x(\d+)$/i.exec(raw);
    if (wxh) {
      specs.push(viewportForWidth(Number(wxh[2]), Number(wxh[3]), wxh[1] || `${wxh[2]}px`));
      continue;
    }
    throw new Error(
      `Invalid matrix width "${raw}". Use pixel widths (e.g. 375,768,1280,1440), WxH (375x812), or named presets.`
    );
  }

  return specs.length > 0 ? specs : DEFAULT_MATRIX_WIDTHS.map((w) => viewportForWidth(w));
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

export function parseMaskOption(raw?: string | string[]): string[] {
  if (!raw) return [];
  const list = Array.isArray(raw) ? raw : [raw];
  return Array.from(
    new Set(
      list
        .flatMap((entry) => entry.split(","))
        .map((s) => s.trim())
        .filter(Boolean)
    )
  );
}

/**
 * Parses compact CLI step strings such as:
 *   "click:#open-modal"
 *   "dblclick:.row"
 *   "fill:#email=test@example.com"
 *   "select:#plan=enterprise"
 *   "hover:.menu-trigger"
 *   "press:Escape"
 *   "scroll:0,400" or "scroll:.container:0,200"
 *   "wait:300" / "waitForTimeout:300"
 *   "waitFor:[role='dialog']"
 *   "checkpoint:modal-open"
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
      steps.push({ type: "click", selector: item, waitAfterMs: 200 });
      continue;
    }
    const verb = item.slice(0, colonIdx).trim().toLowerCase();
    const rest = item.slice(colonIdx + 1).trim();

    switch (verb) {
      case "click":
        steps.push({ type: "click", selector: rest, waitAfterMs: 250 });
        break;
      case "dblclick":
        steps.push({ type: "dblclick", selector: rest, waitAfterMs: 200 });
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
      case "select": {
        const eqIdx = rest.indexOf("=");
        if (eqIdx === -1) {
          throw new Error(`Invalid select step "${item}". Expected "select:<selector>=<value>".`);
        }
        steps.push({
          type: "select",
          selector: rest.slice(0, eqIdx).trim(),
          value: rest.slice(eqIdx + 1).trim(),
          waitAfterMs: 150,
        });
        break;
      }
      case "press":
        steps.push({ type: "press", key: rest, waitAfterMs: 150 });
        break;
      case "scroll": {
        // Supports "scroll:0,400", "scroll:400", or "scroll:.panel:0,400"
        let selector: string | undefined;
        let coords = rest;
        const lastColon = rest.lastIndexOf(":");
        if (lastColon !== -1 && /^-?\d+(?:,-?\d+)?$/.test(rest.slice(lastColon + 1).trim())) {
          selector = rest.slice(0, lastColon).trim() || undefined;
          coords = rest.slice(lastColon + 1).trim();
        }
        const parts = coords.split(",").map((p) => Number(p.trim()));
        if (parts.some((n) => !Number.isFinite(n))) {
          throw new Error(`Invalid scroll step "${item}". Expected "scroll:<x>,<y>" or "scroll:<y>".`);
        }
        const x = parts.length >= 2 ? parts[0]! : 0;
        const y = parts.length >= 2 ? parts[1]! : parts[0]!;
        steps.push({ type: "scroll", selector, x, y, waitAfterMs: 150 });
        break;
      }
      case "wait": {
        const ms = Number(rest);
        if (!Number.isFinite(ms) || ms < 0) {
          throw new Error(`Invalid wait duration in "${item}".`);
        }
        steps.push({ type: "wait", ms });
        break;
      }
      case "waitfortimeout": {
        const ms = Number(rest);
        if (!Number.isFinite(ms) || ms < 0) {
          throw new Error(`Invalid waitForTimeout duration in "${item}".`);
        }
        steps.push({ type: "waitForTimeout", ms });
        break;
      }
      case "waitfor":
      case "waitforselector":
        steps.push({ type: "waitForSelector", selector: rest, timeoutMs: 5000 });
        break;
      case "checkpoint":
        if (!rest) {
          throw new Error(`Invalid checkpoint step "${item}". Expected "checkpoint:<name>".`);
        }
        steps.push({ type: "checkpoint", name: rest });
        break;
      default:
        throw new Error(
          `Unknown step action "${verb}" in "${item}". Supported: click, dblclick, fill, select, hover, press, scroll, wait, waitForTimeout, waitForSelector, checkpoint.`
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
      const cfg = /\.ya?ml$/i.test(candidate)
        ? parseYaml(content, { maxAliasCount: 0, prettyErrors: false })
        : JSON.parse(content);
      if (!cfg || typeof cfg !== "object" || Array.isArray(cfg)) {
        throw new Error("Expected a configuration object in " + candidate);
      }
      return cfg as UiproofConfigFile;
    }
  }
  return null;
}

export function resolveConfigFilePath(configPath?: string, cwd = process.cwd()): string | undefined {
  const candidate = configPath
    ? path.isAbsolute(configPath)
      ? configPath
      : path.resolve(cwd, configPath)
    : path.resolve(cwd, "uiproof.config.json");
  return fs.existsSync(candidate) ? candidate : undefined;
}

export function formatStepLabel(steps: StepAction[]): string {
  if (!steps.length) return "initial";
  return steps
    .map((s) => {
      if (s.label) return s.label;
      switch (s.type) {
        case "click":
          return `click ${s.selector}`;
        case "dblclick":
          return `dblclick ${s.selector}`;
        case "fill":
          return `fill ${s.selector}`;
        case "select":
          return `select ${s.selector}`;
        case "hover":
          return `hover ${s.selector}`;
        case "press":
          return `press ${s.key}`;
        case "scroll":
          return `scroll ${s.selector ? `${s.selector} ` : ""}(${s.x ?? 0},${s.y ?? 0})`;
        case "wait":
        case "waitForTimeout":
          return `wait ${s.ms}ms`;
        case "waitForSelector":
          return `waitFor ${s.selector}`;
        case "checkpoint":
          return `checkpoint ${s.name}`;
      }
    })
    .join(" → ");
}
