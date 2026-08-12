# UICore — 游戏界面 API

`UICore` 管理游戏项目的界面配置（`ui.json`），将主题色板、组件样式、布局坐标与**立绘点位**应用到运行时。**与 HTML 结构无关**；默认由 `LayoutRenderer` 读取配置。

- **源文件**：`js/ui-core.js`
- **配置文件**：`GameProject/<项目>/ui.json`
- **UI 素材目录**：`GameProject/<项目>/assets/ui/`（对话框框体图等）
- **当前版本**：`UI_VERSION = 11`

---

## 范围

- 主题色板（5 色）+ 字体
- 组件样式与 `layout.rect`：对话框、选项层、场景横幅
- **立绘点位** `spriteSlots[]`：锚点位置（只调站位）
- **立绘素材尺寸** `spriteAssetLayout`：按 `角色/表情` 单独配置显示宽高
- **背景素材布局** `bgGroupLayout`：按背景组名 → 平面 id 配置位置与缩放（旧 `bgAssetLayout` 已废弃）
- **图片素材布局** `imageAssetLayout`：按图片名称单独配置位置与缩放（剧本 `[图片打开：名称]`）
- **图片图层** `imageLayers[]`：编辑器中绑定资源图片并调整布局
- 剧本引用点位：`[立绘出现：角色 @主位 — 表情：普通]`（`左`/`右` 仍兼容）
- 参考线吸附、对话框形态预设

---

## Schema（v11）

### 多语言运行时文案（`runtimeCopy`）

标题页、游戏 HUD、存档 / 设置 / 对话历史等 overlay 的**系统界面文案**按语言分桶存储；桶键由项目 `ui-core.js` 的 `RUNTIME_COPY_LOCALES` 决定（`_template` 含 `zh` / `en` / `ja` / `ru`）：

```json
{
  "version": 11,
  "screens": {
    "title": {
      "runtimeCopy": {
        "zh": { "title": "游戏名称", "start": "开始游戏" },
        "en": { "title": "Game Title", "start": "Start" },
        "ja": { "title": "ゲーム名", "start": "はじめる" }
      }
    },
    "game": {
      "hudRuntimeCopy": {
        "zh": { "auto": "AUTO", "skip": "SKIP" },
        "en": { "auto": "AUTO", "skip": "SKIP" },
        "ja": { "auto": "オート", "skip": "スキップ" }
      }
    },
    "settings": {
      "runtimeCopy": {
        "zh": { "title": "设置", "languageLabel": "语言" },
        "en": { "title": "Settings", "languageLabel": "Language" },
        "ja": { "title": "設定", "languageLabel": "言語" }
      }
    }
  }
}
```

| 屏幕 | 字段 | 说明 |
|------|------|------|
| `screens.title` | `runtimeCopy` | 标题页按钮与标题文案 |
| `screens.game` | `hudRuntimeCopy` | AUTO / SKIP 等 HUD 按钮文案 |
| `screens.save` | `runtimeCopy` | 存档 overlay 文案 |
| `screens.settings` | `runtimeCopy` | 设置 overlay 文案 |
| `screens.history` | `runtimeCopy` | 对话历史 overlay 文案 |

运行时根据 `VNSettings.locale` 选取对应桶；未填写的键回退到该语言的内置默认值。界面编辑器「文案语言」下拉仍为 `zh` / `en` / `ja`；`ru` 等额外语言可在 `ui.json` 手填或由 `_template` 内置默认文案提供。

`normalizeUi()` 会将旧版**扁平** `runtimeCopy`（含 `title`、`start`、`titleSave`、`auto` 等键的对象）视为仅 `zh` 文案，并补全 `en` / `ja` 空桶。

组件 `previewText` 仍用于编辑器预览；运行时优先使用 `runtimeCopy[locale]`，再回退 `previewText`。

```json
{
  "version": 11,
  "screens": {
    "game": {
      "layerOrder": [
        "bg-layer",
        "sprite-slot:slot_main",
        "scene-banner",
        "dialogue-box",
        "choice-box",
        "game-hud"
      ],
      "components": {
        "dialogue-box": {
          "layout": { "mode": "bottom-full", "rect": { "x": 0, "y": 820, "w": 1920, "h": 260 } },
          "textReveal": {
            "mode": "instant",
            "respectGlobalTextSpeed": true,
            "showHintAfterComplete": true,
            "clickSkipsReveal": true
          }
        },
        "game-hud": {
          "layout": { "mode": "custom", "rect": { "x": 0, "y": 0, "w": 1920, "h": 1080 } },
          "internalLayers": []
        }
      }
    }
  }
}
```

