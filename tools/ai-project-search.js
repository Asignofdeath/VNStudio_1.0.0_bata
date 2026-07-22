/**
 * AI 项目内文本搜索 — 在 GameProject/<folder>/ 沙箱内 grep，供 Tool Calling 使用。
 */
const fs = require("fs");
const path = require("path");
const { resolveProjectRelPath, isAllowedTextRelPath } = require("./project-files.js");
const {
  normalizeRelPath,
  buildMatcher,
  runTextSearch,
  MAX_CONTEXT_LINES,
} = require("./ai-text-search.js");

/** 默认搜索的相对路径（文件或目录） */
const DEFAULT_SEARCH_ROOTS = [
  "文本",
  "project.json",
  "ui.json",
  "flow.json",
  "resources.json",
  "play-manifest.json",
  "play",
  "ai",
];

const MAX_MATCHES = 50;
const MAX_FILES = 200;

function collectSearchFiles(folder, relPath, out, limit) {
  if (out.length >= limit) return;

  const { abs, rel } = resolveProjectRelPath(folder, relPath);
  if (!fs.existsSync(abs)) return;

  const stat = fs.statSync(abs);
  if (stat.isFile()) {
    if (isAllowedTextRelPath(rel)) out.push(rel);
    return;
  }

  if (!stat.isDirectory()) return;

  for (const name of fs.readdirSync(abs)) {
    if (out.length >= limit) break;
    const childRel = rel ? `${rel}/${name}` : name;

    // 编译产物与二进制资源目录默认跳过，避免噪音
    if (name === "data" || name === "js" || name === "assets" || name === "animations") {
      continue;
    }

    const childAbs = path.join(abs, name);
    if (!fs.existsSync(childAbs)) continue;

    const childStat = fs.statSync(childAbs);
    if (childStat.isDirectory()) {
      collectSearchFiles(folder, childRel, out, limit);
    } else if (childStat.isFile() && isAllowedTextRelPath(childRel)) {
      out.push(childRel);
    }
  }
}

/**
 * 在项目内搜索文本。
 * @param {string} folder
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
function searchProjectText(folder, options = {}) {
  const matcher = buildMatcher(options.query, Boolean(options.regex));
  const maxResults = Math.min(Number(options.maxResults) || MAX_MATCHES, MAX_MATCHES);

  const roots = [];
  const scopePath = normalizeRelPath(options.path);
  if (scopePath) {
    roots.push(scopePath);
  } else {
    roots.push(...DEFAULT_SEARCH_ROOTS);
  }

  const files = [];
  for (const root of roots) {
    collectSearchFiles(folder, root, files, MAX_FILES);
  }

  const uniqueFiles = [...new Set(files)].sort((a, b) => a.localeCompare(b, "zh-CN"));

  return runTextSearch({
    files: uniqueFiles,
    readContent(rel) {
      const { abs } = resolveProjectRelPath(folder, rel);
      try {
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
      return `read_project_file path=${rel} offset=${offset} limit=${limit}`;
    },
  });
}

module.exports = {
  searchProjectText,
  DEFAULT_SEARCH_ROOTS,
  MAX_MATCHES,
  MAX_CONTEXT_LINES,
};
