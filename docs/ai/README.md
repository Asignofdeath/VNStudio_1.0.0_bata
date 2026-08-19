# VN Studio AI 接入（第一期）

第一期提供 **API Key 配置** 与 **游戏项目根目录文件读写**，供后续内置 AI 对话与 Tool Calling 使用。

## 配置 AI

1. 通过 `start.bat` 启动 Studio（`http://127.0.0.1:3456`）
2. 首页顶栏点击 **AI**
3. 填写 API Base URL、API Key、Model → **保存** → **测试连接**

配置保存在用户目录 `~/.vn-studio/ai.json`，**不会**写入游戏项目或 git 仓库。

默认兼容 OpenAI API 格式（`POST {baseUrl}/chat/completions`），DeepSeek 等厂商需填写对应 Base URL。

## HTTP API

### AI 配置

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/ai/settings` | 读取配置（Key 脱敏） |
| POST | `/api/ai/settings` | 保存 `{ baseUrl, apiKey?, model }`；`apiKey` 留空则不修改 |
| POST | `/api/ai/test` | 用已保存配置测试连通性 |

### 项目文件（沙箱：`GameProject/<folder>/`）

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/project/files?folder=&path=` | 列目录（一层） |
| GET | `/api/project/file?folder=&path=&offset=&limit=` | 读文本文件；`offset`/`limit` 可按行分段 |
| PUT | `/api/project/file` | 写文本 `{ folder, path, content }` |
| POST | `/api/project/file/patch` | 局部替换 `{ folder, path, replacements, replace_all? }` |
| DELETE | `/api/project/file` | 删文件 `{ folder, path }`（`project.json` 不可删） |
| POST | `/api/project/file/rename` | 重命名/移动文件 `{ folder, fromPath, toPath }` |
| DELETE | `/api/project/directory` | 递归删目录 `{ folder, path }`（仅含允许的文本类文件） |
| POST | `/api/project/directory?action=move` | 移动/重命名目录 `{ folder, fromPath, toPath }` |

允许扩展名：`.txt` `.json` `.js` `.html` `.css` `.md` `.bat`、`.script.txt`、`.lan.txt` 等。单文件读取上限 2MB。

## curl 示例

```bash
# 列项目根目录
curl "http://127.0.0.1:3456/api/project/files?folder=abcdefg&path="

# 读 project.json
curl "http://127.0.0.1:3456/api/project/file?folder=abcdefg&path=project.json"

# 写测试文件
curl -X PUT http://127.0.0.1:3456/api/project/file \
  -H "Content-Type: application/json" \
  -d "{\"folder\":\"abcdefg\",\"path\":\"文本/_test.txt\",\"content\":\"hello\"}"

# AI 配置
curl http://127.0.0.1:3456/api/ai/settings
curl -X POST http://127.0.0.1:3456/api/ai/test
```

## Skills 文档（manifest + 按需加载）

权威清单：[`skills.json`](./skills.json)。组装规则见 `tools/ai-prompt.js`：

| 层 | 内容 |
|----|------|
| **默认注入** | `alwaysApply` / `defaultInject`（Ask/Plan 规划仅 core；Agent 另含 script-dsl、script-ir、playbooks） |
| **目录** | 全部 skill 一行索引；标注本轮已注入 / 按需 |
| **预热** | 按编辑器上下文与用户话术最多预载 2 篇（动态层） |
| **按需** | tool `read_skill({ name })` 读全文 |

| 文件 | 用途 | 默认 |
|------|------|------|
| [terminology.md](./terminology.md) | 领域术语 | 始终 |
| [project-layout.md](./project-layout.md) | 项目目录与源/编译产物 | 始终 |
| [forbidden.md](./forbidden.md) | 禁止事项 | 始终 |
| [script-dsl.md](./script-dsl.md) | 剧本指令语法 | Agent |
| [script-ir.md](./script-ir.md) | 剧本 IR 与 patch | Agent |
| [playbooks.md](./playbooks.md) | 标准操作流程 | Agent |
| [script-locale.md](./script-locale.md) | 主本 / 译本与翻译 Tool | 按需/预热 |
| [flow-ir.md](./flow-ir.md) | 导图 Flow IR | 按需/预热 |
| [ui-and-play.md](./ui-and-play.md) | 界面与玩法扩展 | 按需/预热 |
| [play-ui.md](./play-ui.md) | 玩法屏 UIKit 与界面编辑器 | 按需/预热 |
| [extensions.md](./extensions.md) | 运行时扩展 manifest | 按需/预热 |
| [ui-entities.md](./ui-entities.md) | 自定义图层 entities | 按需/预热 |

## 第二期：AI 对话

### POST `/api/ai/chat`

请求体同上；返回完整 JSON（非流式，保留兼容）。

### POST `/api/ai/chat/stream`

请求体与 `/api/ai/chat` 相同；响应为 **SSE**（`text/event-stream`）。

