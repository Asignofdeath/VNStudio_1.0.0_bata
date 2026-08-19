/**

 * AI Tool 定义与执行 — 封装项目文件沙箱、Studio 只读查阅与编译 API。

 */

const projectFiles = require("./project-files.js");
const gitProject = require("./git-project.js");

const studioFiles = require("./studio-files.js");

const { searchProjectText } = require("./ai-project-search.js");
const { searchStudioText } = require("./ai-studio-search.js");

const {

  compileScriptOnline,

  compileAllScripts,

  readScriptSource,

  validateScriptOnline,

  buildFlowSummary,

  createScriptEntry,

  renameScriptEntry,

  deleteScriptEntry,

  buildScriptLanSkeletonForProject,

  listScriptLanSitesForProject,

  applyScriptLanEntriesForProject,

  readScriptLan,

} = require("./project-core.js");

const { buildProjectSummary, readSkillById, listSkillsCatalog } = require("./ai-prompt.js");
const { validateExtensionsOnline } = require("./validate-extensions.js");
const projectRules = require("./ai-project-rules.js");
const aiWriteBackups = require("./ai-write-backups.js");
const { readScriptIr, patchScriptAndSave } = require("./script-ir-service.js");
const { readFlowIr, patchFlowAndSave } = require("./flow-ir-service.js");

