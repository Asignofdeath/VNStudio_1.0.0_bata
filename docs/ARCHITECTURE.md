# 架构文档 · ARCHITECTURE.md

Wheel of Fate — VN Studio 的模块地图、数据流向与开发入口指南。面向人类贡献者和 AI Agent 共同使用。

---

## 1. 页面 → JS 入口映射

系统为纯前端多页面 SPA，每个 `.html` 对应一个独立的编辑器/面板。

| HTML 页面 | 入口 JS | 职责 |
|-----------|---------|------|
| `studio.html` | `js/studio.js` | 游戏项目列表、新建/重命名/删除、项目卡片 |
| `game-hub.html` | `js/game-hub.js` | 工作台首页，11 个模块入口卡片 + 项目元信息 |
| `script-editor.html` | `js/script-editor.js` | 剧本编辑器，指令补全，编译与跃进调试 |
| `flow.html` | `js/flow-editor.js` | 剧本导图，节点画布、分支连线、双向脚本同步 |
| `animation-editor.html` | `js/animation-editor.js` | 关键帧动画，时间轴、片段、缓动曲线 |
| `screen-effect-editor.html` | `js/screen-effect-editor.js` | 画面效果，调色/风格化/抖动/遮罩/材质贴图/粒子 |
| `ui-editor.html` | `js/ui-editor.js` | UI 界面编辑器，图层拖拽、坐标面板 |
| `resources-panel.html` | `js/resources-panel.js` | 资源管理，立绘/图片/BGM/音效上传与登记 |
| `variables-panel.html` | `js/variables-panel.js` | 变量管理，key/bool/int/double 声明与同步 |
| `play-panel.html` | `js/play-panel.js` | 玩法扩展，HTML/Godot 小游戏嵌入配置 |
| `writing-editor.html` | `js/writing-editor.js` | 自由写作，分区/页面/富文本编辑器 |
| `debug-player.html` | 无独立 JS（运行时引擎） | 游戏播放器，加载编译产物运行完整游戏 |

---

## 2. 核心子系统

### 2.1 编译与运行

| 文件 | 职责 |
|------|------|
| `js/script-commands.js` | 指令注册表，多语言 surface 语法 → stable compileType |
| `js/compile-core.js` | 剧本编译器（浏览器 + Node 共用），`.script.txt` → `project.data` + `project.js` |
| `js/game-core.js` | 游戏运行时引擎，加载编译产物，执行指令序列 |
| `js/curve-eval.js` | 缓动曲线计算（动画 + 效果公用） |

### 2.2 数据与资源共享

| 文件 | 职责 |
|------|------|
| `js/game-store.js` | 游戏项目存储，多页面共享（localStorage） |
| `js/project-loader.js` | 从 `GameProject/` 加载项目文件 |
| `js/resource-core.js` | 资源注册表与名称解析（浏览器 + Node 共用） |
| `js/ui-core.js` | UI 配置文件读写与预览（浏览器 + Node 共用） |
| `js/animation-core.js` | 动画数据模型（浏览器 + Node 共用） |
| `js/screen-effect-core.js` | 画面效果数据模型（浏览器 + Node 共用） |

### 2.3 本地化

| 文件 | 职责 |
|------|------|
| `js/locales/locales-bundle.js` | 三语字典（zh/en/ja），所有页面的文本源 |
| `js/studio-locale.js` | 语言切换引擎，`data-studio-key` DOM 替换 |

### 2.4 动画子系统

| 文件 | 职责 |
|------|------|
| `js/animation-timeline.js` | 时间轴渲染与交互 |
| `js/animation-preview.js` | 全屏动画预览 |
| `js/animation-ui-preview.js` | UI 图层动画预览 |
| `js/animation-ui-timeline.js` | UI 动画时间轴 |
| `js/animation-playback.js` | 播放控制 |
| `js/animation-preview-interact.js` | 预览区拖拽/缩放交互 |
| `js/animation-history.js` | 撤销/重做 |
| `js/animation-layout-resize.js` | 面板拖拽调整大小 |
| `js/animation-interp.js` | 关键帧插值 |
| `js/animation-segment-viz.js` | 片段可视化 |
| `js/curve-editor.js` | 缓动曲线图形编辑器 |

