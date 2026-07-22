/**
 * AI 文本搜索共用逻辑 — 匹配器、glob 过滤、输出模式（content / files / count）。
 * 供项目内 search 与 Studio 源码 search 复用。
 */

/** 命中行上下文上限 */
const MAX_CONTEXT_LINES = 5;

/** files 模式最多返回的路径数 */
const MAX_FILES_WITH_MATCHES = 100;

function normalizeRelPath(relPath) {
  return String(relPath ?? "")
    .replace(/\\/g, "/")
    .replace(/^\/+/, "")
    .replace(/\/+$/, "");
}

/**
 * 构建行匹配器。
 * @param {string} query
 * @param {boolean} useRegex
 */
function buildMatcher(query, useRegex) {
  const q = String(query || "").trim();
  if (!q) throw new Error("缺少 query");
  if (useRegex) {
    try {
      return { re: new RegExp(q, "i"), literal: q };
    } catch (e) {
      throw new Error(`无效的正则: ${e.message}`);
    }
  }
  return { re: null, literal: q.toLowerCase() };
}

function lineMatches(line, matcher) {
  if (matcher.re) return matcher.re.test(line);
  return line.toLowerCase().includes(matcher.literal);
}

/** 构建命中行附近的带行号摘录 */
function buildMatchExcerpt(lines, lineIndex, contextLines) {
  const ctx = Math.min(Math.max(Number(contextLines) || 0, 0), MAX_CONTEXT_LINES);
  const start = Math.max(0, lineIndex - ctx);
  const end = Math.min(lines.length, lineIndex + ctx + 1);
  const parts = [];
  for (let i = start; i < end; i++) {
    const marker = i === lineIndex ? ">" : " ";
    parts.push(`${marker}${String(i + 1).padStart(6, " ")}|${lines[i]}`);
  }
  return parts.join("\n");
}

/**
 * 将 glob 转为正则（支持 *、**、?、{a,b}；路径用 /）。
 * @param {string} globPattern
 */
function globToRegExp(globPattern) {
  const glob = normalizeRelPath(globPattern);
  if (!glob) throw new Error("缺少 glob");

  let out = "^";
  for (let i = 0; i < glob.length; i++) {
    const ch = glob[i];

    if (ch === "*") {
      const next = glob[i + 1];
      if (next === "*") {
        const afterStar = glob[i + 2];
        if (afterStar === "/") {
          out += "(?:.*/)?";
          i += 2;
        } else {
          out += ".*";
          i += 1;
        }
      } else {
        out += "[^/]*";
      }
      continue;
    }

    if (ch === "?") {
      out += "[^/]";
      continue;
    }

    if (ch === "{") {
      const end = glob.indexOf("}", i + 1);
      if (end === -1) throw new Error(`无效 glob: ${globPattern}`);
      const alts = glob
        .slice(i + 1, end)
        .split(",")
        .map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
        .join("|");
      out += `(?:${alts})`;
      i = end;
      continue;
    }

    if (/[.+^${}()|[\]\\]/.test(ch)) {
      out += `\\${ch}`;
    } else {
      out += ch;
    }
  }

  out += "$";
  return new RegExp(out, "i");
}

/**
 * 判断相对路径是否匹配 glob。
 * 无斜杠的 pattern 仅匹配文件名（如星号.js）；含斜杠的匹配完整路径。
 * @param {string} relPath
 * @param {string} globPattern
 */
function matchesGlob(relPath, globPattern) {
  const rel = normalizeRelPath(relPath);
  const pattern = String(globPattern || "").trim();
  if (!pattern) return true;

  if (!pattern.includes("/")) {
    const base = rel.includes("/") ? rel.slice(rel.lastIndexOf("/") + 1) : rel;
    return globToRegExp(pattern).test(base);
  }

  let pathPattern = pattern;
  if (!pathPattern.startsWith("**/") && !pathPattern.startsWith("/")) {
    pathPattern = `**/${pathPattern}`;
  }
  return globToRegExp(pathPattern).test(rel);
}

