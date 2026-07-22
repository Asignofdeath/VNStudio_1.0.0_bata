# 游戏项目目录（AI Skills）



所有路径相对于 **`GameProject/<项目名>/`**。AI 只能在此目录内读写，不能访问 Studio 根目录或其他项目。



## 根目录结构



```

GameProject/<项目名>/

├── project.json          # 项目元数据、剧本列表、变量声明

├── ui.json               # 界面主题与布局（UICore v11）

├── flow.json             # 剧本导图

├── resources.json        # 资源登记（背景/立绘/音频名）

├── extensions/           # 运行时扩展登记

│   └── manifest.json     # 玩法等扩展注册表（官方路径）

├── 文本/                 # 剧本源文件（★ 编辑入口）

│   └── 开场.script.txt

├── data/                 # 编译产物 JSON（勿长期手改）

├── js/                   # 编译产物 + 运行时引擎拷贝

├── play/                 # 嵌入式玩法（HTML/小游戏）

├── assets/               # 图片、音频等素材文件

├── animations/           # 关键帧动画

├── screen-effects/       # 画面效果

├── 写作/                 # 自由写作模块（与主线剧本独立）

├── ai/                   # 本项目 AI 规则（多文件 *.md，按需读取）

│   ├── rules.md

│   └── style.md

├── index.html            # 标题页

└── game.html             # 游戏运行页

```



（旧项目可能仍有根目录 `play-manifest.json`，运行时会自动回退读取。）



## 源文件 vs 编译产物



| 类型 | 路径 | AI 应如何操作 |

|------|------|----------------|

| **源** | `文本/*.script.txt` | 改剧情、选项、分支时写这里 |

| **产物** | `data/*.json`、`js/*.js` | 由编译生成；不要作为长期编辑目标 |

| **配置** | `ui.json`、`project.json`、`flow.json` | 可直接读写 JSON |

| **玩法** | `play/` + `extensions/manifest.json` | 新界面/小游戏走此路径 |



改完 `文本/*.script.txt` 后，运行时需要 **编译剧本**（工作台或 `/api/compile`）才会更新 `data/` 与 `js/`。



## 变量



变量声明在 **`project.json` → `variables` 数组**，不是单独文件。类型：`key`（钥匙）、`bool`、`int`、`double`。



玩法回传分数等须在 `extensions/manifest.json` 的 `resultVars` 与 `project.json` 变量中**同名声明**。



## 权威语法来源



- 剧本指令：`js/locales/commands.zh.json`（Studio 全局，非项目内）

- 运行时 API：`docs/api/*.md`

- 扩展系统：[extensions.md](./extensions.md)

