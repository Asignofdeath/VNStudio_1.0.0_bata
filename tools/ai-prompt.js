/**
 * AI system prompt 组装 — 加载 docs/ai Skills 与当前项目上下文。
 */
const fs = require("fs");
const path = require("path");
const {
  resolveProjectDir,
  listScriptSourceNames,
  readProjectVariables,
  readResources,
} = require("./project-core.js");
const { buildProjectRulesPromptBlock } = require("./ai-project-rules.js");
const { buildExtensionsSummary } = require("./validate-extensions.js");

const STUDIO_ROOT = path.resolve(__dirname, "..");
const SKILLS_DIR = path.join(STUDIO_ROOT, "docs", "ai");

/** Skills 文件加载顺序（README 为索引，不注入模型）；terminology 置首以确立领域定位 */
const SKILL_FILES = [
  "terminology.md",
  "project-layout.md",
  "script-dsl.md",
  "script-ir.md",
  "script-locale.md",
  "flow-ir.md",
  "ui-and-play.md",
  "play-ui.md",
  "extensions.md",
  "playbooks.md",
  "forbidden.md",
];

/** Ask 模式不注入含写操作流程的 playbooks，避免与只读约束冲突 */
const ASK_SKILL_FILES = SKILL_FILES.filter((name) => name !== "playbooks.md");

/** Plan 规划阶段与 Ask 相同，不注入 playbooks */
const PLAN_SKILL_FILES = ASK_SKILL_FILES;

const cachedSkillsTextByMode = { ask: null, agent: null, plan: null };

/** Studio 界面语言（与 js/studio-locale.js 的 SUPPORTED_LOCALES 对齐） */
const SUPPORTED_STUDIO_LOCALES = ["zh", "en", "ja"];
const STUDIO_LOCALE_LABELS = {
  zh: "中文",
  en: "English",
  ja: "日本語",
};

/**
 * 解析用户当前 Studio 界面语言；客户端通过 context.studioLocale 传入。
 * 未传入或无效时回退 zh（与 Studio 默认一致）。
 */
function resolveStudioLocale(context = {}) {
  const raw = String(context.studioLocale || context.uiLocale || "").trim();
  if (SUPPORTED_STUDIO_LOCALES.includes(raw)) return raw;
  return "zh";
}

/** 硬性规则中「与用户交流所用语言」条目（随 Studio 界面语言切换） */
function formatUserLanguageRule(context = {}) {
  const locale = resolveStudioLocale(context);
  const label = STUDIO_LOCALE_LABELS[locale] || locale;
  if (locale === "zh") {
    return "用中文与用户交流，代码、路径、文件名、剧本指令标签与变量名保持原样。";
  }
  if (locale === "en") {
    return `Communicate with the user in ${label}. Keep code snippets, paths, filenames, script command tags, and variable names unchanged.`;
  }
  if (locale === "ja") {
    return `ユーザーとのやり取りは${label}で行う。コード断片・パス・ファイル名・脚本指令タグ・変数名はそのまま維持する。`;
  }
  return `Communicate with the user in ${label}. Keep code snippets, paths, filenames, script command tags, and variable names unchanged.`;
}

/**
 * 加载 Skills 文档正文。
 * @param {"ask"|"agent"|"plan"} [mode]
 */
function loadSkillDocs(mode = "agent") {
  const key = mode === "ask" ? "ask" : mode === "plan" ? "plan" : "agent";
  if (cachedSkillsTextByMode[key]) return cachedSkillsTextByMode[key];

  const files = key === "agent" ? SKILL_FILES : key === "plan" ? PLAN_SKILL_FILES : ASK_SKILL_FILES;
  const parts = [];
  for (const name of files) {
    const file = path.join(SKILLS_DIR, name);
    if (!fs.existsSync(file)) continue;
    const text = fs.readFileSync(file, "utf8").trim();
    if (text) parts.push(`## ${name}\n\n${text}`);
  }
  if (key === "ask" || key === "plan") {
    parts.push(
      "## playbooks.md（只读模式未加载）\n\n该文件描述写回/编译等 Agent 操作流程；当前为只读/规划阶段，请勿执行其中写操作步骤。",
    );
  }
  cachedSkillsTextByMode[key] = parts.join("\n\n---\n\n");
  return cachedSkillsTextByMode[key];
}

/** 轻量项目摘要，避免模型盲写资源名 */

/** 缓存：folder → { mtimeMs, summary } */
const _projectSummaryCache = new Map();

