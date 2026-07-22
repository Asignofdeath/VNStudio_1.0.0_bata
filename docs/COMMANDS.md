# 剧本指令扩展指南 · COMMANDS.md

剧本 `.script.txt` 的指令体系、编译产物结构、以及新增自定义指令的标准流程。

---

## 1. 三文件体系

| 文件 | 职责 |
|------|------|
| `js/script-commands.js` | 指令注册表：compileType、多语言标签、插入模板 |
| `js/compile-core.js` | 编译器：`.script.txt` → 指令 AST → `project.data` + `project.js` |
| `js/game-core.js` | 运行时引擎：逐条解释执行编译后的指令 |

---

## 2. 已有指令类型一览

### 基础块

| compileType | 格式 |
|-------------|------|
| `scene` | `═══════\n场景：名称\n时间：下午\n═══════` |
| `say` | `角色：「台词」— 语音：xxx` |
| `choice` | `[选择项：提示\n- 选项A\n- 选项B\n]` |
| `jumpChapter` | `[跳转剧本：剧本名]` |

### 控制流

| compileType | 格式 |
|-------------|------|
| `ifBlock` | `[判断：条件\n...\n- 否则判断：条件\n- 否则\n]` |
| `loopBlock` | `[循环：条件\n...\n]` |

### 视听

| compileType | 格式 |
|-------------|------|
| `bgm` / `bgmStop` | `[BGM：曲名]` |
| `se` / `seStop` | `[音效：音效名]` |
| `bg` | `[背景：图片名]` |
| `spriteShow` / `spriteChange` / `spriteHide` | `[立绘出现：角色 @位置 — 表情：普通]` |
| `imageShow` / `imageHide` | `[图片打开：图片名]` |
| `animationPlay` / `animationStop` | `[动画播放：动画名 — true 3s false false]` |
| `uiAnimationPlay` / `uiAnimationStop` | `[UI动画播放：@对话框 动画名]` |
| `layerShow` / `layerHide` | `[图层隐藏：图层名]` |

### 变量

| compileType | 格式 |
|-------------|------|
| `varSet` / `varAdd` | `[变量赋值：变量名 = 值]` |
| `keySet` / `keyRemove` | `[钥匙获得：钥匙名]` |

### 扩展

| compileType | 格式 |
|-------------|------|
| `play` | `[玩法：游戏名 — 参数]` |

---

## 3. 新增指令流程

以新增一个「屏幕震动」指令为例。

### Step 1 — 注册（`js/script-commands.js`）

```js
{
  id: "screenShake",
  compileType: "screenShake",
  tags: ["震动"],
  label: { zh: "震动", en: "Shake", ja: "シェイク" },
  bracket: true,
  hasArg: true,
  template: "[震动：]",
  hint: "触发屏幕震动效果",
  example: "[震动：强度 5]"
}
```

### Step 2 — 编译（`js/compile-core.js`）

```js
if (cmd.compileType === "screenShake") {
  steps.push({ type: "screenShake", args: cmd.arg });
}
```

### Step 3 — 运行时（`js/game-core.js`）

```js
case "screenShake":
  await ScreenEffectCore.applyShake(step.args);
  break;
```

---

## 4. 指令 AST 结构

### 行指令

```json
{ "type": "say", "speaker": "葵", "text": "你好。", "voice": "葵_你好", "expression": "普通" }
```

### 块指令

```json
{
  "type": "ifBlock",
  "branches": [
    { "condition": "分数 >= 30", "steps": [...] },
    { "condition": "分数 >= 10", "steps": [...] },
    { "condition": "else", "steps": [...] }
  ]
}
```

---

## 5. 编辑器中的指令行为

- **自动补全**：输入 `[` 触发，列表来自 `script-commands.js` 的 `commands` 数组
- **插入模板**：`insertTemplate` 字段指定点击插入的默认文本
- **错误报告**：编译错误由 `compile-core.js` 抛出，格式 `✗ [行号] 错误描述`，编辑器高亮并允许跳转
