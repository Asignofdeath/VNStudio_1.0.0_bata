# Godot 4.x Web 导出清单

将 Godot 4.0+ 2D 项目导出为 VN Studio 玩法时的操作步骤与约束。

---

## 前置

1. 复制 `tools/godot-play-template/index.html` 到 `GameProject/<项目>/play/<playId>/`
2. 将 `index.html` 内 `EXPECTED_PLAY_ID` 改为与 `play-manifest.json` 的 `id` 一致
3. 将 `addons/vn_play_bridge/` 复制到 Godot 项目，注册 Autoload：`VnPlayBridge`

---

## 导出预设（强制）

| 设置 | 值 |
|------|-----|
| 平台 | Web |
| Thread Model | **Single-Threaded（单线程）** |
| Custom HTML Shell | **Off（关闭）** |
| Export Path | `GameProject/<项目>/play/<playId>/` |
| Export As | `index`（生成 `index.js` / `index.wasm` / `index.pck`） |

### 禁止

- 多线程 Web 导出（需 COOP/COEP，当前 Studio 静态服务未配置）
- 将 Godot 自带 `index.html` 作为 manifest `entry`
- 使用 `file://` 直接打开玩法页面

---

## 项目设置（2D 建议）

| 设置 | 建议 |
|------|------|
| 视口 | 1920×1080（与 VN 设计稿对齐） |
| Stretch Mode | `canvas_items` |
| Stretch Aspect | `expand` |
| 渲染器 | Compatibility 或 Mobile |

---

## 导出流程

1. 首次：放好适配层 `index.html`（勿被覆盖）
2. Godot → Project → Export → Web → Export Project
3. 确认目录内存在：
   - `index.html`（适配层，保留你的版本）
   - `index.js`
   - `index.wasm`
   - `index.pck`
4. 若启动失败，临时用 Godot 默认 HTML Shell 导出一次，将其中的 `GODOT_CONFIG`（含 `fileSizes`）合并进适配层 `index.html`
5. 在 `play-manifest.json` 登记：

```json
{
  "id": "my-godot-game",
  "name": "我的 Godot 玩法",
  "entry": "play/my-godot-game/index.html",
  "resultVars": ["小游戏分数"]
}
```

6. 在变量面板声明 `resultVars` 中的变量
7. 双击 `start.bat`，从玩法面板或剧本运行测试

---

## 音频

- Web 音频需用户手势；在 `session_started` 之后再播放 BGM/SE
- 收到 `vn-play-close` 时停止所有 `AudioStreamPlayer`

---

## 测试剧本

```text
[玩法：my-godot-game — 分数变量：小游戏分数]
```

或并行：

```text
[玩法开始：my-godot-game — 分数变量：小游戏分数]
角色：「试试看。」
[玩法结束：my-godot-game — 分数变量：小游戏分数]
```

---

## 自检

- [ ] `EXPECTED_PLAY_ID` = manifest `id`
- [ ] 适配层 `index.html` 未被 Godot 导出覆盖
- [ ] `.wasm` / `.pck` 与 `index.html` 同目录
- [ ] 阻塞玩法调用 `VnPlayBridge.finish()`
- [ ] 通过 `http://127.0.0.1:3456` 访问
