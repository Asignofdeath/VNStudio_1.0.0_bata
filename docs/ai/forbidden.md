# 禁止事项（AI Skills）

## 路径与范围

- **禁止**用 project tools 读写 `GameProject/<当前项目>/` 以外的路径
- **允许**用 `list_studio_files` / `read_studio_file` **只读**查阅 Studio 源码（`js/`、`tools/`、`docs/` 等）
- **允许**用 `read_skill` 按需读取 `docs/ai` Skills（优先于直接 `read_studio_file` 读 Skills）
- **禁止**修改、删除或创建任何 Studio 源码文件（无 write/delete studio tool）
- **禁止**通过 studio tools 访问 `GameProject/`、`node_modules/`、`vendor/`、`exports/` 等目录
- **禁止**操作 `GameProject/_template/`（模板目录）
- **禁止**路径含 `..` 或试图目录穿越
- **禁止**删除 `project.json`

## 剧本与编译

- **禁止**长期直接编辑 `data/*.json`、`js/<章>.js` 作为剧情源（会被下次编译覆盖）
- **禁止**手写或用 `write_project_file` / `search_replace` 编辑 `文本/*.script.lan.txt`（须用 `list_script_lan_sites` / `ensure_script_lan` / `apply_script_lan`）
- **禁止**手改 `data/*.i18n.*.json` 当作译文源
- **禁止**用 `patch_script` 把翻译写进主本当「永久某语言版」
- **禁止**发明未在 `commands.zh.json` 或 `extensions/manifest.json` 登记的 `[剧本指令]`（扩展指令须用 `[扩展：id]` 并在 manifest 声明）

## 资源

- **禁止**在剧本中引用 `resources.json` 未登记的资源名（除非接受运行时警告/占位）
- **禁止**第一期通过 API 写入二进制（png/mp3）；仅文本文件

## 安全与隐私

- **禁止**将 API Key 写入游戏项目或提交到 git
- **禁止**在响应给用户的内容中回显完整 API Key
- 服务仅监听 `127.0.0.1`；配置存于 `~/.vn-studio/ai.json`

## 界面

- **禁止**声称仅靠 `ui.json` 可新增带逻辑的第六个全屏（应使用 `play/`）
- **禁止**在未改 `game.js` 的情况下假设 HUD 新按钮可点击生效

## 操作习惯

- 大范围覆盖写文件前，应先读取现有内容
- 不确定时先 `list` 再 `read`，避免覆盖用户未保存于编辑器外的并发修改（编辑器打开中的文件可能被磁盘直写覆盖）
