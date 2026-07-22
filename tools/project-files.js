/**
 * 游戏项目根目录文件沙箱 — 供 AI / Studio API 在项目内安全读写文本文件。
 * 路径一律相对于 GameProject/<folder>/，禁止逃出项目根。
 */
const fs = require("fs");
const path = require("path");
const { resolveProjectDir } = require("./project-core.js");

/** 单文件读取上限（字节） */
const MAX_READ_BYTES = 2 * 1024 * 1024;

/** 分段读取默认/最大行数 */
const DEFAULT_READ_LINE_LIMIT = 200;
const MAX_READ_LINE_LIMIT = 500;

/**
 * 允许写入/读取的文本扩展名（长后缀优先匹配）。
 * 第一期仅文本类，不含 png/mp3 等二进制。
 */
const ALLOWED_SUFFIXES = [
  ".script.lan.txt",
  ".script.txt",
  ".lan.txt",
  ".json",
  ".html",
  ".css",
  ".js",
  ".md",
  ".bat",
  ".txt",
];

/** 禁止删除/重命名的关键文件（相对项目根） */
const PROTECTED_PATHS = new Set(["project.json"]);

function assertNotProtectedPath(relPath, action = "操作") {
  const rel = normalizeRelPath(relPath);
  if (PROTECTED_PATHS.has(rel)) {
    throw new Error(`不允许${action}: ${rel}`);
  }
}

function normalizeRelPath(relPath) {
  return String(relPath ?? "")
    .replace(/\\/g, "/")
    .replace(/^\/+/, "")
    .replace(/\/+$/, "");
}

function isWithinRoot(root, abs) {
  const normRoot = path.resolve(root);
  const normAbs = path.resolve(abs);
  if (normAbs === normRoot) return true;
  return normAbs.startsWith(normRoot + path.sep);
}

/**
 * 将相对路径解析为项目内的绝对路径；非法则抛错。
 * @returns {{ root: string, abs: string, rel: string }}
 */
function resolveProjectRelPath(folder, relPath) {
  const root = resolveProjectDir(folder);
  const rel = normalizeRelPath(relPath);

  if (rel.split("/").some((seg) => seg === "..")) {
    throw new Error("路径非法");
  }

  const abs = path.resolve(root, rel || ".");
  if (!isWithinRoot(root, abs)) {
    throw new Error("路径超出项目范围");
  }

  return { root, abs, rel };
}

function basenameOfRel(relPath) {
  const rel = normalizeRelPath(relPath);
  const idx = rel.lastIndexOf("/");
  return idx === -1 ? rel : rel.slice(idx + 1);
}

/** 是否允许读写该相对路径（仅针对文件，不含目录） */
function isAllowedTextRelPath(relPath) {
  const base = basenameOfRel(relPath);
  if (!base || base === "." || base === "..") return false;
  return ALLOWED_SUFFIXES.some((suffix) => base.endsWith(suffix));
}

function assertAllowedTextFile(relPath) {
  if (!isAllowedTextRelPath(relPath)) {
    throw new Error(`不允许的文件类型: ${basenameOfRel(relPath) || relPath}`);
  }
}

function assertNotProtectedDelete(relPath) {
  assertNotProtectedPath(relPath, "删除");
}

/**
 * 递归收集目录下所有允许类型的文本文件；遇二进制或其它扩展名则抛错。
 * @returns {string[]} 相对项目根的路径列表
 */
function collectTextFilesUnderDirectory(folder, relDir) {
  const rel = normalizeRelPath(relDir);
  if (!rel) throw new Error("缺少目录 path");

  const { abs } = resolveProjectRelPath(folder, rel);
  if (!fs.existsSync(abs)) {
    const err = new Error(`目录不存在: ${rel}`);
    err.code = "ENOENT";
    throw err;
  }
  if (!fs.statSync(abs).isDirectory()) {
    throw new Error(`不是目录: ${rel}`);
  }

  const files = [];

  function walk(currentAbs, currentRel) {
    for (const ent of fs.readdirSync(currentAbs, { withFileTypes: true })) {
      const childRel = currentRel ? `${currentRel}/${ent.name}` : ent.name;
      const childAbs = path.join(currentAbs, ent.name);
      if (ent.isDirectory()) {
        walk(childAbs, childRel);
      } else if (ent.isFile()) {
        if (!isAllowedTextRelPath(childRel)) {
          throw new Error(`目录含不允许的文件类型，无法操作: ${childRel}`);
        }
        files.push(childRel);
      }
    }
  }

  walk(abs, rel);
  return files;
}

