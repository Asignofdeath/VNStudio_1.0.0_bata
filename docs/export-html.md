# HTML 游戏导出

将 `GameProject/<项目>/` 编译并组装为可分发的静态 HTML 包。

## 输出位置

默认：`exports/<项目名>_<时间戳>/` 或 `exports/<项目名>_<时间戳>.zip`

## 组装策略

- **运行时**（`js/`、`css/` 基底）：以 `GameProject/_template/` 为准
- **入口页**（`index.html`、`game.html`）：一律用模板生成，再移除 Studio 调试脚本
- **编译产物**：项目的 `data/*.json`、`js/<剧本>.js`、`js/scripts-manifest.js`
- **资源**：`assets/`、`play/`、`animations/` 等（存在则复制）
- **排除**：`文本/`（剧本源码）、`compile.bat`、Studio 调试脚本

## 运行方式

导出包需 HTTP 访问。附带 `start-game.bat`（`npx serve`）或自行部署静态托管。

## API

`POST /api/export/html`

```json
{ "folder": "我的游戏", "zip": false, "minifyJs": true, "obfuscateJs": true, "encryptScripts": true, "electronWin": true, "pruneAssets": true }
```

- `zip: false`（默认）— 输出文件夹
- `zip: true` — 输出 ZIP 压缩包（组装后打包，不保留临时文件夹）
- `minifyJs: true` — 用 esbuild 压缩 `js/` 运行时脚本（跳过 `js/vendor/`）
- `obfuscateJs: true` — 仅混淆 `js/<章节名>.js` 编译剧本（在 minify 之后执行）
- `encryptScripts: true` — 将 `data/<章节名>.json` 加密为 `data/<章节名>.vnenc`，写入 `export-build.json`，并删除明文 `js/<章节>.js` 与 `data/<章节>.json`
- `electronWin: true` — 额外生成 Windows 便携版 `.exe`（输出在 `exports/`，与文件夹/ZIP 并列；须在 ZIP 删除目录前构建）
- `pruneAssets: true` — 按剧本 / `ui.json` / 动画·效果·转场·玩法登记册引用，删除未使用的 `assets/` 与模块子目录，并精简 `resources.json`

加密导出时运行时通过 `js/export-loader.js` 解密加载。密钥随包分发，属于**提高提取成本**而非 DRM。

Electron EXE 内置本地 HTTP 服务，玩家无需安装 Node.js。首次构建会下载 Electron 运行时（体积较大）。

导出前会自动执行 `compileAllScripts`。

回归测试：`npm run test:export`（完整 EXE 构建：`VN_TEST_ELECTRON_BUILD=1 npm run test:export`）

## 第二期进度

- [x] **2.1** ZIP 导出 + 工作台导出选项
- [x] **2.2** JS 压缩（esbuild，跳过 Spine vendor）
- [x] **2.3** JS 混淆（仅章节剧本，含回归测试）
- [x] **2.4** 章节剧本加密（AES-256-GCM + export-loader）
- [x] **2.5** Electron Windows 便携 EXE
- [x] **2.6** 未引用资源裁剪
