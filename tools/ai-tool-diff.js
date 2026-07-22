/**
 * AI 写文件类 tool 的 UI diff 摘要生成。
 * 仅用于聊天时间线展示，不注入模型上下文。
 */
const aiWriteBackups = require("./ai-write-backups.js");

/** 单行最大展示字符数，避免超长行撑爆界面 */
const MAX_LINE_CHARS = 240;
/** 单张 diff 卡片最多展示行数 */
const MAX_HUNK_LINES = 30;

/**
 * 截断过长行并附省略号。
 * @param {string} line
 */
function truncateLine(line) {
  const text = String(line ?? "");
  if (text.length <= MAX_LINE_CHARS) return text;
  return `${text.slice(0, MAX_LINE_CHARS)}…`;
}

/**
 * 计算同一逻辑行的公共前缀/后缀，供行内高亮使用。
 * @param {string} oldLine
 * @param {string} newLine
 */
function splitInlineChange(oldLine, newLine) {
  if (oldLine === newLine) {
    return {
      prefix: oldLine,
      changed: "",
      suffix: "",
    };
  }

  let prefixLen = 0;
  const minLen = Math.min(oldLine.length, newLine.length);
  while (prefixLen < minLen && oldLine[prefixLen] === newLine[prefixLen]) {
    prefixLen += 1;
  }

  let oldSuffixLen = 0;
  let newSuffixLen = 0;
  while (
    oldSuffixLen < oldLine.length - prefixLen &&
    newSuffixLen < newLine.length - prefixLen &&
    oldLine[oldLine.length - 1 - oldSuffixLen] === newLine[newLine.length - 1 - newSuffixLen]
  ) {
    oldSuffixLen += 1;
    newSuffixLen += 1;
  }

  return {
    prefix: oldLine.slice(0, prefixLen),
    changed: oldLine.slice(prefixLen, oldLine.length - oldSuffixLen),
    suffix: oldLine.slice(oldLine.length - oldSuffixLen),
    newPrefix: newLine.slice(0, prefixLen),
    newChanged: newLine.slice(prefixLen, newLine.length - newSuffixLen),
    newSuffix: newLine.slice(newLine.length - newSuffixLen),
  };
}

/**
 * 将 old/new 文本块拆成行级 hunk。
 * @param {Array<{ type: string, text: string, inline?: object }>} hunks
 * @param {string} oldText
 * @param {string} newText
 */
function pushTextBlockHunks(hunks, oldText, newText) {
  const oldLines = String(oldText ?? "").split(/\r?\n/);
  const newLines = String(newText ?? "").split(/\r?\n/);
  let additions = 0;
  let deletions = 0;

  // 单行替换最常见：附带行内变更高亮
  if (oldLines.length === 1 && newLines.length === 1) {
    const inline = splitInlineChange(oldLines[0], newLines[0]);
    hunks.push({
      type: "remove",
      text: truncateLine(oldLines[0]),
      inline: {
        prefix: truncateLine(inline.prefix),
        changed: truncateLine(inline.changed),
        suffix: truncateLine(inline.suffix),
      },
    });
    hunks.push({
      type: "add",
      text: truncateLine(newLines[0]),
      inline: {
        prefix: truncateLine(inline.newPrefix),
        changed: truncateLine(inline.newChanged),
        suffix: truncateLine(inline.newSuffix),
      },
    });
    return { additions: 1, deletions: 1 };
  }

  for (const line of oldLines) {
    hunks.push({ type: "remove", text: truncateLine(line) });
    deletions += 1;
  }
  for (const line of newLines) {
    hunks.push({ type: "add", text: truncateLine(line) });
    additions += 1;
  }
  return { additions, deletions };
}

/**
 * 对整文件内容做「首尾相同行裁剪」后的行级 diff。
 * @param {string} oldContent
 * @param {string} newContent
 */
