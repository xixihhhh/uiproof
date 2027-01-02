# Changelog

All notable changes to **uiproof** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.4.1] - 2027-01-02

- **Full MCP 2026 Tool Annotations (8/8 tools)**: Added `annotations` (`title`, `readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`) across all 8 stdio MCP tools (`uiproof_check`, `uiproof_diff`, `uiproof_probe_interaction`, `uiproof_stress_test`, `uiproof_audit_a11y`, `uiproof_baseline_compare`, `uiproof_run_suite`, `uiproof_matrix`) and added explicit boolean-hint assertions in `tests/mcp.test.ts`.
- **Official Plugin Directory Icon**: Added a bespoke 512×512 PNG dual-theme brand icon (`.claude-plugin/icon.png`) declared in `.claude-plugin/plugin.json`, passing `claude plugin validate --strict .` with 0 `ICON_MISSING`.

## [0.4.0] - 2026-12-27

- Paired light and dark suites, theme-specific baselines, offline theme filters and missing text findings.
- Pre-navigation CLS, LCP and long-task observation with `--vitals`, `--max-cls` and JSON/YAML suite thresholds. CLS uses the peak session window. Source rectangles, deltas and measurements appear in local reports.
- A reproducible order-summary fixture covers stable loading, delayed shifts, input exclusion and dark-only contrast failures. The action keeps public summaries counts-only.

## [0.3.0] - 2026-12-26

### Added
- **Dual-Theme Light/Dark Proof (`uiproof prove <url> --themes light,dark`)**: Emulates `prefers-color-scheme` directly via CDP `Emulation.setEmulatedMedia({ features: [{ name: 'prefers-color-scheme', value: theme }] })` to run full visual, WCAG 2.1 AA contrast, and layout probes in both light and dark modes from a single command. Explicitly flags dark-mode text-on-dark contrast failures (`darkModeContrastFailureCount`, `themeResults`), emits structured agent/JSON reports, and renders a side-by-side Retina **Dual-Theme Proof Sheet PNG** (`theme-proof-sheet.png`).
- **Responsive Breakpoint Matrix Proof (`uiproof matrix <url> --widths 375,768,1280,1440`)**: Captures all specified breakpoints (default `375,768,1280,1440`, optionally combined with `--themes light,dark`) in **ONE shared headless Chromium session**, checking horizontal overflow (`scrollWidth > innerWidth`), `<44×44px` touch target sizes on mobile/tablet widths (`--touch-target-min`, `--strict-touch`), and WCAG AA contrast/layout probes at each width. Composites a crisp labeled **4-Viewport Responsive Proof Sheet PNG** (`matrix-proof-sheet.png`) + `matrix-report.json` + `<400`-token agent report.
- **8-Tool Native Stdio MCP Server (`uiproof mcp`)**: Added `uiproof_matrix` alongside dual-theme `themes: "light,dark"` support and per-theme dark contrast metadata across `uiproof_check`, `uiproof_audit_a11y`, `uiproof_probe_interaction`, and `uiproof_stress_test`.
- **Reusable GitHub Action `matrix` Mode & PR Markdown**: `action.yml` now supports `mode: matrix` with `widths` and `themes` inputs, and `uiproof pr-markdown` renders Post-PixelLeak safe tables for `matrix-report.json` and dual-theme `check-report.json`.
- **Homebrew Distribution**: Added `brew install xixihhhh/tap/uiproof` support alongside zero-install GitHub Release `.tgz` distribution.

### Security & Maintenance
- Upgraded `vitest` to `^5.1.2`, `zod` to `^4.6.7`, and `@modelcontextprotocol/sdk` to `^1.32.3`, keeping `npm audit --audit-level=high` at **0 vulnerabilities**.
- Added `.github/workflows/security.yml` for continuous high/critical dependency auditing alongside weekly Dependabot updates.
- Replaced unscoped npm shorthand across docs, `skills/uiproof/SKILL.md`, issue templates, and `pr-guide` with zero-404 GitHub Release `.tgz` & Homebrew commands.
- Added branded `docs/404.html` and native `@media (prefers-color-scheme: dark)` support on `docs/index.html`.

## [0.2.0] - 2026-12-26

### Added
- **Declarative Multi-Route Suites** (`uiproof suite uiproof.config.json`): supports auth injection (`cookies`, `headers`, `localStorage`, `storageState`), multi-viewport/theme matrices, dynamic `--mask` exclusion, and named checkpoints.
- **Accessibility & Typography Probes**: deterministic WCAG 2.1 AA contrast checking (alpha-composited DOM background chain), real keyboard `Tab` focus & sticky-header occlusion detection, and `document.fonts` load/fallback verification.
- **Local SHA-256 Golden Baselines** (`uiproof baseline save|compare|update`): zero-SaaS local visual regression snapshots with `--threshold` and `--mask` support.
- **3-Mode Offline Proof Studio (`report.html`)**: Swipe Slider, Onion-Skin Blend, and Side-by-Side comparison modes with clickable finding highlights and 1-click Copy Agent Fix Prompt.
- **Reusable Composite GitHub Action** (`uses: xixihhhh/uiproof@v0.2.0`) and expanded **7-tool stdio MCP server** (`uiproof_check`, `uiproof_diff`, `uiproof_probe_interaction`, `uiproof_stress_test`, `uiproof_audit_a11y`, `uiproof_baseline_compare`, `uiproof_run_suite`).
- Live 3-mode Proof Studio `demo.gif`, SEO/AI discovery kit (`docs/robots.txt`, `docs/sitemap.xml`, `docs/llms.txt`), and zero-404 release tarball install commands.

## [0.1.1] - 2026-12-26

### Changed
- Upgraded all visual surfaces (landing page, Proof Studio report, contact-sheet strips, and social preview) to the 2026 Gallery Proof-Sheet Swiss editorial aesthetic.

## [0.1.0] - 2026-12-26

### Added
- Initial release of `uiproof`: local-first interactive visual verification & Post-PixelLeak PR proof gate for coding agents.
- Deterministic geometric probes across Desktop (`1440×900`) and Mobile (`390×844`) catching centering offsets (`dx/dy`), horizontal overflow, touch-target violations, and z-index click occlusion.
- Built-in Post-PixelLeak Privacy Shield (ON by default) masking emails, phones, tokens, JWTs, passwords, and `[data-private]` regions prior to capture, plus local `proof-strip.png` and safe text-only `PR_PROOF.md` generation.

[Unreleased]: https://github.com/xixihhhh/uiproof/compare/v0.4.0...HEAD
[0.4.0]: https://github.com/xixihhhh/uiproof/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/xixihhhh/uiproof/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/xixihhhh/uiproof/compare/v0.1.1...v0.2.0
[0.1.1]: https://github.com/xixihhhh/uiproof/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/xixihhhh/uiproof/releases/tag/v0.1.0