function assertDirectoryMovePaths(from, to) {
  if (!from || !to) throw new Error("缺少 fromPath 或 toPath");
  if (from === to) return;
  if (to.startsWith(`${from}/`)) {
    throw new Error("不能将目录移动到其自身子目录内");
  }
}

/**
 * 列出项目内某目录的一层子项（非递归）。
 */
function listProjectFiles(folder, relPath = "") {
  const { abs, rel } = resolveProjectRelPath(folder, relPath);

  if (!fs.existsSync(abs)) {
    throw new Error(rel ? `目录不存在: ${rel}` : "项目路径不存在");
  }
  if (!fs.statSync(abs).isDirectory()) {
    throw new Error(`不是目录: ${rel || "."}`);
  }

  const entries = fs
    .readdirSync(abs, { withFileTypes: true })
    .map((ent) => {
      const childRel = rel ? `${rel}/${ent.name}` : ent.name;
      if (ent.isDirectory()) {
        return { name: ent.name, type: "directory", path: childRel.replace(/\\/g, "/") };
      }
      if (ent.isFile()) {
        const stat = fs.statSync(path.join(abs, ent.name));
        return {
          name: ent.name,
          type: "file",
          path: childRel.replace(/\\/g, "/"),
          size: stat.size,
        };
      }
      return null;
    })
    .filter(Boolean)
    .sort((a, b) => {
      if (a.type !== b.type) return a.type === "directory" ? -1 : 1;
      return a.name.localeCompare(b.name, "zh-CN");
    });

  return { path: rel, entries };
}

/** 解析 read_project_file 的分段参数（offset 为 1-based 行号） */
function parseReadLineOptions(options = {}) {
  const hasOffset = options.offset != null || options.line != null;
  const hasLimit = options.limit != null;
  const partial = hasOffset || hasLimit;

  const offsetRaw = options.offset != null ? options.offset : options.line;
  let offset = offsetRaw != null ? Number.parseInt(offsetRaw, 10) : 1;
  if (!Number.isFinite(offset) || offset < 1) offset = 1;

  let limit = hasLimit ? Number.parseInt(options.limit, 10) : DEFAULT_READ_LINE_LIMIT;
  if (!Number.isFinite(limit) || limit < 1) limit = DEFAULT_READ_LINE_LIMIT;
  limit = Math.min(MAX_READ_LINE_LIMIT, limit);

  return { partial, offset, limit };
}

/** 将若干行格式化为带行号的文本（与 Cursor 读文件风格一致） */
function formatLinesWithNumbers(lines, startLineNumber = 1) {
  return lines
    .map((line, i) => `${String(startLineNumber + i).padStart(6, " ")}|${line}`)
    .join("\n");
}

/**
 * 读取项目内文本文件；可选 offset/limit 按行分段读取以节省 token。
 * @param {string} folder
 * @param {string} relPath
 * @param {{ offset?: number, line?: number, limit?: number }} [options]
 */
function readProjectFile(folder, relPath, options = {}) {
  const rel = normalizeRelPath(relPath);
  if (!rel) throw new Error("缺少 path");
  assertAllowedTextFile(rel);

  const { abs } = resolveProjectRelPath(folder, rel);
  if (!fs.existsSync(abs)) {
    const err = new Error(`文件不存在: ${rel}`);
    err.code = "ENOENT";
    throw err;
  }
  if (!fs.statSync(abs).isFile()) {
    throw new Error(`不是文件: ${rel}`);
  }

  const size = fs.statSync(abs).size;
  if (size > MAX_READ_BYTES) {
    const err = new Error(`文件过大（>${MAX_READ_BYTES} 字节）`);
    err.code = "ETOOLARGE";
    throw err;
  }

  const raw = fs.readFileSync(abs, "utf8");
  const lines = raw.split(/\r?\n/);
  const totalLines = lines.length;
  const { partial, offset, limit } = parseReadLineOptions(options);

  if (!partial) {
    return {
      path: rel,
      content: raw,
      encoding: "utf8",
      size,
      totalLines,
      partial: false,
    };
  }

  const startIdx = Math.min(Math.max(0, offset - 1), totalLines);
  const endIdx = Math.min(totalLines, startIdx + limit);
  const slice = lines.slice(startIdx, endIdx);
  const startLine = startIdx + 1;
  const endLine = endIdx;
  const rawSlice = slice.join("\n");

  return {
    path: rel,
    content: formatLinesWithNumbers(slice, startLine),
    rawContent: rawSlice,
    encoding: "utf8",
    size,
    totalLines,
    startLine,
    endLine,
    partial: true,
    truncated: startIdx > 0 || endIdx < totalLines,
    hint:
      endIdx < totalLines
        ? `文件共 ${totalLines} 行，可继续 read_project_file offset=${endLine + 1}；作 search_replace 的 old 请用 rawContent 或全文读取`
        : startIdx > 0
          ? `已显示第 ${startLine}–${endLine} 行（共 ${totalLines} 行）`
          : undefined,
  };
}