/**
 * 规范化输出模式。
 * @param {string} [mode]
 * @returns {"content"|"files"|"count"}
 */
function normalizeOutputMode(mode) {
  const m = String(mode || "content").trim().toLowerCase();
  if (m === "files" || m === "files_with_matches" || m === "file") return "files";
  if (m === "count") return "count";
  return "content";
}

/**
 * 在文件列表中执行文本搜索。
 * @param {{
 *   files: string[],
 *   readContent: (rel: string) => string | null,
 *   matcher: ReturnType<typeof buildMatcher>,
 *   maxResults?: number,
 *   contextLines?: number,
 *   glob?: string,
 *   outputMode?: string,
 *   buildReadHint?: (rel: string, line: number, contextLines: number) => string,
 * }} options
 */
function runTextSearch(options) {
  const {
    files,
    readContent,
    matcher,
    maxResults = 50,
    contextLines: rawContextLines = 0,
    glob,
    outputMode,
    buildReadHint,
  } = options;

  const mode = normalizeOutputMode(outputMode);
  const contextLines = Math.min(
    Math.max(Number(rawContextLines) || 0, 0),
    MAX_CONTEXT_LINES,
  );

  const scopedFiles = glob
    ? files.filter((rel) => matchesGlob(rel, glob))
    : files;

  const matches = [];
  const matchedFiles = [];
  const perFileCounts = {};
  let totalMatches = 0;
  let truncated = false;

  for (const rel of scopedFiles) {
    if (mode === "content" && matches.length >= maxResults) {
      truncated = true;
      break;
    }
    if (mode === "files" && matchedFiles.length >= MAX_FILES_WITH_MATCHES) {
      truncated = true;
      break;
    }

    const content = readContent(rel);
    if (content == null) continue;

    const lines = content.split(/\r?\n/);
    let fileMatchCount = 0;

    for (let i = 0; i < lines.length; i++) {
      if (mode === "content" && matches.length >= maxResults) {
        truncated = true;
        break;
      }
      if (!lineMatches(lines[i], matcher)) continue;

      totalMatches += 1;
      fileMatchCount += 1;

      if (mode === "content") {
        const match = {
          path: rel,
          line: i + 1,
          snippet: lines[i].trim().slice(0, 200),
        };
        if (contextLines > 0) {
          const excerptStart = Math.max(1, i + 1 - contextLines);
          const excerptLimit = contextLines * 2 + 1;
          match.excerpt = buildMatchExcerpt(lines, i, contextLines);
          if (typeof buildReadHint === "function") {
            match.readHint = buildReadHint(rel, excerptStart, excerptLimit);
          }
        }
        matches.push(match);
      }
    }

    if (fileMatchCount > 0) {
      perFileCounts[rel] = fileMatchCount;
      if (mode === "files") {
        matchedFiles.push(rel);
      }
    }
  }

  const base = {
    query: matcher.literal,
    regex: Boolean(matcher.re),
    outputMode: mode,
    glob: glob || null,
    filesScanned: scopedFiles.length,
    truncated,
  };

  if (mode === "files") {
    return {
      ...base,
      fileCount: matchedFiles.length,
      files: matchedFiles.sort((a, b) => a.localeCompare(b, "zh-CN")),
    };
  }

  if (mode === "count") {
    const fileCount = Object.keys(perFileCounts).length;
    const result = {
      ...base,
      totalMatches,
      fileCount,
    };
    if (fileCount <= 30) {
      result.perFile = perFileCounts;
    }
    return result;
  }

  return {
    ...base,
    matchCount: matches.length,
    matches,
  };
}

module.exports = {
  MAX_CONTEXT_LINES,
  MAX_FILES_WITH_MATCHES,
  normalizeRelPath,
  buildMatcher,
  lineMatches,
  buildMatchExcerpt,
  globToRegExp,
  matchesGlob,
  normalizeOutputMode,
  runTextSearch,
};
