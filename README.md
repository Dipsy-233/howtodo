# howtodo — 多元素标注截图技能

> 为任意 Web 应用的 UI 操作流程生成带标注的步骤截图

[English](#english) | [中文](#中文)

---

## 中文

### 📖 项目简介

howtodo 是一个自动化截图标注工具，通过 playwright-cli 驱动浏览器，为 Web 应用的 UI 操作流程生成带编号徽章和箭头指引的步骤截图。它将同一视野内的多个操作目标合并到一张截图上，只在页面真正发生变化时才切换新截图，帮助你快速制作高质量的操作教程、产品文档和使用指南。

### ✨ 核心特性

- **批量标注**：同一页面内的多个操作步骤合并到一张截图，用编号徽章（① ② ③）和彩色虚线箭头串联操作顺序
- **智能分组**：自动判断何时合并、何时拆分截图，页面跳转/弹窗/滚动超出视口才切新图
- **SVG 箭头**：使用 SVG 绘制虚线箭头，清晰展示操作流向
- **自动清理**：截图完成后自动移除所有标注 DOM 节点，不影响原页面
- **结构化输出**：按日期和任务名组织输出目录，便于管理

### 📁 目录结构

```
howtodo-main/
├── SKILL.md                  # 技能主文档（使用说明）
├── .gitignore                # Git 忽略配置
├── references/
│   └── annotation-guide.md   # 标注机制原理与故障排查
└── scripts/
    ├── batch-capture.js      # 批量标注 + 截图脚本（推荐）
    ├── inject-badge.js       # 单元素徽章注入脚本
    └── draw-arrows-and-capture.js  # 旧版逐元素箭头脚本
```

### 🚀 快速开始

#### 前置条件

- 已安装 [playwright-cli](https://github.com/microsoft/playwright)
- Node.js 环境

#### 使用流程

1. **打开浏览器并导航到目标页面**

```bash
playwright-cli open <url>
```

2. **获取页面快照，确认目标元素**

```bash
playwright-cli snapshot
```

3. **配置标注参数**

```bash
playwright-cli eval "() => {
  window.__howtodo_batch__ = {
    colors: ['#E74C3C','#3498DB','#2ECC71'],
    labels: ['步骤1', '步骤2', '步骤3'],
    elements: [
      { role: 'button', name: '新建' },
      { role: 'link', name: '设置' },
      { text: '保存' }
    ],
    screenshotPath: '/path/to/output/1.png',
    viewLabel: '主界面操作'
  };
  return { ready: true };
}"
```

4. **执行批量标注并截图**

```bash
playwright-cli run-code --filename=/path/to/howtodo/scripts/batch-capture.js
```

### 📐 分组规则

#### 合并到同一张截图 ✓

- 所有目标元素在同一个页面/路由下
- 所有目标在相近的滚动位置
- 没有模态框、弹窗的展开/收起改变可见内容
- 步骤之间逻辑紧密（如导航菜单的多个层级）

#### 拆分为新截图 ✗

- 点击后发生页面跳转（URL 变化）
- 弹出模态框、对话框、抽屉
- 下拉菜单、折叠面板展开后露出新元素
- 滚动距离超过视口高度的 75%
- 步骤上下文发生重大变化

### 🛡️ 安全注意事项

- 确认后再启动应用/开发服务器，不自动运行启动命令
- 不读取 `.env` 或密钥文件，需用户提供登录凭据
- 复用已有的浏览器会话，避免重复启动
- 同一时间只运行一个 driver，不并发生成多个操控实例
- 标注脚本仅做 DOM 操作，不触碰 `fetch`、`localStorage`、`cookie` 等
- 每次截图后确保所有标注 DOM 节点被完整清理

### 📚 相关文档

- [使用手册（SKILL.md）](./SKILL.md)
- [标注机制原理](./references/annotation-guide.md)

### 📄 许可证

MIT License

---

## English

### 📖 Introduction

howtodo is an automated screenshot annotation tool that drives the browser via playwright-cli to generate step-by-step screenshots with numbered badges and arrow guides for Web application UI workflows. It combines multiple operation targets within the same viewport into a single screenshot, only switching to a new screenshot when the page actually changes — helping you quickly create high-quality tutorials, product documentation, and user guides.

### ✨ Key Features

- **Batch Annotation**: Multiple steps on the same page are merged into one screenshot, with numbered badges (① ② ③) and colored dashed arrows connecting the operation sequence
- **Smart Grouping**: Automatically decides when to merge or split screenshots — only creates new images on page navigation, modal popups, or significant scrolling
- **SVG Arrows**: Uses SVG to draw dashed arrows, clearly showing the operation flow
- **Auto Cleanup**: All annotation DOM nodes are automatically removed after screenshot, leaving the original page unaffected
- **Structured Output**: Organized by date and task name for easy management

### 📁 Project Structure

```
howtodo-main/
├── SKILL.md                  # Main skill documentation (usage guide)
├── .gitignore                # Git ignore configuration
├── references/
│   └── annotation-guide.md   # Annotation mechanism & troubleshooting
└── scripts/
    ├── batch-capture.js      # Batch annotation + capture script (recommended)
    ├── inject-badge.js       # Single element badge injection script
    └── draw-arrows-and-capture.js  # Legacy per-element arrow script
```

### 🚀 Quick Start

#### Prerequisites

- [playwright-cli](https://github.com/microsoft/playwright) installed
- Node.js environment

#### Usage Flow

1. **Open browser and navigate to target page**

```bash
playwright-cli open <url>
```

2. **Get page snapshot, identify target elements**

```bash
playwright-cli snapshot
```

3. **Configure annotation parameters**

```bash
playwright-cli eval "() => {
  window.__howtodo_batch__ = {
    colors: ['#E74C3C','#3498DB','#2ECC71'],
    labels: ['Step 1', 'Step 2', 'Step 3'],
    elements: [
      { role: 'button', name: 'Create' },
      { role: 'link', name: 'Settings' },
      { text: 'Save' }
    ],
    screenshotPath: '/path/to/output/1.png',
    viewLabel: 'Main interface operations'
  };
  return { ready: true };
}"
```

4. **Execute batch annotation and capture**

```bash
playwright-cli run-code --filename=/path/to/howtodo/scripts/batch-capture.js
```

### 📐 Grouping Rules

#### Merge into one screenshot ✓

- All target elements are on the same page/route
- All targets are within similar scroll positions
- No modal/dialog state changes affect visible content
- Steps are logically related (e.g., multiple levels of a navigation menu)

#### Split into new screenshots ✗

- Page navigation after click (URL changes)
- Modal, dialog, or drawer appears
- Dropdown or accordion expands revealing new elements
- Scroll distance exceeds ~75% of viewport height
- Major context change between steps

### 🛡️ Safety Notes

- Only start app/dev servers after user confirmation; never auto-run startup commands
- Never read `.env` or secret files; credentials must be provided by the user
- Reuse existing browser sessions; avoid duplicate launches
- Only one driver at a time; no concurrent browser manipulation instances
- Annotation scripts only perform DOM operations — never touch `fetch`, `localStorage`, or `cookies`
- Ensure all annotation DOM nodes are fully cleaned up after each screenshot

### 📚 Documentation

- [User Manual (SKILL.md)](./SKILL.md)
- [Annotation Mechanism Guide](./references/annotation-guide.md)

### 📄 License

MIT License
