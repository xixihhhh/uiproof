<div align="center">

# uiproof

**Stop letting Coding Agents lie that “the modal is centered” — or leak internal screenshots to public repos.**

Local-first interactive visual verification, WCAG 2.1 AA &amp; keyboard focus probing, local SHA-256 golden baselines, and Post-PixelLeak PR proof gate for **Claude Code**, **Codex**, and **Cursor**.

[![CI](https://github.com/xixihhhh/uiproof/actions/workflows/ci.yml/badge.svg)](https://github.com/xixihhhh/uiproof/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/xixihhhh/uiproof?display_name=tag)](https://github.com/xixihhhh/uiproof/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-15803D.svg)](LICENSE)
[![Node >= 20](https://img.shields.io/badge/node-%3E%3D20-0C0C0E.svg)](package.json)

[Live 3-Mode Proof Studio](https://xixihhhh.github.io/uiproof/assets/demo-report.html) · [Landing Page](https://xixihhhh.github.io/uiproof/) · [简体中文](README.zh-CN.md) · [Security Policy](SECURITY.md)

</div>

---

### Interactive 3-Mode Offline Proof Studio (`uiproof diff` on [`examples/demo-app/`](examples/demo-app/))

<p align="center">
  <a href="https://xixihhhh.github.io/uiproof/assets/demo-report.html">
    <img src="docs/assets/demo.gif" alt="Real interactive uiproof 3-mode offline Proof Studio walkthrough — Swipe Slider across broken vs fixed modal, Onion-Skin Blend, Desktop/Mobile switcher, and Light/Dark theme toggle" width="100%" />
  </a>
</p>

> **[Open the live 3-mode offline Interactive Proof Studio →](https://xixihhhh.github.io/uiproof/assets/demo-report.html)** (100% self-contained, zero CDN requests: **Swipe Slider** | **Onion-Skin Blend** | **Side-by-Side** + clickable finding highlighting + 1-Click Copy Agent Fix Prompt + Post-PixelLeak redaction audit · [Static Retina proof-strip.png](docs/assets/proof-strip.png)).

---

## What's New in `v0.2.0`

1. **Multi-Route, Multi-Checkpoint Declarative Suite Engine (`uiproof suite`)** — Auth injection (`cookies`, `headers`, `localStorage`, `storageState`), viewports, themes, and full interaction DSL (`click`, `dblclick`, `fill`, `select`, `hover`, `press`, `scroll`, `waitForSelector`, `waitForTimeout`, named `checkpoint` captures).
2. **4 Deep Deterministic Frontend Probes (Real Chromium)** —
   - **WCAG 2.1 AA Color Contrast (`wcag-contrast`)**: alpha-composites real DOM background chains, flags `<4.5:1` body / `<3.0:1` large text with exact `#HEX` & ratio.
   - **Real Keyboard Tab Focus & Sticky-Header Occlusion (`keyboard-focus`)**: sends real `Tab` / `Shift+Tab` presses, checks `:focus-visible` indicators AND verifies focused controls aren't hidden behind `sticky`/`fixed` headers/footers (WCAG 2.4.11).
   - **Font Load & Fallback (`font-load`)**: inspects `document.fonts` for failed/missing `@font-face` faces.
   - **Dynamic Region Masking (`--mask "<css-selector>"`)**: excludes live clocks, avatars, and counters during pixel diffing so CI never flakes.
3. **Golden Baseline Snapshot Manager (`uiproof baseline save|compare|update`)** — Local `.uiproof/baselines/<name>/` snapshots with SHA-256 integrity manifest, configurable `--threshold`, and `--mask` — zero-SaaS local Percy/Chromatic replacement.
4. **Upgraded 2026 Offline Interactive Proof Studio** — Pure Swiss Gallery Paper (`#F7F6F2`) + Obsidian Dark (`#09090B`) toggle with **Swipe Slider**, **Onion-Skin Blend**, and **Side-by-Side** modes, checkpoint switcher, clickable finding highlighting on stage, and **1-Click Copy Agent Fix Prompt** (`<400` tokens).
5. **Safe PR Markdown (`uiproof pr-markdown`) + Reusable GitHub Action (`action.yml`)** — Emits crisp text-only `PR_PROOF.md` tables and ships `uses: xixihhhh/uiproof@v0.2.0` uploading ONLY private workflow artifacts (strict Post-PixelLeak compliance).
6. **7-Tool Native Stdio MCP Server (`uiproof mcp`)** — Adds `uiproof_audit_a11y`, `uiproof_baseline_compare`, and `uiproof_run_suite` alongside the 4 core tools.

---

## Comparison

| Capability | **uiproof v0.2.0** | `renderlint` | `proofshot` | Percy / Chromatic |
| :--- | :---: | :---: | :---: | :---: |
| **Multi-route suites, auth injection & full interaction DSL** | ✅ **Built-in** | ❌ Static only | ⚠️ Unmaintained | ⚠️ Manual stories |
| **Modal centering (`dx/dy`) + Tailwind/Framer `transform` conflict** | ✅ **Built-in** | ❌ No | ❌ No | ❌ No |
| **Z-Index / Pointer Occlusion (`elementsFromPoint`)** | ✅ **Built-in** | ❌ No | ❌ No | ❌ No |
| **WCAG 2.1 AA contrast + real Tab sticky-header occlusion + font load** | ✅ **Built-in** | ❌ No | ❌ No | ❌ No |
| **Local SHA-256 Golden Baselines + dynamic `--mask`** | ✅ **Zero-SaaS** | ❌ No | ❌ No | ❌ Paid cloud |
| **Post-PixelLeak Privacy Shield (auto PII redaction, zero uploads)** | ✅ **ON by default** | ❌ No | ❌ Public upload | ❌ Cloud upload |
| **3-Mode Offline Proof Studio + `<400`-Token Agent Repair Prompt** | ✅ **1 command** | ❌ No | ❌ Raw PNGs | ❌ Hosted UI |
| **Built-in Stdio MCP Server + Reusable GitHub Action** | ✅ **7 tools + `action.yml`** | ❌ No | ❌ No | ❌ No |

---

## 10-Second Quick Start

Auto-detects installed Chrome, Edge, or Chromium (no forced 300MB download) and passes `--use-mock-keychain` automatically on macOS.

```bash
# Run directly from GitHub Release tarball (no global install needed)
npx -y --package https://github.com/xixihhhh/uiproof/releases/download/v0.2.0/uiproof-0.2.0.tgz \
  uiproof check http://localhost:3000 \
  --steps "click:#open-upgrade-modal" \
  --format agent
```

Or clone & try the bundled showcase (`examples/demo-app/`):

```bash
git clone https://github.com/xixihhhh/uiproof.git && cd uiproof
npm install && npm run build

# 1. Catch all 5 real bugs (modal, occlusion, 390px overflow, WCAG AA, sticky-header focus) in <400 tokens
node dist/cli.js check examples/demo-app/before-broken.html \
  --config examples/demo-app/uiproof.config.json \
  --format agent

# 2. Generate Retina proof-strip.png + 3-mode offline Proof Studio HTML + PR_PROOF.md
node dist/cli.js diff \
  examples/demo-app/before-broken.html \
  examples/demo-app/after-fixed.html \
  --config examples/demo-app/uiproof.config.json \
  --out .uiproof
node dist/cli.js pr-markdown --input .uiproof/diff-report.json --out .uiproof/PR_PROOF.md

# 3. Run multi-checkpoint declarative suite
node dist/cli.js suite examples/demo-app/uiproof.config.json --out .uiproof/suite

# 4. Save & compare local SHA-256 Golden Baselines
node dist/cli.js baseline save billing examples/demo-app/after-fixed.html --steps "click:#open-upgrade-modal"
node dist/cli.js baseline compare billing examples/demo-app/after-fixed.html --steps "click:#open-upgrade-modal" --threshold 0.5
```

---

## 12 Deterministic Frontend & Accessibility Probes

| # | Probe | What It Catches |
| :-: | :--- | :--- |
| **1** | **Horizontal Overflow** | `scrollWidth > clientWidth` on Desktop `1440×900` & Mobile `390×844` + exact offending selector & `overflowPx`. |
| **2** | **Modal / Dialog Centering & Clipping** | Exact `dx/dy` offset, viewport edge clipping, and **Tailwind `translate` vs CSS `transform` matrix collisions**. |
| **3** | **Overflow-Hidden Clipping** | Interactive controls or text chopped by an ancestor's `overflow: hidden \| clip`. |
| **4** | **Z-Index / Pointer Occlusion** | `document.elementsFromPoint(cx, cy)` catching transparent overlays blocking button/link clicks. |
| **5** | **WCAG 2.1 AA Color Contrast (`wcag-contrast`)** | Alpha-composites nested DOM backgrounds, flagging `<4.5:1` body / `<3.0:1` large text with exact `#HEX` & ratio. |
| **6** | **Real Keyboard Tab Focus & Sticky Occlusion (`keyboard-focus`)** | Real `Tab`/`Shift+Tab` traversal detecting stripped `:focus-visible` outlines AND controls obscured behind sticky/fixed headers (WCAG 2.4.11). |
| **7** | **Font Load & Fallback (`font-load`)** | Inspects `document.fonts` for failed/missing `@font-face` faces and fallback stacks. |
| **8** | **CLS (Cumulative Layout Shift)** | Buffered `PerformanceObserver` (`layout-shift`) catching jumpy layout shifts. |
| **9** | **Broken Media & Runtime Errors** | `naturalWidth === 0` images, `pageerror`, `console.error`, and HTTP `4xx/5xx` responses. |
| **10** | **Mobile Touch Targets & Text Overlap** | Mobile interactive targets `< 32px` and colliding sibling text nodes. |
| **11** | **Worst-Case Data Stress (`--stress`)** | Non-destructive injection of long CJK/Latin strings, unbreakable emails, and `$9,999,999,999.99`. |
| **12** | **Dynamic Region Masking (`--mask`)** | Excludes live clocks, avatars, and counters from pixel diffs so CI never flakes. |

---

## Reusable GitHub Action (Post-PixelLeak Compliant)

Use `xixihhhh/uiproof@v0.2.0` directly in CI. It generates `PR_PROOF.md` (published to `$GITHUB_STEP_SUMMARY`) and uploads redacted PNGs & Proof Studio HTML **exclusively as private workflow artifacts**:

```yaml
name: UI Proof Gate
on: [pull_request]

jobs:
  uiproof:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: xixihhhh/uiproof@v0.2.0
        with:
          mode: diff # check | diff | suite | baseline-compare
          before: examples/demo-app/before-broken.html
          after: examples/demo-app/after-fixed.html
          steps: "click:#open-upgrade-modal"
          mask: ".live-clock"
          out-dir: .uiproof
          artifact-name: uiproof-proof-artifacts
```

---

## Coding Agent Integration (7-Tool Stdio MCP + Skill)

### Claude Code / Cursor / Codex MCP Config

```json
{
  "mcpServers": {
    "uiproof": {
      "command": "npx",
      "args": [
        "-y",
        "--package",
        "https://github.com/xixihhhh/uiproof/releases/download/v0.2.0/uiproof-0.2.0.tgz",
        "uiproof",
        "mcp"
      ]
    }
  }
}
```

**7 Built-In Stdio Tools:**
`uiproof_check` · `uiproof_diff` · `uiproof_probe_interaction` · `uiproof_stress_test` · `uiproof_audit_a11y` · `uiproof_baseline_compare` · `uiproof_run_suite`

Plugin manifests & skills ship at [`.claude-plugin/marketplace.json`](.claude-plugin/marketplace.json), [`.agents/plugins/marketplace.json`](.agents/plugins/marketplace.json), and [`skills/uiproof/SKILL.md`](skills/uiproof/SKILL.md).

---

## CLI Reference

```bash
uiproof check <url|file> [options]      # 12 deterministic geometry, WCAG AA, focus, font & runtime probes
uiproof diff <before> <after> [options] # Retina proof-strip.png + 3-mode offline Proof Studio HTML
uiproof suite [uiproof.config.json]     # Multi-route, multi-checkpoint suite with auth & full interaction DSL
uiproof baseline save <name> [target]   # Capture local SHA-256 golden baseline (.uiproof/baselines/<name>/)
uiproof baseline compare <name> [target]# Compare against golden baseline (--threshold, --mask, SHA-256 verify)
uiproof baseline update <name> [target] # Update existing golden baseline & report changed SHA-256 keys
uiproof baseline list                   # List local golden baselines
uiproof pr-markdown [options]           # Emit Post-PixelLeak safe PR_PROOF.md tables (deltas, WCAG, PII)
uiproof pr-guide                        # Print safe PR & GitHub Actions artifact guide
uiproof init                            # Scaffold starter v0.2.0 uiproof.config.json
uiproof mcp                             # Start built-in 7-tool stdio MCP server
```

---

## License

MIT © [xixihhhh](https://github.com/xixihhhh)
