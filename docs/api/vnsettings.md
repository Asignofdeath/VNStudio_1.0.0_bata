# VNSettings — 设置 API



`VNSettings` 负责游戏设置的 schema 校验、`localStorage` 持久化，以及将音量应用到 `VNAudio`。**不依赖任何 HTML 或 DOM**，可在自定义界面中直接调用。



- **源文件**：`js/settings-core.js`（游戏项目内为 `GameProject/<项目>/js/settings-core.js`）

- **全局名**：`VNSettings`（浏览器）/ `require('./settings-core.js')`（Node）

- **当前版本**：`SETTINGS_VERSION = 3`



---



## 设计原则



1. **独立存储**：设置与存档分离，键名为 `vn_settings`。

2. **不做旧数据迁移**：无 `version: 3` 或格式非法时，`read()` 回退默认值；`normalize()` 对显式传入的非法对象抛错。

3. **会话态不落盘**：`autoMode` / `skipMode` 只存在于当前页面会话（内存）。刷新或重新进入游戏一律关闭。持久化仅含语言与音量、文字速度。磁盘上若仍有旧字段会被忽略，并在下次 `write`/`patch` 时剔除。



---



## 设置 Schema（v3）



运行时完整对象：



```json

{

  "version": 3,

  "locale": "zh",

  "bgmVolume": 80,

  "seVolume": 80,

  "textSpeed": 5,

  "autoMode": false,

  "skipMode": "off"

}

```



`localStorage` 实际写入（无 auto / skip）：



```json

{

  "version": 3,

  "locale": "zh",

  "bgmVolume": 80,

  "seVolume": 80,

  "textSpeed": 5

}

```



| 字段 | 类型 | 范围 | 说明 |

|------|------|------|------|

| `version` | number | 固定 `3` | Schema 版本 |

| `locale` | string | 见项目 `SUPPORTED_LOCALES`（`_template` 为 `zh` / `en` / `ja` / `ru`） | 玩家界面语言（持久化） |

| `bgmVolume` | number | 0–100 | BGM 音量百分比（持久化） |

| `seVolume` | number | 0–100 | 音效音量百分比（持久化） |

| `textSpeed` | number | 1–10 | 文字速度档位（1 最慢，10 最快；持久化） |

| `autoMode` | boolean | — | 自动播放（**仅会话**；跳过优先于自动，见 engine） |

| `skipMode` | string | `off` / `all` / `read` | 跳过模式（**仅会话**）：关闭 / 全部 / 仅已读 |



### 存储键名



```

vn_settings

```



---



## 常量



| 名称 | 值 | 说明 |

|------|-----|------|

| `VNSettings.SETTINGS_VERSION` | `3` | Schema 版本 |

| `VNSettings.STORAGE_KEY` | `"vn_settings"` | localStorage 键 |

| `VNSettings.SKIP_MODES` | `["off","all","read"]` | 合法 skip 模式 |

| `VNSettings.DEFAULT_SKIP_MODE` | `"off"` | 默认跳过模式 |

| `VNSettings.DEFAULT_BGM_VOLUME` | `80` | 默认 BGM 音量 |

| `VNSettings.DEFAULT_SE_VOLUME` | `80` | 默认音效音量 |

| `VNSettings.DEFAULT_TEXT_SPEED` | `5` | 默认文字速度 |

| `VNSettings.TEXT_SPEED_MIN` | `1` | 文字速度下限 |

| `VNSettings.TEXT_SPEED_MAX` | `10` | 文字速度上限 |



---



## API 参考



### `VNSettings.defaultSettings()`



返回默认设置对象的副本。



### `VNSettings.normalize(raw)`



校验并规范化设置对象。`raw == null` 时返回默认值；非法版本或格式抛错。



### `VNSettings.read(storage?)`



从 `localStorage`（或传入的 storage）读取设置。失败时回退默认值。



### `VNSettings.write(settings, storage?)`



写入完整设置对象，返回规范化后的数据。



### `VNSettings.patch(partial, storage?)`



读取当前设置，合并 `partial` 后写回。



### `VNSettings.volumeToGain(percent)`



将 0–100 百分比转为 0–1 音量增益。



### `VNSettings.textSpeedToCharDelayMs(textSpeed)`



将文字速度档位转为打字机每字延迟（毫秒）。档位 10 返回 `0`（即时显示）。



### `VNSettings.applyToAudio(audio, settings)`



将 BGM / SE 音量应用到 `VNAudio` 实例。



### `VNSettings.isSkipActive(settings)` / `VNSettings.isAutoActive(settings)`



判断跳过 / 自动播放是否开启（供 engine 与 HUD 使用）。



### `VNSettings.resolveSkipMode(raw)`



规范化 skip 模式字符串。



---



## 模板 UI 集成



模板提供 `SettingsUI`（`js/settings-ui.js`），基于 `UICore.screens.settings` 渲染设置页。



样式通过 `UICore.applySettingsScreenToDocument()` 注入 `#vn-ui-settings-styles`，不覆盖游戏/标题页主样式。



### `screens.settings.runtimeCopy`



可在 `ui.json` 中按语言自定义文案（结构与上文「多语言运行时文案」相同）：



| 键 | 默认（zh） |

|----|------|

| `title` | 设置 |

| `bgmLabel` | BGM 音量 |

| `seLabel` | 音效音量 |

| `textSpeedLabel` | 文字速度 |

| `languageLabel` | 语言 |

| `closeLabel` | 返回 |



玩家切换 `VNSettings.locale` 后，设置页与工具栏等 shell UI 会读取对应语言的 `runtimeCopy`；工具栏 / 系统提示等硬编码文案由 `GameLocale`（`js/game-locale.js`）提供。



---



## Node 示例



```javascript

const VNSettings = require("./settings-core.js");



const s = VNSettings.patch({ bgmVolume: 50, autoMode: true, skipMode: "read" });

console.log(s.bgmVolume); // 50

console.log(s.autoMode); // true（本会话有效；不会写入 localStorage）

console.log(VNSettings.textSpeedToCharDelayMs(10)); // 0

console.log(VNSettings.isAutoActive(s)); // true

```



---



## 相关文档



- [界面 API（UICore）](./ui.md) — `screens.settings` schema、`dialogue-box.textReveal`

- [存档 API（VNSave）](./vnsave.md)

