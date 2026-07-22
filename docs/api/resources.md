# ResourceCore — 游戏资源 API

`ResourceCore` 管理游戏项目的资源注册表（`resources.json`），并将剧本中的**可读名称**解析为 `assets/` 下的相对文件路径。与 HTML/DOM 无关。

- **源文件**：`js/resource-core.js`
- **注册表**：`GameProject/<项目>/resources.json`
- **媒体目录**：`GameProject/<项目>/assets/`
- **当前版本**：`RESOURCE_VERSION = 1`

---

## 目录约定

```
GameProject/<游戏名>/
├── resources.json
└── assets/
    ├── bg/                 # 背景图
    ├── sprite/<角色名>/    # 立绘（建议 角色/表情.png）
    ├── img/                # 通用图片（界面图层等）
    └── audio/
        ├── bgm/
        └── se/
```

路径一律使用 **正斜杠**，且必须以 `assets/` 开头（禁止 `..`）。

---

## 注册表 Schema（v1）

```json
{
  "version": 1,
  "backgrounds": [
    {
      "id": "bg_001",
      "name": "林间小道",
      "file": "assets/bg/forest.jpg",
      "note": ""
    }
  ],
  "sprites": [
    {
      "id": "sp_001",
      "character": "葵",
      "expression": "普通",
      "file": "assets/sprite/葵/普通.png",
      "note": ""
    }
  ],
  "images": [
    {
      "id": "img_001",
      "name": "装饰框",
      "file": "assets/img/frame.png",
      "note": ""
    }
  ],
  "audio": [
    {
      "id": "aud_001",
      "name": "木吉他",
      "kind": "bgm",
      "file": "assets/audio/bgm/guitar.mp3",
      "loop": true,
      "note": ""
    },
    {
      "id": "aud_002",
      "name": "鸟鸣",
      "kind": "se",
      "file": "assets/audio/se/bird.mp3",
      "loop": false,
      "note": ""
    }
  ]
}
```

### 唯一性规则

| 类型 | 唯一键 |
|------|--------|
| 背景 | `name` |
| 立绘 | `character` + `expression` |
| 图片 | `name` |
| 音频 | `kind`（`bgm` / `se`）+ `name` |

旧版或无 `version: 1` 的注册表会抛错（不做迁移）。

---

## 剧本名称绑定

剧本语法**不变**，靠名称匹配注册表：

| 剧本命令 | 匹配字段 |
|----------|----------|
| `[背景：林间小道]` | `backgrounds[].name` |
| `[图片打开：装饰框]` | `images[].name`；布局见 `ui.json` → `imageAssetLayout` |
| `[图片关闭：装饰框]` | 同上（隐藏，不需资源文件校验） |
| `[立绘出现：葵 @主位 — 表情：普通]` | `sprites` 角色+表情；`@主位` → `ui.json` 立绘点位 |
| `[立绘出现：葵 左 — 表情：普通]` | 兼容旧版（映射到 `legacyPos: 左` 的点位） |
| `[BGM：木吉他]` | `audio[]` 且 `kind === "bgm"` |
| `[音效：鸟鸣]` | `audio[]` 且 `kind === "se"` |

---

## 常量

| 名称 | 说明 |
|------|------|
| `RESOURCE_VERSION` | `1` |
| `ASSET_DIRS` | 各类型默认子目录 |
| `AUDIO_KINDS` | `bgm` / `se` |
| `IMAGE_EXTS` | `.png` `.jpg` `.webp` 等 |
| `AUDIO_EXTS` | `.mp3` `.ogg` `.wav` 等 |

---

## API 参考

### 注册表

#### `defaultRegistry()`

返回空注册表 `{ version: 1, backgrounds: [], sprites: [], images: [], audio: [] }`。

#### `normalizeRegistry(raw)`

校验并规范化整个 `resources.json`。非法版本抛错。

#### `normalizeBackground(raw)` / `normalizeSprite(raw)` / `normalizeImage(raw)` / `normalizeAudio(raw)`

规范化单条条目；无效返回 `null`。

#### `normalizeFilePath(file)`

校验相对路径（须以 `assets/` 开头，无 `..`）。

---

### 名称解析（运行时 / 编译后处理）

#### `resolveBackground(registry, desc)`

→ `{ id, name, file }` 或 `null`

#### `resolveSprite(registry, character, expression)`

→ `{ id, character, expression, file }` 或 `null`

#### `resolveImage(registry, name)`

→ `{ id, name, file }` 或 `null`

#### `resolveAudio(registry, desc, kind)`

`kind` 为 `"bgm"` 或 `"se"` → `{ id, name, kind, file, loop }` 或 `null`

#### `listBackgroundNames(registry)`

#### `listSpritePairs(registry)`

#### `listImageNames(registry)`

#### `listAudioNames(registry, kind?)`

供编辑器自动补全使用。

---

### 编译期绑定

#### `resolveAssetsInScript(script, registry)`

遍历编译产物 `script.steps`，在匹配的命令上追加 `assetFile`（及 BGM 的 `loop`），**保留**原有 `desc` / `char` / `expr`。

```js
// 编译前
{ "type": "bg", "desc": "林间小道", "line": 12 }

// 编译后（已注册资源时）
{ "type": "bg", "desc": "林间小道", "assetFile": "assets/bg/forest.jpg", "line": 12 }
```

