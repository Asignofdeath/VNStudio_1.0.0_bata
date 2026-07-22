# VN Studio 运行时 API 文档

本目录收录游戏运行时（浏览器端）可复用的 JavaScript API 说明。这些 API 与 HTML/CSS 无关，创作者可自行设计界面。

| 文档 | 模块 | 源文件 |
|------|------|--------|
| [存档 API（VNSave）](./vnsave.md) | `VNSave` | `js/save-core.js` |
| [设置 API（VNSettings）](./vnsettings.md) | `VNSettings` | `js/settings-core.js` |
| [资源 API（ResourceCore）](./resources.md) | `ResourceCore` | `js/resource-core.js` |
| [界面 API（UICore）](./ui.md) | `UICore` | `js/ui-core.js` |
| [剧本文案多语言（ScriptLocale）](./script-locale.md) | `ScriptLocale` | `js/script-locale-core.js` |

游戏项目模板中通过 `<script src="js/save-core.js">` / `<script src="js/resource-core.js">` / `<script src="js/ui-core.js">` 引入；新建项目时这些文件会随 `_template` 复制到 `GameProject/<项目名>/js/`。