| event | data | 说明 |
|-------|------|------|
| `status` | `{ text }` | 思考中 / 执行 tool 前状态 |
| `tool` | `{ name, args, ok }` | 单个 tool 执行结果 |
| `delta` | `{ content }` | assistant 正文片段 |
| `done` | 同 `/api/ai/chat` 响应 | 整轮结束 |
| `error` | `{ error }` | 失败 |

对话页默认使用流式接口；`done` 后仍会写入聊天记录。

请求示例：

```json
{
  "folder": "abcdefg",
  "chatId": "m5abc123",
  "messages": [{ "role": "user", "content": "列出文本目录" }],
  "context": { "editor": "ai-chat", "scriptName": "开场", "selection": "" }
}
```

响应：

```json
{
  "ok": true,
  "message": { "role": "assistant", "content": "..." },
  "toolTrace": [{ "name": "list_project_files", "args": "(根目录)", "ok": true }],
  "usage": { "promptTokens": 0, "completionTokens": 0, "totalTokens": 0 },
  "steps": 2
}
```

**项目 tools**（读写 `GameProject/<folder>/`）：

| Tool | 说明 |
|------|------|
| `list_project_files` / `read_project_file` / `write_project_file` / `delete_project_file` | 文件读写 |
| `search_replace_in_project_file` | 局部字符串替换（省 token） |
| `rename_project_file` | 重命名/移动文本文件 |
| `delete_project_directory` / `move_project_directory` | 删除/移动目录（仅含允许的文本类文件） |
| `read_project_summary` | 剧本列表、变量、资源名摘要 |
| `search_project_text` | 项目内文本搜索 |
| `validate_script` | 校验剧本（不写盘） |
| `read_script_ir` | 读取剧本结构化 IR（只读） |
| `patch_script` | IR patch 修改剧本（自动写盘+编译） |
| `list_script_lan_sites` | 列出译本可译点（只读） |
| `ensure_script_lan` | 生成空译本骨架（已存在默认不覆盖） |
| `apply_script_lan` | 按 ref 合并写入译文 |
| `create_script` / `rename_script` / `delete_script` | 章节增删改 |
| `read_flow_summary` | 剧本导图轻量摘要（兼容） |
| `read_flow_ir` | 剧本导图 Flow IR（跨章结构，推荐） |
| `patch_flow` | IR patch 修改导图：节点/连线/分支规则（自动写回 flow.json） |
| `list_project_rules` / `read_project_rule` / `write_project_rule` / `delete_project_rule` | 项目规则 `ai/*.md`（索引注入 + 按需读全文） |
| `read_skill` | 按需读取 `docs/ai` Skills（id 见 `skills.json`） |
| `compile_script` / `compile_all_scripts` | 编译剧本 |
| `validate_extensions` | 校验 manifest / play / playScreens / 剧本扩展引用（只读） |

**Studio tools**（只读源码）：`list_studio_files`、`read_studio_file` — 可查阅 `js/`、`tools/`、`docs/` 等，不可修改 Studio。

成功响应后，服务端会自动将本轮对话追加到本地聊天记录（见下）。

### 聊天记录（多会话）

按游戏项目 `folder` 持久化，路径 `~/.vn-studio/chats/<folder>/`（不进仓库）。单会话最多 **100** 轮；单项目最多 **50** 个会话。

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/ai/chat/sessions?folder=` | 会话列表 `{ folder, chats: [{ id, title, updatedAt, messageCount }] }` |
| POST | `/api/ai/chat/sessions` | 新建会话 `{ folder, title? }`；若已有空白会话则复用 |
| GET | `/api/ai/chat/history?folder=&chatId=` | 读取指定会话 |
| DELETE | `/api/ai/chat/history` | 删除会话 `{ folder, chatId }` |

- `messages`：仅 `user` / `assistant`，供再次请求模型
- `entries`：含 `user` / `assistant` / `tool` / `error`，供界面回放
- 首条用户消息会自动用作会话标题

对话页左侧为 **聊天列表**，**新聊天** 创建会话；URL 带 `chat=<id>` 可定位到指定会话。

### 使用入口

- 游戏工作台 → **程序** → **AI 助手**
- 或 `ai-chat.html?game=<游戏id>&chat=<会话id>`

需先在首页顶栏 **AI** 中配置 API Key。

## 第一期验收清单

- [ ] 重启 `start.bat` 后顶栏 **AI** 按钮可用
- [ ] 保存 / 测试 API Key 正常（错误 Key 有明确提示）
- [ ] GET `/api/ai/settings` 不返回完整 Key
- [ ] 项目文件 list / read / write / delete 正常
- [ ] 路径 `../` 与越界请求返回 400
- [ ] `~/.vn-studio/ai.json` 不在仓库内

- [ ] `ai-chat.html` 可对话并显示 tool 执行轨迹
- [ ] 侧边栏可切换会话；新聊天 / 删除聊天正常；刷新后记录恢复

## 第三期（部分已实现）

- [x] SSE 流式输出（`POST /api/ai/chat/stream`）
- [ ] 剧本编辑器内嵌 AI 面板
- [ ] 写文件前 diff 确认