### 2.5 画面效果子系统

| 文件 | 职责 |
|------|------|
| `js/screen-effect-postfx.js` | 风格化后处理滤镜（WebGL shader） |
| `js/screen-effect-postfx-hud.js` | HUD 叠加（REC 指示/取景框） |
| `js/screen-effect-particle.js` | 粒子系统 |
| `js/screen-effect-preview.js` | 效果预览 |

### 2.6 UI 编辑子系统

| 文件 | 职责 |
|------|------|
| `js/ui-preview-host.js` | UI 预览 iframe 通信宿主 |
| `js/ui-core.js` | UI 数据模型（含 screens/game/title/save/settings/history） |

### 2.7 Studio 首页

| 文件 | 职责 |
|------|------|
| `js/games-registry.js` | 内置游戏注册表（默认项目模板） |
| `js/studio-splash.js` | 启动 Splash 动画（命运之轮 SVG） |

---

## 3. 编译链路

```
project.json（剧本列表 + 变量 + 资源引用）
  → compile-core.js
    → 逐文件读取 GameProject/{name}/文本/*.script.txt
    → 解析为指令 AST（scene / dialogue / choice / branch / jump / ...）
    → 输出：
      ├── GameProject/{name}/project.data   （JSON，游戏数据）
      └── GameProject/{name}/project.js     （JavaScript，运行时直接 eval）
```

---

## 4. 运行时链路

```
debug-player.html
  → 加载 GameProject/{name}/project.data
  → game-core.js 主循环
    → 按指令序列逐条执行
    → 每条指令驱动对应子系统：
        └── 背景/立绘 → resource-core.js
        └── 对话框/存档 → ui-core.js
        └── 动画 → animation-core.js
        └── 效果 → screen-effect-core.js
        └── 选择项/分支/判断 → game-core.js 内部控制流
```

---

## 5. 关键全局对象

| 对象 | 存储内容 | 生命周期 |
|------|---------|---------|
| `GameStore` | 当前项目名、路径、缓存状态 | 页面间共享（localStorage + sessionStorage） |
| `StudioLocale` | 当前语言 + `applyDomLabels()` 替换引擎 | 每次页面加载 |
| `ProjectLoader` | 加载 `project.json` / `ui.json` / `effect.json` | 按需调用 |
| `ResourceCore` | 资源注册表、文件路径解析 | 全 session |
| `UiCore` | UI 配置（图层树、坐标、样式） | 编辑器 session |
| `AnimationCore` | 动画数据（片段、关键帧、曲线） | 编辑器 session |
| `ScreenEffectCore` | 效果数据（调色/滤镜/抖动/粒子参数） | 编辑器 session |

---

## 6. 文件约定

- **`*-core.js`**：数据模型层，浏览器 + Node 共用，无 DOM 依赖
- **`*-editor.js`**：编辑器主逻辑，有 DOM 依赖，入口文件
- **`*-panel.js`**：面板页面逻辑
- **`*-tour.js`**：教程引导
- **CSS 文件**：与 HTML 同名对应（`animation-editor.html` → `css/animation-editor.css`）
- **版本号**：HTML 中 `<script src="...?v=N">` 用于缓存控制

---

## 7. 外部工具链

| 文件 | 用途 |
|------|------|
| `start.bat` | 启动本地 HTTP 服务（127.0.0.1:3456） |
| `compile.bat` | 独立编译脚本 |
| `tools/` | Node.js 编译工具链 |
| `GameProject/` | 用户项目根目录，每个子目录一个游戏 |
