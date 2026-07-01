# howtodo 标注机制详解

## 核心原理：`position: fixed` + 文档坐标系统

所有标注元素（编号圆 badge、彩色边框、SVG 箭头）都使用 `position: fixed` 定位。为了处理统一滚动，引入了**双坐标系统**：

- **视口坐标** (`cx`, `cy`)：`getBoundingClientRect()` 返回的视口相对坐标，直接用于 `position: fixed`
- **文档坐标** (`docX`, `docY`)：`rect.left + window.scrollX`，滚动不变，用于统一计算最佳滚动位置

这种设计使得 `inject-badge` 阶段不需要滚动页面，`draw-arrows-and-capture` 阶段统一滚动到最佳位置后，通过文档坐标重新计算视口坐标并更新所有 overlay DOM 节点。

`position: fixed` 天然与 viewport 对齐，这就是必须使用 **viewport 截图**（`fullPage: false`）的原因——fullPage 下 fixed 元素会错位。

## 共享状态模式：`window.__howtodo__`

`playwright-cli eval` 每次只能操作一个元素 ref，不能一次拿所有位置。`window.__howtodo__` 作为跨 eval 调用的共享缓冲区：

```
初始化 (eval, no ref)
  → 写入 config (colors, labels, screenshotPath)
  → steps = [], nextIndex = 0

注入元素 1 (eval, ref=e7) — 不滚动页面
  → 读取 nextIndex=0, color[0], label[0]
  → getBoundingClientRect() + scrollX/Y → 记录 docX/docY
  → 创建 badge#__howtodo__badge_0 + border#__howtodo__border_0
  → 写入 steps[0] = {cx, cy, docX, docY, width, height, ...}
  → nextIndex++

注入元素 2、3 … (同上)

画箭头 + 截图 (run-code)
  → page.evaluate(): 读取全部 steps (含 docX/docY)
  → 计算所有元素文档坐标的包围盒
  → 统一滚动到包围盒居中位置
  → requestAnimationFrame ×2 等待渲染
  → 重算视口坐标 (docX - scrollX, docY - scrollY)
  → 更新所有 badge/border DOM 的 left/top
  → 更新 steps 中的 cx/cy
  → 验证 viewport 覆盖，产生警告
  → 创建 SVG 虚线箭头（颜色 = 源 badge 色）
  → page.screenshot({fullPage: false})
  → 移除 SVG overlay

清理 (eval, no ref)
  → 移除所有 .__howtodo__badge, .__howtodo__border
  → 移除 #__howtodo__svg
  → delete window.__howtodo__
```

### `window.__howtodo__` 数据结构

```js
window.__howtodo__ = {
  colors: ['#E74C3C', '#3498DB', ...],   // 8 色循环
  labels: ['点击新建', '选择时间范围', ...], // 步骤标签
  steps: [                                 // 注入后累积
    {
      index: 0,
      label: '点击新建',
      color: '#E74C3C',
      cx: 200,              // badge 圆心 X（视口坐标，滚动后更新）
      cy: 150,              // badge 圆心 Y（视口坐标，滚动后更新）
      docX: 200,            // 文档坐标 X（= cx + scrollX，滚动不变）
      docY: 150,            // 文档坐标 Y（= cy + scrollY，滚动不变）
      width: 120,           // 元素宽度
      height: 36            // 元素高度
    },
    // ...
  ],
  nextIndex: 3,                           // 自增计数器
  viewLabel: '仪表盘主视图',
  screenshotPath: 'static/img/guide/dashboard.png'
};
```

## 分批截图策略

当元素的文档包围盒高度超过视口高度时，所有元素无法在同一视口内看到。`draw-arrows-and-capture.js` 会统一滚动到包围盒居中位置，然后检测哪些元素在视口外，产生 warning 返回。

AI 应根据 warning 将元素**拆分为多个 view group**：

- 同一 view：包围盒高度 ≤ 视口高度（或虽有少量溢出但标注仍清晰可见）
- 新 view：页面跳转、模态框/弹窗、包围盒显著超过视口

## CSS 类名和 ID 列表