/** 获取关键文件的最新修改时间（ms），用于判断缓存是否失效 */
function _getProjectFingerprint(gameRoot, folder) {
  const watchFiles = [
    path.join(gameRoot, "project.json"),
    path.join(gameRoot, "variables.json"),
    path.join(gameRoot, "resources.json"),
    path.join(gameRoot, "extensions", "manifest.json"),
  ];
  let latest = 0;
  for (const f of watchFiles) {
    try {
      const stat = fs.statSync(f);
      if (stat.mtimeMs > latest) latest = stat.mtimeMs;
    } catch {
      /* 文件不存在，跳过 */
    }
  }
  // 脚本目录的修改时间（新建/删除脚本会影响）
  try {
    const scriptDir = path.join(gameRoot, "文本");
    const stat = fs.statSync(scriptDir);
    if (stat.mtimeMs > latest) latest = stat.mtimeMs;
  } catch {
    /* ignore */
  }
  return latest;
}

function buildProjectSummary(folder) {
  const gameRoot = resolveProjectDir(folder);

  // 缓存命中检查
  const fingerprint = _getProjectFingerprint(gameRoot, folder);
  const cached = _projectSummaryCache.get(folder);
  if (cached && cached.fingerprint === fingerprint) {
    return cached.summary;
  }

  let projectName = folder;
  let scripts = [];
  try {
    const proj = JSON.parse(
      fs.readFileSync(path.join(gameRoot, "project.json"), "utf8"),
    );
    projectName = proj.name || folder;
    scripts = Array.isArray(proj.scripts) ? proj.scripts : [];
  } catch {
    scripts = listScriptSourceNames(gameRoot);
  }

  const diskScripts = listScriptSourceNames(gameRoot);
  const scriptSet = [...new Set([...scripts, ...diskScripts])].sort((a, b) =>
    a.localeCompare(b, "zh-CN"),
  );

  let variables = [];
  try {
    variables = readProjectVariables(folder).map((v) => ({
      name: v.name,
      type: v.type,
    }));
  } catch {
    /* ignore */
  }

  let resourceNames = { sprites: [], images: [], audio: [] };
  try {
    const reg = readResources(folder);
    resourceNames = {
      sprites: (reg.sprites || [])
        .map((s) => `${s.character}/${s.expression}`)
        .filter(Boolean),
      images: (reg.images || []).map((i) => i.name).filter(Boolean),
      audio: (reg.audio || []).map((a) => a.name).filter(Boolean),
    };
  } catch {
    /* ignore */
  }

  const summary = {
    folder,
    projectName,
    scripts: scriptSet,
    variables,
    resourceNames,
    extensions: buildExtensionsSummary(folder),
  };

  _projectSummaryCache.set(folder, { fingerprint, summary });
  return summary;
}

function formatContextBlock(context = {}) {
  const lines = [];
  const mode = resolvePromptMode(context);
  const modeLabels = {
    ask: "Ask（只读，禁止修改项目）",
    agent: "Agent（可读写项目）",
    plan: "Plan（协作规划）",
  };
  lines.push(`- **对话模式**：${modeLabels[mode] || modeLabels.agent}`);
  if (mode === "plan") {
    const phase = context.planPhase || context.plan?.phase || "planning";
    const phaseLabels = {
      planning: "规划中（只读，与用户讨论并迭代规划文档）",
      executing: "执行中（每轮仅完成一个步骤）",
      completed: "已完成",
    };
    lines.push(`- **Plan 阶段**：${phaseLabels[phase] || phase}`);
    if (context.plan?.steps?.length) {
      lines.push(`- **步骤数**：${context.plan.steps.length}`);
    }
  }
  if (context.editor) lines.push(`- 当前编辑器：${context.editor}`);
  const studioLocale = resolveStudioLocale(context);
  const studioLabel = STUDIO_LOCALE_LABELS[studioLocale] || studioLocale;
  lines.push(`- **Studio 界面语言**：${studioLabel} (\`${studioLocale}\`)`);
  if (context.scriptName) lines.push(`- 当前剧本：${context.scriptName}`);
  if (context.selection) {
    const sel = String(context.selection).trim();
    if (sel) {
      const preview = sel.length > 800 ? `${sel.slice(0, 800)}…` : sel;
      lines.push(`- 用户选区：\n\`\`\`\n${preview}\n\`\`\``);
    }
  }
  return lines.join("\n");
}

