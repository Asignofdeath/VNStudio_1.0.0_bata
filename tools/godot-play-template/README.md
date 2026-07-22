# Godot 玩法模板

VN Studio 玩法扩展的 Godot 4.x 2D 接入模板（不含 Demo 游戏场景）。

## 文件

| 文件 | 说明 |
|------|------|
| `index.html` | 适配层，复制到 `play/<playId>/` 并修改 `EXPECTED_PLAY_ID` |
| `EXPORT.md` | Godot Web 导出步骤与约束 |
| `addons/vn_play_bridge/vn_play_bridge.gd` | Autoload 桥接脚本 |

## 快速开始

1. 在 Godot 项目中安装 `addons/vn_play_bridge/`，Project Settings → Autoload 注册 `VnPlayBridge`
2. 复制 `index.html` 到 `GameProject/<项目>/play/<playId>/`，改 `EXPECTED_PLAY_ID`
3. 按 `EXPORT.md` 导出 Web 到同目录
4. 登记 `play-manifest.json` 与变量面板

完整协议见 [docs/play-godot-bridge.md](../../docs/play-godot-bridge.md)。