### dialogue-box.textReveal（文字显示预设）

| 字段 | 类型 | 说明 |
|------|------|------|
| `mode` | `"instant"` \| `"typewriter"` | 即时显示或打字机 |
| `respectGlobalTextSpeed` | boolean | 打字机是否使用 `VNSettings.textSpeed` |
| `showHintAfterComplete` | boolean | 打完后显示 `hint` 层（如「点击继续」） |
| `clickSkipsReveal` | boolean | 打字中点击是否瞬间打完当前句 |

### game-hud（游戏 HUD）

全屏 overlay 组件，用于 AUTO / SKIP 等控制按钮。每个按钮由 **共用热区 + 关/开两组装饰** 组成：

| layerKind | role 模式 | 说明 |
|-----------|-----------|------|
| `logic` | `control-*-hit` | 点击热区（关/开共用一份） |
| `decoration` | `control-*-off-deco-bg` / `*-off-deco-label` | 关闭态外观 |
| `decoration` | `control-*-on-deco-bg` / `*-on-deco-label` | 开启态外观 |

示例：`control-auto-hit`、`control-auto-off-deco-bg`、`control-auto-on-deco-label`；跳过同理（`control-skip-*`）。

运行时按 `autoMode` / `skipMode` 显隐对应装饰组；编辑器可用「预览自动 / 预览跳过」切换预览。旧版单组 `control-*-deco-*` 会在 `normalizeUi` 时迁移为 off 组并补全 on 组。

可在界面编辑器中分别拖拽逻辑热区与关/开装饰；运行时仅 `*-hit` 参与点击。

### screens.history（对话历史）

只读 overlay，由工具栏「对话历史」按钮打开。条目含角色名、台词、头像与语音重播按钮。

| 字段 | 类型 | 说明 |
|------|------|------|
| `maxEntries` | number | 会话内保留条数上限（默认 `100`，界面编辑器可设 1–500） |
| `runtimeCopy` | `{ zh, en, ja }` | 各语言运行时文案（标题、空列表提示、播放语音提示等） |
| `components` | object | 与 `game` 屏相同：`history-overlay`、`history-header`、`history-list`、`history-entry-template` |

头像按**角色名**自动匹配 `resources.json` → `images[]` 中同名图片；找不到时显示角色名首字占位。无需在 `ui.json` 或剧本中额外配置。

示例：

```json
{
  "screens": {
    "history": {
      "maxEntries": 100,
      "runtimeCopy": {
        "zh": {
          "title": "对话历史",
          "empty": "暂无对话记录",
          "playVoiceTitle": "播放语音",
          "voiceUnavailable": "无语音提示"
        },
        "en": {
          "title": "Dialogue History",
          "empty": "No dialogue yet",
          "playVoiceTitle": "Play voice",
          "voiceUnavailable": "No voice"
        },
        "ja": {
          "title": "対話履歴",
          "empty": "対話記録はありません",
          "playVoiceTitle": "ボイスを再生",
          "voiceUnavailable": "ボイスなし"
        }
      },
      "components": { }
    }
  }
}
```

---

## Schema（v4 历史片段）

```json
{
  "version": 4,
  "screens": {
    "game": {
      "layerOrder": [
        "bg-layer",
        "sprite-slot:slot_main",
        "scene-banner",
        "dialogue-box",
        "choice-box"
      ],
      "spriteSlots": [
        {
          "id": "slot_main",
          "name": "主位",
          "legacyPos": "左",
          "position": { "x": 441, "y": 886 },
          "anchor": "bottom-center",
          "showLabelWhenPlaceholder": true,
          "editor": { "visible": true, "opacity": 1 }
        }
      ],
      "spriteAssetLayout": {
        "葵/普通": { "width": 422, "height": 704, "fit": "contain" },
        "葵/微笑": { "width": 380, "height": 620, "fit": "contain" }
      },
      "bgAssetLayout": {
        "林间小道": { "x": 0, "y": 0, "width": 1920, "height": 1080, "fit": "cover" }
      },
      "imageAssetLayout": {
        "装饰框": { "x": 760, "y": 390, "width": 400, "height": 300, "fit": "contain" }
      },
      "editorPreview": { "character": "葵", "expression": "普通", "background": "林间小道" },
      "components": {
        "dialogue-box": {
          "editor": { "visible": true, "opacity": 1 },
          "layout": { "mode": "bottom-full", "rect": { "x": 0, "y": 820, "w": 1920, "h": 260 } }
        }
      }
    }
  }
}
```