const TOOL_DEFINITIONS = [

  {

    type: "function",

    function: {

      name: "list_project_files",

      description: "列出游戏项目内某目录的一层子项（文件或文件夹）。path 为空表示项目根。",

      parameters: {

        type: "object",

        properties: {

          path: {

            type: "string",

            description: "相对项目根的路径，如 文本 或 play/snake-game",

          },

        },

      },

    },

  },

  {

    type: "function",

    function: {

      name: "read_project_file",

      description:

        "读取项目内文本文件。大文件或已知行号时传 offset（1-based 起始行）与 limit（行数，默认 200，最大 500）分段读取以省 token；分段结果带行号前缀。全文读取时不传 offset/limit。不确定位置时先用 search_project_text 定位行号。",

      parameters: {

        type: "object",

        properties: {

          path: {

            type: "string",

            description: "相对项目根的文件路径，如 文本/开场.script.txt",

          },

          offset: {

            type: "number",

            description: "可选。起始行号（从 1 开始）；与 limit 配合分段读取",

          },

          limit: {

            type: "number",

            description: "可选。读取行数，默认 200，最大 500",

          },

        },

        required: ["path"],

      },

    },

  },

  {

    type: "function",

    function: {

      name: "write_project_file",

      description: "写入或覆盖项目内文本文件；自动创建父目录。写入前会自动快照旧内容（返回 backupId）。",

      parameters: {

        type: "object",

        properties: {

          path: { type: "string", description: "相对项目根的文件路径" },

          content: { type: "string", description: "文件完整内容" },

        },

        required: ["path", "content"],

      },

    },

  },

  {

    type: "function",

    function: {

      name: "search_replace_in_project_file",

      description:

        "在已有项目文本文件内按精确字符串局部替换（old→new），比 write_project_file 省 token。old 须与磁盘原文完全一致（含空格与换行）；默认须唯一匹配，多处匹配时加长 old 或设 replace_all。新建文件或大范围重写仍用 write_project_file。写入前自动快照。",

      parameters: {

        type: "object",

        properties: {

          path: { type: "string", description: "相对项目根的文件路径" },

          replacements: {

            type: "array",

            description: "按顺序执行的替换列表",

            items: {

              type: "object",

              properties: {

                old: { type: "string", description: "要被替换的原文（精确匹配）" },

                new: { type: "string", description: "替换后的文本（删除时传空字符串）" },

                replace_all: {

                  type: "boolean",

                  description: "是否替换所有匹配；默认 false（须唯一）",

                },

              },

              required: ["old", "new"],

            },

          },

          replace_all: {

            type: "boolean",

            description: "全局默认 replace_all，可被单项覆盖",

          },

        },

        required: ["path", "replacements"],

      },

    },

  },

  {

    type: "function",

    function: {

      name: "delete_project_file",

      description: "删除项目内文本文件（不可删 project.json）。",

      parameters: {

        type: "object",

        properties: {

          path: { type: "string", description: "相对项目根的文件路径" },

        },

        required: ["path"],

      },

    },

  },

  {

    type: "function",

    function: {

      name: "rename_project_file",

      description: "重命名或移动项目内文本文件到新路径（目标路径不得已存在）。写入前会自动快照源文件。",

      parameters: {

        type: "object",

        properties: {

          fromPath: { type: "string", description: "原文件相对路径" },

          toPath: { type: "string", description: "新文件相对路径" },

        },

        required: ["fromPath", "toPath"],

      },

    },

  },

  {

    type: "function",

    function: {

      name: "delete_project_directory",

      description:

        "递归删除项目内目录及其中的文本文件（.js .json .html .css .txt 等）。目录中含图片/音频等二进制时会拒绝。不可删 project.json。删除前会为其中每个文本文件自动快照。",

      parameters: {

        type: "object",

        properties: {

          path: { type: "string", description: "要删除的目录相对路径，如 play/old-game" },

        },

        required: ["path"],

      },

    },

  },

  {

    type: "function",

    function: {

      name: "move_project_directory",

      description:

        "重命名或移动项目内整个目录到新路径（目标不得已存在）。目录须仅含允许的文本类文件。移动前会为其中每个文本文件自动快照（按原路径）。",

      parameters: {

        type: "object",

        properties: {

          fromPath: { type: "string", description: "原目录相对路径" },

          toPath: { type: "string", description: "新目录相对路径" },

        },

        required: ["fromPath", "toPath"],

      },

    },

  },

  {

    type: "function",

    function: {

      name: "list_ai_write_backups",

      description:

        "列出 AI 写入/删除前的自动快照（新→旧）。用户要求撤销、恢复、还原时使用；可按 path 筛选。",

      parameters: {

        type: "object",

        properties: {

          path: {

            type: "string",

            description: "可选：仅列出该相对路径的快照，如 文本/第二章.script.txt",

          },

          limit: {

            type: "number",

            description: "返回条数，默认 20，最大 50",

          },

        },

      },

    },

  },

  {

    type: "function",

    function: {

      name: "restore_ai_write_backup",

      description:

        "将文件恢复到指定 backupId 的快照内容。恢复前会自动再拍一份当前状态。用户说「恢复」「撤销」「还原」时先 list_ai_write_backups 再调用。",

      parameters: {

        type: "object",

        properties: {

          backupId: {

            type: "string",

            description: "list_ai_write_backups 返回的 id",

          },

        },

        required: ["backupId"],

      },

    },

  },

  {

    type: "function",

    function: {

      name: "search_chat_history",

      description:

        "在当前聊天会话的完整历史记录中搜索关键词（含已移出上下文的旧轮次与 tool 记录）。用户问「之前说过什么」「更早的修改」且压缩摘要不够时使用。",

      parameters: {

        type: "object",

        properties: {

          query: { type: "string", description: "搜索关键词" },

          limit: { type: "number", description: "返回条数，默认 10，最大 30" },

        },

        required: ["query"],

      },

    },

  },

  {

    type: "function",

    function: {

      name: "read_project_summary",

      description: "读取项目元数据摘要：剧本列表、变量、已登记资源名、extensions/manifest 扩展清单、ui.json.playScreens。",

      parameters: { type: "object", properties: {} },

    },

  },

  {

    type: "function",

    function: {

      name: "validate_extensions",

      description:

        "校验 extensions/manifest、play 入口、resultVars 与 project.json 变量、uiKit 玩法的 playScreens、剧本中的 [玩法：] / [扩展：] 引用（只读，不写盘）。创建或修改扩展后应调用。",

      parameters: { type: "object", properties: {} },

    },

  },

  {

    type: "function",

    function: {

      name: "list_project_rules",

      description:

        "列出本项目 ai/ 目录下的规则文件索引（含 title、description、alwaysApply）。写剧本或用户要求「记住」前先查看。",

      parameters: { type: "object", properties: {} },

    },

  },

  {

    type: "function",

    function: {

      name: "read_project_rule",

      description: "读取 ai/ 下某条项目规则的完整正文。path 为文件名如 rules.md 或 ai/rules.md。",

      parameters: {

        type: "object",

        properties: {

          path: { type: "string", description: "规则文件名，如 rules.md、style.md" },

        },

        required: ["path"],

      },

    },

  },

  {

    type: "function",

    function: {

      name: "write_project_rule",

      description:

        "创建或更新 ai/ 下的项目规则文件。须提供 description（摘要）；正文可含 frontmatter。alwaysApply 最多 2 个文件、合计 2048 字。",

      parameters: {

        type: "object",

        properties: {

          path: { type: "string", description: "规则文件名，如 rules.md" },

          content: { type: "string", description: "规则正文；可含 YAML frontmatter" },

          title: { type: "string", description: "可选。规则标题" },

          description: { type: "string", description: "规则摘要，供索引与 AI 判断是否读取" },

          alwaysApply: {

            type: "boolean",

            description: "可选。true 时每轮对话注入正文（慎用，有上限）",

          },

        },

        required: ["path", "content"],

      },

    },

  },

  {

    type: "function",

    function: {

      name: "delete_project_rule",

      description: "删除 ai/ 下的项目规则文件。",

      parameters: {

        type: "object",

        properties: {

          path: { type: "string", description: "规则文件名，如 rules.md" },

        },

        required: ["path"],

      },

    },

  },

  {

    type: "function",

    function: {

      name: "search_project_text",

      description:

        "在项目内搜索文本（默认范围：文本/、project.json、ui.json、flow.json、resources.json、extensions/manifest.json、play/、ai/）。outputMode：content（默认，返回行号与片段）、files（只列含匹配的文件路径）、count（统计匹配次数）。glob 可按文件名过滤，如 *.script.txt、play/**/*.js。contextLines（默认 2）仅在 content 模式附带命中行上下文。",

      parameters: {

        type: "object",

        properties: {

          query: { type: "string", description: "搜索关键词或正则模式" },

          path: {

            type: "string",

            description: "可选。限定搜索的子路径，如 文本",

          },

          glob: {

            type: "string",

            description: "可选。文件名 glob 过滤，如 *.js、**/*.html、*.{json,md}",

          },

          outputMode: {

            type: "string",

            description: "可选。content | files | count；files=只列文件，count=计数",

          },

          regex: {

            type: "boolean",

            description: "可选。true 时 query 按正则解析",

          },

          contextLines: {

            type: "number",

            description: "可选。命中行前后附加上下文行数，默认 2，最大 5（仅 content）",

          },

        },

        required: ["query"],

      },

    },

  },

  {

    type: "function",

    function: {

      name: "search_studio_text",

      description:

        "在 VN Studio 源码内搜索文本（只读；默认范围：js/、tools/、docs/、css/）。参数与 search_project_text 相同；命中后用 read_studio_file 精读。不可访问 GameProject/、node_modules/ 等。",

      parameters: {

        type: "object",

        properties: {

          query: { type: "string", description: "搜索关键词或正则模式" },

          path: {

            type: "string",

            description: "可选。限定搜索的子路径，如 js、docs/api",

          },

          glob: {

            type: "string",

            description: "可选。文件名 glob 过滤，如 **/*.md、js/**/*.js",

          },

          outputMode: {

            type: "string",

            description: "可选。content | files | count",

          },

          regex: {

            type: "boolean",

            description: "可选。true 时 query 按正则解析",

          },

          contextLines: {

            type: "number",

            description: "可选。命中行前后附加上下文行数，默认 2，最大 5（仅 content）",

          },

        },

        required: ["query"],

      },

    },

  },

  {

    type: "function",

    function: {

      name: "validate_script",

      description:

        "校验剧本文法与资源引用（只读，不写盘）。传 text 可对尚未落盘的 DSL 干跑编译（新建章前必用）；省略 text 则读磁盘 文本/<scriptName>.script.txt。有错返回 error 与 line。",

      parameters: {

        type: "object",

        properties: {

          scriptName: { type: "string", description: "剧本名（不含 .script.txt）" },

          text: {

            type: "string",

            description: "待校验的剧本文本；新建章时传入完整 DSL 先干跑校验，通过后再 create_script。省略则读取磁盘已有源文件",

          },

        },

        required: ["scriptName"],

      },

    },

  },

  {

    type: "function",

    function: {

      name: "read_script_ir",

      description:

        "读取剧本的结构化 IR（步骤与指令索引、槽位字段）。改剧本前优先用此 tool 定位 step/cmd，再配合 patch_script 增删改。只读，不写盘。",

      parameters: {

        type: "object",

        properties: {

          scriptName: { type: "string", description: "剧本名（不含 .script.txt）" },

          stepFrom: {

            type: "integer",

            description: "可选。起始 step 索引（含），用于大章分段读取",

          },

          stepTo: {

            type: "integer",

            description: "可选。结束 step 索引（含）",

          },

        },

        required: ["scriptName"],

      },

    },

  },

  {

    type: "function",

    function: {

      name: "patch_script",

      description:

        "通过 IR patch 修改剧本（增删改指令或插入新 step），自动发射为 DSL、校验、写回 文本/*.script.txt 并编译。ops 为数组，可一次传入多个 insert_step/update 等，不要为每个 step 单独多次调用本 tool。含选择/判断/循环的 step 为 frozen，不可改其内部。",

      parameters: {

        type: "object",

        properties: {

          scriptName: { type: "string", description: "剧本名（不含 .script.txt）" },

          ops: {

            type: "array",

            description:

              "patch 操作列表（可多条，一次调用批量执行）。op: update|delete|insert|insert_step。update/delete/insert 需 step、cmd（insert 可省略 cmd 表示追加）。insert_step 用 after/before 与 commands 数组。铺多步剧情时把所有 insert_step 放进同一 ops，勿逐步多次 patch_script。",

            items: { type: "object" },

          },

        },

        required: ["scriptName", "ops"],

      },

    },

  },

  {

    type: "function",

    function: {

      name: "create_script",

      description:

        "新建剧本：创建 文本/<name>.script.txt、更新 project.json 与 flow.json。若已存在则失败。传入 text 前须先用 validate_script({ scriptName, text }) 校验通过，勿先写盘再纠错。大段 DSL 见 script-dsl.md。",

      parameters: {

        type: "object",

        properties: {

          scriptName: { type: "string", description: "新剧本名" },

          text: {

            type: "string",

            description: "可选。初始剧本文本；省略则使用默认场景块模板",

          },

        },

        required: ["scriptName"],

      },

    },

  },

  {

    type: "function",

    function: {

      name: "rename_script",

      description: "重命名剧本：同步源文件、编译产物、flow.json 与 locale 文件。",

      parameters: {

        type: "object",

        properties: {

          oldName: { type: "string", description: "原剧本名" },

          newName: { type: "string", description: "新剧本名" },

        },

        required: ["oldName", "newName"],

      },

    },

  },

  {

    type: "function",

    function: {

      name: "delete_script",

      description: "删除剧本（至少保留一章）。同步删除源文件、编译产物与 flow 节点。",

      parameters: {

        type: "object",

        properties: {

          scriptName: { type: "string", description: "要删除的剧本名" },

        },

        required: ["scriptName"],

      },

    },

  },

  {

    type: "function",

    function: {

      name: "read_flow_summary",

      description: "读取剧本导图摘要（轻量，兼容旧流程）。查叙事结构优先用 read_flow_ir。",

      parameters: { type: "object", properties: {} },

    },

  },

  {

    type: "function",

    function: {

      name: "read_flow_ir",

      description:

        "读取剧本导图 Flow IR（只读）：章名边列表 edges、入口出口 entry/exit、故事链 storyChains、分支节点 branches（路由规则）、剧本 jumpMap 与导图一致性 warnings。比 read_flow_summary 更适合理解跨章结构。",

      parameters: {

        type: "object",

        properties: {

          includeWarnings: {

            type: "boolean",

            description: "是否包含 warnings（默认 true）",

          },

        },

      },

    },

  },

  {

    type: "function",

    function: {

      name: "patch_flow",

      description:

        "通过 IR patch 修改剧本导图：创建节点（add_node）、连线/断线（connect/disconnect）、分支规则与 route 目标。改前先用 read_flow_ir 定位章名、branch:标题、入A/出A。jump 边由编译 sync 维护，勿手建。",

      parameters: {

        type: "object",

        properties: {

          ops: {

            type: "array",

            description:

              "patch 操作列表。结构：add_node（nodeType: script|branch）、connect/disconnect（from/to 为章名、__start__/__end__/branch:标题；connect 的 connType 为 normal|route，分支出线须 route）。分支规则：add_rule|update_rule|delete_rule|set_default|clear_default|set_route_target。",

            items: { type: "object" },

          },

        },

        required: ["ops"],

      },

    },

  },

  {

    type: "function",

    function: {

      name: "list_script_lan_sites",

      description:

        "列出剧本可译点与现有译文（主本编译 IR 扫描）。翻译文案前先调此 tool。返回 sites[{ref,kind,default,current,line,missing}]；空 current 表示回退主本。只读，不写盘。勿手写 .script.lan.txt。",

      parameters: {

        type: "object",

        properties: {

          scriptName: { type: "string", description: "剧本名（不含 .script.txt）" },

          locale: {

            type: "string",

            description: "目标语言：zh / en / ja / ru",

          },

          onlyMissing: {

            type: "boolean",

            description: "可选。true 时只返回尚未填写译文的条目",

          },

        },

        required: ["scriptName", "locale"],

      },

    },

  },

  {

    type: "function",

    function: {

      name: "ensure_script_lan",

      description:

        "确保译本文件存在：若不存在则从主本生成空 .script.lan.txt 骨架。已存在且 overwrite 非 true 时不覆盖，返回当前可译点摘要。翻译前可先调用。",

      parameters: {

        type: "object",

        properties: {

          scriptName: { type: "string", description: "剧本名（不含 .script.txt）" },

          locale: { type: "string", description: "目标语言：zh / en / ja / ru" },

          overwrite: {

            type: "boolean",

            description: "可选。true 时用空骨架覆盖已有译本（危险，默认 false）",

          },

        },

        required: ["scriptName", "locale"],

      },

    },

  },

  {

    type: "function",

    function: {

      name: "apply_script_lan",

      description:

        "按引用键写入/合并译文到 .script.lan.txt（服务端序列化，勿手写文件格式）。entries 为 [{ref,text}]，空 text=回退主本。未知 ref 会失败且不写盘。单次最多 80 条，大章请分批。默认 merge 保留未提交的已有译文。写后同步 i18n 缓存；结构大改后仍建议 compile_script。",

      parameters: {

        type: "object",

        properties: {

          scriptName: { type: "string", description: "剧本名（不含 .script.txt）" },

          locale: { type: "string", description: "目标语言：zh / en / ja / ru" },

          entries: {

            type: "array",

            description: "译文列表。每项 { ref: \"L12/say\", text: \"Hello.\" }",

            items: {

              type: "object",

              properties: {

                ref: { type: "string", description: "可译点引用，如 L12/say" },

                text: { type: "string", description: "译文；空字符串表示回退主本" },

              },

              required: ["ref"],

            },

          },

          merge: {

            type: "boolean",

            description: "可选。默认 true：与磁盘已有译文合并；false 时仅保留本次 entries（其余可译点置空）",

          },

        },

        required: ["scriptName", "locale", "entries"],

      },

    },

  },

  {

    type: "function",

    function: {

      name: "compile_script",

      description:

        "编译单个剧本：将 .script.txt 编译为 data/ 与 js/。需提供 scriptName 与 text；若省略 text 则编译磁盘上现有源文件。",

      parameters: {

        type: "object",

        properties: {

          scriptName: { type: "string", description: "剧本名（不含 .script.txt）" },

          text: {

            type: "string",

            description: "可选。剧本文本；省略则读取 文本/<scriptName>.script.txt",

          },

        },

        required: ["scriptName"],

      },

    },

  },

  {

    type: "function",

    function: {

      name: "compile_all_scripts",

      description: "编译 project.json 剧本列表中的全部剧本。",

      parameters: { type: "object", properties: {} },

    },

  },

  {

    type: "function",

    function: {

      name: "read_skill",

      description:

        "读取 docs/ai Skills 知识库某篇全文（只读）。name 为 skill id（如 flow-ir、script-locale、play-ui）或文件名。目录已在 system prompt；未默认注入/未预热的领域操作前应先调用。大文件可用 offset/limit 按行分段。",

      parameters: {

        type: "object",

        properties: {

          name: {

            type: "string",

            description: "skill id 或文件名，如 flow-ir、script-ir.md",

          },

          offset: {

            type: "number",

            description: "可选。起始行号（从 1 开始）",

          },

          limit: {

            type: "number",

            description: "可选。读取行数，默认 200，最大 500",

          },

        },

        required: ["name"],

      },

    },

  },

  {

    type: "function",

    function: {

      name: "list_studio_files",

      description:

        "列出 VN Studio 源码目录的一层子项（只读）。path 为空表示 Studio 根。不可访问 GameProject/、node_modules/ 等。用于查阅引擎与编辑器实现。",

      parameters: {

        type: "object",

        properties: {

          path: {

            type: "string",

            description: "相对 Studio 根的路径，如 js、tools、docs/api",

          },

        },

      },

    },

  },

  {

    type: "function",

    function: {

      name: "read_studio_file",

      description:

        "读取 VN Studio 源码中的文本文件（只读，不可修改 Studio）。例如 js/locales/commands.zh.json、tools/project-core.js。Skills 文档优先用 read_skill。",

      parameters: {

        type: "object",

        properties: {

          path: {

            type: "string",

            description: "相对 Studio 根的文件路径",

          },

        },

        required: ["path"],

      },

    },

  },

];



