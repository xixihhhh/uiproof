---
name: uiproof
description: Local-first interactive visual verification, dual-theme Light/Dark CDP proof (--themes light,dark), 4-viewport responsive breakpoint matrix (375/768/1280/1440), WCAG 2.1 AA contrast & real keyboard focus probing, local SHA-256 golden baselines, and Post-PixelLeak PR proof gate for UI changes. Use whenever you modify modals, dialogs, drawers, popovers, responsive layouts, dark mode themes, CSS transforms, z-index overlays, color tokens, sticky headers, or webfonts.
---

# uiproof v0.4.0 — Interactive Visual Verification, Dual-Theme CDP & Responsive Matrix Proof Gate

Never claim *"the modal is centered"*, *"dark mode looks readable"*, or *"responsive layout works on mobile"* from code inspection alone. Run `uiproof` to verify rendered geometry, dual-theme light/dark WCAG 2.1 AA contrast via CDP `Emulation.setEmulatedMedia`, 4-breakpoint responsive layouts (`375,768,1280,1440`), real keyboard Tab focus, webfont integrity, and visual baselines in a real browser with **Post-PixelLeak Privacy Shield ON by default** and `<400`-token structured diagnostics.

Install once via Homebrew (`brew install xixihhhh/tap/uiproof`) or invoke zero-install via the v0.4.0 Release tarball below.

## When to Run `uiproof`

- After adding or editing dark mode / theme tokens (run `uiproof prove <url> --themes light,dark` to catch invisible dark-on-dark contrast failures automatically!).
- After responsive layout, grid, nav, or mobile work (run `uiproof matrix <url> --widths 375,768,1280,1440` to verify zero horizontal overflow & `>= 44×44px` mobile/tablet touch targets and generate a labeled 4-Viewport Responsive Proof Sheet PNG).
- After implementing or fixing modals, dialogs, drawers, dropdowns, popovers, or animations (catches Tailwind `translate` vs Framer Motion `transform` conflicts!).
- After stacking-context / `z-index` edits (catches transparent overlays blocking clicks via `elementsFromPoint`).
- Before opening a PR that needs Before/After visual proof or regression gating (generates local redacted `proof-strip.png`, `matrix-proof-sheet.png`, `theme-proof-sheet.png`, 3-mode offline Proof Studio `report.html`, and `PR_PROOF.md` for local review).

## Core Workflows

### 1. Dual-Theme Light/Dark Proof (`--themes light,dark`, `<400 tokens`)

```bash
npx -y --package https://github.com/xixihhhh/uiproof/releases/download/v0.4.0/uiproof-0.4.0.tgz uiproof prove http://localhost:3000/settings \
  --themes light,dark \
  --steps "click:#open-upgrade-modal" \
  --out .uiproof \
  --format agent
```

- Uses CDP `Emulation.setEmulatedMedia({ features: [{ name: 'prefers-color-scheme', value: theme }] })` to run full visual, WCAG 2.1 AA contrast, and layout probes in both light and dark modes in a single run.
- Explicitly flags dark-mode text-on-dark contrast failures (`darkModeContrastFailureCount`, `themeResults`) and generates `.uiproof/theme-proof-sheet.png`.

### 2. Responsive Breakpoint Matrix Proof (`375,768,1280,1440`)

```bash
npx -y --package https://github.com/xixihhhh/uiproof/releases/download/v0.4.0/uiproof-0.4.0.tgz uiproof matrix http://localhost:3000 \
  --widths 375,768,1280,1440 \
  --themes light,dark \
  --out .uiproof \
  --format agent
```

- Captures all specified breakpoints in ONE shared headless Chromium session.
- Checks `scrollWidth > innerWidth` horizontal overflow, `< 44×44px` touch target sizes on mobile/tablet widths (use `--strict-touch` to fail exit code on small touch targets), and WCAG AA contrast/layout probes.
- Composites a labeled Retina **4-Viewport Responsive Proof Sheet PNG** (`.uiproof/matrix-proof-sheet.png`) + `.uiproof/matrix-report.json`.

### 3. Multi-Route Declarative Suite & Local Golden Baselines

```bash
npx -y --package https://github.com/xixihhhh/uiproof/releases/download/v0.4.0/uiproof-0.4.0.tgz uiproof suite uiproof.config.json --themes light,dark --vitals --max-cls 0.1 --out .uiproof --format agent
npx -y --package https://github.com/xixihhhh/uiproof/releases/download/v0.4.0/uiproof-0.4.0.tgz uiproof baseline save main http://localhost:3000 --mask ".live-clock,.avatar"
npx -y --package https://github.com/xixihhhh/uiproof/releases/download/v0.4.0/uiproof-0.4.0.tgz uiproof baseline compare main http://localhost:3000 --threshold 0.5 --out .uiproof
```

### 4. Generate Post-PixelLeak PR Proof Strip, 3-Mode Studio & `PR_PROOF.md`

```bash
npx -y --package https://github.com/xixihhhh/uiproof/releases/download/v0.4.0/uiproof-0.4.0.tgz uiproof diff http://localhost:3000/before http://localhost:3000/after \
  --steps "click:#open-upgrade-modal" \
  --mask ".live-clock" \
  --out .uiproof

npx -y --package https://github.com/xixihhhh/uiproof/releases/download/v0.4.0/uiproof-0.4.0.tgz uiproof pr-markdown --input .uiproof/diff-report.json --out .uiproof/PR_PROOF.md
```

## MCP Tools (`uiproof mcp` — 8 Native Stdio Tools)

When connected as an MCP server, prefer calling:
- `uiproof_check` — Full 12-probe geometric, dual-theme CDP (`themes: "light,dark"`), WCAG AA, focus, font & runtime check (`<400` tokens) + `theme-proof-sheet.png`.
- `uiproof_matrix` — Single-session Responsive Breakpoint Matrix (`widths: "375,768,1280,1440"`, `themes: "light,dark"`) checking overflow, `<44×44px` touch targets, WCAG AA & generating `matrix-proof-sheet.png`.
- `uiproof_audit_a11y` — Focused WCAG 2.1 AA contrast (light & dark), real keyboard Tab focus & sticky-header occlusion, and `document.fonts` audit.
- `uiproof_probe_interaction` — Execute interaction DSL steps and verify post-interaction geometry (supports `themes`).
- `uiproof_stress_test` — Worst-case CJK/Latin/email/currency data stress probe (supports `themes`).
- `uiproof_diff` — Generate local `proof-strip.png` and 3-mode offline Proof Studio `report.html` with optional `maskSelectors`.
- `uiproof_baseline_compare` — Local SHA-256 golden baseline `save` / `compare` / `update` with `threshold` & `maskSelectors`.
- `uiproof_run_suite` — Execute multi-route, multi-checkpoint declarative suites from `uiproof.config.json` or inline JSON.

## Hard Security Rules (Post-PixelLeak)

1. Keep Privacy Shield enabled (default) — NEVER pass `--no-privacy` on screenshots containing real user/staging data.
2. Keep screenshots and detailed reports local. Pin `uses: xixihhhh/uiproof@5c8f001cf71b654b326bdfbd6855c02ed68a8962` for the three-day counts-only artifact. Never enable `upload-full-report` for sensitive content. Repository readers can download artifacts.
