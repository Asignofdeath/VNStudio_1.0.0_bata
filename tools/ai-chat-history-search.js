/**
 * 聊天会话全文检索 — 供 search_chat_history tool 在上下文裁剪后查阅完整记录。
 */
const { readChatSession } = require("./ai-chat-history.js");

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 30;
const SNIPPET_RADIUS = 80;

function normalizeQuery(query) {
  return String(query || "")
    .trim()
    .toLowerCase();
}

function buildSnippet(text, index, queryLen) {
  const start = Math.max(0, index - SNIPPET_RADIUS);
  const end = Math.min(text.length, index + queryLen + SNIPPET_RADIUS);
  let snippet = text.slice(start, end);
  if (start > 0) snippet = `…${snippet}`;
  if (end < text.length) snippet = `${snippet}…`;
  return snippet.replace(/\s+/g, " ").trim();
}

/**
 * 在指定会话 entries 中搜索关键词。
 * @param {string} folder
 * @param {string} chatId
 * @param {{ query: string, limit?: number }} options
 */
function searchChatHistory(folder, chatId, options = {}) {
  const query = normalizeQuery(options.query);
  if (!query) throw new Error("缺少 query");

  const limit = Math.min(Math.max(Number(options.limit) || DEFAULT_LIMIT, 1), MAX_LIMIT);
  const session = readChatSession(folder, chatId);
  if (!session.exists) throw new Error("会话不存在");

  const matches = [];
  let turnIndex = 0;

  for (const entry of session.entries || []) {
    if (entry.type === "user") turnIndex += 1;

    if (entry.type === "user" || entry.type === "assistant") {
      const content = String(entry.content || "");
      const lower = content.toLowerCase();
      const idx = lower.indexOf(query);
      if (idx !== -1) {
        matches.push({
          turn: turnIndex,
          type: entry.type,
          at: entry.at || null,
          snippet: buildSnippet(content, idx, query.length),
        });
      }
      continue;
    }

    if (entry.type === "trace" && Array.isArray(entry.trace)) {
      for (const item of entry.trace) {
        if (item.kind !== "tool") continue;
        const hay = `${item.label || ""} ${item.name || ""} ${item.args || ""} ${JSON.stringify(item.result || {})}`.toLowerCase();
        const idx = hay.indexOf(query);
        if (idx === -1) continue;
        matches.push({
          turn: turnIndex,
          type: "tool",
          at: entry.at || null,
          tool: item.name,
          label: item.label || item.name,
          snippet: buildSnippet(hay, idx, query.length),
        });
      }
    }
  }

  return {
    query: options.query,
    chatId,
    matchCount: matches.length,
    matches: matches.slice(0, limit),
    truncated: matches.length > limit,
  };
}

module.exports = {
  searchChatHistory,
};
