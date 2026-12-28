<div align="center">

# uiproof

**[Open the dual-theme + CLS report · 128 KB](https://xixihhhh.github.io/uiproof/assets/vitals-report.html)**

In 10 seconds, select **dark-bug → dark** to see the missing order total, then **jump** to see the order shift 238 px. This capture fails the 0.1 CLS limit with a score of **0.203**.

Local-first interactive visual verification, dual-theme Light/Dark CDP proof, 4-viewport responsive breakpoint matrix, WCAG 2.1 AA &amp; keyboard focus probing, local SHA-256 golden baselines, and Post-PixelLeak PR proof gate for **Claude Code**, **Codex**, and **Cursor**.

[![CI](https://github.com/xixihhhh/uiproof/actions/workflows/ci.yml/badge.svg)](https://github.com/xixihhhh/uiproof/actions/workflows/ci.yml)
[![Security](https://github.com/xixihhhh/uiproof/actions/workflows/security.yml/badge.svg)](https://github.com/xixihhhh/uiproof/actions/workflows/security.yml)
[![Release](https://img.shields.io/github/v/release/xixihhhh/uiproof?display_name=tag)](https://github.com/xixihhhh/uiproof/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-15803D.svg)](LICENSE)
[![Node >= 20](https://img.shields.io/badge/node-%3E%3D20-0C0C0E.svg)](package.json)

[Landing Page](https://xixihhhh.github.io/uiproof/) · [简体中文](README.zh-CN.md) · [Security Policy](SECURITY.md)

</div>

---

### Interactive 3-Mode Offline Proof Studio · 9.1 MB (`uiproof diff` on [`examples/demo-app/`](examples/demo-app/))

<p align="center">
  <a href="https://xixihhhh.github.io/uiproof/assets/demo-report.html">
    <img src="docs/assets/demo.gif" alt="Real interactive uiproof 3-mode offline Proof Studio walkthrough — Swipe Slider across broken vs fixed modal, Onion-Skin Blend, Desktop/Mobile switcher, and Light/Dark theme toggle" width="100%" />
  </a>
</p>

> **[Open the live 3-mode offline Interactive Proof Studio →](https://xixihhhh.github.io/uiproof/assets/demo-report.html)** (100% self-contained, zero CDN requests: **Swipe Slider** | **Onion-Skin Blend** | **Side-by-Side** + clickable finding highlighting + 1-Click Copy Agent Fix Prompt + Post-PixelLeak redaction audit · [Static Retina proof-strip.png](docs/assets/proof-strip.png)).

---

## Check both themes and catch layout shifts in v0.4.0

[Open the 128 KB example report](https://xixihhhh.github.io/uiproof/assets/vitals-report.html) · [Test page](examples/demo-app/vitals.html) · [Suite YAML](examples/demo-app/vitals.yaml)

`uiproof init` only creates `uiproof.config.json`. To capture screenshots, run `prove`, `matrix` or `suite` with Chrome, Edge or Chromium installed locally. Run the examples below from the repository root with the CLI installed. **Exit code `1` is expected for `vitals.yaml`** because the suite includes deliberately broken pages. Exit code `2` indicates a setup or execution error.

```bash
uiproof suite examples/demo-app/vitals.yaml --themes light,dark --vitals --out proof
uiproof pr-markdown --input proof/suite-report.json --out proof/PR_PROOF.md
uiproof check 'examples/demo-app/vitals.html#late' --viewports 960x700 \
  --steps 'click:#review;;checkpoint:review' --vitals --max-cls 0.1 --json
```

Open `proof/report.html` and switch themes on the same route, viewport and checkpoint. The stable route passes, the jump route moves the order summary, and the dark-only regression hides the total and breaks delivery contrast. Use `--themes light,dark` with `check`, `suite`, `matrix`, `diff` and `baseline compare`. The CLI overrides route themes. Each pass runs contrast and focus checks. Paired scans also compare matching text elements for hidden or transparent labels. Dynamic content and intentional substitutions need review.

```bash
uiproof baseline save receipt examples/demo-app/vitals.html --themes light,dark
uiproof baseline compare receipt 'examples/demo-app/vitals.html#dark-bug' --themes light,dark --out diff
```

Each baseline uses a separate key per route, checkpoint, viewport and theme. Missing or extra keys fail comparison. For suites, pass `--config routes.yaml` to both commands instead of a target.

**Measurement window.** A buffered observer starts before navigation. `--vitals` waits one second at each checkpoint, or at the final state when there are no checkpoints. Set `vitalsWaitMs` in JSON/YAML or add a `wait` step for slower pages. The [CLS score](https://web.dev/articles/cls) uses the largest burst of unexpected shifts, with gaps below one second and a five-second window. Recent input is excluded. JSON retains the ten largest shifts in that window, source selectors and rectangles, the latest observed LCP and long-task statistics. This is a lab sample of the current top-level document. A full navigation starts a new observation. LCP may be unavailable, especially on textless pages.

`--max-cls` enables diagnostics and sets the failure threshold (default `0.1`). Use `vitals: true` and `maxCls: 0.1` in JSON/YAML. The existing `clsThreshold` remains supported. Exit codes are 0 for pass, 1 for failed checks, 2 for invalid input or probe failure. The composite action accepts `vitals`, `max-cls` and `themes` with an explicit JSON config. It still publishes only counts by default.

### Included since `v0.3.0`

1. **Dual-Theme Light/Dark Proof (`uiproof prove <url> --themes light,dark`)** — Uses Chrome DevTools Protocol `Emulation.setEmulatedMedia({ features: [{ name: 'prefers-color-scheme', value: theme }] })` to run full visual + WCAG 2.1 AA contrast + layout probes in BOTH light and dark themes from a single command. Automatically catches dark-mode text-on-dark contrast failures, emits per-theme structured `themeResults` + `darkModeContrastFailureCount`, and renders a side-by-side Retina **Dual-Theme Proof Sheet PNG** (`theme-proof-sheet.png`).
2. **Responsive Breakpoint Matrix Proof (`uiproof matrix <url> --widths 375,768,1280,1440`)** — Captures all specified breakpoints (default `375,768,1280,1440`) in **ONE shared headless Chromium session**, checking horizontal overflow (`scrollWidth > innerWidth`), mobile/tablet touch target sizes (`< 44×44px`), and WCAG AA contrast/layout probes at each width. Composites a crisp labeled **4-Viewport Responsive Proof Sheet PNG** (`matrix-proof-sheet.png`) with width badges, PASS/WARN/FAIL indicators, and agent-friendly JSON / `<400`-token output.
3. **8-Tool Native Stdio MCP Server (`uiproof mcp`)** — Adds **`uiproof_matrix`** and full dual-theme `themes: "light,dark"` support across MCP tools alongside `uiproof_check`, `uiproof_diff`, `uiproof_probe_interaction`, `uiproof_stress_test`, `uiproof_audit_a11y`, `uiproof_baseline_compare`, and `uiproof_run_suite`.
4. **Homebrew Tap & Zero-Vulnerability Supply Chain** — Install globally via `brew install xixihhhh/tap/uiproof` or zero-install from the GitHub Release tarball, backed by continuous `npm audit --audit-level=high` (0 vulnerabilities).

### Included Since `v0.2.0`

- **Declarative Multi-Route Suites (`uiproof suite`)** with auth injection (`cookies`, `headers`, `localStorage`, `storageState`) and full interaction DSL (`click`, `dblclick`, `fill`, `select`, `hover`, `press`, `scroll`, `waitForSelector`, `waitForTimeout`, named `checkpoint`).
- **Local SHA-256 Golden Baselines (`uiproof baseline save|compare|update`)** with `--threshold` and dynamic `--mask "<css-selector>"` exclusion.
- **3-Mode Offline Proof Studio (`report.html`)**, local text-only **`PR_PROOF.md`**, and reusable GitHub Action **[`action.yml`](action.yml)** (supports `check | diff | matrix | suite | baseline-compare`).

---

## Comparison

| Capability | **uiproof v0.4.0** | `renderlint` | `proofshot` | Percy / Chromatic |
| :--- | :---: | :---: | :---: | :---: |
| **Dual-theme Light/Dark CDP proof (`--themes light,dark`) + dark contrast** | ✅ **Built-in** | ❌ No | ❌ No | ⚠️ Manual stories |
| **4-Viewport Responsive Breakpoint Matrix (`375/768/1280/1440`) + Proof Sheet** | ✅ **1 session** | ❌ No | ❌ No | ❌ Paid cloud |
| **Multi-route suites, auth injection & full interaction DSL** | ✅ **Built-in** | ❌ Static only | ⚠️ Unmaintained | ⚠️ Manual stories |
| **Modal centering (`dx/dy`), z-index occlusion & Tailwind/Framer `transform`** | ✅ **Built-in** | ❌ No | ❌ No | ❌ No |
| **WCAG 2.1 AA contrast + real Tab sticky-header occlusion + `<44px` touch** | ✅ **Built-in** | ❌ No | ❌ No | ❌ No |
| **Local SHA-256 Golden Baselines + dynamic `--mask`** | ✅ **Zero-SaaS** | ❌ No | ❌ No | ❌ Paid cloud |
| **Privacy Shield (local screenshot redaction)** | ✅ **ON by default** | ❌ No | ❌ Public upload | ❌ Cloud upload |
| **3-Mode Offline Proof Studio + 8-Tool Stdio MCP + Reusable Action** | ✅ **Built-in** | ❌ No | ❌ Raw PNGs | ❌ Hosted UI |

---

## 10-Second Quick Start

Start your app at `http://localhost:3000` or substitute its URL below. UIProof detects a local Chrome, Edge or Chromium installation. `uiproof init` writes a starter config only. Run `prove` to capture the page.

```bash
# Option 1: Install via Homebrew (macOS / Linux)
brew install xixihhhh/tap/uiproof

# Option 2: Run directly from GitHub Release v0.4.0 tarball (zero install)
npx -y --package https://github.com/xixihhhh/uiproof/releases/download/v0.4.0/uiproof-0.4.0.tgz \
  uiproof prove http://localhost:3000 \
  --themes light,dark \
  --out .uiproof \
  --format agent

# 4-Viewport Responsive Breakpoint Matrix (375, 768, 1280, 1440) in ONE Chromium session
npx -y --package https://github.com/xixihhhh/uiproof/releases/download/v0.4.0/uiproof-0.4.0.tgz \
  uiproof matrix http://localhost:3000 \
  --widths 375,768,1280,1440 \
  --themes light,dark \
  --out .uiproof \
  --format agent
```

Or clone & try the bundled showcase (`examples/demo-app/`):

```bash
git clone https://github.com/xixihhhh/uiproof.git && cd uiproof
npm install && npm run build

# 1. Dual-theme light/dark proof (CDP Emulation.setEmulatedMedia)
node dist/cli.js prove docs/index.html --themes light,dark --out .uiproof/themes --format agent

# 2. 4-Viewport Responsive Matrix + labeled Proof Sheet PNG (375,768,1280,1440)
node dist/cli.js matrix examples/demo-app/after-fixed.html \
  --widths 375,768,1280,1440 \
  --out .uiproof/matrix

# 3. Expect exit 1 on this deliberately broken page. Catch all 5 real bugs (modal, occlusion, 390px overflow, WCAG AA, sticky-header focus) in <400 tokens
node dist/cli.js check examples/demo-app/before-broken.html \
  --config examples/demo-app/uiproof.config.json \
  --format agent

# 4. Generate Retina proof-strip.png + 3-mode offline Proof Studio HTML + PR_PROOF.md
node dist/cli.js diff \
  examples/demo-app/before-broken.html \
  examples/demo-app/after-fixed.html \
  --config examples/demo-app/uiproof.config.json \
  --out .uiproof
node dist/cli.js pr-markdown --input .uiproof/diff-report.json --out .uiproof/PR_PROOF.md
```

---

## 12 Deterministic Frontend & Accessibility Probes

| # | Probe | What It Catches |
| :-: | :--- | :--- |
| **1** | **Horizontal Overflow** | `scrollWidth > innerWidth / clientWidth` across breakpoints (`375/768/1280/1440`) + exact offending selector & `overflowPx`. |
| **2** | **Modal / Dialog Centering & Clipping** | Exact `dx/dy` offset, viewport edge clipping, and **Tailwind `translate` vs CSS `transform` matrix collisions**. |
| **3** | **Overflow-Hidden Clipping** | Interactive controls or text chopped by an ancestor's `overflow: hidden \| clip`. |
| **4** | **Z-Index / Pointer Occlusion** | `document.elementsFromPoint(cx, cy)` catching transparent overlays blocking button/link clicks. |
| **5** | **Dual-Theme WCAG 2.1 AA Contrast (`wcag-contrast`)** | Alpha-composites nested DOM backgrounds in both `light` and CDP-emulated `dark` mode, explicitly flagging dark-mode text-on-dark `<4.5:1` / `<3.0:1` failures with exact `#HEX` & ratio. |
| **6** | **Real Keyboard Tab Focus & Sticky Occlusion (`keyboard-focus`)** | Real `Tab`/`Shift+Tab` traversal detecting stripped `:focus-visible` outlines AND controls obscured behind sticky/fixed headers (WCAG 2.4.11). |
| **7** | **Font Load & Fallback (`font-load`)** | Inspects `document.fonts` for failed/missing `@font-face` faces and fallback stacks. |
| **8** | **CLS (Cumulative Layout Shift)** | Buffered `PerformanceObserver` (`layout-shift`) catching jumpy layout shifts. |
| **9** | **Broken Media & Runtime Errors** | `naturalWidth === 0` images, `pageerror`, `console.error`, and HTTP `4xx/5xx` responses. |
| **10** | **Touch Targets (`<44×44px`) & Text Overlap** | Undersized mobile/tablet interactive targets (`< 44×44px` in `uiproof matrix`, configurable via `--touch-target-min` & `--strict-touch`) and colliding sibling text nodes. |
| **11** | **Worst-Case Data Stress (`--stress`)** | Non-destructive injection of long CJK/Latin strings, unbreakable emails, and `$9,999,999,999.99`. |
| **12** | **Dynamic Region Masking (`--mask`)** | Excludes live clocks, avatars, and counters from pixel diffs so CI never flakes. |

---

## Reusable GitHub Action

The **v0.3.0** tag predates these safeguards. Pin the reviewed revision below, replace `public/index.html` with your test page and run in an isolated job without secrets. The action installs its locked browser revision and runs page JavaScript. Use synthetic data and authorized targets.

```yaml
name: UI Proof Gate
on: [pull_request]
permissions:
  contents: read
jobs:
  uiproof:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      - uses: xixihhhh/uiproof@bd0e96edac929f0f2624d534bed616e7b5a4e062
        with:
          mode: matrix
          target: public/index.html
          widths: "375,768,1280,1440"
          themes: "light,dark"
          vitals: "true"
          max-cls: "0.1"
          upload-full-report: 'false'
```

The default artifact is `uiproof-summary` and contains only `summary.json` with integer counts. It expires after three days. The step summary shows the result and counts. The full report, screenshots and `PR_PROOF.md` stay on the runner. Review URLs, page text and paths before sharing any report. [Repository readers can download artifacts](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/download-workflow-artifacts).

- Use `check`, `matrix`, `diff`, `suite` or `baseline-compare`. Supply `config` explicitly for suites. Other modes ignore workspace configuration unless requested. Keep privacy enabled.
- Only set `upload-full-report: 'true'` for reviewed, non-sensitive content. This adds a separate three-day `uiproof-full` artifact containing files from this run only. Use different `artifact-name` prefixes for multiple checks.
- Read `passed`, `summary-file`, `artifacts-dir` and `markdown-path` from the action outputs. Set `out-dir` for a local copy in a fresh subdirectory. Existing files are never included in an upload. A failed check still fails the job.

---

## Coding Agent Integration (8-Tool Stdio MCP + Skill)

### Claude Code / Cursor / Codex MCP Config

```json
{
  "mcpServers": {
    "uiproof": {
      "command": "npx",
      "args": [
        "-y",
        "--package",
        "https://github.com/xixihhhh/uiproof/releases/download/v0.4.0/uiproof-0.4.0.tgz",
        "uiproof",
        "mcp"
      ]
    }
  }
}
```

**8 Built-In Stdio Tools:**
`uiproof_check` · `uiproof_matrix` · `uiproof_diff` · `uiproof_probe_interaction` · `uiproof_stress_test` · `uiproof_audit_a11y` · `uiproof_baseline_compare` · `uiproof_run_suite`

Plugin manifests & skills ship at [`.claude-plugin/marketplace.json`](.claude-plugin/marketplace.json), [`.agents/plugins/marketplace.json`](.agents/plugins/marketplace.json), and [`skills/uiproof/SKILL.md`](skills/uiproof/SKILL.md).

---

## CLI Reference

```bash
uiproof prove <url|file> --themes light,dark  # Dual-theme CDP light/dark proof + theme-proof-sheet.png (alias: check)
uiproof matrix <url|file> [options]           # 4-viewport matrix (375,768,1280,1440) + matrix-proof-sheet.png in 1 session
uiproof diff <before> <after> [options]       # Retina proof-strip.png + 3-mode offline Proof Studio HTML
uiproof suite [uiproof.config.json]           # Multi-route, multi-checkpoint suite with auth & full interaction DSL
uiproof baseline save <name> [target]         # Capture local SHA-256 golden baseline (.uiproof/baselines/<name>/)
uiproof baseline compare <name> [target]      # Compare against golden baseline (--threshold, --mask, SHA-256 verify)
uiproof baseline update <name> [target]       # Update existing golden baseline & report changed SHA-256 keys
uiproof baseline list                         # List local golden baselines
uiproof pr-markdown [options]                 # Emit Post-PixelLeak safe PR_PROOF.md tables (deltas, matrix, themes, PII)
uiproof pr-guide                              # Print safe PR & GitHub Actions artifact guide
uiproof init                                  # Scaffold starter v0.4.0 uiproof.config.json
uiproof mcp                                   # Start built-in 8-tool stdio MCP server
```

---

## License

MIT © [xixihhhh](https://github.com/xixihhhh)
