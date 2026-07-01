---
name: howtodo
description: >-
  为任意 web 应用的 UI 操作流程生成带标注的步骤截图。通过 playwright-cli 驱动浏览器，
  在元素上叠加编号徽章（① ② ③）和彩色虚线箭头，将同一视野内的多个操作合并到一张截图中，
  只在页面实际跳转/变化时才切新图。输出按日期和任务名组织的 PNG 截图。
  当用户说"截图这个流程"、"给这个操作做截图"、"做一套操作步骤截图"、"把这个页面操作拍下来"、
  "做教程截图"、"步骤截图"、"how to 截图"时触发。也适用于 UI 变更后需要更新截图的情况。
---

# howtodo — 多元素标注截图技能

## 概述

howtodo 为 web 应用的 UI 操作流程生成带标注的步骤截图。将同一视野内的多个操作目标合并到一张截图上，用不同颜色的编号徽章（① ② ③）和 SVG 虚线箭头串联操作顺序。只在页面真正变化时才切新截图。

**输出**: 带编号标注的 viewport 截图（PNG），按 `YYYY-MM-DD/任务名/N.png` 组织。

**驱动方式**: playwright-cli（CLI 工具，非 Chrome DevTools MCP）。

## 路径约定

截图输出到本 skill 目录下，按日期和任务名组织：

```bash
HOWTODO_OUT="${HOWTODO_OUT:-$HOME/.claude/skills/howtodo}"
```

```
$HOWTODO_OUT/
└── YYYY-MM-DD/            # 当天日期
    └── <任务名>/           # 用户给定或 AI 根据内容起名
        ├── 1.png
        ├── 2.png
        └── 3.png
```

- **日期**: 当前日期，格式 `YYYY-MM-DD`（如 `2026-06-29`）
- **任务名**: 用户给定或用简短英文/中文描述（如 `create-project`、`新建项目`），小写、用 `-` 替换空格
- **序号**: 从 1 开始连续编号，每张截图一个序号

开始捕获前，先创建输出目录：

```bash
DATE=$(date +%Y-%m-%d)
OUT="$HOWTODO_OUT/$DATE/<任务名>"
mkdir -p "$OUT"
```

## 分组规则：何时合并、何时拆分

在捕获之前，先**规划步骤分组**。这一步不需要工具——纯靠 AI 判断。

### 合并在同一张截图

条件：**以下所有条件都满足**
- 所有目标元素在同一个页面/路由下
- 所有目标在相近的滚动位置（无需大幅滚动即可看到）
- 没有模态框、弹窗、下拉菜单的展开/收起改变可见内容
- 步骤之间的逻辑紧密（如"导航菜单的多个层级"）

### 拆分为新截图

触发条件：**满足任意一条即拆分**
- 点击后发生页面跳转（URL 变化）
- 弹出模态框、对话框、抽屉（新的浮层遮挡了原有内容）
- 下拉菜单、折叠面板展开后露出新的目标元素
- 需要滚动的距离超过视口高度的 ~75%
- 步骤之间的上下文发生了重大变化（如从列表页进入详情页）

### 分组示例

- **合并 ✓**：仪表盘上的三个按钮 → 1 张截图
- **合并 ✓**：侧边栏中依次展开的三级菜单项 → 1 张截图（全部展开后一起标注）
- **拆分 ✗**：点击"新建"后弹出模态框 → 2 张截图
- **拆分 ✗**：表单填写 → 提交 → 跳转到成功页 → 3 张截图

## 每 view 捕获序列

规划好分组后，对每个 view group 只需 **4 步**：

### 初始化

首先确认 playwright-cli 浏览器已打开并导航到正确的页面：

```bash
playwright-cli open <url>
```

### 第 1 步：获取页面快照

```bash
playwright-cli snapshot
```

输出中会给每个可交互元素分配一个 ref（如 `e7`, `e12`）。记下每个目标元素的 **role + name** 或 **text**。

