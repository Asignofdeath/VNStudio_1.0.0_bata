/**
 * 上下文 token 粗估与历史裁剪 — 供 ai-chat / ai-chat-context 共用，避免循环依赖。
 */
/** 常见模型上下文窗口（token）；API 与用户配置均缺失时的启发式回退表 */
const MODEL_CONTEXT_WINDOWS = {
  "gpt-4o": 128000,
  "gpt-4o-mini": 128000,
  "gpt-4-turbo": 128000,
  "gpt-4": 128000,
  "gpt-3.5-turbo": 16385,
  "deepseek-v4-flash": 1000000,
  "deepseek-v4-pro": 1000000,
  "deepseek-chat": 64000,
  "deepseek-reasoner": 64000,
  "claude-3-5-sonnet": 200000,
  "claude-3-opus": 200000,
};

const DEFAULT_CONTEXT_WINDOW = 128000;

/** 预留给模型回复与 tool 往返的窗口比例（其余用于 prompt） */
const CONTEXT_RESERVE_RATIO = 0.88;

/** 裁剪后至少保留的对话轮数（每轮以 user 消息起始） */
const MIN_KEPT_TURNS = 1;

/**
 * 中英混合粗估 token（无 tiktoken 时的实用近似）。
 * @param {string} text
 */
function estimateTokens(text) {
  const s = String(text || "");
  if (!s) return 0;
  let ascii = 0;
  let other = 0;
  for (let i = 0; i < s.length; i++) {
    if (s.charCodeAt(i) <= 127) ascii += 1;
    else other += 1;
  }
  return Math.ceil(ascii / 4 + other / 1.5);
}

/** 从模型名启发式推断上下文窗口（不含用户配置与 API 缓存） */
function inferContextWindowFromModelName(model) {
  const name = String(model || "").trim().toLowerCase();
  if (!name) return DEFAULT_CONTEXT_WINDOW;
  if (MODEL_CONTEXT_WINDOWS[name]) return MODEL_CONTEXT_WINDOWS[name];
  for (const [key, win] of Object.entries(MODEL_CONTEXT_WINDOWS)) {
    if (name.includes(key)) return win;
  }
  if (name.includes("1m") || name.includes("1000k")) return 1000000;
  if (name.includes("128k")) return 128000;
  if (name.includes("64k")) return 64000;
  if (name.includes("32k")) return 32768;
  return DEFAULT_CONTEXT_WINDOW;
}

/**
 * 解析模型上下文窗口（token）。
 * 优先级：用户覆盖 > API 元数据缓存 > 模型名启发式 > 默认值。
 * @param {string} model
 * @param {{ userContextWindow?: number, modelContextCache?: Record<string, number> }} [options]
 * @returns {{ contextWindow: number, source: 'user'|'api'|'heuristic'|'default' }}
 */
function resolveContextWindow(model, options = {}) {
  const userWin = Number(options.userContextWindow);
  if (Number.isFinite(userWin) && userWin > 0) {
    return { contextWindow: Math.floor(userWin), source: "user" };
  }

  const id = String(model || "").trim();
  const cache = options.modelContextCache && typeof options.modelContextCache === "object"
    ? options.modelContextCache
    : {};

  if (id) {
    const direct = Number(cache[id]);
    if (Number.isFinite(direct) && direct > 0) {
      return { contextWindow: Math.floor(direct), source: "api" };
    }
    const lower = id.toLowerCase();
    for (const [key, value] of Object.entries(cache)) {
      const n = Number(value);
      if (key.toLowerCase() === lower && Number.isFinite(n) && n > 0) {
        return { contextWindow: Math.floor(n), source: "api" };
      }
    }
  }

  const inferred = inferContextWindowFromModelName(id);
  const matchedHeuristic =
    !!MODEL_CONTEXT_WINDOWS[id.toLowerCase()] ||
    Object.keys(MODEL_CONTEXT_WINDOWS).some((key) => id.toLowerCase().includes(key)) ||
    /\b(1m|1000k|128k|64k|32k)\b/i.test(id);

  return {
    contextWindow: inferred,
    source: matchedHeuristic ? "heuristic" : "default",
  };
}

/** 返回上下文窗口 token 数（兼容旧调用方） */
function getContextWindowForModel(model, options = {}) {
  return resolveContextWindow(model, options).contextWindow;
}

function estimateMessagesTokens(messages) {
  let total = 0;
  for (const msg of messages || []) {
    total += estimateTokens(msg?.content);
  }
  return total;
}

/**
 * 按 user 消息边界拆成对话轮（含中间的 tool 摘要等 assistant 消息）。
 * @param {{ role: string, content: string }[]} messages
 * @returns {{ role: string, content: string }[][]}
 */
function splitHistoryIntoTurns(messages) {
  const turns = [];
  let current = [];

  for (const msg of messages || []) {
    if (msg?.role === "user" && current.length) {
      turns.push(current);
      current = [];
    }
    if (msg?.role === "user" || msg?.role === "assistant") {
      current.push(msg);
    }
  }

  if (current.length) turns.push(current);
  return turns;
}

function flattenTurns(turns) {
  return turns.reduce((acc, turn) => acc.concat(turn), []);
}

/**
 * 超出上下文预算时从最早轮次开始丢弃，直至纳入预算或仅剩 MIN_KEPT_TURNS。
 * @param {string} systemPrompt
 * @param {{ role: string, content: string }[]} apiHistory
 * @param {number} contextWindow
 * @returns {{ messages: object[], droppedTurns: number }}
 */
function trimApiHistoryToContextWindow(systemPrompt, apiHistory, contextWindow) {
  const history = Array.isArray(apiHistory) ? [...apiHistory] : [];
  const windowSize = Number(contextWindow) || DEFAULT_CONTEXT_WINDOW;
  const systemTokens = estimateTokens(systemPrompt);
  const promptBudget = Math.max(512, Math.floor(windowSize * CONTEXT_RESERVE_RATIO) - systemTokens);

  let turns = splitHistoryIntoTurns(history);
  if (!turns.length) {
    return { messages: history, droppedTurns: 0 };
  }

  let droppedTurns = 0;

  while (turns.length > MIN_KEPT_TURNS && estimateMessagesTokens(flattenTurns(turns)) > promptBudget) {
    turns.shift();
    droppedTurns += 1;
  }

  let messages = flattenTurns(turns);

  if (droppedTurns > 0) {
    const notice = {
      role: "assistant",
      content: `【系统】较早的 ${droppedTurns} 轮对话已从上下文中省略以控制长度；完整记录仍保存在聊天历史中，你无法直接回忆被省略的内容。`,
    };
    messages = [notice, ...messages];
  }

  return { messages, droppedTurns };
}

module.exports = {
  CONTEXT_RESERVE_RATIO,
  MIN_KEPT_TURNS,
  DEFAULT_CONTEXT_WINDOW,
  MODEL_CONTEXT_WINDOWS,
  estimateTokens,
  inferContextWindowFromModelName,
  resolveContextWindow,
  getContextWindowForModel,
  estimateMessagesTokens,
  splitHistoryIntoTurns,
  flattenTurns,
  trimApiHistoryToContextWindow,
};
