# Contributing to uiproof

Thanks for helping make Coding Agents stop lying about UI fixes!

## Development Setup

Requirements: **Node.js 20+** and a local Chrome/Edge/Chromium browser (or `npx playwright-core install chromium`).

```bash
git clone https://github.com/xixihhhh/uiproof.git
cd uiproof
npm install
npm run typecheck
npm run build
npm test
```

## Project Structure

- `src/checks/` — Pure geometric helpers (`geometry.ts`) and in-browser DOM probe (`probe.ts`)
- `src/privacy/` — Post-PixelLeak PII/secret patterns (`patterns.ts`) and DOM shield (`shield.ts`)
- `src/stress/` — Non-destructive worst-case text stress probe (`stress-probe.ts`)
- `src/visual/` — Pure-JS `pixelmatch` diff (`pixel-diff.ts`), Retina contact-sheet compositor (`compositor.ts`), and offline HTML report (`html-report.ts`)
- `src/format/` — `<400`-token agent payload formatter, console formatter, and PR guide
- `src/mcp/` — Built-in stdio MCP server (`uiproof mcp`)
- `examples/demo-app/` — Intentional-bug showcase used by E2E tests and real asset generation

## Guidelines

1. **Keep native dependencies at zero**: Do not add C++ native addons (`sharp`, `canvas`, etc.). Use pure JS (`pngjs`, `pixelmatch`) or offscreen Playwright rendering.
2. **Always keep Privacy Shield ON by default** and never introduce outbound screenshot uploads.
3. **Add tests for every check or redaction rule**: Unit tests belong in `tests/*.test.ts`; browser E2E tests belong in `tests/e2e.browser.test.ts`.
4. **Verify before opening a PR**:
   ```bash
   npm run typecheck && npm run build && npm test
   ```
5. If your PR changes UI rendering or proof strip layout, run `npm run generate:assets` and attach the redacted proof strip!
