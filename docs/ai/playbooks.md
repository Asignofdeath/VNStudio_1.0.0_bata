# 标准操作流程（AI Playbooks）

第二期 AI 执行项目操作时应遵循以下流程。

## 1. 续写 / 修改已有剧本

1. `read_script_ir` 读取结构化步骤与指令索引
2. 按 [script-ir.md](./script-ir.md) 构造 **一次** `patch_script` 的 `ops`（可含多条 `update` / `insert` / `delete` / `insert_step`）
3. `patch_script` 自动校验、写回并编译
4. 若引用新资源名，先查 `resources.json` 是否已登记

**不要**为每个 step 单独调一次 `patch_script`；**不要**对已有章用 `search_replace` 改剧本（除非用户明确要求文本级操作）。

## 2. 新建一章剧本

**推荐（大段铺量，手写 DSL）**：

1. 在内存中写好完整 `text`（语法见 [script-dsl.md](./script-dsl.md)）
2. **`validate_script({ scriptName, text })`** — 只校验、**不写盘**；有错则改 `text` 后重复，直到 `ok: true`（章尚未创建也可校验）
3. **`create_script({ scriptName, text })`** — 校验通过后再一次写盘
4. **`compile_script`** — 生成 `data/`、`js/` 产物

**禁止**先 `create_script` 再 `validate_script` 纠错（会把错误 DSL 先落盘）。

**备选（已有空章或逐步追加）**：`create_script` 建空章（可省略 `text`）后，**一次** `patch_script` 批量 `insert_step`（见 script-ir.md「批量 patch」示例）；`patch_script` 已内置校验+编译。

不要创建章节后再用 7 次独立 `patch_script` 铺剧情。

## 2b. 理解剧本导图 / 跨章结构

1. `read_flow_ir` 读取语义化边列表、入口出口、故事链、`branches`（分支路由规则）与 warnings
2. 单章内分支/台词仍用 `read_script_ir`；跨章「怎么串」用 Flow IR
3. 若 `jumpInScriptNotOnGraph`：剧本有跳转但导图无线 → 对相关章 `compile_script` 触发 jump 同步
4. 改分支钥匙/表达式路由 → `read_flow_ir` 看 `branches`，再 `patch_flow`（见 flow-ir.md）

详见 [flow-ir.md](./flow-ir.md)。

## 2c. 翻译某一语言（译本）

1. 确认章名 `scriptName` 与目标 `locale`（`zh` / `en` / `ja` / `ru`）
2. `ensure_script_lan` — 若尚无 `.script.lan.txt` 则生成空骨架（已存在默认不覆盖）
3. `list_script_lan_sites` — 取可译点表（可用 `onlyMissing: true`）
4. **一次或分批** `apply_script_lan`，`entries: [{ ref, text }]`（单次最多 80 条；空 `text` = 回退主本）
5. 需要完整重编主本产物时再 `compile_script`（仅译文时 apply 已同步 i18n 缓存）

**禁止**手写 / `write_project_file` 编辑 `*.script.lan.txt`；**禁止**用 `patch_script` 当翻译。详见 [script-locale.md](./script-locale.md)。

## 3. 添加玩法 / 自定义界面

1. 在 `project.json` 声明 `resultVars` 所需变量
2. 创建 `play/<playId>/index.html`（UIKit 见 [play-ui.md](./play-ui.md)）及 `logic.js`
3. 更新 `extensions/manifest.json`：添加 `type: play` 条目；若需剧本调用扩展逻辑，另加 `type: script` + `commands` 或 `type: command`
4. uiKit 玩法（默认）：确保 `ui.json` → `playScreens.<playId>` 存在（打开界面编辑器会自动 sync，或写入默认块）
5. **`validate_extensions`** — 校验 manifest、入口文件、变量、playScreens、剧本引用；有错则修正后重复
6. 在剧本中写 `[玩法：<playId>]` 或 `[扩展：<commandId>]`；若改剧本，可再 `validate_script` / `compile_script`

## 4. 修改变量系统

1. 读 `project.json`
2. 修改 `variables` 数组（类型：key/bool/int/double）
3. 确保剧本中的变量名与声明一致

## 5. 调整界面主题

1. 读 `ui.json`
2. 仅 patch 需要的字段（如 `theme.colors`、`components.dialogue-box`）
3. 写回 `ui.json`；避免整文件重写导致结构损坏

## 6. 探索项目（不确定改什么时）

1. `GET /api/project/files?folder=&path=` 列根目录
2. 读 `project.json`、`resources.json`、`extensions/manifest.json` 建立上下文
3. 再读具体 `文本/` 或 `ui.json`

## 7. 查阅 Studio 引擎行为（只读）

1. `list_studio_files` 从 `js`、`tools` 或 `docs/api` 入手
2. `read_studio_file` 读具体实现，例如：
   - `js/locales/commands.zh.json` — 剧本指令注册表
   - `js/script-commands.js` — 指令解析
   - `tools/project-core.js` — 编译与项目 API
3. 结论用于指导**项目内**修改，不要把改动写到 Studio 源码

## 8. 项目规则（ai/ 多文件）

1. 用户说「记住」「按项目约定」→ `write_project_rule` 写入 `ai/<name>.md`
2. frontmatter 须含 `description`；仅极少数用 `alwaysApply: true`（每轮注入，有上限）
3. 写剧本前：`list_project_rules` → 按需 `read_project_rule`
4. 与全局 Skills 冲突时以项目规则为准

## 写前检查

- 路径是否在项目根内
- 扩展名是否在白名单
- 是否应改编译源而非 `data/`/`js/` 产物