### imageLayers 字段

| 字段 | 说明 |
|------|------|
| `id` | 稳定 id（如 `img_1`） |
| `name` | 图层显示名 |
| `assetName` | 绑定的图片资源名称（`resources.json` → `images[].name`） |
| `file` / `rect` / `fit` | 旧版静态图层字段；绑定 `assetName` 后布局改由 `imageAssetLayout` 控制 |
| `editor.visible` | 图层是否可见 |
| `editor.opacity` | 不透明度 `0`–`1` |

### spriteSlots 字段（v4：只记录站位）

| 字段 | 说明 |
|------|------|
| `id` | 稳定 id（如 `slot_main`），CSS 与运行时引用 |
| `name` | 显示名，剧本 `@点位名` 使用 |
| `legacyPos` | 可选，`左`/`右` 旧语法映射 |
| `position` | 锚点坐标 `{ x, y }`（默认脚底中心） |
| `anchor` | `bottom-center` / `center` / `bottom-left` / `bottom-right` |
| `showLabelWhenPlaceholder` | 无立绘资源时是否显示占位文字 |
| `editor.visible` / `editor.opacity` | 图层可见性与不透明度 |

### spriteLayerDepth（立绘层视差景深）

整层 `#sprite-layer` 共用一个景深系数（默认 `1`），写入 `screens.game.spriteLayerDepth`：

| 值 | 效果 |
|----|------|
| `1` | 与镜头同速（无额外差速，等同旧行为） |
| `>1` | 更近，镜头平移时立绘移动更快 |
| `<1` | 更远，移动更慢 |

与背景组平面 `depth` 同一套公式；由 `[视差：开/关]` 统一开关。UI 编辑器在立绘点位属性面板可调。

### spriteAssetLayout（按素材单独调尺寸）

键名为 `角色/表情`（与 `resources.json` 中 `sprites[]` 对应），值示例：

| 字段 | 说明 |
|------|------|
| `width` / `height` | 该立绘素材在游戏中的显示尺寸（px） |
| `fit` | `contain` / `cover` / `fill` |
| `rotation` | 旋转角度（度，默认 `0`） |

未配置的素材使用默认 `422×704`。编辑器在立绘点位属性面板选预览立绘后调整尺寸与旋转。

### bgGroupLayout（按背景组平面调位置与缩放）

键名为 `resources.json` 中 `backgroundGroups[].name`，值为该组各平面布局：

```json
"bgGroupLayout": {
  "林间小道": {
    "sky": { "x": -200, "y": -100, "width": 2320, "height": 1280, "fit": "cover", "rotation": 0 },
    "ground": { "x": 0, "y": 0, "width": 1920, "height": 1080, "fit": "cover", "rotation": 0 }
  }
}
```

| 字段 | 说明 |
|------|------|
| `x` / `y` | 平面左上角在 1920×1080 画布上的坐标（px） |
| `width` / `height` | 显示区域宽高（px） |
| `fit` | `contain` / `cover` / `fill` |
| `rotation` | 旋转角度（度，默认 `0`） |

未配置的平面使用全屏 + `bg-layer` 默认 fit。编辑器在背景图层选预览组与平面后拖拽调整。旧 `bgAssetLayout` 已废弃。

### imageAssetLayout（按图片素材单独调位置与缩放）

键名为 `resources.json` 中 `images[].name`，值示例：

| 字段 | 说明 |
|------|------|
| `x` / `y` | 图片左上角坐标（px） |
| `width` / `height` | 显示区域宽高（px） |
| `fit` | `contain` / `cover` / `fill` |
| `rotation` | 旋转角度（度，默认 `0`） |

编辑器在图片图层属性面板选择已导入图片后，在预览窗口拖拽调整位置、缩放与旋转。运行时由 `[图片打开：名称]` 显示，布局取自此处。

`editorPreview` 仅编辑器使用，记录当前预览的角色/表情/背景。

`version: 1–3` 的 `spriteSlots[].rect` 会在 `normalizeUi` 时迁移为 `position` 并升级为 v4。

---

## 剧本与点位

