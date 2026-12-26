import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium, type Browser } from "playwright-core";

export interface BrowserLaunchOptions {
  executablePath?: string;
  headless?: boolean;
}

const MACOS_CANDIDATES = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Google Chrome Canary.app/Contents/MacOS/Google Chrome Canary",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
];

const LINUX_CANDIDATES = [
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/snap/bin/chromium",
  "/usr/bin/microsoft-edge",
];

const WINDOWS_CANDIDATES = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
];

function findPlaywrightCachedChromium(): string | undefined {
  const cacheDirs = [
    process.env.PLAYWRIGHT_BROWSERS_PATH,
    path.join(os.homedir(), "Library", "Caches", "ms-playwright"),
    path.join(os.homedir(), ".cache", "ms-playwright"),
    path.join(os.homedir(), "AppData", "Local", "ms-playwright"),
  ].filter((d): d is string => Boolean(d));

  for (const dir of cacheDirs) {
    if (!fs.existsSync(dir)) continue;
    let entries: string[];
    try {
      entries = fs.readdirSync(dir).filter((name) => name.startsWith("chromium-"));
    } catch {
      continue;
    }
    // Prefer newest revision
    entries.sort().reverse();
    for (const entry of entries) {
      const candidates = [
        path.join(dir, entry, "chrome-mac", "Chromium.app", "Contents", "MacOS", "Chromium"),
        path.join(dir, entry, "chrome-mac-arm64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing"),
        path.join(dir, entry, "chrome-linux", "chrome"),
        path.join(dir, entry, "chrome-win", "chrome.exe"),
      ];
      for (const bin of candidates) {
        if (fs.existsSync(bin)) return bin;
      }
    }
  }
  return undefined;
}

export function resolveChromiumExecutable(explicitPath?: string): string | undefined {
  if (explicitPath) {
    if (!fs.existsSync(explicitPath)) {
      throw new Error(`Configured browser executable does not exist: ${explicitPath}`);
    }
    return explicitPath;
  }

  const envPath = process.env.UIPROOF_CHROME_PATH || process.env.CHROME_PATH;
  if (envPath && fs.existsSync(envPath)) {
    return envPath;
  }

  // Prefer Playwright-managed Chromium when available in CI or when user installed it
  const pwManaged = findPlaywrightCachedChromium();
  if (process.env.CI && pwManaged) {
    return pwManaged;
  }

  const platform = process.platform;
  const candidates =
    platform === "darwin"
      ? MACOS_CANDIDATES
      : platform === "win32"
        ? WINDOWS_CANDIDATES
        : LINUX_CANDIDATES;

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  if (pwManaged) {
    return pwManaged;
  }

  // Fallback to Playwright's own lookup (may throw helpful error if nothing installed)
  try {
    const defaultPath = chromium.executablePath();
    if (defaultPath && fs.existsSync(defaultPath)) {
      return defaultPath;
    }
  } catch {
    // ignore
  }

  return undefined;
}

export function getBrowserLaunchArgs(): string[] {
  const args = [
    "--disable-gpu",
    "--disable-dev-shm-usage",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-background-networking",
    "--disable-extensions",
    "--disable-sync",
    "--mute-audio",
    "--font-render-hinting=none",
  ];
  if (process.platform === "darwin") {
    // Prevents macOS Keychain access popups when launching headless Chrome
    args.push("--use-mock-keychain");
  }
  if (process.platform === "linux" && (process.env.CI || process.getuid?.() === 0)) {
    args.push("--no-sandbox", "--disable-setuid-sandbox");
  }
  return args;
}

export async function launchBrowser(options: BrowserLaunchOptions = {}): Promise<Browser> {
  const executablePath = resolveChromiumExecutable(options.executablePath);
  if (!executablePath) {
    throw new Error(
      [
        "No Chromium/Chrome browser found.",
        "uiproof auto-detects installed Chrome, Edge, or Chromium to avoid forced 300MB downloads.",
        "Fix: Install Google Chrome, set UIPROOF_CHROME_PATH, or run `npx playwright-core install chromium`.",
      ].join("\n")
    );
  }

  return chromium.launch({
    executablePath,
    headless: options.headless ?? true,
    args: getBrowserLaunchArgs(),
  });
}

export async function withBrowser<T>(
  options: BrowserLaunchOptions,
  fn: (browser: Browser) => Promise<T>
): Promise<T> {
  const browser = await launchBrowser(options);
  try {
    return await fn(browser);
  } finally {
    await browser.close().catch(() => {
      // Ensure browser close errors never mask test/check failures
    });
  }
}