/**
 * 写入项目内文本文件（自动创建父目录）。
 */
function writeProjectFile(folder, relPath, content) {
  const rel = normalizeRelPath(relPath);
  if (!rel) throw new Error("缺少 path");
  if (typeof content !== "string") throw new Error("content 必须是字符串");
  assertAllowedTextFile(rel);

  const { abs } = resolveProjectRelPath(folder, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content, "utf8");

  const size = Buffer.byteLength(content, "utf8");
  return { ok: true, path: rel, bytes: size };
}

/**
 * 删除项目内文本文件（不删目录）。
 */
function deleteProjectFile(folder, relPath) {
  const rel = normalizeRelPath(relPath);
  if (!rel) throw new Error("缺少 path");
  assertAllowedTextFile(rel);
  assertNotProtectedDelete(rel);

  const { abs } = resolveProjectRelPath(folder, rel);
  if (!fs.existsSync(abs)) {
    const err = new Error(`文件不存在: ${rel}`);
    err.code = "ENOENT";
    throw err;
  }
  if (!fs.statSync(abs).isFile()) {
    throw new Error(`不是文件: ${rel}`);
  }

  fs.unlinkSync(abs);
  return { ok: true, path: rel };
}

/** 统计子串出现次数 */
function countOccurrences(haystack, needle) {
  if (!needle) return 0;
  let count = 0;
  let idx = 0;
  while ((idx = haystack.indexOf(needle, idx)) !== -1) {
    count += 1;
    idx += needle.length;
  }
  return count;
}

/** 返回子串每次匹配所在的 1-based 行号（供报错提示） */
function findMatchLineNumbers(content, needle) {
  const lines = [];
  let idx = 0;
  while ((idx = content.indexOf(needle, idx)) !== -1) {
    lines.push(content.slice(0, idx).split("\n").length);
    idx += needle.length;
  }
  return lines;
}

/**
 * 在项目文本文件内按精确字符串替换（局部修改，避免整文件重写）。
 * @param {string} folder
 * @param {string} relPath
 * @param {{ old: string, new: string, replace_all?: boolean }[]} replacements
 * @param {{ replace_all?: boolean }} [options]
 */
function searchReplaceInProjectFile(folder, relPath, replacements, options = {}) {
  const rel = normalizeRelPath(relPath);
  if (!rel) throw new Error("缺少 path");
  assertAllowedTextFile(rel);

  const list = Array.isArray(replacements) ? replacements : [];
  if (!list.length) throw new Error("replacements 不能为空");

  const { content, size } = readProjectFile(folder, rel);
  let next = content;
  const applied = [];
  const defaultReplaceAll = !!options.replace_all;

  for (let i = 0; i < list.length; i++) {
    const item = list[i] || {};
    const oldStr = item.old;
    const newStr = item.new;
    if (typeof oldStr !== "string" || oldStr.length === 0) {
      throw new Error(`replacements[${i}].old 必须是非空字符串`);
    }
    if (typeof newStr !== "string") {
      throw new Error(`replacements[${i}].new 必须是字符串`);
    }
    if (oldStr === newStr) continue;

    const replaceAll = item.replace_all != null ? !!item.replace_all : defaultReplaceAll;
    const matchCount = countOccurrences(next, oldStr);

    if (matchCount === 0) {
      throw new Error(
        `replacements[${i}]: 未找到匹配内容，请用 read_project_file 核对原文（含空格与换行）`,
      );
    }
    if (!replaceAll && matchCount > 1) {
      const lines = findMatchLineNumbers(next, oldStr);
      const err = new Error(
        `replacements[${i}]: 匹配到 ${matchCount} 处（行号: ${lines.slice(0, 8).join(", ")}${lines.length > 8 ? "…" : ""}），请加长 old 使其唯一，或设 replace_all: true`,
      );
      err.matchCount = matchCount;
      err.matchLines = lines;
      throw err;
    }

    next = replaceAll ? next.split(oldStr).join(newStr) : next.replace(oldStr, newStr);
    applied.push({
      index: i,
      replaceCount: replaceAll ? matchCount : 1,
      oldLength: oldStr.length,
      newLength: newStr.length,
    });
  }

  if (next === content) {
    return { ok: true, path: rel, changed: false, bytes: size, applied };
  }

  writeProjectFile(folder, rel, next);
  return {
    ok: true,
    path: rel,
    changed: true,
    bytes: Buffer.byteLength(next, "utf8"),
    applied,
  };
}

