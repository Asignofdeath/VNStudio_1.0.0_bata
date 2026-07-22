# 玩法屏 UI 规范（AI Skills）

玩法扩展分两类：

| 类型 | manifest | 界面编辑器 | 适用 |
|------|----------|------------|------|
| **UIKit 玩法屏** | `type: play`，默认 `uiKit: true`（可省略） | ✅ 自动出现在页面下拉 | 商店、面板、确认框等可布局界面 |
| **自由 HTML 玩法** | `uiKit: false` | ❌ 不进编辑器 | 贪吃蛇、Godot 导出等自绘/引擎界面 |

## 文件结构（UIKit）

```text
play/<playId>/
  index.html      # 仅挂脚本，不写内联样式
  logic.js        # 业务逻辑（变量读写、postMessage）
extensions/manifest.json   # 登记 type: play
ui.json                    # playScreens.<playId> 布局与文案
```

### index.html 模板

```html
<body data-play-id="my-shop">
  <script src="../../js/ui-core.js"></script>
  <script src="../../js/play-ui-kit.js"></script>
  <script src="logic.js"></script>
</body>
```

### logic.js 约定

- 使用 `PlayUIKit.onReady(({ vars, postScore, end, bindAction }) => { ... })`
- **禁止**硬编码主题色、字号、组件坐标
- 变量只读 `vars`；回写用 `postScore` / `end`
- 按钮点击：`bindAction("close", ...)` / `bindAction("primary", ...)`

### manifest

```json
{
  "id": "my-shop",
  "type": "play",
  "name": "商店",
  "entry": "play/my-shop/index.html",
  "resultVars": ["金币"]
}
```

登记后，界面编辑器会自动创建 `ui.json` → `playScreens.my-shop`（若不存在）。

## ui.json.playScreens

与内置五屏分离，key = manifest 的 `playId`：

- `components`：`play-overlay` / `play-header` / `play-body`（含 internalLayers）
- `runtimeCopy`：多语言文案（title、closeLabel、hint、primaryLabel）
- `layerOrder`：图层叠放顺序

改布局优先 patch `playScreens.<id>`，不要整文件重写 `ui.json`。

## 与内置界面的关系

- **主题色**：共用 `ui.json` → `theme.colors`；play-ui-kit 自动注入 CSS 变量
- **第 6 个全屏**：仍须走 `play/`，不能仅靠 `screens` 注册
- **剧本调用**：`[玩法：playId]` / `[玩法开始：playId]` / `[玩法结束：playId]`

## 创建流程（AI playbook）

1. 在 `project.json` 声明 `resultVars` 所需变量
2. 写 `play/<playId>/index.html` + `logic.js`
3. 更新 `extensions/manifest.json`（`uiKit` 默认 true）
4. 打开界面编辑器 → 选择 `· play` 页面 → 调整布局/文案 → 保存
5. 剧本中引用 `[玩法：playId]`

参考模板：`GameProject/_template/play/demo-panel/`。完成后调用 **`validate_extensions`** 校验 manifest、playScreens 与变量声明。

## 禁止

- UIKit 玩法在 `logic.js` 或 `index.html` 写大段 `<style>` 覆盖布局
- 声称仅靠 `ui.json.screens` 可新增带逻辑的全屏（应使用 `playScreens` + `play/`）
- 修改 `game.js` / `game.html` 以接入单个玩法（用 manifest + play-ui-kit）
