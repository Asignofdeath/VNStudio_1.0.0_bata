/**

 * 游戏项目 AI 规则 — 存于 GameProject/<folder>/ai/*.md

 * 采用 frontmatter 索引 + alwaysApply 少量注入；全文由 AI 按需 read_project_rule 读取。

 */

const fs = require("fs");

const path = require("path");

const { resolveProjectDir } = require("./project-core.js");



/** 规则目录（相对项目根） */

const RULES_DIR = "ai";

const ALLOWED_SUFFIXES = [".md", ".txt"];

const MAX_RULE_FILES = 20;

const MAX_FILE_BYTES = 32 * 1024;

const MAX_ALWAYS_APPLY_FILES = 2;

const MAX_ALWAYS_APPLY_CHARS = 2048;

const FRONTMATTER_SCAN_BYTES = 4096;



function normalizeRulePath(relPath) {

  const rel = String(relPath ?? "")

    .replace(/\\/g, "/")

    .replace(/^\/+/, "")

    .replace(/^ai\//, "");

  if (!rel || rel.includes("..") || rel.includes("/")) {

    throw new Error("规则路径须为 ai/ 下的文件名，如 rules.md");

  }

  const base = path.posix.basename(rel);

  if (!ALLOWED_SUFFIXES.some((s) => base.endsWith(s))) {

    throw new Error(`规则文件扩展名须为: ${ALLOWED_SUFFIXES.join(" ")}`);

  }

  return base;

}



function rulesDirAbs(folder) {

  resolveProjectDir(folder);

  return path.join(resolveProjectDir(folder), RULES_DIR);

}



function ruleFileAbs(folder, relPath) {

  const name = normalizeRulePath(relPath);

  return path.join(rulesDirAbs(folder), name);

}



function ensureRulesDir(folder) {

  const dir = rulesDirAbs(folder);

  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  return dir;

}



/**

 * 解析 YAML 风格 frontmatter（仅支持简单键值与 JSON 数组 tags）。

 */

function parseFrontmatter(text) {

  const raw = String(text ?? "");

  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);

  if (!match) {

    return { meta: {}, body: raw.trim() };

  }



  const meta = {};

  for (const line of match[1].split("\n")) {

    const trimmed = line.trim();

    if (!trimmed || trimmed.startsWith("#")) continue;

    const idx = trimmed.indexOf(":");

    if (idx === -1) continue;

    const key = trimmed.slice(0, idx).trim();

    let val = trimmed.slice(idx + 1).trim();

    if (val === "true") meta[key] = true;

    else if (val === "false") meta[key] = false;

    else if (val.startsWith("[")) {

      try {

        meta[key] = JSON.parse(val);

      } catch {

        meta[key] = val;

      }

    } else {

      meta[key] = val.replace(/^["']|["']$/g, "");

    }

  }



  return { meta, body: match[2].trim() };

}



function serializeFrontmatter(meta, body) {

  const lines = ["---"];

  if (meta.title) lines.push(`title: ${meta.title}`);

  if (meta.description) lines.push(`description: ${meta.description}`);

  lines.push(`alwaysApply: ${meta.alwaysApply ? "true" : "false"}`);

  if (Array.isArray(meta.tags) && meta.tags.length) {

    lines.push(`tags: ${JSON.stringify(meta.tags)}`);

  }

  lines.push("---", "", body || "");

  return lines.join("\n").trimEnd() + "\n";

}



function readFrontmatterFromFile(absPath) {

  const fd = fs.openSync(absPath, "r");

  try {

    const buf = Buffer.alloc(FRONTMATTER_SCAN_BYTES);

    const n = fs.readSync(fd, buf, 0, FRONTMATTER_SCAN_BYTES, 0);

    return parseFrontmatter(buf.slice(0, n).toString("utf8"));

  } finally {

    fs.closeSync(fd);

  }

}



function listRuleFileNames(folder) {

  const dir = rulesDirAbs(folder);

  if (!fs.existsSync(dir)) return [];

  return fs

    .readdirSync(dir)

    .filter((name) => {

      const abs = path.join(dir, name);

      return fs.statSync(abs).isFile() && ALLOWED_SUFFIXES.some((s) => name.endsWith(s));

    })

    .sort((a, b) => a.localeCompare(b, "zh-CN"));

}



function metaFromEntry(name, meta, size) {

  const rel = `${RULES_DIR}/${name}`;

  return {

    path: rel,

    fileName: name,

    title: String(meta.title || name).trim() || name,

    description: String(meta.description || "").trim() || "（无说明）",

    alwaysApply: Boolean(meta.alwaysApply),

    tags: Array.isArray(meta.tags) ? meta.tags : [],

    size,

  };

}



function listProjectRules(folder) {

  ensureRulesDir(folder);

  const names = listRuleFileNames(folder);

  const rules = names.map((name) => {

    const abs = path.join(rulesDirAbs(folder), name);

    const stat = fs.statSync(abs);

    const { meta } = readFrontmatterFromFile(abs);

    return metaFromEntry(name, meta, stat.size);

  });

  return { dir: RULES_DIR, count: rules.length, rules };

}



function readProjectRule(folder, relPath) {

  const abs = ruleFileAbs(folder, relPath);

  if (!fs.existsSync(abs)) {

    const err = new Error(`规则文件不存在: ${RULES_DIR}/${normalizeRulePath(relPath)}`);

    err.code = "ENOENT";

    throw err;

  }

  const stat = fs.statSync(abs);

  if (stat.size > MAX_FILE_BYTES) {

    throw new Error(`规则文件过大（>${MAX_FILE_BYTES} 字节）`);

  }

  const content = fs.readFileSync(abs, "utf8");

  const { meta, body } = parseFrontmatter(content);

  const name = normalizeRulePath(relPath);

  return {

    path: `${RULES_DIR}/${name}`,

    ...metaFromEntry(name, meta, stat.size),

    body,

    content,

  };

}



function countAlwaysApply(folder, excludeFileName = null) {

  let count = 0;

  let chars = 0;

  for (const name of listRuleFileNames(folder)) {

    if (excludeFileName && name === excludeFileName) continue;

    const { meta, body } = readFrontmatterFromFile(path.join(rulesDirAbs(folder), name));

    if (!meta.alwaysApply) continue;

    count++;

    chars += body.length;

  }

  return { count, chars };

}



function assertAlwaysApplyLimits(folder, wantAlwaysApply, body, excludeFileName) {

  if (!wantAlwaysApply) return;

  const cur = countAlwaysApply(folder, excludeFileName);

  if (cur.count + 1 > MAX_ALWAYS_APPLY_FILES) {

    throw new Error(`始终生效规则最多 ${MAX_ALWAYS_APPLY_FILES} 个文件`);

  }

  if (cur.chars + body.length > MAX_ALWAYS_APPLY_CHARS) {

    throw new Error(`始终生效规则正文合计不超过 ${MAX_ALWAYS_APPLY_CHARS} 字符`);

  }

}



/**

 * 写入或创建规则文件。content 可含 frontmatter，也可用 title/description/alwaysApply 参数生成。

 */

function writeProjectRule(folder, relPath, content, options = {}) {

  const names = listRuleFileNames(folder);

  const fileName = normalizeRulePath(relPath);

  const isNew = !names.includes(fileName);

  if (isNew && names.length >= MAX_RULE_FILES) {

    throw new Error(`规则文件最多 ${MAX_RULE_FILES} 个`);

  }



  const parsed = parseFrontmatter(content);

  const meta = { ...parsed.meta };

  const body = parsed.body;



  if (options.title) meta.title = String(options.title).trim();

  if (options.description) meta.description = String(options.description).trim();

  if (options.alwaysApply != null) meta.alwaysApply = Boolean(options.alwaysApply);

  if (options.tags) meta.tags = options.tags;



  if (!meta.title) meta.title = fileName.replace(/\.(md|txt)$/, "");

  if (!meta.description) {

    throw new Error("缺少 description：请在 frontmatter 或参数中提供规则摘要");

  }



  assertAlwaysApplyLimits(folder, meta.alwaysApply, body, fileName);



  const bytes = Buffer.byteLength(serializeFrontmatter(meta, body), "utf8");

  if (bytes > MAX_FILE_BYTES) {

    throw new Error(`规则文件过大（>${MAX_FILE_BYTES} 字节）`);

  }



  ensureRulesDir(folder);

  const abs = ruleFileAbs(folder, fileName);

  const text = serializeFrontmatter(meta, body);

  fs.writeFileSync(abs, text, "utf8");



  return {

    ok: true,

    path: `${RULES_DIR}/${fileName}`,

    created: isNew,

    ...metaFromEntry(fileName, meta, bytes),

  };

}



function deleteProjectRule(folder, relPath) {

  const abs = ruleFileAbs(folder, relPath);

  const name = normalizeRulePath(relPath);

  if (!fs.existsSync(abs)) {

    const err = new Error(`规则文件不存在: ${RULES_DIR}/${name}`);

    err.code = "ENOENT";

    throw err;

  }

  fs.unlinkSync(abs);

  return { ok: true, path: `${RULES_DIR}/${name}` };

}



/**

 * 拼入 system prompt 的规则索引与 alwaysApply 正文（不全文注入）。

 */

function buildProjectRulesPromptBlock(folder) {

  const { rules } = listProjectRules(folder);



  const lines = [

    "## 本项目规则",

    "",

    "写剧本、人设、文风或用户要求「记住」时：先用 `list_project_rules`，再按需 `read_project_rule` 读全文；",

    "新建/更新约定用 `write_project_rule`（路径如 `rules.md`，须含 description）。",

    "与通用 Skills 冲突时以本项目规则为准（不得违反上方硬性规则）。",

    "",

  ];



  if (!rules.length) {

    lines.push("（暂无规则文件）", "");

    return lines.join("\n");

  }



  lines.push("| 文件 | 标题 | 说明 | 始终生效 |", "|------|------|------|----------|");

  for (const r of rules) {

    const desc = r.description.length > 48 ? `${r.description.slice(0, 48)}…` : r.description;

    lines.push(`| ${r.path} | ${r.title} | ${desc} | ${r.alwaysApply ? "是" : "否"} |`);

  }

  lines.push("");



  const always = rules.filter((r) => r.alwaysApply);

  if (always.length) {

    lines.push("### 始终生效的规则（节选）", "");

    let used = 0;

    for (const r of always) {

      if (used >= MAX_ALWAYS_APPLY_CHARS) break;

      try {

        const full = readProjectRule(folder, r.fileName);

        let excerpt = full.body;

        const budget = MAX_ALWAYS_APPLY_CHARS - used;

        if (excerpt.length > budget) {

          excerpt = `${excerpt.slice(0, budget)}…`;

        }

        lines.push(`#### ${r.path}`, "", excerpt, "");

        used += excerpt.length;

      } catch {

        /* skip broken file */

      }

    }

  }



  return lines.join("\n");

}



module.exports = {

  RULES_DIR,

  MAX_RULE_FILES,

  MAX_ALWAYS_APPLY_FILES,

  MAX_ALWAYS_APPLY_CHARS,

  listProjectRules,

  readProjectRule,

  writeProjectRule,

  deleteProjectRule,

  buildProjectRulesPromptBlock,

  parseFrontmatter,

};