/**
 * 重命名或移动项目内文本文件（目标路径不得已存在）。
 */
function renameProjectFile(folder, fromPath, toPath) {
  const from = normalizeRelPath(fromPath);
  const to = normalizeRelPath(toPath);
  if (!from || !to) throw new Error("缺少 fromPath 或 toPath");
  if (from === to) return { ok: true, from, to };

  assertAllowedTextFile(from);
  assertAllowedTextFile(to);
  assertNotProtectedPath(from, "重命名");
  assertNotProtectedPath(to, "覆盖");

  const { abs: fromAbs } = resolveProjectRelPath(folder, from);
  const { abs: toAbs } = resolveProjectRelPath(folder, to);

  if (!fs.existsSync(fromAbs)) {
    const err = new Error(`文件不存在: ${from}`);
    err.code = "ENOENT";
    throw err;
  }
  if (!fs.statSync(fromAbs).isFile()) {
    throw new Error(`不是文件: ${from}`);
  }
  if (fs.existsSync(toAbs)) {
    throw new Error(`目标已存在: ${to}`);
  }

  fs.mkdirSync(path.dirname(toAbs), { recursive: true });
  fs.renameSync(fromAbs, toAbs);
  return { ok: true, from, to };
}

/**
 * 递归删除项目内目录（仅允许含文本类文件；遇 png/mp3 等则拒绝）。
 */
function deleteProjectDirectory(folder, relPath) {
  const rel = normalizeRelPath(relPath);
  if (!rel) throw new Error("不能删除项目根目录");

  const files = collectTextFilesUnderDirectory(folder, rel);
  for (const filePath of files) {
    assertNotProtectedPath(filePath, "删除");
  }

  const { abs } = resolveProjectRelPath(folder, rel);
  fs.rmSync(abs, { recursive: true, force: true });
  return { ok: true, path: rel, deletedFileCount: files.length };
}

/**
 * 重命名或移动项目内目录（整棵子树；目标不得已存在）。
 */
function moveProjectDirectory(folder, fromPath, toPath) {
  const from = normalizeRelPath(fromPath);
  const to = normalizeRelPath(toPath);
  if (!from || !to) throw new Error("缺少 fromPath 或 toPath");
  if (from === to) return { ok: true, from, to };

  assertDirectoryMovePaths(from, to);

  const files = collectTextFilesUnderDirectory(folder, from);
  for (const filePath of files) {
    assertNotProtectedPath(filePath, "移动");
  }

  const { abs: fromAbs } = resolveProjectRelPath(folder, from);
  const { abs: toAbs } = resolveProjectRelPath(folder, to);

  if (!fs.existsSync(fromAbs)) {
    const err = new Error(`目录不存在: ${from}`);
    err.code = "ENOENT";
    throw err;
  }
  if (!fs.statSync(fromAbs).isDirectory()) {
    throw new Error(`不是目录: ${from}`);
  }
  if (fs.existsSync(toAbs)) {
    throw new Error(`目标已存在: ${to}`);
  }

  fs.mkdirSync(path.dirname(toAbs), { recursive: true });
  fs.renameSync(fromAbs, toAbs);
  return { ok: true, from, to, movedFileCount: files.length };
}

module.exports = {
  MAX_READ_BYTES,
  DEFAULT_READ_LINE_LIMIT,
  MAX_READ_LINE_LIMIT,
  resolveProjectRelPath,
  isAllowedTextRelPath,
  collectTextFilesUnderDirectory,
  listProjectFiles,
  readProjectFile,
  writeProjectFile,
  deleteProjectFile,
  searchReplaceInProjectFile,
  renameProjectFile,
  deleteProjectDirectory,
  moveProjectDirectory,
};
