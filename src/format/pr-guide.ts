export function renderPrGuide(): string {
  return `
uiproof · Post-PixelLeak Safe PR Attachment & CI Gate Guide
===========================================================

WHY THIS MATTERS (Post-PixelLeak, Sep 2026)
-------------------------------------------
Never let a coding agent upload internal screenshots to public image hosts,
public GitHub repos, or unauthenticated CDNs. uiproof enforces a hard
local-first policy:
  1. Privacy Shield is ON by default (masks emails, phones, API keys, JWTs,
     passwords, and [data-private] blocks BEFORE capture).
  2. Zero external uploads — every PNG & HTML Proof Studio stays on local disk
     or inside private GitHub Actions workflow artifacts.

OPTION A · Reusable Composite GitHub Action (recommended)
---------------------------------------------------------
Add this job to \`.github/workflows/uiproof.yml\`:

  name: UI Proof Gate
  on: [pull_request]
  jobs:
    uiproof:
      runs-on: ubuntu-latest
      steps:
        - uses: actions/checkout@v4
        - uses: xixihhhh/uiproof@v0.3.0
          with:
            mode: diff
            before: examples/demo-app/before-broken.html
            after: examples/demo-app/after-fixed.html
            steps: "click:#open-upgrade-modal"
            out-dir: .uiproof
            artifact-name: uiproof-proof-artifacts

The action automatically generates PR_PROOF.md (deltas, WCAG AA, focus, PII
redactions) and uploads .uiproof/ ONLY as a private workflow artifact.

OPTION B · Install via Homebrew or Release Tarball & Run Dual-Theme / Matrix
----------------------------------------------------------------------------
  brew install xixihhhh/tap/uiproof

  # Or zero-install from GitHub Release v0.3.0 tarball:
  npx -y --package https://github.com/xixihhhh/uiproof/releases/download/v0.3.0/uiproof-0.3.0.tgz uiproof prove http://localhost:3000 --themes light,dark --out .uiproof
  npx -y --package https://github.com/xixihhhh/uiproof/releases/download/v0.3.0/uiproof-0.3.0.tgz uiproof matrix http://localhost:3000 --widths 375,768,1280,1440 --out .uiproof
  npx -y --package https://github.com/xixihhhh/uiproof/releases/download/v0.3.0/uiproof-0.3.0.tgz uiproof pr-markdown --input .uiproof/matrix-report.json --out .uiproof/PR_PROOF.md

Paste PR_PROOF.md into your PR description, and drag \`.uiproof/proof-strip.png\`
or \`.uiproof/matrix-proof-sheet.png\` directly into your private GitHub PR comment box
(never a public image host).

OPTION C · Local Golden Baselines + 8-Tool Stdio MCP Loop
---------------------------------------------------------
  npx -y --package https://github.com/xixihhhh/uiproof/releases/download/v0.3.0/uiproof-0.3.0.tgz uiproof baseline save main http://localhost:3000 --mask ".live-clock"
  npx -y --package https://github.com/xixihhhh/uiproof/releases/download/v0.3.0/uiproof-0.3.0.tgz uiproof baseline compare main http://localhost:3000 --threshold 0.5

Or connect \`uiproof mcp\` so your Coding Agent calls uiproof_check, uiproof_matrix,
uiproof_audit_a11y, uiproof_baseline_compare, and uiproof_run_suite in <400 tokens.
`.trim();
}
