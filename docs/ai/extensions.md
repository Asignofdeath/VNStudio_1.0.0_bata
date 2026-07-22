# 项目运行时扩展（AI Skills）

项目级扩展登记在 **`extensions/manifest.json`**。物理文件可放在 `play/`、`extensions/<id>/` 等目录（由 `entry` 指向）。

## manifest 路径与回退

| 优先级 | 路径 | 说明 |
|--------|------|------|
| 1 | `extensions/manifest.json` | 官方登记路径 |
| 2 | `play-manifest.json`（项目根） | 旧格式，内存转换，不写盘 |

## Schema（version 1）

```json
{
  "version": 1,
  "extensions": [
    {
      "id": "snake-game",
      "type": "play",
      "name": "贪吃蛇",
      "entry": "play/snake-game/index.html",
      "resultVars": ["贪吃蛇分数"]
    },
    {
      "id": "shop-ext",
      "type": "script",
      "name": "商店逻辑",
      "entry": "extensions/shop-ext/index.js",
      "commands": ["open-shop"]
    },
    {
      "id": "open-shop",
      "type": "command",
      "name": "打开商店"
    },
    {
      "id": "shop-hud",
      "type": "hud",
      "name": "商店按钮",
      "label": "商店",
      "action": "open-shop"
    }
  ]
}
```

### 公共字段

| 字段 | 必填 | 说明 |
|------|------|------|
| `id` | 是 | `^[a-z][a-z0-9-]*$` |
| `type` | 是 | `play` / `script` / `command` / `hud` |
| `name` | 否 | 显示名，默认同 `id` |

### type: play

| 字段 | 必填 | 说明 |
|------|------|------|
| `entry` | 是 | HTML 入口，相对项目根 |
| `resultVars` | 否 | 回传变量，须在 `project.json` 声明 |
| `uiKit` | 否 | 默认 `true`：使用 `ui.json.playScreens` + 界面编辑器；`false` 为自由 HTML（如 Godot/Canvas 小游戏） |

剧本指令：`[玩法：id]`、`[玩法开始：id]`、`[玩法结束：id]`。协议见 [play-godot-bridge.md](../play-godot-bridge.md)。

### type: script

加载 `entry` 指向的 JS，脚本内调用 `VNExtension.activate(id, setup)` 注册行为。

| 字段 | 必填 | 说明 |
|------|------|------|
| `entry` | 是 | 如 `extensions/shop-ext/index.js` |
| `commands` | 否 | 声明的指令 id，供编译期校验 |

示例 `extensions/shop-ext/index.js`：

```javascript
VNExtension.activate("shop-ext", (api) => {
  api.registerCommand("open-shop", (ctx) => {
    ctx.setVar("商店已打开", true);
  });
  api.registerHudAction("open-shop", (ctx) => {
    ctx.setVar("商店已打开", true);
  });
});
```

### type: command

仅编译期登记扩展指令 id（不写 `entry`）。运行时须由 script 扩展 `registerCommand` 同名 id。

### type: hud

在游戏 HUD 挂载按钮；点击时调用 `registerHudAction(action)` 注册的处理函数。

| 字段 | 必填 | 说明 |
|------|------|------|
| `action` | 是 | 与 `registerHudAction` 的 id 一致 |
| `label` | 否 | 按钮文字，默认同 `name` |

### 剧本调用扩展指令

```
[扩展：open-shop]
[扩展：open-shop — 参数：hello]
```

`open-shop` 须在 manifest 的 `script.commands` 或 `type:command` 中登记；运行时必须已由 script 扩展 `registerCommand`。

## 与 Studio 引擎的关系

- **禁止**修改 Studio 源码
- 扩展代码写在当前游戏项目内
- 引擎只读查阅：`read_studio_file`

## 相关文档

- [ui-and-play.md](./ui-and-play.md)
- [project-layout.md](./project-layout.md)
- [playbooks.md](./playbooks.md)
