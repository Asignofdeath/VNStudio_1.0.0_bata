/**
 * 对话上下文分层压缩 — 丢弃轮次前摘录要点，持久化摘要并与硬裁剪配合。
 */
const {
  estimateTokens,
  estimateMessagesTokens,
  splitHistoryIntoTurns,
  flattenTurns,
  CONTEXT_RESERVE_RATIO,
  MIN_KEPT_TURNS,
} = require("./ai-chat-tokens.js");

/** 会话内持久化压缩摘要的最大字符数 */
const MAX_COMPACTION_CHARS = 6000;

/** 单轮摘录中每条消息的最大字符数 */
const EXCERPT_MSG_CHARS = 400;

const COMPACTION_HEADER = "【较早对话压缩摘要】";

function isToolTraceBlock(msg) {
  return (
    msg?.role === "assistant" &&
    String(msg.content || "").startsWith("【工具调用记录】")
  );
}

function isCompactionBlock(msg) {
  return (
    msg?.role === "assistant" &&
    String(msg.content || "").startsWith(COMPACTION_HEADER)
  );
}

function isSystemOmitNotice(msg) {
  return (
    msg?.role === "assistant" &&
    String(msg.content || "").startsWith("【系统】较早的")
  );
}

/** 从若干轮消息生成可并入持久摘要的摘录文本 */
function buildExcerptFromTurns(turns) {
  const lines = [];
  for (const turn of turns || []) {
    for (const msg of turn) {
      if (isToolTraceBlock(msg) || isCompactionBlock(msg) || isSystemOmitNotice(msg)) {
        continue;
      }
      const role = msg.role === "user" ? "用户" : "助手";
      let text = String(msg.content || "").replace(/\s+/g, " ").trim();
      if (!text) continue;
      if (text.length > EXCERPT_MSG_CHARS) {
        text = `${text.slice(0, EXCERPT_MSG_CHARS)}…`;
      }
      lines.push(`- ${role}：${text}`);
    }
  }
  return lines.join("\n");
}

/** 合并旧摘要与新摘录，超出上限时从头部裁掉最旧行 */
function mergeCompactionSummary(existing, excerpt) {
  const prev = String(existing || "").trim();
  const add = String(excerpt || "").trim();
  if (!add) return prev;
  let merged = prev ? `${prev}\n${add}` : add;

  while (merged.length > MAX_COMPACTION_CHARS) {
    const nl = merged.indexOf("\n");
    if (nl === -1) {
      merged = merged.slice(-MAX_COMPACTION_CHARS);
      break;
    }
    merged = merged.slice(nl + 1).trim();
  }
  return merged;
}

function formatCompactionMessage(summary) {
  const body = String(summary || "").trim();
  if (!body) return null;
  return {
    role: "assistant",
    content: `${COMPACTION_HEADER}\n${body}\n\n（完整记录可用 search_chat_history 查阅；更早内容可能已被进一步压缩或遗忘。）`,
  };
}

function stripEphemeralBlocks(messages) {
  return (messages || []).filter(
    (m) => !isCompactionBlock(m) && !isSystemOmitNotice(m),
  );
}

/**
 * 分层裁剪：持久摘要 → 仍超预算则丢最早轮次并更新摘要 → 再超则裁摘要。
 * @param {string} systemPrompt
 * @param {{ role: string, content: string }[]} apiHistory
 * @param {number} contextWindow
 * @param {{ compactionSummary?: string }} [options]
 */
function trimApiHistoryWithCompaction(systemPrompt, apiHistory, contextWindow, options = {}) {
  const windowSize = Number(contextWindow) || 128000;
  const systemTokens = estimateTokens(systemPrompt);
  const promptBudget = Math.max(512, Math.floor(windowSize * CONTEXT_RESERVE_RATIO) - systemTokens);

  let compactionSummary = String(options.compactionSummary || "").trim();
  let coreHistory = stripEphemeralBlocks(apiHistory);

  let compactionMsg = compactionSummary ? formatCompactionMessage(compactionSummary) : null;
  let droppedTurns = 0;
  let turns = splitHistoryIntoTurns(coreHistory);

  function totalTokens() {
    const msgs = compactionMsg ? [compactionMsg, ...flattenTurns(turns)] : flattenTurns(turns);
    return estimateMessagesTokens(msgs);
  }

  // 1) 摘要本身过长时从头部裁行
  while (compactionMsg && totalTokens() > promptBudget && compactionSummary.includes("\n")) {
    compactionSummary = compactionSummary.slice(compactionSummary.indexOf("\n") + 1).trim();
    compactionMsg = compactionSummary ? formatCompactionMessage(compactionSummary) : null;
  }

  // 2) 仍超预算：丢最早轮次，摘录并入持久摘要
  const droppedTurnBuffers = [];
  while (turns.length > MIN_KEPT_TURNS && totalTokens() > promptBudget) {
    const removed = turns.shift();
    droppedTurns += 1;
    droppedTurnBuffers.push(removed);
    const excerpt = buildExcerptFromTurns([removed]);
    if (excerpt) compactionSummary = mergeCompactionSummary(compactionSummary, excerpt);
    compactionMsg = compactionSummary ? formatCompactionMessage(compactionSummary) : null;
  }

  // 3) 仍超且只剩最少轮次：继续裁摘要
  while (compactionMsg && totalTokens() > promptBudget && compactionSummary.length > 200) {
    const cut = Math.floor(compactionSummary.length * 0.15);
    compactionSummary = compactionSummary.slice(cut).trim();
    compactionMsg = compactionSummary ? formatCompactionMessage(compactionSummary) : null;
  }

  let messages = flattenTurns(turns);
  if (compactionMsg) {
    messages = [compactionMsg, ...messages];
  }

  if (droppedTurns > 0) {
    const notice = {
      role: "assistant",
      content: `【系统】本轮又有 ${droppedTurns} 轮对话被移出上下文；要点已并入上方压缩摘要。需要细节请用 search_chat_history。`,
    };
    messages = [notice, ...messages];
  }

  return {
    messages,
    droppedTurns,
    compactionSummary,
    compactionUpdated: droppedTurns > 0 || droppedTurnBuffers.length > 0,
    systemTokens,
  };
}

module.exports = {
  MAX_COMPACTION_CHARS,
  buildExcerptFromTurns,
  mergeCompactionSummary,
  formatCompactionMessage,
  trimApiHistoryWithCompaction,
};