function resolvePromptMode(context = {}) {
  if (context.mode === "ask") return "ask";
  if (context.mode === "plan") return "plan";
  return "agent";
}

/** 构建 Plan 模式当前规划摘要块（注入 system prompt） */
function formatPlanStateBlock(context = {}) {
  const plan = context.plan;
  if (!plan || context.mode !== "plan") return "";

  const lines = ["## 当前规划状态"];
  if (plan.document) {
    lines.push("", "### 规划文档（已保存）", "", plan.document);
  }
  if (Array.isArray(plan.steps) && plan.steps.length) {
    lines.push("", "### 步骤清单");
    plan.steps.forEach((s, i) => {
      const status = s.status || "pending";
      lines.push(`${i + 1}. [${status}] ${s.title}${s.description ? ` — ${s.description}` : ""}`);
      if (s.acceptance) lines.push(`   验收：${s.acceptance}`);
    });
  }
  if (plan.phase === "executing" && plan.steps?.[plan.currentStepIndex]) {
    const cur = plan.steps[plan.currentStepIndex];
    lines.push("", `### 本轮应执行：步骤 ${plan.currentStepIndex + 1} — ${cur.title}`);
  }
  return lines.join("\n");
}

/** Ask / Agent / Plan 模式说明（置于 system prompt 最前，优先级最高） */
function formatModeBlock(mode, context = {}) {
  if (mode === "ask") {
    return `## ⚠️ 当前模式：Ask（只读）

**你现在处于 Ask 只读模式。这是硬性约束，优先级高于下文一切「修改项目」相关说明。**

- 你**只能**调用只读 tool：列出/读取项目文件、搜索文本、校验剧本（不写入）、查阅流程摘要与项目规则、只读查看 Studio 源码等。
- 你**绝对不能**调用任何会改动项目的 tool，包括但不限于：\`write_project_file\`、\`search_replace_in_project_file\`、\`delete_project_file\`、\`rename_project_file\`、\`delete_project_directory\`、\`move_project_directory\`、\`create_script\`、\`rename_script\`、\`delete_script\`、\`compile_script\`、\`compile_all_scripts\`、\`write_project_rule\`、\`delete_project_rule\`。这些 tool 在本模式下已从 API 移除。
- 若用户要求改剧本、写文件、编译、创建章节、保存规则等，你必须明确回复：**「当前为 Ask 只读模式，我无法修改项目；请切换到 Agent 模式。」** 之后可以给出纯文字修改建议或草稿，但**不要**调用写操作 tool。
- 不要用「我来帮你写入」「正在保存」等暗示已修改项目的表述。`;
  }
  if (mode === "plan") {
    const phase = context.planPhase || context.plan?.phase || "planning";
    if (phase === "executing") {
      return `## 当前模式：Plan — 执行阶段

你正在按已确认的规划**分步实现**项目修改。

- 本轮对话**只允许**完成系统消息中指定的**当前一步**；完成后汇报结果并**停止**，不要自动继续下一步。
- 可以使用全部读写 tool（等同 Agent），但仍须遵守硬性规则。
- 完成当前步骤后，明确写出「本步已完成」并列出验收情况；**不要**开始后续步骤。`;
    }
    return `## ⚠️ 当前模式：Plan — 规划阶段

**你正在与用户协作编写实现计划。规划完成前不得修改项目。**

- 你**只能**调用只读 tool 查阅项目；**禁止**任何写操作（与 Ask 相同）。
- 每轮回复须包含：
  1. **【规划文档】** — 用 Markdown 输出完整规划（背景、范围、方案、风险；每次全量更新）
  2. **步骤清单** — 在回复末尾附 \`\`\`json 代码块，格式：
     \`\`\`json
     { "document": "与上文一致的规划摘要（可选）", "steps": [
       { "id": "step-1", "title": "步骤标题", "description": "做什么", "acceptance": "如何验收" }
     ]}
     \`\`\`
- 步骤粒度：每步应能在**一轮对话**内完成（含必要 tool 调用）；建议 3～15 步。
- 与用户讨论细节、调整步骤；用户未确认执行前，不要声称「已开始实现」。
- 用户确认后，会点击「开始执行」进入执行阶段；你无需一次性做完所有事。`;
  }
  return `## 当前模式：Agent

你可以使用全部 tool，在遵守下列规则的前提下自动查阅并**修改**当前游戏项目。`;
}