返回：

```js
{
  script,      // 注入 assetFile 后的剧本对象
  warnings,    // 未绑定的资源列表
}
```

`warnings` 单项示例：

```js
{
  kind: "background",
  ref: "林间小道",
  line: 12,
  message: "未找到背景资源「林间小道」",
}
```

未绑定资源时**不中断编译**；运行时仍可走占位逻辑（色块/日志）。

#### `collectResourceRefs(steps)`

从步骤中收集剧本引用的背景名、立绘对、BGM/SE 名。

#### `validateRefs(registry, steps)`

返回缺失绑定的引用列表。

---

## Studio 服务端（project-core）

| 函数 | 说明 |
|------|------|
| `readResources(folder)` | 读 `resources.json`；不存在则创建空表与 `assets/` 目录 |
| `writeResources(folder, registry)` | 写入规范化后的注册表 |
| `ensureAssetDirs(gameRoot)` | 确保 `assets/bg` 等目录存在 |

编译在线/批量时（`compileScriptOnline`）会自动调用 `resolveAssetsInScript`，并将 `resourceWarnings` 附在 API 响应中。

### HTTP API

| 方法 | 路径 | 说明 |
|------|------|------|
| `GET` | `/api/resources?folder=<名>` | 读取注册表 |
| `PUT` | `/api/resources` body: `{ folder, resources }` | 保存注册表 |
| `POST` | `/api/resources/upload` | 上传文件并登记（见下） |
| `POST` | `/api/resources/delete` | 删除登记（默认删文件） |

#### 上传 `POST /api/resources/upload`

```json
{
  "folder": "我的游戏",
  "kind": "background",
  "name": "林间小道",
  "fileName": "forest.jpg",
  "base64": "<文件 base64，无 data: 前缀>"
}
```

立绘：

```json
{
  "folder": "我的游戏",
  "kind": "sprite",
  "character": "葵",
  "expression": "普通",
  "fileName": "普通.png",
  "base64": "..."
}
```

音频 `kind` 为 `bgm` 或 `se`，需 `name` 字段。

图片 `kind` 为 `image`，需 `name` 字段，文件保存至 `assets/img/`。

单文件上限 **15MB**。

#### 删除 `POST /api/resources/delete`

```json
{
  "folder": "我的游戏",
  "kind": "background",
  "id": "bg_xxx",
  "removeFile": true
}
```

---

## Studio 资源管理页

工作台 → **资源**（`resources-panel.html`）：

- 分 Tab：背景 / 立绘 / 图片 / BGM / 音效
- 上传文件 + 填写显示名称（立绘填角色/表情）
- 列表预览与删除
- 上传后需在工作台 **编译剧本** 写入 `assetFile`

---

## 创作者接入（运行时）

### 方式 A：使用编译产物中的 `assetFile`（推荐）

编译后 `data/*.json` / `js/*.js` 已含 `assetFile`，Renderer 直接使用：

```js
if (cmd.assetFile) {
  img.src = cmd.assetFile;
} else {
  // 占位：色块 / 文字
}
```

### 方式 B：运行时 fallback

游戏启动时 `fetch("resources.json")`，对无 `assetFile` 的命令再 `resolve`：

```js
const reg = await fetch("resources.json").then((r) => r.json());
const hit = ResourceCore.resolveBackground(reg, cmd.desc);
if (hit) img.src = hit.file;
```

---

## 引入方式

**游戏项目**（可选，fallback 时需要）：

```html
<script src="js/resource-core.js"></script>
```

**Node**：

```js
const ResourceCore = require("./js/resource-core.js");
```

新建项目时 `resource-core.js` 与空 `resources.json`、`assets/` 随 `_template` 复制。

### 模板运行时（`_template`）

| 文件 | 作用 |
|------|------|
| `js/audio-runtime.js` | `VNAudio`：BGM 循环、SE 播放 |
| `js/renderer.js` | 有 `assetFile` 时显示图片，否则占位 |
| `js/engine.js` | 将完整 `cmd`（含 `assetFile`）传给 renderer |

`game.html` 引入：

```html
<script src="js/renderer.js"></script>
<script src="js/audio-runtime.js"></script>
```

---

## 与编译器关系

- **剧本解析**（`compile-core.js`）不变，仍输出 `desc` / `char` / `expr`。
- **资源绑定**在 `project-core` 编译写出前由 `resolveAssetsInScript` 完成。
- 浏览器端单独调用 `ScriptCompiler.compile` 时不会自动绑定；需自行调用 `ResourceCore.resolveAssetsInScript` 或依赖已编译的 `data/*.json`。

---

## 已知限制（v1）

1. **上传需 Studio 服务**：`resources-panel` 上传/删除依赖 `start.bat` 启动的 API。
2. **无文件存在校验**：注册表不检查磁盘文件是否真实存在。
3. **读档不恢复画面**：仍依赖步骤重放；音频在读档后需重放相关指令。
4. **无旧项目迁移**：缺少 `resources.json` 时首次 API 读取会创建空表。

---

## 相关文档

- [存档 API（VNSave）](./vnsave.md)
- 变量：`js/variable-core.js`（`project.json` → `variables`）