/** Ask 模式下禁止调用（会改动项目或磁盘）的 tool */
const WRITE_TOOL_NAMES = new Set([
  "write_project_file",
  "search_replace_in_project_file",
  "delete_project_file",
  "rename_project_file",
  "delete_project_directory",
  "move_project_directory",
  "write_project_rule",
  "delete_project_rule",
  "create_script",
  "rename_script",
  "delete_script",
  "compile_script",
  "compile_all_scripts",
  "patch_script",
  "patch_flow",
  "ensure_script_lan",
  "apply_script_lan",
  "restore_ai_write_backup",
]);

/** @returns {"ask"|"agent"|"plan"} */
function normalizeChatMode(mode) {
  if (mode === "ask") return "ask";
  if (mode === "plan") return "plan";
  return "agent";
}

/** 按对话模式返回可用 tool 定义（Ask / Plan 规划阶段仅只读；Plan 执行阶段等同 Agent） */
function getToolDefinitionsForMode(mode, options = {}) {
  const effective = options.effectiveMode || normalizeChatMode(mode);
  if (effective === "agent") return TOOL_DEFINITIONS;
  return TOOL_DEFINITIONS.filter((t) => !WRITE_TOOL_NAMES.has(t.function?.name));
}



function toolSuccess(data) {

  return { ok: true, ...data };

}



