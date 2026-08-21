# 自定义图层（entities）与 EntityBehaviour

系统屏（title / game / save …）保持内置壳；**自定义 Entity 仅存在于 `ui.json.overlays.*`**。高级用户用 overlay 搭界面，并通过 GameApi / 脚本调存档等能力。

## 范围

| 项 | 状态 |
|----|------|
| 契约 `class X extends EntityBehaviour` + `register` | ✅ |
| 兼容 `EntityBehaviour.define`（无 onClick） | ✅ |
| `ctx.screen` / `ctx.save` / `ctx.settings`（GameApi） | ✅ |
| `overlays.<id>.entities[]` | ✅ |
| `screens.title.entities[]` | ❌ 已移除（normalize 时清空） |
| 编辑器增删改 / 拖拽 / 显隐 | ✅（**仅 overlay**） |
| 运行时壳节点 `#ui-entities-overlay-<id>` | ✅ |
| 内置 Shape / Text / Button | ✅（overlay） |
| 脚本生命周期宿主（onAttach / onEnable / …） | ✅（`ScreenRuntime.openScreen` 时 mount） |
| 点击 | **仅 Button**（脚本不处理 onClick） |
| Button `openScreen` / `closeScreen` | ✅ |
| `ScreenRuntime.openScreen` / `closeScreen` | ✅ |
| game/save/title 等系统屏 entities | ❌ |

## 数据（ui.json）

```json
{
  "overlays": {
    "main-menu": {
      "id": "main-menu",
      "name": "主菜单",
      "backdrop": "rgba(0, 0, 0, 0.55)",
      "entities": [
        {
          "id": "ent_1",
          "name": "开始玩法",
          "rect": { "x": 100, "y": 100, "w": 200, "h": 56 },
          "behaviours": [
            {
              "type": "shape",
              "props": {
                "fill": "rgba(70, 90, 120, 0.9)",
                "stroke": "rgba(255, 255, 255, 0.35)",
                "strokeWidth": 1,
                "radius": 8
              }
            },
            {
              "type": "text",
              "props": {
                "content": "Demo Panel",
                "color": "#ffffff",
                "align": "center",
                "fontSize": 20,
                "fontWeight": "normal"
              }
            },
            {
              "type": "button",
              "props": { "action": "openPlay", "playId": "demo-panel" }
            },
            {
              "type": "script",
              "props": {
                "behaviourId": "demo-click",
                "fields": { "message": "Hello from script" }
              }
            }
          ],
          "editor": { "visible": true, "opacity": 1 }
        }
      ],
      "layerOrder": ["entity:ent_1"]
    }
  }
}
```

- **entity**：物体头（name / editor.visible）+ **Transform 数据**（`rect`）+ `behaviours[]`。
- **Transform**：内置组件，**不**写入 `behaviours`；存盘在 `entity.rect`。
- **内置 behaviours**（每种 type 每个 entity 至多一份）：
  - `shape` — 外观矩形
  - `text` — 文案
  - `button` — **唯一点击入口**：`none` | `openPlay` + `playId` | `openScreen` + `screenId` | `closeScreen`（可选 `screenId`）
- **script behaviour**：`{ "type": "script", "props": { "behaviourId": "…", "src?": "…", "fields?": { … } } }`  
  - 默认脚本路径：`js/behaviours/<behaviourId>.js`
  - `fields`：Inspector 写入的实例字段；运行时与 schema 默认合并为 `this.ctx.props`
- 编辑器图层 id：`entity:<id>`。
- 编辑器屏 id：`overlay:<overlayId>`。

## Inspector（编辑器）

选中自定义图层时属性面板为组件栈：

1. 头部：启用（Active）+ 名称 + id  
2. **Transform**（内置、不可移除）：Position / Size / Opacity  
3. 已挂组件块（Shape / Text / Button / Script，可移除）  
   - Script：加载类上的 `static props` schema，按类型渲染表单；改动写入 `props.fields`
4. **Add Component** 补全框（内置在前，脚本目录在后）  

编辑器预览会渲染 Shape/Text 外观，**不**执行 Button / 脚本。

## EntityBehaviour 契约

推荐写法（以类为单位）：

```javascript
class DemoClick extends EntityBehaviour {
  static id = "demo-click";
  static props = {
    message: { type: "string", default: "Hello from script", label: "Message" },
    showName: { type: "boolean", default: true, label: "Show entity name" },
  };

  onAttach() {
    // this.ctx.props / this.ctx.getComponent("Text") …
  }

  onEnable() {}
  onDisable() {}
  onDetach() {}
}

EntityBehaviour.register(DemoClick);
```

