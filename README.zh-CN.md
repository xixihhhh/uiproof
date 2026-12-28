<div align="center">

# uiproof

**[打开双主题 + CLS 轻量报告 · 128 KB](https://xixihhhh.github.io/uiproof/assets/vitals-report.html)**

用 10 秒看两处拦截。选 **dark-bug → dark**，订单总额在暗色下消失。再选 **jump**，订单区下移 238 像素，这次测得的 CLS 为 **0.203**，超过 0.1 阈值。

面向 **Claude Code**、**Codex**、**Cursor** 的本地优先交互式视觉验收、双主题明暗 CDP 验收、4 断点响应式矩阵、WCAG 2.1 AA / 键盘焦点探测、本地黄金基线与 PR 证据门禁工具。

[![CI](https://github.com/xixihhhh/uiproof/actions/workflows/ci.yml/badge.svg)](https://github.com/xixihhhh/uiproof/actions/workflows/ci.yml)
[![Security](https://github.com/xixihhhh/uiproof/actions/workflows/security.yml/badge.svg)](https://github.com/xixihhhh/uiproof/actions/workflows/security.yml)
[![Release](https://img.shields.io/github/v/release/xixihhhh/uiproof?display_name=tag)](https://github.com/xixihhhh/uiproof/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-15803D.svg)](LICENSE)

[项目官网](https://xixihhhh.github.io/uiproof/) · [English README](README.md) · [安全策略](SECURITY.md)

</div>

---

### 3 模式离线对比工作室 · 9.1 MB（基于 [`examples/demo-app/`](examples/demo-app/) 实跑 `uiproof diff`）

<p align="center">
  <a href="https://xixihhhh.github.io/uiproof/assets/demo-report.html">
    <img src="docs/assets/demo.gif" alt="uiproof 3 模式离线对比工作室真实交互录屏：Swipe 滑动对比、Onion-Skin 洋葱皮叠透、桌面端/移动端切换与明暗主题切换" width="100%" />
  </a>
</p>

> **[点击体验 3 模式离线交互对比工作室 →](https://xixihhhh.github.io/uiproof/assets/demo-report.html)**（内置 **Swipe 滑动对比** | **Onion-Skin 洋葱皮叠透** | **Side-by-Side 并排**，点击 Finding 列表可在画面直接框选高亮定位，一键复制 `<400` Token Agent 修复提示词，零外部 CDN 依赖 · [静态高清长图 proof-strip.png](docs/assets/proof-strip.png)）。

---

## v0.4.0 同时检查亮暗主题和页面跳动

[打开 128 KB 双主题报告](https://xixihhhh.github.io/uiproof/assets/vitals-report.html) · [本地测试页](examples/demo-app/vitals.html) · [YAML 配置](examples/demo-app/vitals.yaml)

`uiproof init` 只生成 `uiproof.config.json`，不会截图。实测需在本机安装 Chrome、Edge 或 Chromium，再运行 `prove`、`matrix` 或 `suite`。以下命令在装好 CLI 后从仓库根目录执行。**反例套件 `vitals.yaml` 返回退出码 `1` 是正常拦截**，其中故意放入了有问题的页面。退出码 `2` 才表示配置或执行出错。

```bash
uiproof suite examples/demo-app/vitals.yaml --themes light,dark --vitals --out proof
uiproof pr-markdown --input proof/suite-report.json --out proof/PR_PROOF.md
uiproof check 'examples/demo-app/vitals.html#late' --viewports 960x700 \
  --steps 'click:#review;;checkpoint:review' --vitals --max-cls 0.1 --json

uiproof baseline save receipt examples/demo-app/vitals.html --themes light,dark
uiproof baseline compare receipt 'examples/demo-app/vitals.html#dark-bug' --themes light,dark --out diff
```

打开 `proof/report.html`，在同一路由、视口和检查点切换主题。稳定页正常，跳动页会定位到订单区，暗色反例会同时报出金额隐藏和配送文字对比度不足。`check`、`suite`、`matrix`、`diff` 和基线命令均可指定主题。命令行优先于路由设置。使用套件基线时，两条命令都指定 `--config routes.yaml`，每个主题单独比对，缺失和多余的截图都会报错。主题间的动态内容和有意替换的文字需人工复核。

`--vitals` 在导航前开始观察，在每个检查点或最后状态额外等待一秒。可在 JSON 或 YAML 设置 `vitalsWaitMs`，也可以增加 `wait` 步骤。CLS 按最严重的连续偏移窗口计分，忽略近期输入引发的偏移。JSON 保留该窗口最大的十次偏移、元素位置、最近测得的 LCP 和长任务统计。数据限于当前顶层页面和观察时段，完整导航会重新计量，无法测得的 LCP 记为 null。

`--max-cls` 会启用详细检测，默认阈值 0.1。配置项为 `vitals: true`、`maxCls: 0.1`，兼容 `clsThreshold`。通过返回 0，检查失败返回 1，输入或执行错误返回 2。GitHub Action 支持 `themes`、`vitals`、`max-cls` 和显式 JSON 配置，默认只上传统计数字。

### `v0.3.0` 起可用的能力

1. **双主题明暗自动验收（`uiproof prove <url> --themes light,dark`）**：通过 CDP `Emulation.setEmulatedMedia({ features: [{ name: 'prefers-color-scheme', value: theme }] })` 在单条命令里同时跑完浅色与深色模式的视觉截图、WCAG 2.1 AA 对比度与布局探测，自动抓出暗黑模式「黑字配黑底」对比度失效，输出分主题结构化报告（`themeResults` / `darkModeContrastFailureCount`）与高清并排 **双主题证据图 PNG**（`theme-proof-sheet.png`）。
2. **4 视口响应式断点矩阵（`uiproof matrix <url> --widths 375,768,1280,1440`）**：在**单个无头 Chromium 会话**中连续采集所有断点（默认 `375,768,1280,1440`，可叠加 `--themes light,dark`），逐一检测横向溢出（`scrollWidth > innerWidth`）、移动端/平板触控目标尺寸（`< 44×44px`）及 WCAG AA 对比度与布局探测，并零原生依赖合成带宽度标签与 PASS/WARN/FAIL 徽章的 **4 视口响应式证据表 PNG**（`matrix-proof-sheet.png`）+ JSON / `<400` Token Agent 报告。
3. **原生 8 工具 Stdio MCP Server（`uiproof mcp`）**：新增 **`uiproof_matrix`** 响应式矩阵工具，并为现有工具补齐双主题 `themes: "light,dark"` 能力与结构化返回。
4. **Homebrew Tap 一键安装 & 0 高危漏洞**：支持 `brew install xixihhhh/tap/uiproof` 与 GitHub Release `.tgz` 零安装直跑，`npm audit --audit-level=high` 保持 0 漏洞。

### `v0.2.0` 基础能力一并包含

- **多路由多检查点声明式套件引擎（`uiproof suite`）**、**本地 SHA-256 黄金基线（`uiproof baseline save|compare|update`）**、**动态区域 `--mask`**、**3 模式离线对比工作室（`report.html`）**、**Post-PixelLeak 隐私护盾** 与 **可复用 GitHub Action（[`action.yml`](action.yml)）**。

---

## 10 秒快速上手

先在 `http://localhost:3000` 启动应用，或把下方地址换成你的页面。UIProof 会查找本机已安装的 Chrome、Edge 或 Chromium。`uiproof init` 只生成配置，用 `prove` 才会实测并截图。

```bash
# 方式 1：通过 Homebrew 安装
brew install xixihhhh/tap/uiproof

# 方式 2：通过 GitHub Release v0.4.0 压缩包零安装直接运行
# 双主题 Light/Dark 验收（自动抓出暗黑模式对比度 Bug）
npx -y --package https://github.com/xixihhhh/uiproof/releases/download/v0.4.0/uiproof-0.4.0.tgz \
  uiproof prove http://localhost:3000 \
  --themes light,dark \
  --out .uiproof \
  --format agent

# 4 断点响应式矩阵（375,768,1280,1440）+ 合成 4 视口证据图 PNG
npx -y --package https://github.com/xixihhhh/uiproof/releases/download/v0.4.0/uiproof-0.4.0.tgz \
  uiproof matrix http://localhost:3000 \
  --widths 375,768,1280,1440 \
  --themes light,dark \
  --out .uiproof \
  --format agent
```

或在本地体验内置的 5 大典型 Bug 演示应用：

```bash
git clone https://github.com/xixihhhh/uiproof.git && cd uiproof
npm install && npm run build

# 1. 检测修复前页面，预期退出码为 1（<400 Token 抓出弹窗偏移、点击遮挡、390px 溢出、WCAG 对比度、吸顶焦点遮挡）
node dist/cli.js check examples/demo-app/before-broken.html \
  --config examples/demo-app/uiproof.config.json \
  --format agent

# 2. 跑 4 断点响应式矩阵并合成 matrix-proof-sheet.png
node dist/cli.js matrix examples/demo-app/after-fixed.html \
  --widths 375,768,1280,1440 \
  --out .uiproof/matrix

# 3. 生成 Before/After/Diff 证据长图 + 3 模式交互工作室 + PR_PROOF.md
node dist/cli.js diff \
  examples/demo-app/before-broken.html \
  examples/demo-app/after-fixed.html \
  --config examples/demo-app/uiproof.config.json \
  --out .uiproof
node dist/cli.js pr-markdown --input .uiproof/diff-report.json --out .uiproof/PR_PROOF.md
```

---

## 在 GitHub Actions 中使用

**v0.3.0 旧标签没有以下保护。** 请固定到下方提交，将 `public/index.html` 换成自己的测试页面。Action 会安装锁定的浏览器版本并执行页面脚本，请使用不带密钥的隔离环境、合成数据和已获授权的目标。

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

默认附件 `uiproof-summary` 只有一个 `summary.json`，只含整数计数，保留三天。步骤摘要显示结果和计数。截图、完整报告和 `PR_PROOF.md` 留在运行机器上。分享前请核对网址、页面文字和文件路径。[有仓库读取权限的登录用户都能下载附件](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/download-workflow-artifacts)。

- 支持 `check`、`matrix`、`diff`、`suite` 和 `baseline-compare`。套件模式需要明确传入 `config`，其他模式只在显式指定时读取配置。保留隐私保护。
- 仅在确认内容可以共享时设置 `upload-full-report: 'true'`，额外上传保留三天的 `uiproof-full`。同一次工作流里多次检查请设置不同的 `artifact-name` 前缀。
- 用 `passed`、`summary-file`、`artifacts-dir` 和 `markdown-path` 读取结果。`out-dir` 可将报告存到本地新建的子目录。已有文件不会被上传。检查失败仍会使作业失败。

---

## 接入 Claude Code / Codex / Cursor（8 工具 MCP + Skill）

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

内置 8 个工具：`uiproof_check`、`uiproof_matrix`、`uiproof_diff`、`uiproof_probe_interaction`、`uiproof_stress_test`、`uiproof_audit_a11y`、`uiproof_baseline_compare`、`uiproof_run_suite`。

---

## 开源协议

MIT © [xixihhhh](https://github.com/xixihhhh)