function toolFailure(message, extra = {}) {

  return { ok: false, error: message, ...extra };

}




/** 同一轮 AI tool 调用只做一次 Git 快照（按 folder+chatId） */
const aiGitSnapLatch = new Set();

function beginAiGitSnapshotTurn(folder, chatId) {
  const key = `${String(folder || "").trim()}::${chatId || "_"}`;
  aiGitSnapLatch.delete(key);
}

function maybeAiGitSnapshot(folder, chatId, toolName) {
  if (!WRITE_TOOL_NAMES.has(toolName)) return null;
  const key = `${String(folder || "").trim()}::${chatId || "_"}`;
  if (aiGitSnapLatch.has(key)) return { ok: true, skipped: true, reason: "already" };
  aiGitSnapLatch.add(key);
  try {
    const result = gitProject.commitIfDirtySync(
      folder,
      `AI: 写入前自动快照 (${toolName})`,
    );
    if (result && result.committed) {
      console.log("[git] AI snapshot", folder, result.short, result.message);
    }
    return result;
  } catch (e) {
    console.warn("[git] AI snapshot failed:", e.message || e);
    return { ok: false, skipped: true, reason: "error", error: e.message || String(e) };
  }
}

/** AI 写操作前自动快照；失败不阻断写入 */
function snapshotForAiWrite(relFolder, relPath, source, operation) {

  try {

    return aiWriteBackups.snapshotBeforeAiWrite(relFolder, relPath, { source, operation });

  } catch (e) {

    console.warn("[ai-backup] snapshot failed:", e.message);

    return null;

  }

}



