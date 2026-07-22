# ScriptLocale — 剧本文案多语言 API

`ScriptLocale` 管理 `.script.lan.txt` 译文 sidecar：解析引用键、扫描主本可译点、运行时替换编译产物中的展示文案。

- **源文件**：`js/script-locale-core.js`
- **主本**：`GameProject/<项目>/文本/<章节>.script.txt`（结构 + 默认回退文案，不绑定某一玩家语言）
- **译文**：`GameProject/<项目>/文本/<章节>.<locale>.script.lan.txt`（`zh` / `en` / `ja` / `ru` 等，由项目 `script-locale-core.js` 的 `CONTENT_LOCALES` 决定）
- **编译缓存**：`GameProject/<项目>/data/<章节>.i18n.<locale>.json`（由编译自动生成）

---

## 设计原则

1. **结构只在主本维护**：分支、选项数量、指令序列仅来自 `.script.txt`。
2. **引用键基于源行号**：`L{行号}/{字段}`，与 `VNReadLog`、对话历史 `line` 一致。
3. **缺译回退主本**：空译文或未提供的引用不覆盖主本原文。
4. **语言对等**：各 `CONTENT_LOCALES` 语言均为译文目标；主本不是某一语言专用。
5. **不做旧数据迁移**：无某语言 lan 文件时，该语言玩家看到主本回退文案。

---

## 文件格式（`.script.lan.txt`）

```text
# script: 开场
# locale: en
# base-hash: a1b2c3d4

[L6/say]
Hello.

[L2/scene]
Forest trail

[L8/choice.prompt]
What will you do?

[L9/choice.label]
Keep going
```

### 引用键

| 键 | 说明 |
|----|------|
| `L{n}/say` | 台词正文 |
| `L{n}/choice.prompt` | 选择块开头行的提示语 |
| `L{n}/choice.label` | `- 选项` 行文字 |
| `L{n}/scene` | `场景：` 行的值 |
| `L{n}/time` | `时间：` 行的值 |
| `L{n}/note` | 其他场景块注释行的值 |

`speaker`（角色名）首期不译，以保证立绘资源绑定稳定。

---

## 编译流程

`compileScriptOnline` / `compileAllScripts` 在写出 `data/*.json` 后：

1. `scanTranslatableSites(master)` 收集可译点
2. 读取各 `*.<locale>.script.lan.txt`（编译管线按仓库根 `js/script-locale-core.js` 的 `TRANSLATION_LOCALES` 遍历，当前含 `zh` / `en` / `ja` / `ru`）
3. 校验未知引用 → **编译失败**；缺译 → **警告**
4. `base-hash` 与主本不一致 → **编译失败**
5. 写出 `data/<章节>.i18n.<locale>.json` 缓存

---

## 运行时

`game.js` 加载 `js/<章节>.js` 后：

1. 保留 `masterScriptData` 副本
2. 按 `VNSettings.locale` 读取 `data/*.i18n.*.json`（或回退 `.script.lan.txt`）
3. `ScriptLocale.applyScriptLocale` 替换后交给 `ScriptEngine`

切换语言时重新 apply 并从当前 `stepIndex` 继续。无对应 lan 或缓存时回退主本文案。

---

## Studio 剧本编辑器

| 编辑目标 | 文件 | 界面 |
|----------|------|------|
| **主本** | `<章节>.script.txt` | 全文可编辑 |
| **zh / en / ja / ru** | `<章节>.<locale>.script.lan.txt` | 显示主本全文；可译文案以高亮块内联编辑；结构与其他文字只读；保存时序列化为 `[L行/字段]` 格式 |

---

## API 参考

| 方法 | 说明 |
|------|------|
| `scanTranslatableSites(script)` | 扫描可译点列表 |
| `structuralFingerprint(script)` | 主本结构哈希 |
| `parseScriptLanFile(text)` | 解析 `.script.lan.txt` |
| `serializeScriptLanFile(meta, entries)` | 序列化 |
| `validateLanEntries(sites, entries)` | 校验引用 |
| `buildScriptLanSkeleton(scriptId, locale, sites, baseHash)` | 生成空骨架 |
| `applyScriptLocale(script, entries, locale)` | 运行时替换 |
| `resolvePlayerLocale(locale)` | 规范化玩家语言 |
| `isLanLocale(locale)` | 是否为项目配置的译文语言 |

常量：仓库根 `CONTENT_LOCALES` / `TRANSLATION_LOCALES` 当前为 `["zh","en","ja","ru"]`；各 `GameProject/<项目>/js/script-locale-core.js` 可单独配置。`MASTER_EDITOR_LOCALE`（`"master"`）仅 Studio 编辑器用。

---

## Studio API

| 端点 | 说明 |
|------|------|
| `GET /api/scripts/lan?folder=&name=&locale=` | 读取 lan 文件 |
| `PUT /api/scripts/lan` | 写入 lan 文件 |
| `POST /api/scripts/lan/skeleton` | 从主本生成空骨架 |

---

## 相关文档

- [界面 API（UICore）](./ui.md) — shell UI `runtimeCopy`
- [设置 API（VNSettings）](./vnsettings.md) — `locale` 字段
- [存档 API（VNSave）](./vnsave.md) — 存档与语言无关
