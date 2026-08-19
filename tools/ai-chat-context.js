/**
 * AI 对话上下文 token 粗估 — 复用 buildChatContext 拼装逻辑，供聊天栏用量预览。
 */
const { getAiCredentials, resolveContextWindowForModel } = require("./ai-settings.js");
const { buildSystemPrompt } = require("./ai-prompt.js");
const { sanitizeClientMessages, buildChatContext } = require("./ai-chat.js");
const { normalizeChatMode } = require("./ai-tools.js");
const { buildPlanPlanningReminder } = require("./ai-plan.js");
const projectRules = require("./ai-project-rules.js");
const { estimateTokens } = require("./ai-chat-tokens.js");

/**
 * 组装与真实请求一致的 apiMessages（允许空历史，仅估 system + 草稿）。
 */
function buildApiMessagesForEstimate({ folder, messages, context = {}, chatId = "", draft = "" }) {
  const relFolder = String(folder || "").trim();
  const clientMessages = [...sanitizeClientMessages(messages)];
  const draftText = String(draft || "").trim();

  if (draftText) {
    clientMessages.push({ role: "user", content: draftText });
  }

  if (clientMessages.length) {
    const { apiMessages, contextTrim } = buildChatContext({
      folder: relFolder,
      messages: clientMessages,
      context,
      chatId,
    });
    return { apiMessages, contextTrim };
  }

  // 空白会话：仅 system prompt（及可选草稿）；草稿参与 Skills 预热匹配
  const systemPrompt = buildSystemPrompt({
    folder: relFolder,
    context: draftText ? { ...context, userMessage: draftText } : context,
  });
  const apiMessages = [{ role: "system", content: systemPrompt }];
  if (draftText) {
    const chatMode = normalizeChatMode(context.mode);
    let content = draftText;
    if (chatMode === "ask") {
      content =
        "（系统：当前为 Ask 只读模式。你只能查阅项目、不能修改；若用户要求写文件/编译/改规则，请明确说明需切换到 Agent 模式。）\n\n" +
        draftText;
    } else if (chatMode === "plan") {
      content = buildPlanPlanningReminder() + draftText;
    }
    apiMessages.push({ role: "user", content });
  }
  return { apiMessages, contextTrim: { droppedTurns: 0 } };
}

/**
 * 估算下一轮请求上下文 token 用量。
 * @param {{ folder: string, messages?: object[], context?: object, chatId?: string, draft?: string }} options
 */
function estimateChatContext(options = {}) {
  const folder = String(options.folder || "").trim();
  if (!folder) throw new Error("缺少 folder");

  const built = buildApiMessagesForEstimate({
    folder,
    messages: options.messages,
    context: options.context || {},
    chatId: options.chatId || "",
    draft: options.draft || "",
  });

  const apiMessages = Array.isArray(built) ? built : built.apiMessages;
  const contextTrim = Array.isArray(built) ? { droppedTurns: 0 } : built.contextTrim || { droppedTurns: 0 };

  let systemTokens = 0;
  let messageTokens = 0;

  for (const msg of apiMessages) {
    const n = estimateTokens(msg.content);
    if (msg.role === "system") systemTokens += n;
    else messageTokens += n;
  }

  const estimatedTokens = systemTokens + messageTokens;
  const credentials = getAiCredentials();
  const contextWindow = resolveContextWindowForModel(credentials.model).contextWindow;
  const percentExact =
    contextWindow > 0 ? Math.min(100, (estimatedTokens / contextWindow) * 100) : 0;
  const percent = Math.round(percentExact);

  let projectRulesList = [];
  try {
    const { rules } = projectRules.listProjectRules(folder);
    projectRulesList = (rules || []).map((r) => ({
      path: r.path,
      fileName: r.fileName,
      title: r.title,
      description: r.description,
      alwaysApply: !!r.alwaysApply,
    }));
  } catch {
    /* 项目无规则目录时忽略 */
  }

  const activeRules = projectRulesList.filter((r) => r.alwaysApply);

  return {
    model: credentials.model,
    estimatedTokens,
    contextWindow,
    percent,
    percentExact,
    activeRules,
    projectRules: projectRulesList,
    droppedTurns: contextTrim.droppedTurns || 0,
    hasCompaction: !!contextTrim.hasCompaction,
    breakdown: {
      system: systemTokens,
      messages: messageTokens,
    },
  };
}

module.exports = {
  estimateTokens,
  estimateChatContext,
};
