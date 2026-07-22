# Godot 4.x 2D 玩法桥接规范

VN Studio「玩法扩展」通过 **iframe + postMessage** 嵌入外部玩法。Godot 4.0+ 2D 项目以 **Web 导出** 形式接入，由薄适配层 `index.html` 翻译 `vn-play-*` 协议。

> Demo 游戏本体由作者自行开发；本规范只定义目录、导出、协议与适配层契约。

---

## 架构

```
剧本 (game.js / engine.js)
  └── PlayUI (play-ui.js) — iframe 宿主
        └── play/<playId>/index.html — 适配层（manifest entry）
              └── Godot Web 导出 (index.js / index.wasm / index.pck)
                    └── VnPlayBridge Autoload — 游戏逻辑对接
```

模板文件位于 `tools/godot-play-template/`。

---

## 目录约定

```text
GameProject/<项目>/
  play-manifest.json
  play/
    <playId>/
      index.html          # 适配层（entry 必须指向此文件）
      index.js
      index.wasm
      index.pck
      index.icon.png      # 可选
      index.audio.worklet.js  # 有音频时
```

| 规则 | 说明 |
|------|------|
| `playId` | 小写英文、数字、连字符：`^[a-z][a-z0-9-]*$` |
| 导出基名 | 统一 `index` |
| `entry` | 相对项目根，禁止 `..`，如 `play/my-game/index.html` |
| 访问方式 | 必须通过 `start.bat`（`http://127.0.0.1:3456`），禁止 `file://` |

---

## play-manifest.json

```json
{
  "version": 1,
  "plays": [
    {
      "id": "my-godot-game",
      "name": "我的 Godot 玩法",
      "entry": "play/my-godot-game/index.html",
      "resultVars": ["小游戏分数"]
    }
  ]
}
```

| 字段 | 约束 |
|------|------|
| `id` | 非空，项目内唯一；与适配层 `EXPECTED_PLAY_ID` 一致 |
| `entry` | 指向适配层 `index.html`，不直接指向 Godot 自带 HTML |
| `resultVars` | 非空；键名须在变量面板声明；上报结果的键必须来自此列表 |

---

## 通讯协议

### 宿主 → 玩法（iframe 内 `window`）

#### `vn-play-init`

iframe `load` 后由 `play-ui.js` 发送：

```json
{
  "type": "vn-play-init",
  "playId": "my-godot-game",
  "vars": { "难度": 2 },
  "resultVars": ["小游戏分数"],
  "scoreVar": "小游戏分数"
}
```

- `vars`：剧本变量只读快照
- `scoreVar`：主分数变量，优先写入此键

#### `vn-play-close`

宿主卸载 iframe 前发送：

```json
{ "type": "vn-play-close" }
```

### 玩法 → 宿主（`window.parent.postMessage`）

#### `vn-play-score` — 实时上报（并行模式）

```json
{
  "type": "vn-play-score",
  "playId": "my-godot-game",
  "result": { "小游戏分数": 120 }
}
```

#### `vn-play-end` — 阻塞结束

```json
{
  "type": "vn-play-end",
  "playId": "my-godot-game",
  "result": { "小游戏分数": 120 }
}
```

`result` 值类型：`number` | `boolean` | `string`。

### 宿主行为（已实现，见 `play-ui.js`）

| 模式 | 剧本写法 | 结束条件 |
|------|---------|---------|
| 并行 | `[玩法开始：id]` … `[玩法结束：id]` | `vn-play-score` 累积；结束时读 `lastResult` |
| 阻塞 | `[玩法：id]` | 收到 `vn-play-score` 或 `vn-play-end` 后继续剧本 |

### 时序

```
阻塞：[玩法：id]
  load → vn-play-init → 游戏运行 → vn-play-end（或 vn-play-score）→ 剧本继续

并行：[玩法开始：id] … [玩法结束：id]
  load → vn-play-init → 游戏运行 ↔ vn-play-score（可多次）
  [玩法结束] → vn-play-close → 写回 lastResult
```

**关键约束**：`vn-play-init` 可能早于 Godot 引擎就绪，适配层必须队列化后再注入 Autoload。

---

## 适配层全局 API

适配层 `index.html` 暴露以下接口；Godot `VnPlayBridge` Autoload 通过 `JavaScript.get_interface("window")` 对接。

| 全局 | 方向 | 说明 |
|------|------|------|
| `window.__vnPlaySession` | 只读 | 当前 session 快照 |
| `window.vnPlayOnEngineReady()` | 适配层调用 | 引擎 `startGame` 完成后触发 session 注入 |
| `window.vnPlayBindSession(json)` | 适配层 → Godot | JSON 字符串 session；`"{}"` 表示 close |
| `window.vnPlayReport(result)` | Godot → 宿主 | 上报 `vn-play-score` |
| `window.vnPlayFinish(result)` | Godot → 宿主 | 上报 `vn-play-end` |

---

## Godot Autoload 契约

将 `tools/godot-play-template/addons/vn_play_bridge/` 复制到 Godot 项目，注册 Autoload `VnPlayBridge`。

```gdscript
# 游戏逻辑示例
func _on_session_started(session: Dictionary) -> void:
    var difficulty = VnPlayBridge.get_var("难度", 1)

func _on_game_over() -> void:
    VnPlayBridge.finish({ VnPlayBridge.score_var: score })
```

| API | 说明 |
|-----|------|
| `report(result)` | 并行模式实时分数 |
| `finish(result)` | 阻塞模式结束 |
| `get_var(name, default)` | 读 `vn-play-init.vars` |
| `signal session_started(session)` | session 注入完成 |
| `signal session_closed` | 收到 `vn-play-close` |

---

## Godot 导出约束（摘要）

完整清单见 `tools/godot-play-template/EXPORT.md`。

| 项 | 值 |
|----|-----|
| 平台 | Web |
| 线程 | **单线程** |
| 自定义 HTML Shell | **关闭** |
| 渲染器 | Compatibility 或 Mobile（2D） |
| 导出路径 | `play/<playId>/`（保留适配层 `index.html`） |

---

## 剧本写法

```text
[玩法开始：my-godot-game — 分数变量：小游戏分数]
角色：「来试试吧。」
[玩法结束：my-godot-game — 分数变量：小游戏分数]
角色：「你得了 {小游戏分数} 分！」
```

阻塞式：`[玩法：my-godot-game — 分数变量：小游戏分数]`

---

## 自检清单

- [ ] `EXPECTED_PLAY_ID` 与 manifest `id` 一致
- [ ] `index.js` / `index.wasm` / `index.pck` 与适配层同目录
- [ ] 导出后未覆盖适配层 `index.html`
- [ ] `resultVars` 已在变量面板声明
- [ ] 阻塞玩法结束时调用 `VnPlayBridge.finish()`
- [ ] 通过 `start.bat` 预览，非 `file://`

---

## 相关源文件

| 模块 | 路径 |
|------|------|
| iframe 宿主 | `GameProject/_template/js/play-ui.js` |
| manifest 规范化 | `js/play-core.js` |
| 玩法面板 | `js/play-panel.js` |
| 运行时接入 | `GameProject/_template/js/game.js` |
| HTML 参考实现 | `GameProject/_template/play/snake-game/index.html` |
