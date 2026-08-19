# 自定义图层（entities）与 UI Behaviour

增量能力：系统图层（对话框、菜单 role 硬接线等）**保持不动**；作者可在指定屏新建空图层并挂载行为。

## 范围

| 项 | 状态 |
|----|------|
| 契约 `VNUiBehaviour.define` | ✅ |
| `screens.title.entities[]` 空图层 | ✅ |
| 编辑器增删改 / 拖拽 / 显隐 | ✅（仅 title） |
| 运行时壳节点 `#ui-entities` | ✅ |
| 脚本 onAttach/onClick 宿主 | ✅（仅 title） |
| 编辑器挂载/移除 script behaviour | ✅ |
| 编辑器 Behaviour 补全框（搜索挂载 / 新建脚本） | ✅ |
| Inspector 组件栈 + 内置 Transform | ✅ |
| `ctx.getComponent` / `getComponents` | ✅ |
| 内置 Button / shape / text | ❌ 未做 |
| game/save 等其它屏 entities | ❌ 非目标 |

## 数据（ui.json）

```json
{
  "screens": {
    "title": {
      "entities": [
        {
          "id": "ent_1",
          "name": "自定义图层",
          "rect": { "x": 100, "y": 100, "w": 160, "h": 48 },
          "behaviours": [
            { "type": "script", "props": { "behaviourId": "demo-click" } }
          ],
          "editor": { "visible": true, "opacity": 1 }
        }
      ]
    }
  }
}
```

- **entity**：物体头（name / editor.visible）+ **Transform 数据**（`rect`）+ `behaviours[]`。
- **Transform**：内置组件，**不**写入 `behaviours`；存盘在 `entity.rect`（兼容）。若旧数据把 `type:"transform"` 放在 behaviours 里，normalize 时会合并进 `rect` 并丢弃该条目。
- **script behaviour**：`{ "type": "script", "props": { "behaviourId": "…", "src?": "…" } }`  
  - 默认脚本路径：`js/ui-behaviours/<behaviourId>.js`
- 编辑器图层 id：`entity:<id>`。

## Inspector（编辑器）

选中自定义图层时属性面板为组件栈：

1. 头部：启用（Active）+ 名称 + id  
2. **Transform**（内置、不可移除）：Position / Size / Opacity  
3. 已挂脚本组件块（可移除）  
4. **Add Behaviour** 补全框  

## UI Behaviour 契约

```javascript
VNUiBehaviour.define("demo-click", {
  onAttach(ctx) {},
  onEnable(ctx) {},
  onClick(ctx, ev) {
    const t = ctx.getComponent("Transform");
    // t.rect / t.setRect({ x, y, w, h })
  },
  onDisable(ctx) {},
  onDetach(ctx) {},
});
```

### ctx 白名单

| 字段 | 说明 |
|------|------|
| `ctx.entity` | `{ id, name, rect }` 只读快照（挂载时） |
| `ctx.element` | 对应 DOM 节点 |
| `ctx.getComponent(name)` | `"Transform"` / `"transform"` 或 script `behaviourId` |
| `ctx.getComponents()` | 当前 entity 上全部组件实例 |
| `ctx.getVar` / `ctx.setVar` | title 页为内存袋；可由宿主注入 |
| `ctx.openPlay(playId)` | 默认跳转 `play/<id>/index.html` |

**Transform 组件 API**：`type`、`rect`（getter）、`setRect(partial)`（写回 `entity.rect` 并更新 DOM）。

**不提供**每帧 `onUpdate`。

与全局 `VNExtension.activate`（剧本指令 / HUD action）分离：后者是模块级，前者是**图层实例级**。

### 运行时流程（title）

1. `UICore.applyToDocument` → `renderUiEntities`
2. `VNUiBehaviour.loadScriptsFromUi(ui, "title")`
3. `VNUiBehaviour.mount(document, ui, "title", { getVar, setVar, openPlay })`
4. 每个挂载的 entity：共享一份 `ctx`，组件表含 Transform + 各 script；生命周期 `onAttach` → `onEnable`；点击 → `onClick`；`unmount` 时 `onDisable` → `onDetach`

界面编辑器预览**不**执行 Behaviour（仅改 ui.json）。

## 示例

模板自带 `js/ui-behaviours/demo-click.js`。在界面编辑器标题页选中自定义图层 → **添加 Behaviour** → 搜索并点击挂载；若无匹配项则选「创建脚本」→ 保存 → 打开游戏标题页点击该层。

## 非目标

- 不把 `menu-panel` / auto·skip 等改成 Behaviour
- 不在本阶段支持 game/save 等其它屏的 entities

## 相关代码

- `js/ui-behaviour.js` — 注册表 + 宿主 + Transform / getComponent
- `js/ui-core.js` — entities normalize / CRUD / `listEntityComponents`
- `js/ui-editor.js` — Inspector 组件栈与补全框
- `GameProject/*/js/main.js` — title 加载与 mount
- `GameProject/*/js/ui-behaviours/` — 项目脚本
