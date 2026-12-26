<div align="center">

# uiproof

**别再让 Coding Agent 骗你「弹窗已经居中了」——也别再把内部截图泄露到公开仓库（Post-PixelLeak）。**

面向 **Claude Code**、**Codex**、**Cursor** 的本地优先交互式视觉验收、WCAG 2.1 AA / 键盘焦点探测、本地黄金基线与 PR 证据门禁工具。

[![CI](https://github.com/xixihhhh/uiproof/actions/workflows/ci.yml/badge.svg)](https://github.com/xixihhhh/uiproof/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/xixihhhh/uiproof?display_name=tag)](https://github.com/xixihhhh/uiproof/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-15803D.svg)](LICENSE)

[在线 3 模式交互对比工作室](https://xixihhhh.github.io/uiproof/assets/demo-report.html) · [项目官网](https://xixihhhh.github.io/uiproof/) · [English README](README.md) · [安全策略](SECURITY.md)

</div>

---

### 真实交互演示：3 模式离线对比工作室（基于 [`examples/demo-app/`](examples/demo-app/) 实跑 `uiproof diff`）

<p align="center">
  <a href="https://xixihhhh.github.io/uiproof/assets/demo-report.html">
    <img src="docs/assets/demo.gif" alt="uiproof 3 模式离线对比工作室真实交互录屏：Swipe 滑动对比、Onion-Skin 洋葱皮叠透、桌面端/移动端切换与明暗主题切换" width="100%" />
  </a>
</p>

> **[点击体验 3 模式离线交互对比工作室 →](https://xixihhhh.github.io/uiproof/assets/demo-report.html)**（内置 **Swipe 滑动对比** | **Onion-Skin 洋葱皮叠透** | **Side-by-Side 并排**，点击 Finding 列表可在画面直接框选高亮定位，一键复制 `<400` Token Agent 修复提示词，零外部 CDN 依赖 · [静态高清长图 proof-strip.png](docs/assets/proof-strip.png)）。

---

## `v0.2.0` 六大核心能力

1. **多路由多检查点声明式套件引擎（`uiproof suite`）**：支持在 `uiproof.config.json` 中注入登录态（`cookies`、`headers`、`localStorage`、`storageState`），并运行完整交互 DSL（`click`、`dblclick`、`fill`、`select`、`hover`、`press`、`scroll`、`waitForSelector`、`waitForTimeout` 与命名 `checkpoint` 截屏验收）。
2. **4 项真实 Chromium 深度前端探测**：
   - **WCAG 2.1 AA 颜色对比度探测（`wcag-contrast`）**：逐层 Alpha 合成祖先真实背景色，精准报出正文 `<4.5:1` / 大字号 `<3.0:1` 的精确 `#HEX` 与对比度比值。
   - **真实键盘 Tab 焦点与吸顶遮挡探测（`keyboard-focus`）**：发送真实 `Tab` / `Shift+Tab` 按键，抓出被抹掉的 `:focus-visible` 焦点环及被 `sticky`/`fixed` 顶栏遮挡的焦点控件（WCAG 2.4.11）。
   - **字体加载与回退探测（`font-load`）**：检查 `document.fonts` 中加载失败或缺失的 `@font-face` 字重。
   - **动态区域遮罩（`--mask "<css-selector>"`）**：像素对比时自动排除实时时钟、头像、动态计数器区域，CI 永不误报抖动。
3. **本地黄金基线快照管理（`uiproof baseline save|compare|update`）**：本地 `.uiproof/baselines/<name>/` 存档 + SHA-256 完整性清单 + `--threshold` 与 `--mask`，零 SaaS 成本替代 Percy / Chromatic。
4. **2026 离线 3 模式交互对比工作室（`report.html`）**：Warm Alabaster 纸感白 + Pure Obsidian 暗黑切换，支持 **Swipe Slider** / **Onion-Skin Blend** / **Side-by-Side**、Checkpoint/视口切换、点击问题高亮画布坐标、一键复制 `<400` Token 修复提示词。
5. **Post-PixelLeak 安全 PR Markdown（`uiproof pr-markdown`）+ 可复用 GitHub Action（`action.yml`）**：生成纯文本表格 `PR_PROOF.md`，并通过 `uses: xixihhhh/uiproof@v0.2.0` 仅上传私有工作流 Artifact，绝不外传公开图床。
6. **原生 7 工具 Stdio MCP Server（`uiproof mcp`）**：在原有 4 个工具基础上新增 `uiproof_audit_a11y`、`uiproof_baseline_compare`、`uiproof_run_suite`。

---

## 10 秒快速上手

自动复用本机 Chrome / Edge / Chromium（macOS 自动附带 `--use-mock-keychain` 不弹钥匙串弹窗）：

```bash
# 直接通过 GitHub Release 压缩包运行
npx -y --package https://github.com/xixihhhh/uiproof/releases/download/v0.2.0/uiproof-0.2.0.tgz \
  uiproof check http://localhost:3000 \
  --steps "click:#open-upgrade-modal" \
  --format agent
```

或在本地体验内置的 5 大典型 Bug 演示应用：

```bash
git clone https://github.com/xixihhhh/uiproof.git && cd uiproof
npm install && npm run build

# 1. 检测修复前页面（<400 Token 抓出弹窗偏移、点击遮挡、390px 溢出、WCAG 对比度、吸顶焦点遮挡）
node dist/cli.js check examples/demo-app/before-broken.html \
  --config examples/demo-app/uiproof.config.json \
  --format agent

# 2. 生成 Before/After/Diff 证据长图 + 3 模式交互工作室 + PR_PROOF.md
node dist/cli.js diff \
  examples/demo-app/before-broken.html \
  examples/demo-app/after-fixed.html \
  --config examples/demo-app/uiproof.config.json \
  --out .uiproof
node dist/cli.js pr-markdown --input .uiproof/diff-report.json --out .uiproof/PR_PROOF.md

# 3. 运行多检查点声明式套件 & 本地黄金基线
node dist/cli.js suite examples/demo-app/uiproof.config.json --out .uiproof/suite
node dist/cli.js baseline save billing examples/demo-app/after-fixed.html --steps "click:#open-upgrade-modal"
node dist/cli.js baseline compare billing examples/demo-app/after-fixed.html --steps "click:#open-upgrade-modal" --threshold 0.5
```

---

## 在 GitHub Actions 中使用（`action.yml`）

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
          mode: diff
          before: examples/demo-app/before-broken.html
          after: examples/demo-app/after-fixed.html
          steps: "click:#open-upgrade-modal"
          mask: ".live-clock"
          out-dir: .uiproof
          artifact-name: uiproof-proof-artifacts
```

---

## 接入 Claude Code / Codex / Cursor（7 工具 MCP + Skill）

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

内置 7 个工具：`uiproof_check`、`uiproof_diff`、`uiproof_probe_interaction`、`uiproof_stress_test`、`uiproof_audit_a11y`、`uiproof_baseline_compare`、`uiproof_run_suite`。

---

## 开源协议

MIT © [xixihhhh](https://github.com/xixihhhh)