function attachBackupMeta(result, backup) {

  if (!backup?.id) return result;

  return { ...result, backupId: backup.id, backupExisted: backup.existed };

}

/** 批量快照目录内文本文件，供删除/移动前恢复 */
function snapshotPathsBeforeAiWrite(relFolder, paths, operation) {
  const backups = [];
  for (const relPath of paths || []) {
    const backup = snapshotForAiWrite(relFolder, relPath, "project", operation);
    if (backup?.id) backups.push({ path: relPath, backupId: backup.id });
  }
  return backups;
}



/**

 * 执行单个 tool；folder 由服务端绑定，模型不可覆盖。

 * @param {{ mode?: string, chatId?: string }} [options] Ask 模式下拒绝写操作；chatId 供 search_chat_history

 */

function executeTool(name, args, folder, options = {}) {

  const relFolder = String(folder || "").trim();

  if (!relFolder) throw new Error("缺少项目 folder");

  if (normalizeChatMode(options.mode) === "ask" && WRITE_TOOL_NAMES.has(name)) {

    return toolFailure("Ask 模式禁止修改项目，请切换到 Agent 模式");

  }

  if (normalizeChatMode(options.mode) === "plan" && options.effectiveMode !== "agent" && WRITE_TOOL_NAMES.has(name)) {

    return toolFailure("Plan 规划阶段禁止修改项目；请完成规划并进入执行阶段");

  }



  const params = args && typeof args === "object" ? args : {};

  // Git 二期：本轮首次写操作前自动提交当前工作区（失败不阻断）
  if (WRITE_TOOL_NAMES.has(name)) {
    maybeAiGitSnapshot(relFolder, options.chatId, name);
  }



  switch (name) {

    case "list_project_files": {

      const result = projectFiles.listProjectFiles(relFolder, params.path || "");

      return toolSuccess(result);

    }

    case "read_project_file": {

      const result = projectFiles.readProjectFile(relFolder, params.path, {

        offset: params.offset,

        limit: params.limit,

      });

      return toolSuccess(result);

    }

    case "write_project_file": {

      const filePath = params.path;

      const backup = snapshotForAiWrite(relFolder, filePath, "project", "write");

      const result = projectFiles.writeProjectFile(

        relFolder,

        filePath,

        params.content ?? "",

      );

      return toolSuccess(attachBackupMeta(result, backup));

    }

    case "search_replace_in_project_file": {

      const filePath = String(params.path || "").trim();

      if (!filePath) return toolFailure("缺少 path");

      const replacements = Array.isArray(params.replacements) ? params.replacements : [];

      if (!replacements.length) return toolFailure("缺少 replacements");

      const backup = snapshotForAiWrite(relFolder, filePath, "project", "patch");

      try {

        const result = projectFiles.searchReplaceInProjectFile(

          relFolder,

          filePath,

          replacements,

          { replace_all: !!params.replace_all },

        );

        return toolSuccess(attachBackupMeta(result, backup));

      } catch (e) {

        return toolFailure(e.message || String(e), {

          matchCount: e.matchCount,

          matchLines: e.matchLines,

        });

      }

    }

    case "delete_project_file": {

      const filePath = params.path;

      const backup = snapshotForAiWrite(relFolder, filePath, "project", "delete");

      const result = projectFiles.deleteProjectFile(relFolder, filePath);

      return toolSuccess(attachBackupMeta(result, backup));

    }

    case "rename_project_file": {

      const fromPath = String(params.fromPath || "").trim();

      const toPath = String(params.toPath || "").trim();

      if (!fromPath || !toPath) return toolFailure("缺少 fromPath 或 toPath");

      const backup = snapshotForAiWrite(relFolder, fromPath, "project", "rename");

      const result = projectFiles.renameProjectFile(relFolder, fromPath, toPath);

      return toolSuccess(attachBackupMeta(result, backup));

    }

    case "delete_project_directory": {

      const dirPath = String(params.path || "").trim();

      if (!dirPath) return toolFailure("缺少 path");

      try {

        const files = projectFiles.collectTextFilesUnderDirectory(relFolder, dirPath);

        const backups = snapshotPathsBeforeAiWrite(relFolder, files, "delete");

        const result = projectFiles.deleteProjectDirectory(relFolder, dirPath);

        return toolSuccess({ ...result, backups });

      } catch (e) {

        return toolFailure(e.message || String(e));

      }

    }

    case "move_project_directory": {

      const fromPath = String(params.fromPath || "").trim();

      const toPath = String(params.toPath || "").trim();

      if (!fromPath || !toPath) return toolFailure("缺少 fromPath 或 toPath");

      try {

        const files = projectFiles.collectTextFilesUnderDirectory(relFolder, fromPath);

        const backups = snapshotPathsBeforeAiWrite(relFolder, files, "move");

        const result = projectFiles.moveProjectDirectory(relFolder, fromPath, toPath);

        return toolSuccess({ ...result, backups });

      } catch (e) {

        return toolFailure(e.message || String(e));

      }

    }

    case "list_ai_write_backups": {

      try {

        const result = aiWriteBackups.listAiWriteBackups(relFolder, {

          path: params.path,

          limit: params.limit,

        });

        return toolSuccess(result);

      } catch (e) {

        return toolFailure(e.message || String(e));

      }

    }

    case "restore_ai_write_backup": {

      const backupId = String(params.backupId || "").trim();

      if (!backupId) return toolFailure("缺少 backupId");

      try {

        const result = aiWriteBackups.restoreAiWriteBackup(relFolder, backupId);

        return toolSuccess(result);

      } catch (e) {

        return toolFailure(e.message || String(e));

      }

    }

    case "search_chat_history": {

      const query = String(params.query || "").trim();

      if (!query) return toolFailure("缺少 query");

      const boundChatId = String(options.chatId || "").trim();

      if (!boundChatId) return toolFailure("缺少 chatId（仅能在当前聊天会话内搜索）");

      try {

        const { searchChatHistory } = require("./ai-chat-history-search.js");

        const result = searchChatHistory(relFolder, boundChatId, {

          query,

          limit: params.limit,

        });

        return toolSuccess(result);

      } catch (e) {

        return toolFailure(e.message || String(e));

      }

    }

    case "read_project_summary": {

      return toolSuccess(buildProjectSummary(relFolder));

    }

    case "list_project_rules": {

      try {

        return toolSuccess(projectRules.listProjectRules(relFolder));

      } catch (e) {

        return toolFailure(e.message || String(e));

      }

    }

    case "read_project_rule": {

      try {

        const result = projectRules.readProjectRule(relFolder, params.path);

        return toolSuccess(result);

      } catch (e) {

        return toolFailure(e.message || String(e));

      }

    }

    case "write_project_rule": {

      if (!params.path) return toolFailure("缺少 path");

      if (params.content == null) return toolFailure("缺少 content");

      try {

        const backup = snapshotForAiWrite(relFolder, params.path, "rule", "write");

        const result = projectRules.writeProjectRule(relFolder, params.path, params.content, {

          title: params.title,

          description: params.description,

          alwaysApply: params.alwaysApply,

        });

        return toolSuccess(attachBackupMeta(result, backup));

      } catch (e) {

        return toolFailure(e.message || String(e));

      }

    }

    case "delete_project_rule": {

      if (!params.path) return toolFailure("缺少 path");

      try {

        const backup = snapshotForAiWrite(relFolder, params.path, "rule", "delete");

        const result = projectRules.deleteProjectRule(relFolder, params.path);

        return toolSuccess(attachBackupMeta(result, backup));

      } catch (e) {

        return toolFailure(e.message || String(e));

      }

    }

    case "search_project_text": {

      try {

        const result = searchProjectText(relFolder, {

          query: params.query,

          path: params.path,

          glob: params.glob,

          outputMode: params.outputMode,

          regex: params.regex,

          contextLines:

            params.contextLines != null ? params.contextLines : 2,

        });

        return toolSuccess(result);

      } catch (e) {

        return toolFailure(e.message || String(e));

      }

    }

    case "search_studio_text": {

      try {

        const result = searchStudioText({

          query: params.query,

          path: params.path,

          glob: params.glob,

          outputMode: params.outputMode,

          regex: params.regex,

          contextLines:

            params.contextLines != null ? params.contextLines : 2,

        });

        return toolSuccess(result);

      } catch (e) {

        return toolFailure(e.message || String(e));

      }

    }

    case "validate_script": {

      const scriptName = String(params.scriptName || "").trim();

      if (!scriptName) return toolFailure("缺少 scriptName");

      try {

        const result = validateScriptOnline({

          folder: relFolder,

          scriptName,

          text: params.text,

        });

        if (!result.ok) return toolFailure(result.error, { line: result.line });

        return toolSuccess(result);

      } catch (e) {

        return toolFailure(e.message || String(e));

      }

    }

    case "validate_extensions": {

      try {

        const result = validateExtensionsOnline({ folder: relFolder });

        if (!result.ok) {
          const first = result.errors?.[0];
          const msg = first?.message || "扩展校验失败";
          return toolFailure(msg, {
            errors: result.errors,
            warnings: result.warnings,
            summary: result.summary,
          });
        }

        return toolSuccess(result);

      } catch (e) {

        return toolFailure(e.message || String(e));

      }

    }

    case "read_script_ir": {

      const scriptName = String(params.scriptName || "").trim();

      if (!scriptName) return toolFailure("缺少 scriptName");

      try {

        const result = readScriptIr({

          folder: relFolder,

          scriptName,

          stepFrom: params.stepFrom,

          stepTo: params.stepTo,

        });

        return toolSuccess(result);

      } catch (e) {

        return toolFailure(e.message || String(e), { line: e.line });

      }

    }

    case "patch_script": {

      const scriptName = String(params.scriptName || "").trim();

      if (!scriptName) return toolFailure("缺少 scriptName");

      if (!Array.isArray(params.ops) || !params.ops.length) {

        return toolFailure("缺少 ops");

      }

      const relPath = `文本/${scriptName}.script.txt`;

      const backup = snapshotForAiWrite(relFolder, relPath, "project", "patch");

      try {

        const result = patchScriptAndSave({

          folder: relFolder,

          scriptName,

          ops: params.ops,

        });

        return toolSuccess({

          ...result,

          path: relPath,

          backupId: backup?.id || null,

        });

      } catch (e) {

        return toolFailure(e.message || String(e), {

          line: e.line,

          opIndex: e.opIndex,

        });

      }

    }

    case "create_script": {

      const scriptName = String(params.scriptName || "").trim();

      if (!scriptName) return toolFailure("缺少 scriptName");

      try {

        const result = createScriptEntry(relFolder, scriptName, params.text);

        return toolSuccess(result);

      } catch (e) {

        return toolFailure(e.message || String(e));

      }

    }

    case "rename_script": {

      const oldName = String(params.oldName || "").trim();

      const newName = String(params.newName || "").trim();

      if (!oldName || !newName) return toolFailure("缺少 oldName 或 newName");

      try {

        const result = renameScriptEntry(relFolder, oldName, newName);

        return toolSuccess(result);

      } catch (e) {

        return toolFailure(e.message || String(e));

      }

    }

    case "delete_script": {

      const scriptName = String(params.scriptName || "").trim();

      if (!scriptName) return toolFailure("缺少 scriptName");

      try {

        const result = deleteScriptEntry(relFolder, scriptName);

        return toolSuccess(result);

      } catch (e) {

        return toolFailure(e.message || String(e));

      }

    }

    case "read_flow_summary": {

      try {

        const result = buildFlowSummary(relFolder);

        return toolSuccess(result);

      } catch (e) {

        return toolFailure(e.message || String(e));

      }

    }

    case "read_flow_ir": {

      try {

        const result = readFlowIr({

          folder: relFolder,

          includeWarnings: params.includeWarnings !== false,

        });

        return toolSuccess(result);

      } catch (e) {

        return toolFailure(e.message || String(e));

      }

    }

    case "patch_flow": {

      if (!Array.isArray(params.ops) || !params.ops.length) {

        return toolFailure("缺少 ops");

      }

      const backup = snapshotForAiWrite(relFolder, "flow.json", "project", "patch");

      try {

        const result = patchFlowAndSave({

          folder: relFolder,

          ops: params.ops,

        });

        return toolSuccess({

          ...result,

          path: "flow.json",

          backupId: backup?.id || null,

        });

      } catch (e) {

        return toolFailure(e.message || String(e), {

          opIndex: e.opIndex,

        });

      }

    }

    case "list_script_lan_sites": {

      const scriptName = String(params.scriptName || "").trim();

      const locale = String(params.locale || "").trim();

      if (!scriptName) return toolFailure("缺少 scriptName");

      if (!locale) return toolFailure("缺少 locale");

      try {

        const result = listScriptLanSitesForProject({

          folder: relFolder,

          scriptName,

          locale,

          onlyMissing: params.onlyMissing === true,

        });

        return toolSuccess(result);

      } catch (e) {

        return toolFailure(e.message || String(e));

      }

    }

    case "ensure_script_lan": {

      const scriptName = String(params.scriptName || "").trim();

      const locale = String(params.locale || "").trim();

      if (!scriptName) return toolFailure("缺少 scriptName");

      if (!locale) return toolFailure("缺少 locale");

      const overwrite = params.overwrite === true;

      try {

        const existing = readScriptLan(relFolder, scriptName, locale);

        if (existing.exists && !overwrite) {

          const listed = listScriptLanSitesForProject({

            folder: relFolder,

            scriptName,

            locale,

          });

          return toolSuccess({

            created: false,

            ...listed,

          });

        }

        const relPath = `文本/${scriptName}.${locale}.script.lan.txt`;

        const backup = snapshotForAiWrite(relFolder, relPath, "project", "ensure_script_lan");

        const created = buildScriptLanSkeletonForProject(relFolder, scriptName, locale);

        const listed = listScriptLanSitesForProject({

          folder: relFolder,

          scriptName,

          locale,

        });

        return toolSuccess({

          created: true,

          overwritten: overwrite && existing.exists,

          ...created,

          ...listed,

          path: relPath,

          backupId: backup?.id || null,

        });

      } catch (e) {

        return toolFailure(e.message || String(e));

      }

    }

    case "apply_script_lan": {

      const scriptName = String(params.scriptName || "").trim();

      const locale = String(params.locale || "").trim();

      if (!scriptName) return toolFailure("缺少 scriptName");

      if (!locale) return toolFailure("缺少 locale");

      if (!Array.isArray(params.entries) || !params.entries.length) {

        return toolFailure("缺少 entries");

      }

      const relPath = `文本/${scriptName}.${locale}.script.lan.txt`;

      const backup = snapshotForAiWrite(relFolder, relPath, "project", "apply_script_lan");

      try {

        const result = applyScriptLanEntriesForProject({

          folder: relFolder,

          scriptName,

          locale,

          entries: params.entries,

          merge: params.merge !== false,

          syncI18n: true,

        });

        return toolSuccess({

          ...result,

          backupId: backup?.id || null,

        });

      } catch (e) {

        return toolFailure(e.message || String(e), {

          unknownRefs: e.unknownRefs || undefined,

        });

      }

    }

    case "compile_script": {

      const scriptName = String(params.scriptName || "").trim();

      if (!scriptName) return toolFailure("缺少 scriptName");



      let text = params.text;

      if (text == null || text === "") {

        const src = readScriptSource(relFolder, scriptName);

        if (!src.exists) {

          return toolFailure(`缺少源文件 文本/${scriptName}.script.txt`);

        }

        text = src.text;

      }



      try {

        const result = compileScriptOnline({

          folder: relFolder,

          scriptName,

          text: String(text),

          saveSource: true,

        });

        return toolSuccess({

          scriptName: result.scriptName,

          steps: result.steps,

          written: result.written,

          resourceWarnings: result.resourceWarnings || [],

        });

      } catch (e) {

        return toolFailure(e.message || String(e));

      }

    }

    case "compile_all_scripts": {

      try {

        const result = compileAllScripts(relFolder);

        return toolSuccess({

          scripts: result.scripts,

          compiled: (result.results || []).map((r) => ({

            scriptName: r.scriptName,

            steps: r.steps,

          })),

        });

      } catch (e) {

        return toolFailure(e.message || String(e));

      }

    }

    case "read_skill": {
      const name = String(params.name || params.id || "").trim();
      if (!name) {
        return toolFailure("缺少 name", { available: listSkillsCatalog().map((s) => s.id) });
      }
      const result = readSkillById(name, {
        offset: params.offset,
        limit: params.limit,
      });
      if (result.ok === false) return toolFailure(result.error || "读取失败", { available: result.available });
      return toolSuccess(result);
    }

    case "list_studio_files": {

      try {

        const result = studioFiles.listStudioFiles(params.path || "");

        return toolSuccess(result);

      } catch (e) {

        return toolFailure(e.message || String(e));

      }

    }

    case "read_studio_file": {

      try {

        const result = studioFiles.readStudioFile(params.path);

        return toolSuccess(result);

      } catch (e) {

        return toolFailure(e.message || String(e));

      }

    }

    default:

      return toolFailure(`未知 tool: ${name}`);

  }

}



module.exports = {

  TOOL_DEFINITIONS,

  WRITE_TOOL_NAMES,
  beginAiGitSnapshotTurn,
  maybeAiGitSnapshot,

  normalizeChatMode,

  getToolDefinitionsForMode,

  executeTool,

};


