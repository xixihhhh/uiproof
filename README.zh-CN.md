<div align="center">

# uiproof

**别再让 Coding Agent 骗你「弹窗已经居中了」——也别再把内部截图泄露到公开仓库（Post-PixelLeak）。**

面向 **Claude Code**、**Codex**、**Cursor** 的本地优先交互式视觉验收与 PR 证据门禁工具。

[![CI](https://github.com/xixihhhh/uiproof/actions/workflows/ci.yml/badge.svg)](https://github.com/xixihhhh/uiproof/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/xixihhhh/uiproof?display_name=tag)](https://github.com/xixihhhh/uiproof/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-10b981.svg)](LICENSE)

[在线交互对比报告 Demo](https://xixihhhh.github.io/uiproof/assets/demo-report.html) · [项目官网](https://xixihhhh.github.io/uiproof/) · [English README](README.md) · [安全策略](SECURITY.md)

</div>

---

### 真实产出效果（基于 [`examples/demo-app/`](examples/demo-app/) 实跑 `uiproof diff` 生成）

<p align="center">
  <a href="https://xixihhhh.github.io/uiproof/assets/demo-report.html">
    <img src="docs/assets/proof-strip.png" alt="uiproof 真实生成的 Before/After/Diff 对比长图，标注弹窗偏移、z-index 遮挡、390px 溢出并自动打码 PII" width="100%" />
  </a>
</p>

> **[点击体验完整离线交互对比报告 →](https://xixihhhh.github.io/uiproof/assets/demo-report.html)**（内置左右滑动对比滑块、Pixel Diff 热力图、几何指标明细与隐私脱敏审计，零外部 CDN 依赖）。

---

## 为什么需要 `uiproof`？

1. **Coding Agent 经常对 UI 效果「睁眼说瞎话」**：Tailwind `translate` 与 Framer Motion `transform` 冲突把弹窗挤偏 `+230px`、抽屉被 `overflow: hidden` 裁切、390px 手机端横向溢出、透明遮罩挡住按钮点不动——Agent 看完代码却自信汇报「UI 已居中且完美适配」。
2. **传统截图给大模型看太贵、还漏掉不可见 Bug**：每轮塞多张截图动辄消耗 40,000+ Token，而且大模型肉眼根本看不出透明层的 `z-index` 指针遮挡。`uiproof` 用真实浏览器几何探测输出 **`<400` Token 的结构化修复指令**，让 Agent 一轮定位并修完。
3. **Post-PixelLeak 隐私护盾（默认强制开启）**：2026 年 9 月 PixelLeak 事件暴露了大量 Agent 上传 PR 截图导致企业内部数据泄露的风险。`uiproof` 坚持 **100% 本地优先、零云端上传**，并在截图渲染前自动把 DOM 中的邮箱、手机号、API Key（`sk-*`、`ghp_*`、`AKIA*`）、JWT、密码框和 `[data-private]` 替换为不透明脱敏色块，从像素根源杜绝泄露。

---

## 横向对比

| 能力 | **uiproof** | `renderlint` | `proofshot` | Percy / Chromatic |
| :--- | :---: | :---: | :---: | :---: |
| **真实交互探测**（点击弹窗/填表/悬停后再测几何坐标） | ✅ **支持** | ❌ 仅静态页 | ⚠️ 停更 | ⚠️ 需手写 Story |
| **弹窗居中偏移 `dx/dy` + `translate/transform` 冲突诊断** | ✅ **支持** | ❌ 无 | ❌ 无 | ❌ 无 |
| **Z-Index / 透明遮罩点击遮挡检测（`elementsFromPoint`）** | ✅ **支持** | ❌ 无 | ❌ 无 | ❌ 无 |
| **Post-PixelLeak 隐私自动脱敏（邮箱/密钥/JWT/手机）** | ✅ **默认开启** | ❌ 无 | ❌ 无 | ❌ 云端上传 |
| **100% 本地优先（零第三方图床上传）** | ✅ **强保证** | ✅ 是 | ❌ 传公开仓 | ❌ SaaS 云服务 |
| **`<400` Token 低消耗 Agent 修复输出** | ✅ **内置** | ❌ 无 | ❌ 无 | ❌ 无 |
| **Retina 级 Before/After/Diff 证据长图 + 离线滑块 HTML 报告** | ✅ **一条命令** | ❌ 无 | ❌ 原始截图 | ❌ 托管网页 |
| **内置 stdio MCP Server（4 个工具）** | ✅ **`uiproof mcp`** | ❌ 无 | ❌ 无 | ❌ 无 |

---

## 10 秒快速上手

无需强制下载 300MB Playwright 浏览器——自动复用本机已安装的 Chrome / Edge / Chromium（macOS 自动附带 `--use-mock-keychain`，不弹钥匙串弹窗）。

```bash
# 直接运行
npx -y --package https://github.com/xixihhhh/uiproof/releases/download/v0.1.0/uiproof-0.1.0.tgz \
  uiproof check http://localhost:3000 \
  --steps "click:#open-upgrade-modal" \
  --format agent
```

或在本地跑内置的 3 大典型 Bug 演示应用：

```bash
git clone https://github.com/xixihhhh/uiproof.git && cd uiproof
npm install && npm run build

# 1. 检测修复前页面（<400 Token 精准抓出 3 类 Bug，退出码 1）
node dist/cli.js check examples/demo-app/before-broken.html \
  --config examples/demo-app/uiproof.config.json \
  --format agent

# 2. 生成 Before/After/Diff 证据长图 + 离线交互滑块报告
node dist/cli.js diff \
  examples/demo-app/before-broken.html \
  examples/demo-app/after-fixed.html \
  --config examples/demo-app/uiproof.config.json \
  --out .uiproof
```

---

## 8 项确定性几何与运行时检测

1. **横向溢出（Horizontal Overflow）**：检测桌面 `1440×900` 与移动 `390×844` 下 `scrollWidth > clientWidth`，定位具体越界元素选择器与溢出像素。
2. **弹窗居中与视口裁切（Modal Centering）**：自动扫描 `[role="dialog"]`、`dialog[open]`、`[aria-modal="true"]`，精确计算 `dx/dy` 偏移、四边裁切像素，并识别 **Tailwind `translate` 与 CSS `transform` 冲突**。
3. **Overflow-Hidden 裁切**：抓出被祖先节点 `overflow: hidden | clip` 意外截断的按钮、输入框或标题。
4. **Z-Index / 指针遮挡（Pointer Occlusion）**：对可视交互控件中心点调用 `document.elementsFromPoint`，秒抓透明遮罩或层级错乱导致的「看得到点不动」。
5. **CLS 累计布局偏移**：通过 `PerformanceObserver` 记录真实加载与交互期间的 `layout-shift` 分值。
6. **坏图与运行时报错**：捕获 `naturalWidth === 0` 破损图片、未捕获异常 `pageerror`、`console.error` 及 HTTP 4xx/5xx。
7. **移动端小触控热区 & 文本重叠**：标记 `< 32px` 难点击控件以及同级文本节点碰撞重叠。
8. **极端数据压力测试（`--stress`）**：无损注入超长中英文姓名、不可折行长邮箱、`$9,999,999,999.99` 极端金额探测布局抗压性，测完自动还原 DOM。

---

## 接入 Claude Code / Codex / Cursor（MCP + Skill）

在 MCP 配置中加入：

```json
{
  "mcpServers": {
    "uiproof": {
      "command": "npx",
      "args": [
        "-y",
        "--package",
        "https://github.com/xixihhhh/uiproof/releases/download/v0.1.0/uiproof-0.1.0.tgz",
        "uiproof",
        "mcp"
      ]
    }
  }
}
```

内置 4 个工具：`uiproof_check`、`uiproof_diff`、`uiproof_probe_interaction`、`uiproof_stress_test`。同时仓库已自带 [`.claude-plugin/marketplace.json`](.claude-plugin/marketplace.json)、[`.agents/plugins/marketplace.json`](.agents/plugins/marketplace.json) 与 [`skills/uiproof/SKILL.md`](skills/uiproof/SKILL.md)。

安全 PR 附带证据指南：`npx uiproof pr-guide`。

---

## 开源协议

MIT © [xixihhhh](https://github.com/xixihhhh)
