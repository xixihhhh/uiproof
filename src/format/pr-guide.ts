export function renderPrGuide(): string {
  return `
uiproof · Post-PixelLeak Safe PR Attachment & CI Gate Guide
===========================================================

WHY THIS MATTERS (Post-PixelLeak, Sep 2026)
-------------------------------------------
Never let a coding agent upload internal screenshots to public image hosts,
public GitHub repos, or unauthenticated CDNs. Run against approved, synthetic data.
  1. Privacy Shield is ON by default (masks emails, phones, API keys, JWTs,
     passwords, and [data-private] blocks BEFORE capture).
  2. Review local reports before sharing. Signed-in repository readers can
     download workflow artifacts, including those from public repositories.

OPTION A · Reusable Composite GitHub Action (recommended)
---------------------------------------------------------
Use the pinned workflow at https://github.com/xixihhhh/uiproof#reusable-github-action
with read-only permissions, an isolated runner and no credentials. The v0.3.0
tag predates these protections. The current action uploads only summary.json
for three days. Full reports require explicit upload-full-report opt-in.
Never enable that option for sensitive pages.

OPTION B · Install via Homebrew or Release Tarball & Run Dual-Theme / Matrix
----------------------------------------------------------------------------
  brew install xixihhhh/tap/uiproof

  # Or zero-install from GitHub Release v0.3.0 tarball:
  npx -y --package https://github.com/xixihhhh/uiproof/releases/download/v0.3.0/uiproof-0.3.0.tgz uiproof prove http://localhost:3000 --themes light,dark --out .uiproof
  npx -y --package https://github.com/xixihhhh/uiproof/releases/download/v0.3.0/uiproof-0.3.0.tgz uiproof matrix http://localhost:3000 --widths 375,768,1280,1440 --out .uiproof
  npx -y --package https://github.com/xixihhhh/uiproof/releases/download/v0.3.0/uiproof-0.3.0.tgz uiproof pr-markdown --input .uiproof/matrix-report.json --out .uiproof/PR_PROOF.md

Inspect PR_PROOF.md, screenshots, URLs and local paths before sharing any
proof. Keep private material off public repositories and image hosts.

OPTION C · Local Golden Baselines + 8-Tool Stdio MCP Loop
---------------------------------------------------------
  npx -y --package https://github.com/xixihhhh/uiproof/releases/download/v0.3.0/uiproof-0.3.0.tgz uiproof baseline save main http://localhost:3000 --mask ".live-clock"
  npx -y --package https://github.com/xixihhhh/uiproof/releases/download/v0.3.0/uiproof-0.3.0.tgz uiproof baseline compare main http://localhost:3000 --threshold 0.5

Or connect \`uiproof mcp\` so your Coding Agent calls uiproof_check, uiproof_matrix,
uiproof_audit_a11y, uiproof_baseline_compare, and uiproof_run_suite in <400 tokens.
`.trim();
}
