# 多语言规范 · LOCALES.md

三语（zh / en / ja）的 key 命名约定、HTML 属性用法、新增页面的标准步骤、常见坑。

---

## 1. 文件结构

| 文件 | 职责 |
|------|------|
| `js/locales/locales-bundle.js` | 三语字典，全局变量 `ScriptCommandsLocales` |
| `js/studio-locale.js` | 语言引擎，`getText()` / `syncActiveLocale()` / `applyDomLabels()` |

---

## 2. Key 命名约定

```
模块.区域.子键
```

各模块的顶级 key：

| Key | 对应页面 |
|-----|---------|
| `home` | studio.html（游戏列表/项目管理） |
| `hub` | game-hub.html（工作台首页） |
| `scriptEditor` | script-editor.html（剧本编辑器） |
| `flow` | flow.html（剧本导图） |
| `animationEditor` | animation-editor.html（关键帧动画） |
| `screenEffectEditor` | screen-effect-editor.html（画面效果） |
| `uiEditor` | ui-editor.html（UI 界面编辑器） |
| `variables` | variables-panel.html（变量管理） |
| `resources` | resources-panel.html（资源管理） |
| `play` | play-panel.html（玩法扩展） |
| `writingEditor` | writing-editor.html（自由写作） |

命名示例：

```
hub.cards.scripts.label         → "剧本管理" / "Scripts" / "脚本管理"
screenEffectEditor.gradeBrightness → "亮度" / "Brightness" / "輝度"
animationEditor.emptyTitle       → "尚未选择动画" / "No animation selected" / "アニメーション未選択"
```

---

## 3. HTML 属性规范

### `data-studio-key`

替换元素文本内容（textContent）。

```html
<span data-studio-key="hub.cards.scripts.label">剧本管理</span>
```

### `data-studio-html`

替换 innerHTML，当文本含 `<code>`、`<strong>` 等标签时使用。

```html
<li data-studio-key="home.help.step1" data-studio-html>双击 <code>start.bat</code> 启动</li>
```

### `data-studio-attr`

替换指定属性值（如 `title`、`placeholder`）。

```html
<input data-studio-key="home.modals.newGame.namePlaceholder"
       data-studio-attr="placeholder"
       placeholder="例如：代号A">
```

### JS 中调用

```js
StudioLocale.getText("hub.cards.scripts.label");            // 返回当前语言文本
StudioLocale.getText("home.toolbar.gameCount", { count: 5 }); // 返回 "5 个游戏"
```

---

## 4. 新增页面 i18n 步骤

### 4.1 在 locale bundle 添加数据

在 `js/locales/locales-bundle.js` 的 `zh` / `en` / `ja` 三个对象中各添加一个新 section：

```json
"myNewEditor": {
  "pageTitle": "我的编辑器",
  "save": "保存",
  "cancel": "取消"
}
```

### 4.2 HTML 绑定

```html
<h1 data-studio-key="myNewEditor.pageTitle">我的编辑器</h1>
<button data-studio-key="myNewEditor.save">保存</button>
<button data-studio-key="myNewEditor.cancel">取消</button>
```

### 4.3 HTML 引入 locale 脚本

```html
<script src="js/locales/locales-bundle.js?v=5"></script>
<script src="js/studio-locale.js?v=2"></script>
```

### 4.4 JS 入口触发替换

在页面主 JS 文件的初始化函数（`init()` / `bootstrap()`）之前调用：

```js
if (typeof StudioLocale !== "undefined") {
  StudioLocale.syncActiveLocale();
  StudioLocale.applyDomLabels();
}
```

---

## 5. 常见坑

### 5.1 `data-studio-key` 不能直接放在含子元素的标签上

`applyDomLabels()` 替换的是**整个 textContent**，会销毁所有子元素。

```html
<!-- 错误：<input> 会被销毁 -->
<label data-studio-key="editor.brightness">亮度 <input type="range"></label>

<!-- 正确：文本和控件分离 -->
<label><span data-studio-key="editor.brightness">亮度</span> <input type="range"></label>
```

### 5.2 中文双引号会破坏 JS 字符串

locale bundle 是 JS 对象字面量，`""`（全角双引号）会被 JS 引擎当作字符串边界。

```js
// 错误
"desc": "不是"选了A就去A""

// 正确：使用 \u 转义或「」
"desc": "不是\u201c选了A就去A\u201d"
"desc": "不是「选了A就去A」"
```

### 5.3 `<option>` 的 `data-studio-key`

`<option>` 元素的文本由浏览器渲染，`applyDomLabels()` 可能无法命中。locale 引擎的 `applyDomLabels()` 只处理可见元素，`<option>` 需要手动通过 JS 设置 `textContent`。

### 5.4 语言切换按钮

语言切换调用 `StudioLocale.setActiveLocale("en")` 后需要手动调用：

```js
StudioLocale.syncActiveLocale();
StudioLocale.applyDomLabels();
```

如果页面有动态渲染内容（如教程引导的气泡），需要在切换语言后重新生成内容。
