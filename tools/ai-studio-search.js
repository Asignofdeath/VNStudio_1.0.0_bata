/**
 * AI Studio 源码文本搜索 — 在 Studio 根目录沙箱内 grep（只读），供 Tool Calling 使用。
 */
const fs = require("fs");
const path = require("path");
const { STUDIO_ROOT } = require("./project-core.js");
const { isAllowedTextRelPath } = require("./project-files.js");
const { BLOCKED_TOP_DIRS } = require("./studio-files.js");
const {
  normalizeRelPath,
  buildMatcher,
  runTextSearch,
  MAX_CONTEXT_LINES,
} = require("./ai-text-search.js");

/** 默认搜索的 Studio 相对路径 */
const DEFAULT_STUDIO_SEARCH_ROOTS = ["js", "tools", "docs", "css"];

const MAX_MATCHES = 50;
const MAX_FILES = 300;

function isBlockedDirName(name) {
  return BLOCKED_TOP_DIRS.has(name);
}

function resolveStudioAbs(relPath) {
  const root = path.resolve(STUDIO_ROOT);
  const rel = normalizeRelPath(relPath);

  if (rel.split("/").some((seg) => seg === "..")) {
    throw new Error("路径非法");
  }

  if (rel) {
    const first = rel.split("/")[0];
    if (BLOCKED_TOP_DIRS.has(first)) {
      throw new Error(`不允许访问 Studio 目录: ${first}/`);
    }
  }

  const abs = path.resolve(root, rel || ".");
  const normRoot = path.resolve(root);
  if (abs !== normRoot && !abs.startsWith(normRoot + path.sep)) {
    throw new Error("路径超出 Studio 范围");
  }

  return { root, abs, rel };
}

function collectStudioSearchFiles(relPath, out, limit) {
  if (out.length >= limit) return;

  const { abs, rel } = resolveStudioAbs(relPath);
  if (!fs.existsSync(abs)) return;

  const stat = fs.statSync(abs);
  if (stat.isFile()) {
    if (isAllowedTextRelPath(rel)) out.push(rel);
    return;
  }

  if (!stat.isDirectory()) return;

  for (const name of fs.readdirSync(abs)) {
    if (out.length >= limit) break;
    if (isBlockedDirName(name)) continue;

    const childRel = rel ? `${rel}/${name}` : name;
    const childAbs = path.join(abs, name);
    if (!fs.existsSync(childAbs)) continue;

    const childStat = fs.statSync(childAbs);
    if (childStat.isDirectory()) {
      collectStudioSearchFiles(childRel, out, limit);
    } else if (childStat.isFile() && isAllowedTextRelPath(childRel)) {
      out.push(childRel);
    }
  }
}

/**
 * 在 Studio 源码内搜索文本（只读）。
 * @param {{
 *   query: string,
 *   path?: string,
 *   glob?: string,
 *   regex?: boolean,
 *   outputMode?: string,
 *   maxResults?: number,
 *   contextLines?: number,
 * }} options
 */
function searchStudioText(options = {}) {
  const matcher = buildMatcher(options.query, Boolean(options.regex));
  const maxResults = Math.min(Number(options.maxResults) || MAX_MATCHES, MAX_MATCHES);

  const roots = [];
  const scopePath = normalizeRelPath(options.path);
  if (scopePath) {
    roots.push(scopePath);
  } else {
    roots.push(...DEFAULT_STUDIO_SEARCH_ROOTS);
  }

  const files = [];
  for (const root of roots) {
    collectStudioSearchFiles(root, files, MAX_FILES);
  }

  const uniqueFiles = [...new Set(files)].sort((a, b) => a.localeCompare(b, "zh-CN"));

  const result = runTextSearch({
    files: uniqueFiles,
    readContent(rel) {
      const { abs } = resolveStudioAbs(rel);
      try {
        const size = fs.statSync(abs).size;
        if (size > 2 * 1024 * 1024) return null;
        return fs.readFileSync(abs, "utf8");
      } catch {
        return null;
      }
    },
    matcher,
    maxResults,
    contextLines:
      options.contextLines != null ? options.contextLines : 2,
    glob: options.glob,
    outputMode: options.outputMode,
    buildReadHint(rel, offset, limit) {
      return `read_studio_file path=${rel}`;
    },
  });

  return { ...result, readOnly: true };
}

module.exports = {
  searchStudioText,
  DEFAULT_STUDIO_SEARCH_ROOTS,
  MAX_MATCHES,
  MAX_CONTEXT_LINES,
};