`static props` schema 支持：`string` | `number`（可选 min/max）| `boolean` | `enum`（`options`）。

兼容旧写法：`EntityBehaviour.define(id, { props, onAttach, … })`（**忽略 onClick**）。

### 职责划分

| 能力 | 谁负责 |
|------|--------|
| 点击 / 声明式动作 | 内置 **Button** |
| 逻辑生命周期、读 props、改表现 | **脚本**（`extends EntityBehaviour`） |

**不提供**每帧 `onUpdate`，也**不提供**脚本 `onClick`。

### ctx 白名单（`this.ctx`）

| 字段 | 说明 |
|------|------|
| `ctx.entity` | `{ id, name, rect }` 只读快照（挂载时） |
| `ctx.element` | 对应 DOM 节点 |
| `ctx.props` | 本脚本实例字段（schema 默认 ∪ `fields`），只读快照 |
| `ctx.getComponent(name)` | `"Transform"` / `"Shape"` / `"Text"` / `"Button"` 或 script `behaviourId` |
| `ctx.getComponents()` | 当前 entity 上全部组件实例 |
| `ctx.getVar` / `ctx.setVar` | title 页为内存袋；可由宿主注入 |
| `ctx.openPlay(playId)` | 默认跳转 `play/<id>/index.html` |
| `ctx.screen` | GameApi：`open` / `close` / `current`（overlay） |
| `ctx.save` | GameApi：`listSlots` / `readSlot` / `writeSlot` / `loadSlot` / `saveSlot` … |
| `ctx.settings` | GameApi：`read` / `write` / `patch` / `applyToAudio` … |
| `ctx.openScreen` / `ctx.closeScreen` | 与 `ctx.screen.open/close` 对齐（Button 仍可用） |

#### GameApi 用法示例

```javascript
class MyPanel extends EntityBehaviour {
  static id = "my-panel";

  onAttach() {
    const slots = this.ctx.save?.listSlots() || [];
    const locale = this.ctx.settings?.read()?.locale;
    // this.ctx.screen.open("my-save");
  }
}
EntityBehaviour.register(MyPanel);
```

门面见 `js/game-api.js`（包装 ScreenRuntime 回调 / `VNSave` / `VNSettings`）。读档进引擎需宿主 `getEngine()`；应用音量可注入 `getAudio()`。

与全局 `VNExtension.activate`（剧本指令 / HUD action）分离：后者是模块级，前者是**entity 实例级**。

### 运行时流程（overlay）

1. 标题页等系统壳：`UICore.applyToDocument`（**不再** mount Entity）
2. `ScreenRuntime.openScreen(overlayId)` → `applyOverlayScreenToDocument` → `#ui-entities-overlay-<id>`
3. `EntityBehaviour.loadScriptsFromUi(ui, "overlay:<id>")` → `mount(...)`
4. 每个 script：`new Cls(ctx)` → `onAttach` → `onEnable`；**仅当有 Button** 时绑定点击 → `Button.action`；`closeScreen` / `unmount` 时 `onDisable` → `onDetach`

### Overlay 屏（`ui.json.overlays`）

- 编辑器屏列表 kind=`overlay`；可「新建界面」、编辑 entities、遮罩色。
- 关闭：`ScreenRuntime.closeScreen()`、Button `closeScreen`，或 `this.ctx.screen.close()`。

## 示例

模板自带 `js/behaviours/demo-click.js`（class + `register`）。  
在界面编辑器打开某个 **overlay** → 新建自定义图层 → **Add Component** → 挂 Shape + Text + 可选 Button + 脚本 → 保存；运行时通过 `openScreen` 打开该 overlay 后脚本执行。

## 非目标

- 不把 `menu-panel` / auto·skip 等改成 Behaviour
- 不在 title / game / save 等系统屏支持 entities

## 相关代码

- `js/entity-behaviour.js` — 基类 + register / define + 宿主 + Transform / Shape / Text / Button
- `js/game-api.js` — `ctx.screen` / `ctx.save` / `ctx.settings` 门面
- `js/ui-core.js` — entities normalize / CRUD / 渲染外观 / `listEntityComponents`
- `js/ui-editor.js` — Inspector 组件栈与补全框
- `js/screen-runtime.js` — overlay open/close + Entity mount
- `GameProject/*/js/main.js` — 标题壳 + ScreenRuntime 初始化（不 mount title entities）
- `GameProject/*/js/behaviours/` — 项目脚本
