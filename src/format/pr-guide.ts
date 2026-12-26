export function renderPrGuide(): string {
  return `
uiproof · Post-PixelLeak Safe PR Attachment Guide
=================================================

WHY THIS MATTERS (Post-PixelLeak, Sep 2026)
-------------------------------------------
Never let a coding agent upload internal screenshots to public image hosts,
public GitHub repos, or unauthenticated CDNs. uiproof enforces a hard
local-first policy:
  1. Privacy Shield is ON by default (masks emails, phones, API keys, JWTs,
     passwords, and [data-private] blocks BEFORE capture).
  2. Zero external uploads — every PNG & HTML proof stays on local disk.

OPTION A · Attach locally inside a private GitHub PR (recommended)
------------------------------------------------------------------
1. Generate redacted proof artifacts locally:
     npx uiproof diff http://localhost:3000/before http://localhost:3000/after \\
       --steps "click:#open-modal" \\
       --out .uiproof

2. Drag \`.uiproof/proof-strip.png\` directly into your GitHub PR comment box
   (GitHub scopes uploaded PR attachments to your repo's access controls), OR
   inspect \`.uiproof/report.html\` locally in your browser.

OPTION B · Private GitHub Actions Artifact Workflow (zero public exposure)
--------------------------------------------------------------------------
Add this job to \`.github/workflows/uiproof.yml\`:

  name: UI Proof Gate
  on: [pull_request]
  jobs:
    uiproof:
      runs-on: ubuntu-latest
      steps:
        - uses: actions/checkout@v4
        - uses: actions/setup-node@v4
          with:
            node-version: 20
        - run: npm ci
        - run: npx playwright-core install chromium
        - name: Run local app & uiproof check
          run: |
            npx uiproof check http://localhost:3000 \\
              --steps "click:#open-modal" \\
              --out .uiproof \\
              --format agent
        - uses: actions/upload-artifact@v4
          if: always()
          with:
            name: uiproof-artifacts
            path: .uiproof/
            retention-days: 14

OPTION C · Agent / MCP Low-Token Loop (no image upload at all)
--------------------------------------------------------------
Run \`uiproof check <url> --format agent\` or connect \`uiproof mcp\`.
Your coding agent receives <400 tokens of exact geometric coordinates
(dx/dy px, offending CSS, z-index blocker) instead of uploading screenshots.
`.trim();
}