### 第 2 步：存储配置

将元素描述符和截图参数一次性写入 `window.__howtodo_batch__`：

```bash
playwright-cli eval "() => {
  window.__howtodo_batch__ = {
    colors: ['#E74C3C','#3498DB','#2ECC71','#F39C12','#9B59B6','#1ABC9C','#E67E22','#2980B9'],
    labels: ['<步骤1标签>', '<步骤2标签>', '<步骤3标签>'],
    elements: [
      { role: '<role>', name: '<name>' },
      { role: '<role>', name: '<name>', exact: true },
      { text: '<text>' },
      { selector: '<css selector>' }
    ],
    screenshotPath: '$OUT/<序号N>.png',
    viewLabel: '<这个 view 的描述>'
  };
  return { ready: true };
}"
```

**elements 描述符格式**（按优先级）：
- `{ role: 'link', name: 'Docs' }` → `page.getByRole('link', { name: 'Docs' })`
- `{ role: 'button', name: 'Node.js', exact: true }` → 精确匹配
- `{ text: 'npm init playwright@latest' }` → `page.getByText(...)`
- `{ selector: '.hero__title' }` → `page.locator(...)`

**screenshotPath** 使用 `$OUT/<序号>.png`：`$OUT/1.png`、`$OUT/2.png`，依次递增。

### 第 3 步：批量标注 + 截图（一次调用）

```bash
playwright-cli run-code --filename=$HOME/.claude/skills/howtodo/scripts/batch-capture.js
```

> 注意: `--filename` 必须使用 `$HOME` 或完整绝对路径。

这一步在浏览器内一次性完成：定位所有元素 → 注入 badge/border → 统一滚动 → 画 SVG 箭头 → viewport 截图 → **自动清理所有 overlay**。

返回 `{ success: true, outputPath: '...', stepCount: N, warnings: [...] }`。

如果 `warnings` 不为空，说明有元素超出 viewport。考虑拆分 view 后重新捕获。

### 第 4 步：推进到下一个 view

```bash
playwright-cli click <last-ref>
```

然后回到第 1 步，继续下一个 view group。截图序号递增（2.png、3.png...）。

## 完整工作流

1. **确认条件**: playwright-cli 已安装且浏览器已打开。运行 `playwright-cli list` 确认。
2. **收集信息**: 向用户确认要记录的 URL 和操作流程。
3. **创建输出目录**: `DATE=$(date +%Y-%m-%d) && OUT="$HOWTODO_OUT/$DATE/<任务名>" && mkdir -p "$OUT"`
4. **规划分组**: 按分组规则将步骤合并为 view groups，告诉用户将生成几张截图。
5. **确认用户**: 简述分组方案，确认后开始捕获。
6. **按序列捕获**: 对每个 view group 执行 4 步序列（快照 → 存储配置 → 批量标注截图 → 推进）。
7. **告知用户**: 截图已保存，列出文件路径。

## 安全注意事项

- **确认后再启动应用/开发服务器**。不要自动运行 `npm run dev` 或类似命令。
- **不要读取 `.env` 或密钥文件**。向用户索要登录凭据和环境 URL。
- **复用已有的浏览器会话**。使用 `playwright-cli list` 查看现有会话。
- **同一时间只有一个 driver**。不要并发生成多个 agent 同时操控浏览器。
- **标注脚本只做 DOM 操作**。不触碰 `fetch`、`localStorage`、`cookie` 等。
- **清理要完整**。每次截图后确保所有标注 DOM 节点都被移除。

## 参考资源

- 标注机制原理和故障排查：读取 `references/annotation-guide.md`
- 批量标注+截图脚本：`scripts/batch-capture.js`
- 单元素注入脚本：`scripts/inject-badge.js`
- 箭头+截图脚本（旧版，逐个元素）：`scripts/draw-arrows-and-capture.js`
