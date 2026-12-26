---
name: uiproof
description: Local-first interactive visual verification & Post-PixelLeak PR proof gate for UI changes. Use whenever you modify modals, dialogs, drawers, popovers, responsive layouts, CSS transforms, z-index overlays, or want geometric proof that a UI fix actually rendered cleanly across Desktop (1440x900) and Mobile (390x844) without leaking PII screenshots.
---

# uiproof — Interactive Visual Verification & Post-PixelLeak Proof Gate

Never claim *"the modal is centered"* or *"responsive layout looks good"* from code inspection alone. Run `uiproof` to verify rendered geometry in a real browser with **Post-PixelLeak Privacy Shield ON by default** and `<400`-token structured diagnostics.

## When to Run `uiproof`

- After implementing or fixing modals, dialogs, drawers, dropdowns, popovers, or animations (catches Tailwind `translate` vs Framer Motion `transform` conflicts!).
- After responsive layout changes (catches 390px mobile horizontal overflow and `<32px` touch targets).
- After stacking-context / `z-index` edits (catches transparent overlays blocking button clicks via `elementsFromPoint`).
- Before opening a PR that needs Before/After visual proof (generates local redacted `proof-strip.png` + offline `report.html` — zero cloud uploads!).

## Core Workflow

### 1. Fast Low-Token Check Loop (`<400 tokens`)

```bash
npx uiproof check http://localhost:3000/settings \
  --steps "click:#open-upgrade-modal" \
  --format agent
```

- Exit code `0` = all 8 deterministic geometric & runtime checks passed across Desktop `1440×900` + Mobile `390×844`.
- Exit code `1` = prints exact selector, `dx/dy` centering offset, `overflowPx`, `occludedBy`, offending CSS snapshot, and repair hint in `<400` tokens. Fix and re-run until exit code `0`.

### 2. Stress Test Against Worst-Case Data

```bash
npx uiproof check http://localhost:3000/settings --stress --format agent
```

Non-destructively injects long CJK/Latin names, unbreakable emails, and `$9,999,999,999.99` to catch text overflow regressions before production.

### 3. Generate Post-PixelLeak PR Proof Strip + Offline HTML Report

```bash
npx uiproof diff http://localhost:3000/before http://localhost:3000/after \
  --steps "click:#open-upgrade-modal" \
  --out .uiproof
```

Outputs:
- `.uiproof/proof-strip.png` — Retina Before / After / Diff contact sheet with red-box coordinate callouts & Privacy Shield redaction badge.
- `.uiproof/report.html` — Self-contained offline interactive swipe-comparison report.

## MCP Tools (`uiproof mcp`)

When connected as an MCP server, prefer calling:
- `uiproof_check` — Full 8-check probe across viewports with low-token output.
- `uiproof_probe_interaction` — Click/fill/hover interactive triggers and verify post-interaction modal/popover geometry.
- `uiproof_stress_test` — Worst-case data overflow/clipping resilience test.
- `uiproof_diff` — Generate local `proof-strip.png` and offline `report.html`.

## Hard Security Rules (Post-PixelLeak)

1. Keep Privacy Shield enabled (default) — NEVER pass `--no-privacy` on screenshots containing real user/staging data.
2. NEVER upload screenshots to public third-party hosts or public GitHub repos; attach `.uiproof/proof-strip.png` directly inside private PRs or private GitHub Actions artifacts (`npx uiproof pr-guide`).
