# 主本与译本（ScriptLocale）

翻译剧本文案时用本 Skill；**改结构/指令**仍用 [script-ir.md](./script-ir.md)。

## 核心区分

| 概念 | 文件 | 职责 |
|------|------|------|
| **主本** | `文本/<章>.script.txt` | 结构 + 默认回退文案。分支、选项数量、指令顺序只在此维护。 |
| **译本** | `文本/<章>.<locale>.script.lan.txt` | 仅覆盖可展示文案。`locale`：`zh` / `en` / `ja` / `ru`。 |
| **i18n 缓存** | `data/<章>.i18n.<locale>.json` | 编译/apply 生成；**不要手改**。 |

主本**不绑定**某一玩家语言；缺译或空译文 → 运行时回退主本。

## 强制使用译本 Tool（勿手写 lan）

| 场景 | Tool |
|------|------|
| 查看可译点 / 缺译 | `list_script_lan_sites` |
| 尚无译本文件 | `ensure_script_lan` |
| 写入译文 | `apply_script_lan`（`entries:[{ref,text}]`） |
| 刷新完整编译产物 | `compile_script`（结构未变时 apply 已 sync i18n） |

**禁止**用 `write_project_file` / `search_replace` 直接编辑 `*.script.lan.txt`（易弄坏 `# base-hash` 与 `[L行/字段]`）。  
**禁止**用 `patch_script` 把「翻译」写进主本。

## 可译范围

**译**：台词 `say`、选择提示/选项、场景注释的**值**（场景/时间/note）。

**不译**：角色名（speaker）、指令语法与资源 ID、分支结构、变量名、Flow、UI/`GameLocale` 壳层文案。

## 与其它语言层

| 层 | 用途 |
|----|------|
| ScriptLocale（本 Skill） | 剧本展示文案 |
| GameLocale | 工具栏/设置等硬编码壳层 |
| ui.json `runtimeCopy` | 标题/存档/HUD 等 UI |
| StudioLocale | 编辑器界面 |

## 标准流程

见 [playbooks.md](./playbooks.md)「翻译某一语言」。细节 API：[docs/api/script-locale.md](../api/script-locale.md)。