| 选择器 | 元素 | z-index | 用途 |
|--------|------|---------|------|
| `.__howtodo__badge` | `<div>` | 2147483647 | 编号圆形徽章（24px），位于元素左上角 |
| `#__howtodo__badge_N` | `<div>` | 同上 | 第 N 个 badge，用于滚动后重定位 |
| `.__howtodo__border` | `<div>` | 2147483646 | 彩色边框，紧贴元素边界（3px solid） |
| `#__howtodo__border_N` | `<div>` | 同上 | 第 N 个 border，用于滚动后重定位 |
| `#__howtodo__svg` | `<svg>` | 2147483645 | SVG 箭头叠加层 |

所有标注元素均设置 `pointer-events: none`，不阻挡用户交互。

## 箭头绘制

### 方向感知路由

根据连续两个步骤的相对位置，自动选择箭头方向：

- `|dx| > |dy|`：水平布局 → 从侧面边缘到侧面边缘
  - b 在 a 的右侧 → a 的右边缘 → b 的左边缘
  - b 在 a 的左侧 → a 的左边缘 → b 的右边缘
- `|dy| >= |dx|`：垂直布局 → 从底部/顶部边缘
  - b 在 a 的下方 → a 的底部 → b 的顶部
  - b 在 a 的上方 → a 的顶部 → b 的底部

每个箭头加 3px 间隙（GAP），不贴紧 badge 边缘。

### 颜色链

箭头颜色使用**源 badge 的颜色**（`a.color`），形成自然的颜色引导链：

```
🔴 ① → 红色箭头 → 🔵 ② → 蓝色箭头 → 🟢 ③
```

读者跟随箭头时：红色箭头从 ① 指向 ②，蓝色箭头从 ② 指向 ③，颜色自然过渡。

### SVG 样式

- `<line>` 元素，虚线 `stroke-dasharray: '6 4'`
- 线宽 `2.5px`，不透明度 `0.85`
- 箭头尖使用 SVG `<marker>` + `<polygon>`（10×7 三角形），`orient="auto"` 自动旋转

## 故障排查

### stale ref（元素引用失效）

**现象**: `playwright-cli eval` 执行时报错，提示元素已 detached。

**解决**: 重新运行 `playwright-cli snapshot` 获取新的 ref，然后用新 ref 重新执行 eval。

### 零尺寸 rect

**现象**: `inject-badge.js` 返回 `{ error: 'zero-size element' }`。

**原因**: ref 指向不可见元素（`display: none`）、尺寸为零的容器、或已从 DOM 移除。

**解决**: 检查该元素是否确实是用户需要点击的目标；等待渲染后重新 snapshot；不可见元素考虑标注其父容器。

### viewport 溢出

**现象**: `draw-arrows-and-capture.js` 返回 warnings，提示元素超出 viewport。

**原因**: 所有元素的包围盒超出了视口大小。

**解决**: 拆分 view group——将溢出元素放到单独的 view 中重新标注。

### 截图无法包含标注

**现象**: 截图看起来正常但标注不显示。

**原因**: 使用了 `fullPage: true`，fixed 定位的 overlay 在全页截图中位置错乱。

**解决**: 始终使用 `fullPage: false`（viewport 截图）。`draw-arrows-and-capture.js` 已强制使用 viewport 截图。

### 残留标注

**现象**: 上一轮 view 的标注元素残留在页面上。

**原因**: 清理步骤未执行或执行不完整。

**解决**: 确保每个 view group 的截图后立即执行清理 eval。清理后会验证 `window.__howtodo__` 为 `undefined`，`.__howtodo__badge` 和 `.__howtodo__border` 数量为 0。

## 高级话题

### fullPage 截图备选方案

如果确实需要整页截图，将 overlay 从 `position: fixed` 切换为 `position: absolute`，并加上当前的滚动偏移。当前实现未使用此方案。

### 跨 view 的步骤编号

步骤编号跨 view 连续：View 1 的步骤为 1, 2, 3，View 2 的步骤为 4, 5，依此类推。编号在初始化 `window.__howtodo__` 时不重置——AI 在 labels 中只需提供当前 view 的标签，编号由 `nextIndex` 自增处理。跨 view 时不共享 `__howtodo__`，AI 手动维护全局计数器。

### iframe 内元素

`getBoundingClientRect()` 返回的是相对于**顶层窗口**视口的坐标（已包含 iframe 的偏移）。position: fixed 的 overlay 能正确在顶层文档中定位。

### 区域标注

标注整个区域（如侧边栏、表单区块）时，选择容器元素的 ref，inject-badge.js 会为容器绘制边框。