| 写法 | 说明 |
|------|------|
| `[立绘出现：葵 @主位 — 表情：普通]` | 使用名为「主位」的点位 |
| `[立绘出现：葵 @slot_main — 表情：普通]` | 使用 id |
| `[立绘出现：葵 左 — 表情：普通]` | 兼容旧版，映射到 `legacyPos: 左` 的点位 |
| `[立绘出现：葵 — 表情：普通]` | 无点位时默认 `slot_main` |
| `[图片打开：装饰框]` | 显示已登记图片，布局见 `imageAssetLayout` |
| `[图片关闭：装饰框]` | 隐藏该图片 |

---

## API 参考

| 方法 | 说明 |
|------|------|
| `normalizeUi(raw)` | 校验并补全（接受 v1–v11） |
| `getTextReveal(ui)` / `setTextReveal(ui, patch)` | 读写对话框文字显示预设 |
| `normalizeTextReveal(raw)` | 规范化 textReveal 对象 |
| `makeGameHudLayers()` | 默认 AUTO/SKIP 内部图层 |
| `getTitleRuntimeCopy` / `setTitleRuntimeCopy` | 读写标题页运行时文案（按 locale） |
| `getHudRuntimeCopy` / `setHudRuntimeCopy` | 读写游戏 HUD 运行时文案（按 locale） |
| `getSaveRuntimeCopy` / `setSaveRuntimeCopy` | 读写存档 overlay 运行时文案（按 locale） |
| `getSettingsRuntimeCopy` / `setSettingsRuntimeCopy` | 读写设置 overlay 运行时文案（按 locale） |
| `getHistoryMaxEntries` / `setHistoryMaxEntries` | 读写对话历史条数上限 |
| `getHistoryRuntimeCopy` / `setHistoryRuntimeCopy` | 读写对话历史运行时文案（按 locale） |
| `getSpriteAssetLayout` / `setSpriteAssetLayout` | 按 `角色/表情` 读写显示尺寸 |
| `spriteAssetKey(character, expression)` | 生成 `spriteAssetLayout` 键 |
| `getBgAssetLayout` / `setBgAssetLayout` | 按背景名称读写位置与缩放 |
| `bgAssetKey(name)` | 生成 `bgAssetLayout` 键 |
| `getImageAssetLayout` / `setImageAssetLayout` | 按图片名称读写位置与缩放 |
| `imageAssetKey(name)` | 生成 `imageAssetLayout` 键 |
| `setImageLayerAssetName` | 为图片图层绑定资源名称 |
| `getSpriteSlotPosition` / `setSpriteSlotPosition` | 立绘点位锚点坐标 |
| `getSpriteSlots(ui)` | 立绘点位列表 |
| `resolveSpriteSlot(ui, ref)` | 按 id / 名称 / 左/右 解析点位 |
| `addSpriteSlot(ui, opts?)` | 新建立绘点位 |
| `addImageLayer(ui, opts?)` | 新建图片图层 |
| `removeImageLayer(ui, imageId)` | 删除图片图层 |
| `renameImageLayer(ui, imageId, name)` | 重命名图片图层 |
| `removeSpriteSlot(ui, slotId)` | 删除点位（至少保留 1 个） |
| `renameSpriteSlot(ui, slotId, name)` | 重命名 |
| `isSystemLayer(layerId)` | 是否为系统图层（不可改名/删除） |
| `getLayerEditor` / `setLayerVisibility` / `setLayerOpacity` | 图层可见性与不透明度 |
| `setLayerOrder` / `moveLayerInOrder` / `getLayerZIndex` | 图层渲染顺序 |
| `getLayerRect` / `setLayerRect` | 统一读写组件或点位 rect |
| `clampRectForLayer` | 按图层钳制；**立绘层 / 立绘点位 / 图片层**不限制在 1920×1080 内（仅保最小尺寸） |
| `listDraggableLayerIds(ui)` | 可拖拽图层（含各立绘点位） |
| `buildStylesheet(ui)` | 生成 CSS（含点位定位） |

---

## 运行时

| 文件 | 作用 |
|------|------|
| `js/layout-renderer.js` | 动态创建立绘 DOM，按 `spriteSlots` 定位 |
| `js/game.js` | 加载 `ui.json`，构造 `LayoutRenderer` |

`#sprite-layer` 为空容器；立绘在运行时按角色动态插入，位置由 `ui.json` 点位决定。

---

## Studio

| 页面 | 说明 |
|------|------|
| `ui-editor.html` | 立绘点位只拖锚点；背景/图片图层选预览素材并按素材调位置与缩放 |

---

## 相关文档

- [资源 API（ResourceCore）](./resources.md)
- [存档 API（VNSave）](./vnsave.md)
