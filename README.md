# Wheel of Fate

**VN Studio** — 视觉小说制作工具。

## 启动（必做）

**双击 `start.bat`**

会自动：
1. 启动本地服务（`http://127.0.0.1:3456`）
2. 打开浏览器进入 Studio
3. 扫描 `GameProject/` 下的游戏项目

不要用 `file://` 直接打开 `studio.html`，否则无法新建项目。

## 新建游戏

1. 点「新建」
2. 填写名称、副标题（可选）
3. 点「确定」

自动在 `GameProject/游戏名/` 创建完整可运行项目（含标题页、运行引擎；剧本需自行新建）。

## 目录结构

```
VN Studio/
├── start.bat              ← 从这里启动
├── studio.html
├── GameProject/
│   ├── _template/         ← 项目模板（勿删）
│   └── 代号A/             ← 游戏项目
│       ├── project.json
│       ├── 文本/
│       ├── data/
│       ├── js/
│       ├── index.html
│       └── game.html
└── tools/
    ├── studio-server.js
    └── compile.js
```

## 编译剧本

**在线编译**（需通过 `start.bat` 启动）：
- 剧本编辑器 → **编译**：写入当前游戏的 `data/`、`js/`、`文本/`
- 工作台 → **编译剧本**：编译该项目下全部 `*.script.txt`

也可在游戏目录双击 `compile.bat`，或运行 `node tools/compile.js GameProject/代号A`。