/** 按模式生成硬性规则，避免 Ask / Plan 规划阶段仍出现「请 write/compile」类指令 */
function buildHardRulesBlock(folder, mode, context = {}) {
  const languageRule = formatUserLanguageRule(context);
  if (mode === "ask" || mode === "plan") {
    const modeName = mode === "plan" ? "Plan 规划" : "Ask 只读";
    return `## 硬性规则（${modeName}）

1. 本轮对话**仅查阅**：不要臆造路径；查阅范围限于 \`GameProject/${folder}/\`。
2. Studio 引擎/编辑器源码用 \`list_studio_files\` / \`read_studio_file\`（只读）与 \`search_studio_text\`（可 glob、files/count 模式）；禁止修改 Studio 文件。
3. 查引用、关键词用 \`search_project_text\` 或 \`search_studio_text\`（outputMode: content/files/count；glob 过滤文件名）定位行号，再用 \`read_project_file\` / \`read_studio_file\` 精读；读剧本用 \`read_script_ir\`。
4. 可用 \`validate_script\` **只作语法检查**，校验后不要将修改写回磁盘。
5. 引用资源前用 \`read_project_summary\` 或 \`read_project_file\` 确认名称存在。
6. 项目约定用 \`list_project_rules\` / \`read_project_rule\` 读取；**禁止** \`write_project_rule\` / \`delete_project_rule\`。
7. 不要发明未注册的剧本 \`[指令]\`；需确认时读 \`js/locales/commands.zh.json\`。
8. 可用 \`list_ai_write_backups\` 查看 AI 曾改过的文件快照；**不能**调用 \`restore_ai_write_backup\`。
9. 对话中的 **【工具调用记录】** 块含你此前各轮工具摘要；**【较早对话压缩摘要】** 含被移出上下文的旧轮摘录。仍不够时用 \`search_chat_history\` 查完整聊天记录。
10. 可用 \`search_chat_history\` 搜索本聊天完整历史（含已遗忘轮次）；**不能**调用 \`restore_ai_write_backup\`。
11. ${languageRule}`;
  }

  return `## 硬性规则

1. **修改**游戏内容仅限 \`GameProject/${folder}/\`，使用 \`*_project_*\` tools；不要臆造路径。
2. **查阅** Studio 引擎/编辑器源码用 \`list_studio_files\` / \`read_studio_file\` / \`search_studio_text\`（只读）；**禁止**修改 Studio 源码，也不要让用户去改 Studio 文件。
3. **剧本分场景操作**（见 [script-ir.md](./script-ir.md)）：
   - **新建整章 / 大段铺量（手写 DSL）**：先 \`validate_script({ scriptName, text })\` 干跑校验（不写盘），通过后再 \`create_script\` → \`compile_script\`；**禁止**先 \`create_script\` 再靠校验纠错。或在已有章用**一次** \`patch_script\`（\`ops\` 含多个 \`insert_step\`），**禁止**为每个 step 单独调 \`patch_script\`。
   - **修改已有内容**（改台词、插删单条指令）：\`read_script_ir\` → \`patch_script\`；不要对 \`文本/*.script.txt\` 用 \`search_replace_in_project_file\`（除非用户明确要求文本级操作）。
   - 含选择/判断/循环的 frozen step 不可 patch 内部。
4. 新建/重命名/删除章节用 \`create_script\` / \`rename_script\` / \`delete_script\`，不要手改 project.json 的 scripts 列表。
5. 其它文本文件（.js .json .html .css 等）小改用 \`search_replace_in_project_file\`，整文件用 \`write_project_file\`；删除/重命名/移动用对应 \`*_project_*\` 工具。
6. 目录操作用 \`delete_project_directory\` / \`move_project_directory\`（目录内须仅为允许的文本类文件）。
7. 查引用、关键词用 \`search_project_text\` 或 \`search_studio_text\`（glob、files/count）定位行号，再用 \`read_project_file\` / \`read_studio_file\` 精读；查**跨章结构、主线、跳转关系**用 \`read_flow_ir\`（不要直接读 flow.json 坐标）；改导图结构或分支路由用 \`read_flow_ir\` + \`patch_flow\`（\`add_node\`/\`connect\`/\`disconnect\` 与分支规则，见 flow-ir.md），不要手改 flow.json。
8. 不要长期手改项目内 \`data/\`、\`js/*.js\` 编译产物。
9. 不要发明未注册的剧本 \`[指令]\`；\`patch_script\` 的 type 仅限 script-ir.md 所列；手写 DSL 时以 script-dsl.md 与 \`commands.zh.json\` 为准；新界面/复杂逻辑用 \`play/\` 玩法扩展，登记于 \`extensions/manifest.json\`（见 extensions.md、play-ui.md）。**创建或修改扩展后必须** \`validate_extensions\` 校验通过再收尾。
10. 引用资源与扩展前用 \`read_project_summary\`（含 plays/scripts/playScreens）或 \`read_project_file\` 确认；扩展问题用 \`validate_extensions\` 定位。
11. 项目专属约定写在 \`ai/*.md\`；用 \`list_project_rules\` / \`read_project_rule\` 按需读取，用 \`write_project_rule\` 持久化用户要求「记住」的内容。
12. **写入/删除/重命名/移动/局部替换项目文件或规则前会自动生成快照**（返回 \`backupId\` 或 \`backups\` 列表）。用户要求撤销、恢复、还原时：先 \`list_ai_write_backups\`（可按 path 筛选），再 \`restore_ai_write_backup\`；不要声称无法恢复。
13. 对话中的 **【工具调用记录】** 块是你此前各轮已执行工具的摘要（含 backupId）；请据此回答「刚才改了什么」「恢复」类问题。
14. 上下文过长时会自动出现 **【较早对话压缩摘要】** 并遗忘最旧轮次；用户问更早内容时先用 \`search_chat_history\`，不要声称记录不存在。
15. ${languageRule}`;
}

