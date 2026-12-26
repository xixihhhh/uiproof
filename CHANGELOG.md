# Changelog

All notable changes to **uiproof** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Security & Maintenance
- Upgraded `vitest` to `^5.1.2`, `zod` to `^4.6.7`, and `@modelcontextprotocol/sdk` to `^1.32.3`, resolving critical/high dependency advisories (`npm audit --audit-level=high` clean).
- Added `.github/workflows/security.yml` for continuous `npm audit --audit-level=high` scanning alongside weekly Dependabot updates.
- Replaced bare `npx uiproof` references in `skills/uiproof/SKILL.md`, issue templates, and `pr-guide` output with zero-404 GitHub Release `.tgz` commands.
- Added `CHANGELOG.md` and branded `docs/404.html`.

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

[Unreleased]: https://github.com/xixihhhh/uiproof/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/xixihhhh/uiproof/compare/v0.1.1...v0.2.0
[0.1.1]: https://github.com/xixihhhh/uiproof/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/xixihhhh/uiproof/releases/tag/v0.1.0
