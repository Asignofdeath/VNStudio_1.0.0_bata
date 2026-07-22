# 界面与玩法扩展（AI Skills）



## 界面（ui.json）



`UICore` 仅支持 **5 个固定屏幕**：`game`、`title`、`save`、`settings`、`history`。



通过 `ui.json` 可以改：



- `theme.colors` 五色主题、`theme.fonts`

- 各屏 `components.*.layout` 位置与样式

- `runtimeCopy` / `hudRuntimeCopy` 多语言文案

- `game` 屏：立绘点位 `spriteSlots`、图片图层 `imageLayers`、`game-hud` 按钮装饰



**不能**仅靠 `ui.json` 做到：



- 注册第 6 个全屏界面

- 给 HUD 新按钮自动绑业务逻辑（仅 `auto`/`skip` 在引擎里接线）



改 `ui.json` 后刷新游戏即可预览；界面编辑器保存时会 `normalizeUi()`。



## 新界面 + 业务逻辑 → 用 play/



官方路径：在 `play/<playId>/` 写 HTML/JS，登记 **`extensions/manifest.json`**（`type: play`），剧本用 `[玩法：playId]`。



```

extensions/manifest.json

{

  "version": 1,

  "extensions": [

    {

      "id": "my-shop",

      "type": "play",

      "name": "商店",

      "entry": "play/my-shop/index.html",

      "resultVars": ["金币"]

    }

  ]

}

```



要求：



- `id` 小写英文+数字+连字符：`^[a-z][a-z0-9-]*$`

- `resultVars` 中的变量须在 `project.json` → `variables` 中声明

- `entry` 相对项目根，禁止 `..`



旧项目根目录的 `play-manifest.json` 仍可读（内存转换），新登记请用 `extensions/manifest.json`。详见 [extensions.md](./extensions.md)（含 `script` / `command` / `hud` 扩展与 `[扩展：id]` 指令）。



参考：`GameProject/_template/play/snake-game/`、`docs/play-godot-bridge.md`。



## 手改运行时（非官方，慎用）



可改 `game.html`、`js/game.js`、新建 `js/*-ui.js`，但：



- 界面编辑器不识别

- 模板升级可能冲突



优先使用 `play/` + `extensions/manifest.json`。UIKit 玩法（默认）的布局见 `ui.json` → `playScreens`，可在界面编辑器中调整；详见 [play-ui.md](./play-ui.md)。