function diffFileContents(oldContent, newContent) {
  const oldLines = String(oldContent ?? "").split(/\r?\n/);
  const newLines = String(newContent ?? "").split(/\r?\n/);
  const hunks = [];
  let additions = 0;
  let deletions = 0;

  let start = 0;
  while (start < oldLines.length && start < newLines.length && oldLines[start] === newLines[start]) {
    start += 1;
  }

  let oldEnd = oldLines.length;
  let newEnd = newLines.length;
  while (oldEnd > start && newEnd > start && oldLines[oldEnd - 1] === newLines[newEnd - 1]) {
    oldEnd -= 1;
    newEnd -= 1;
  }

  const removed = oldLines.slice(start, oldEnd);
  const added = newLines.slice(start, newEnd);

  if (removed.length === 1 && added.length === 1) {
    const counts = pushTextBlockHunks(hunks, removed[0], added[0]);
    return { hunks, additions: counts.additions, deletions: counts.deletions };
  }

  for (const line of removed) {
    hunks.push({ type: "remove", text: truncateLine(line) });
    deletions += 1;
  }
  for (const line of added) {
    hunks.push({ type: "add", text: truncateLine(line) });
    additions += 1;
  }

  return { hunks, additions, deletions };
}

/**
 * search_replace_in_project_file 的 diff。
 * @param {object} args 原始 tool 参数
 * @param {object} result executeTool 返回值
 */
function buildSearchReplaceDiff(args, result) {
  if (result.ok === false || result.changed === false) return null;

  const filePath = String(args.path || result.path || "").trim();
  if (!filePath) return null;

  const replacements = Array.isArray(args.replacements) ? args.replacements : [];
  const hunks = [];
  let additions = 0;
  let deletions = 0;

  for (const item of replacements) {
    if (!item || typeof item.old !== "string" || typeof item.new !== "string") continue;
    if (item.old === item.new) continue;

    const counts = pushTextBlockHunks(hunks, item.old, item.new);
    additions += counts.additions;
    deletions += counts.deletions;
    if (hunks.length >= MAX_HUNK_LINES) break;
  }

  if (!hunks.length) return null;

  return {
    path: filePath,
    additions,
    deletions,
    hunks: hunks.slice(0, MAX_HUNK_LINES),
    truncated: hunks.length > MAX_HUNK_LINES,
  };
}

/**
 * write_project_file / write_project_rule 的 diff。
 * 覆盖写入时从 backup 快照读取旧内容。
 * @param {object} args
 * @param {object} result
 * @param {string} relFolder
 */
function buildWriteFileDiff(args, result, relFolder) {
  if (result.ok === false) return null;

  const filePath = String(args.path || result.path || "").trim();
  if (!filePath) return null;

  const newContent = typeof args.content === "string" ? args.content : "";
  let oldContent = "";

  if (result.backupId && result.backupExisted) {
    try {
      const backup = aiWriteBackups.getBackupRecord(relFolder, result.backupId);
      oldContent = backup.content || "";
    } catch {
      return null;
    }
  }

  if (oldContent === newContent) return null;

  const hunks = [];
  let additions = 0;
  let deletions = 0;

  if (!oldContent) {
    const lines = newContent.split(/\r?\n/);
    for (const line of lines) {
      hunks.push({ type: "add", text: truncateLine(line) });
      additions += 1;
      if (hunks.length >= MAX_HUNK_LINES) break;
    }
    return {
      path: filePath,
      additions: lines.length,
      deletions: 0,
      hunks,
      truncated: lines.length > MAX_HUNK_LINES,
    };
  }

  const diff = diffFileContents(oldContent, newContent);
  if (!diff.hunks.length) return null;

  return {
    path: filePath,
    additions: diff.additions,
    deletions: diff.deletions,
    hunks: diff.hunks.slice(0, MAX_HUNK_LINES),
    truncated: diff.hunks.length > MAX_HUNK_LINES,
  };
}

/**
 * 为写文件类 tool 生成 UI diff；不支持时返回 null。
 * @param {string} name tool 名称
 * @param {object} args 原始参数（非 summarize 后）
 * @param {object} result executeTool 返回值
 * @param {string} relFolder 项目 folder
 */
function buildToolDiff(name, args, result, relFolder) {
  if (!result || result.ok === false) return null;

  switch (name) {
    case "search_replace_in_project_file":
      return buildSearchReplaceDiff(args, result);
    case "write_project_file":
    case "write_project_rule":
      return buildWriteFileDiff(args, result, relFolder);
    default:
      return null;
  }
}

module.exports = {
  buildToolDiff,
  MAX_HUNK_LINES,
  MAX_LINE_CHARS,
};