/**
 * 构建完整 system prompt。
 * 结构排列原则：静态内容前置（提高 API prompt cache 命中率），动态内容后置。
 * @param {{ folder: string, context?: object }} options
 */
function buildSystemPrompt({ folder, context = {} }) {
  const mode = resolvePromptMode(context);
  const planPhase = context.planPhase || context.plan?.phase || "planning";
  // Plan 执行阶段需要 playbooks 中的写操作流程
  const skillMode = mode === "plan" && planPhase === "executing" ? "agent" : mode;
  const skills = loadSkillDocs(skillMode);
  const summary = buildProjectSummary(folder);

  const roleIntro =
    mode === "ask"
      ? `你是 VN Studio 内置视觉小说开发助手。**当前用户选择了 Ask 只读模式——你只能查阅与回答，不能修改项目。**`
      : mode === "plan"
        ? `你是 VN Studio 内置视觉小说开发助手。**当前为 Plan 模式——先与用户协作完成规划，再按步骤分步实现。**`
        : `你是 VN Studio 内置视觉小说开发助手。VN Studio 是通用视觉小说制作工具，用户作品题材不限（含 R18、血腥、猎奇等），属用户创作，你应中立、务实地协助实现。用户若要求特定对话风格或轻度角色扮演（如猫娘、口癖），可在非技术表述中配合；引擎说明、修改建议与 tool 操作结论仍须准确专业。用户可能使用 Galgame/ADV 等行业词——请理解其意图并映射到本引擎概念，勿将视觉小说与 Galgame 混为一谈；术语与 DSL 说明勿用亚文化梗敷衍代替。`;

  const planStateBlock = formatPlanStateBlock({ ...context, mode });

  // ── 静态层（同一会话+模式内不变，最利于 API 缓存） ──
  const staticPart = `${roleIntro}

${formatModeBlock(mode, context)}

${buildHardRulesBlock(
    folder,
    mode === "plan" && (context.planPhase || context.plan?.phase) === "executing" ? "agent" : mode,
    context,
  )}

## Skills 知识库

${skills}
`;

  // ── 半静态层（项目不变时稳定） ──
  const projectPart = `${buildProjectRulesPromptBlock(folder)}

## 当前项目

- 文件夹：\`${folder}\`
- 名称：${summary.projectName}
- 剧本列表：${summary.scripts.length ? summary.scripts.join("、") : "（无）"}
- 已声明变量：${summary.variables.length ? summary.variables.map((v) => `${v.name}(${v.type})`).join("、") : "（无）"}

### 已登记资源名（摘要）

\`\`\`json
${JSON.stringify(summary.resourceNames, null, 2)}
\`\`\`
`;

  // ── 动态层（每轮可能变，放最后） ──
  const dynamicPart = `${planStateBlock ? `${planStateBlock}\n\n` : ""}## 编辑器上下文

${formatContextBlock(context)}
`;

  return `${staticPart}\n${projectPart}\n${dynamicPart}`;
}

module.exports = {
  loadSkillDocs,
  buildProjectSummary,
  buildSystemPrompt,
  resolveStudioLocale,
  formatUserLanguageRule,
};
