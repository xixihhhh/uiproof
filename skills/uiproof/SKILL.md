---
name: uiproof
description: Local-first interactive visual verification, WCAG 2.1 AA contrast & real keyboard focus probing, local SHA-256 golden baselines, and Post-PixelLeak PR proof gate for UI changes. Use whenever you modify modals, dialogs, drawers, popovers, responsive layouts, CSS transforms, z-index overlays, color tokens, sticky headers, webfonts, or want deterministic geometric & visual proof across Desktop (1440x900) and Mobile (390x844) without leaking PII screenshots.
---

# uiproof v0.2.0 — Interactive Visual Verification & Post-PixelLeak Proof Gate

Never claim *"the modal is centered"*, *"contrast looks readable"*, or *"responsive layout looks good"* from code inspection alone. Run `uiproof` to verify rendered geometry, WCAG 2.1 AA contrast, real keyboard Tab focus, webfont integrity, and visual baselines in a real browser with **Post-PixelLeak Privacy Shield ON by default** and `<400`-token structured diagnostics.

## When to Run `uiproof`

- After implementing or fixing modals, dialogs, drawers, dropdowns, popovers, or animations (catches Tailwind `translate` vs Framer Motion `transform` conflicts!).
- After responsive layout changes (catches 390px mobile horizontal overflow and `<32px` touch targets).
- After stacking-context / `z-index` edits (catches transparent overlays blocking clicks via `elementsFromPoint`).
- After typography, theme, or sticky-header changes (catches WCAG 2.1 AA `<4.5:1` / `<3.0:1` contrast, missing `:focus-visible` outlines, sticky-header focus occlusion, and broken `@font-face` loads).
- Before opening a PR that needs Before/After visual proof or regression gating (generates local redacted `proof-strip.png`, 3-mode offline Proof Studio `report.html`, and safe `PR_PROOF.md` — zero public uploads!).

## Core Workflows

### 1. Fast Low-Token Check Loop (`<400 tokens`)

```bash
npx -y --package https://github.com/xixihhhh/uiproof/releases/download/v0.2.0/uiproof-0.2.0.tgz uiproof check http://localhost:3000/settings \
  --steps "click:#open-upgrade-modal" \
  --format agent
```

- Exit code `0` = all 12 deterministic geometric, WCAG AA, keyboard-focus, webfont & runtime checks passed across Desktop `1440×900` + Mobile `390×844`.
- Exit code `1` = prints exact selector, `dx/dy` centering offset, `overflowPx`, `occludedBy`, WCAG `ratio`/`fgHex`/`bgHex`, sticky-header focus blocker, and repair hint in `<400` tokens. Fix and re-run until exit code `0`.

### 2. Multi-Route, Multi-Checkpoint Declarative Suite (`uiproof.config.json`)

```bash
npx -y --package https://github.com/xixihhhh/uiproof/releases/download/v0.2.0/uiproof-0.2.0.tgz uiproof suite uiproof.config.json --out .uiproof --format agent
```

Supports auth injection (`cookies`, `headers`, `localStorage`, `storageState`), viewports, themes, dynamic `--mask`, and full interaction DSL (`click`, `dblclick`, `fill`, `select`, `hover`, `press`, `scroll`, `waitForSelector`, `waitForTimeout`, named `checkpoint`).

### 3. Local Golden Baselines (`baseline save|compare|update`)

```bash
npx -y --package https://github.com/xixihhhh/uiproof/releases/download/v0.2.0/uiproof-0.2.0.tgz uiproof baseline save main http://localhost:3000 --mask ".live-clock,.avatar"
npx -y --package https://github.com/xixihhhh/uiproof/releases/download/v0.2.0/uiproof-0.2.0.tgz uiproof baseline compare main http://localhost:3000 --threshold 0.5 --out .uiproof
npx -y --package https://github.com/xixihhhh/uiproof/releases/download/v0.2.0/uiproof-0.2.0.tgz uiproof baseline update main http://localhost:3000
```

Stores redacted PNGs + SHA-256 `manifest.json` under `.uiproof/baselines/<name>/` — a zero-SaaS local Percy/Chromatic replacement.

### 4. Generate Post-PixelLeak PR Proof Strip, 3-Mode Studio & `PR_PROOF.md`

```bash
npx -y --package https://github.com/xixihhhh/uiproof/releases/download/v0.2.0/uiproof-0.2.0.tgz uiproof diff http://localhost:3000/before http://localhost:3000/after \
  --steps "click:#open-upgrade-modal" \
  --mask ".live-clock" \
  --out .uiproof

npx -y --package https://github.com/xixihhhh/uiproof/releases/download/v0.2.0/uiproof-0.2.0.tgz uiproof pr-markdown --input .uiproof/diff-report.json --out .uiproof/PR_PROOF.md
```

Outputs:
- `.uiproof/proof-strip.png` — Retina Before / After / Diff contact sheet with coordinate callouts & Privacy Shield badge.
- `.uiproof/report.html` — 3-Mode Offline Proof Studio (`Swipe Slider` | `Onion-Skin Blend` | `Side-by-Side` + clickable finding highlighting + 1-click Copy Agent Fix Prompt).
- `.uiproof/PR_PROOF.md` — Safe text-only Markdown delta/WCAG/PII summary table (zero external image URLs).

## MCP Tools (`uiproof mcp` — 7 Native Stdio Tools)

When connected as an MCP server, prefer calling:
- `uiproof_check` — Full 12-probe geometric, WCAG AA, focus, font & runtime check (`<400` tokens).
- `uiproof_audit_a11y` — Focused WCAG 2.1 AA contrast, real keyboard Tab focus & sticky-header occlusion, and `document.fonts` audit.
- `uiproof_probe_interaction` — Execute interaction DSL steps and verify post-interaction geometry.
- `uiproof_stress_test` — Worst-case CJK/Latin/email/currency data stress probe.
- `uiproof_diff` — Generate local `proof-strip.png` and 3-mode offline Proof Studio `report.html` with optional `maskSelectors`.
- `uiproof_baseline_compare` — Local SHA-256 golden baseline `save` / `compare` / `update` with `threshold` & `maskSelectors`.
- `uiproof_run_suite` — Execute multi-route, multi-checkpoint declarative suites from `uiproof.config.json` or inline JSON.

## Hard Security Rules (Post-PixelLeak)

1. Keep Privacy Shield enabled (default) — NEVER pass `--no-privacy` on screenshots containing real user/staging data.
2. NEVER upload screenshots to public third-party hosts or public GitHub repos; attach `.uiproof/proof-strip.png` inside private PRs or use `uses: xixihhhh/uiproof@v0.2.0` for private GitHub Actions workflow artifacts (`npx -y --package https://github.com/xixihhhh/uiproof/releases/download/v0.2.0/uiproof-0.2.0.tgz uiproof pr-guide`).
