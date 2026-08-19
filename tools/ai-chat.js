/**

 * AI 对话编排 — system prompt + OpenAI Tool Calling 多轮循环（支持 SSE 流式）。

 */

const OpenAI = require("openai");

const { getAiCredentials, resolveContextWindowForModel } = require("./ai-settings.js");

const { buildSystemPrompt } = require("./ai-prompt.js");

const { formatToolLabel } = require("./ai-tool-labels.js");

const {
  summarizeToolResult,
  mergeClientMessagesWithToolTraces,
  compactToolResultForApi,
} = require("./ai-chat-tool-history.js");

const chatHistory = require("./ai-chat-history.js");

const { trimApiHistoryWithCompaction } = require("./ai-chat-compaction.js");

const { TOOL_DEFINITIONS, getToolDefinitionsForMode, normalizeChatMode, executeTool, beginAiGitSnapshotTurn } = require("./ai-tools.js");

const {
  resolveEffectiveToolMode,
  buildPlanPlanningReminder,
  buildPlanExecuteInjection,
  normalizePlan,
} = require("./ai-plan.js");

const { buildToolDiff } = require("./ai-tool-diff.js");



const CHAT_TIMEOUT_MS = 120_000;



function createClient(credentials) {

  return new OpenAI({

    apiKey: credentials.apiKey,

    baseURL: credentials.baseUrl,

    timeout: CHAT_TIMEOUT_MS,

  });

}



/** 仅允许客户端传入 user / assistant 文本消息 */

function sanitizeClientMessages(messages) {

  if (!Array.isArray(messages)) return [];

  const out = [];

  for (const msg of messages) {

    if (!msg || typeof msg !== "object") continue;

    const role = String(msg.role || "").trim();

    if (role !== "user" && role !== "assistant") continue;

    const content = String(msg.content ?? "").trim();

    if (!content) continue;

    out.push({ role, content });

  }

  return out;

}



function summarizeToolArgs(name, args) {

  try {

    const p = args && typeof args === "object" ? args : {};

    if (name === "list_project_files" || name === "list_studio_files") {

      return p.path || "(根目录)";

    }

    if (name === "read_skill") {
      const id = p.name || p.id || "";
      if (p.offset != null || p.limit != null) {
        const off = p.offset != null ? p.offset : 1;
        const lim = p.limit != null ? `+${p.limit}` : "";
        return id ? `${id} @${off}${lim}` : "";
      }
      return id;
    }

    if (

      name === "read_project_file" ||

      name === "write_project_file" ||

      name === "search_replace_in_project_file" ||

      name === "delete_project_file" ||

      name === "read_studio_file"

    ) {

      const base = p.path || "";

      if (name === "read_project_file" && (p.offset != null || p.limit != null)) {

        const off = p.offset != null ? p.offset : 1;

        const lim = p.limit != null ? `+${p.limit}` : "";

        return base ? `${base} @${off}${lim}` : "";

      }

      return base;

    }

    if (

      name === "rename_project_file" ||

      name === "move_project_directory"

    ) {

      return p.fromPath && p.toPath ? `${p.fromPath}→${p.toPath}` : "";

    }

    if (name === "delete_project_directory") {

      return p.path || "";

    }

    if (

      name === "compile_script" ||

      name === "validate_script" ||

      name === "read_script_ir" ||

      name === "patch_script" ||

      name === "create_script" ||

      name === "delete_script" ||

      name === "list_script_lan_sites" ||

      name === "ensure_script_lan" ||

      name === "apply_script_lan"

    ) {

      const sn = p.scriptName || "";

      const loc = p.locale ? ` ${p.locale}` : "";

      return sn ? `${sn}${loc}` : "";

    }

    if (name === "rename_script") {

      return p.oldName && p.newName ? `${p.oldName}→${p.newName}` : "";

    }

    if (name === "search_project_text" || name === "search_studio_text") return p.query || "";

    if (name === "list_ai_write_backups") return p.path || "";

    if (name === "restore_ai_write_backup") return p.backupId || "";

    if (name === "search_chat_history") return p.query || "";

    if (

      name === "read_project_rule" ||

      name === "write_project_rule" ||

      name === "delete_project_rule"

    ) {

      return p.path || "";

    }

    return "";

  } catch {

    return "";

  }

}



function parseToolArgs(raw) {

  try {

    return raw ? JSON.parse(raw) : {};

  } catch {

    return {};

  }

}



/**

 * 执行模型返回的 tool_calls，写入 toolTrace，并返回要追加的 tool 消息。

 * @param {(event: string, data: object) => void} [emit] 流式时推送 tool 事件
 * @param {object} [traceRecorder] 时间线 trace 累积（写入历史）
 * @param {string} [chatMode] ask | agent
 * @param {string} [chatId] 当前会话 id（search_chat_history 等）
 */

function runToolCalls(toolCalls, relFolder, toolTrace, emit, traceRecorder, chatMode, chatId, effectiveMode) {

  const toolMessages = [];

  try {
    beginAiGitSnapshotTurn(relFolder, chatId);
  } catch {
    /* ignore */
  }

  for (const tc of toolCalls) {

    const fn = tc.function || {};

    const name = fn.name || "";

    const args = parseToolArgs(fn.arguments);



    let result;

    try {

      result = executeTool(name, args, relFolder, { mode: chatMode, effectiveMode, chatId });

    } catch (e) {

      result = { ok: false, error: e.message || String(e) };

    }



    const resultSummary = summarizeToolResult(name, result);

    const diff = buildToolDiff(name, args, result, relFolder);

    const entry = {

      name,

      args: summarizeToolArgs(name, args),

      ok: result.ok !== false,

      result: resultSummary,

    };

    if (result.backupId) entry.backupId = result.backupId;

    if (diff) entry.diff = diff;

    toolTrace.push(entry);

    const label = formatToolLabel(name, entry.args);

    if (traceRecorder?.pushTool) {

      traceRecorder.pushTool({

        kind: "tool",

        name: entry.name,

        args: entry.args,

        label,

        ok: entry.ok,

        ...(entry.backupId ? { backupId: entry.backupId } : {}),

        ...(entry.result ? { result: entry.result } : {}),

        ...(entry.diff ? { diff: entry.diff } : {}),

      });

    }

    if (emit) emit("tool", { ...entry, label });



    toolMessages.push({

      role: "tool",

      tool_call_id: tc.id,

      content: compactToolResultForApi(name, result),

    });

  }

  return toolMessages;

}



function mergeUsage(usage, chunkUsage) {

  if (!chunkUsage) return usage;

  return {

    promptTokens: chunkUsage.prompt_tokens ?? usage?.promptTokens ?? 0,

    completionTokens: chunkUsage.completion_tokens ?? usage?.completionTokens ?? 0,

    totalTokens: chunkUsage.total_tokens ?? usage?.totalTokens ?? 0,

  };

}



function buildChatContext({ folder, messages, context = {}, chatId = "" }) {

  const relFolder = String(folder || "").trim();

  if (!relFolder) throw new Error("缺少 folder");



  const credentials = getAiCredentials();

  const client = createClient(credentials);

  const chatMode = normalizeChatMode(context.mode);

  // 读取会话 plan，决定 Plan 模式下的实际 tool 权限与 prompt 上下文
  const id = String(chatId || "").trim();
  let sessionPlan = null;
  let sessionCompaction = "";
  let sessionDroppedCount = 0;

  if (id) {
    try {
      const session = chatHistory.readChatSession(relFolder, id);
      if (session.exists) {
        sessionPlan = normalizePlan(session.plan);
        sessionCompaction = String(session.compaction?.summary || "").trim();
        sessionDroppedCount = Number(session.compaction?.droppedTurnCount) || 0;
      }
    } catch (e) {
      console.warn("[ai-chat] session read failed:", e.message);
    }
  }

  const effectiveToolMode = resolveEffectiveToolMode(chatMode, sessionPlan);
  const tools = getToolDefinitionsForMode(chatMode, { effectiveMode: effectiveToolMode });

  let history = sanitizeClientMessages(messages);
  if (!history.length) throw new Error("messages 不能为空");

  let userMessageForWarm = "";
  for (let i = history.length - 1; i >= 0; i--) {
    if (history[i]?.role === "user" && history[i].content) {
      userMessageForWarm = history[i].content;
      break;
    }
  }

  const promptContext = {
    ...context,
    mode: chatMode,
    plan: sessionPlan,
    planPhase: sessionPlan?.phase || "planning",
    userMessage: userMessageForWarm,
  };
  const systemPrompt = buildSystemPrompt({ folder: relFolder, context: promptContext });

  if (id) {
    try {
      const session = chatHistory.readChatSession(relFolder, id);
      if (session.exists && Array.isArray(session.entries) && session.entries.length) {
        history = mergeClientMessagesWithToolTraces(session.entries, history);
      }
    } catch (e) {
      console.warn("[ai-chat] tool history merge failed:", e.message);
    }
  }

  // Ask / Plan 规划阶段：在最后一条用户消息前注入模式提醒（仅发给模型，不写回聊天记录）
  let apiHistory = history;
  const last = history[history.length - 1];
  if (last?.role === "user") {
    let reminder = "";
    if (chatMode === "ask") {
      reminder =
        "（系统：当前为 Ask 只读模式。你只能查阅项目、不能修改；若用户要求写文件/编译/改规则，请明确说明需切换到 Agent 模式。）\n\n";
    } else if (chatMode === "plan") {
      if (sessionPlan?.phase === "executing") {
        reminder = buildPlanExecuteInjection(sessionPlan);
      } else {
        reminder = buildPlanPlanningReminder();
      }
    }
    if (reminder) {
      apiHistory = [...history.slice(0, -1), { role: "user", content: reminder + last.content }];
    }
  }

  const contextWindow = resolveContextWindowForModel(credentials.model).contextWindow;
  const trimResult = trimApiHistoryWithCompaction(systemPrompt, apiHistory, contextWindow, {
    compactionSummary: sessionCompaction,
  });

  if (trimResult.droppedTurns > 0) {
    console.warn(
      `[ai-chat] 已压缩/省略最早 ${trimResult.droppedTurns} 轮对话以适配上下文窗口`,
    );
  }

  if (id && trimResult.compactionSummary !== sessionCompaction) {
    try {
      chatHistory.updateSessionCompaction(relFolder, id, {
        summary: trimResult.compactionSummary,
        droppedTurnCount: sessionDroppedCount + trimResult.droppedTurns,
      });
    } catch (e) {
      console.warn("[ai-chat] compaction save failed:", e.message);
    }
  }

  return {
    relFolder,

    credentials,

    client,

    chatMode,

    effectiveToolMode,

    sessionPlan,

    tools,

    maxToolSteps: credentials.maxToolSteps,

    apiMessages: [{ role: "system", content: systemPrompt }, ...trimResult.messages],

    contextTrim: {
      droppedTurns: trimResult.droppedTurns,
      hasCompaction: !!trimResult.compactionSummary,
    },

    chatId: id,

  };

}



/**

 * 运行一轮完整对话（含自动 tool 循环）。

 */

async function runChat({ folder, messages, context = {}, chatId = "" }) {

  const { relFolder, credentials, client, apiMessages, tools, chatMode, effectiveToolMode, maxToolSteps } = buildChatContext({
    folder,
    messages,
    context,
    chatId,
  });

  const toolTrace = [];

  let usage = null;



  for (let step = 0; step < maxToolSteps; step++) {

    const response = await client.chat.completions.create({

      model: credentials.model,

      messages: apiMessages,

      tools,

      tool_choice: "auto",

    });



    usage = mergeUsage(usage, response.usage);



    const choice = response.choices?.[0];

    if (!choice?.message) throw new Error("模型未返回消息");



    const assistantMsg = choice.message;

    const toolCalls = assistantMsg.tool_calls || [];



    if (!toolCalls.length) {

      return {

        ok: true,

        message: {

          role: "assistant",

          content: String(assistantMsg.content || "").trim(),

        },

        toolTrace,

        usage,

        steps: step + 1,

      };

    }



    apiMessages.push({

      role: "assistant",

      content: assistantMsg.content || null,

      tool_calls: toolCalls,

    });



    apiMessages.push(...runToolCalls(toolCalls, relFolder, toolTrace, null, null, chatMode, chatId, effectiveToolMode));

  }



  return {

    ok: true,

    message: {

      role: "assistant",

      content:

        "已达到工具调用步数上限。请根据已执行的操作简要总结，或让用户缩小问题范围后重试。",

    },

    toolTrace,

    usage,

    steps: maxToolSteps,

    truncated: true,

  };

}



/**

 * 流式对话：tool 以事件推送；最终 assistant 正文以 delta 推送。

 * @param {(event: string, data: object) => void} emit

 */

/** 客户端断开或主动中止时抛出，供流式对话提前结束 */
function throwIfAborted(signal) {
  if (signal?.aborted) {
    const err = new Error("Aborted");
    err.name = "AbortError";
    throw err;
  }
}

async function runChatStream(emit, { folder, messages, context = {}, chatId = "", signal } = {}) {

  const { relFolder, credentials, client, apiMessages, tools, chatMode, effectiveToolMode, maxToolSteps } = buildChatContext({

    folder,

    messages,

    context,

    chatId,

  });

  const toolTrace = [];

  let usage = null;

  /** 时间线 trace：reasoning / plan / tool 按发生顺序记录 */

  const traceItems = [];

  let reasoningBuf = null;



  const traceRecorder = {

    items: traceItems,

    pushReasoning(chunk) {

      if (!reasoningBuf) reasoningBuf = { content: "", startedAt: Date.now() };

      reasoningBuf.content += chunk;

    },

    flushReasoning() {

      const text = String(reasoningBuf?.content || "").trim();

      if (!text) {

        reasoningBuf = null;

        return;

      }

      traceItems.push({

        kind: "reasoning",

        content: text,

        durationMs: Math.max(1, Date.now() - reasoningBuf.startedAt),

      });

      reasoningBuf = null;

    },

    pushPlan(text) {

      this.flushReasoning();

      const content = String(text || "").trim();

      if (!content) return;

      traceItems.push({ kind: "plan", content });

    },

    pushTool(toolItem) {

      this.flushReasoning();

      traceItems.push(toolItem);

    },

  };



  function buildTrace() {

    traceRecorder.flushReasoning();

    return traceItems;

  }



  /** 推送当前阶段状态（Cursor 风格：简短活动提示） */
  const emitStatus = (phase) => {
    if (!emit) return;
    const textByPhase = {
      thinking: "思考中…",
      executing: "执行工具…",
      replying: "生成回复…",
    };
    emit("status", {
      text: textByPhase[phase] || textByPhase.thinking,
      phase,
    });
  };



  for (let step = 0; step < maxToolSteps; step++) {

    throwIfAborted(signal);

    emitStatus("thinking");



    const stream = await client.chat.completions.create({

      model: credentials.model,

      messages: apiMessages,

      tools,

      tool_choice: "auto",

      stream: true,

    }, { signal });



    let content = "";

    const toolCallsByIndex = {};



    for await (const chunk of stream) {

      throwIfAborted(signal);

      usage = mergeUsage(usage, chunk.usage);



      const delta = chunk.choices?.[0]?.delta;

      if (!delta) continue;



      // 推理模型（如 deepseek-reasoner）的思考内容
      const reasoningChunk =
        delta.reasoning_content ?? delta.reasoning ?? "";

      if (reasoningChunk) {

        traceRecorder.pushReasoning(reasoningChunk);

        if (emit) {

          emit("reasoning", { content: reasoningChunk });

        }

      }



      if (delta.content) {

        content += delta.content;

        // 本轮尚未出现 tool_calls 时，乐观流式输出（最终回复常见路径）
        const hasToolCalls = Object.keys(toolCallsByIndex).length > 0;

        if (!hasToolCalls && emit) {

          emit("delta", { content: delta.content });

        }

      }



      if (Array.isArray(delta.tool_calls)) {

        for (const tc of delta.tool_calls) {

          const idx = tc.index ?? 0;

          if (!toolCallsByIndex[idx]) {

            toolCallsByIndex[idx] = {

              id: "",

              type: "function",

              function: { name: "", arguments: "" },

            };

          }

          const acc = toolCallsByIndex[idx];

          if (tc.id) acc.id = tc.id;

          if (tc.function?.name) acc.function.name += tc.function.name;

          if (tc.function?.arguments) acc.function.arguments += tc.function.arguments;

        }

      }

    }



    const toolCalls = Object.keys(toolCallsByIndex)

      .sort((a, b) => Number(a) - Number(b))

      .map((k) => toolCallsByIndex[k])

      .filter((tc) => tc.id && tc.function?.name);



    if (!toolCalls.length) {

      emitStatus("replying");



      return {

        ok: true,

        message: {

          role: "assistant",

          content: String(content || "").trim(),

        },

        toolTrace,

        usage,

        steps: step + 1,

        trace: buildTrace(),

      };

    }



    const thoughtText = String(content || "").trim();

    if (thoughtText) {

      traceRecorder.pushPlan(thoughtText);

      if (emit) {

        emit("thought", { content: thoughtText });

      }

    }



    apiMessages.push({

      role: "assistant",

      content: content || null,

      tool_calls: toolCalls,

    });



    emitStatus("executing");

    throwIfAborted(signal);

    apiMessages.push(

      ...runToolCalls(toolCalls, relFolder, toolTrace, emit, traceRecorder, chatMode, chatId, effectiveToolMode),

    );

  }



  const fallback =

    "已达到工具调用步数上限。请根据已执行的操作简要总结，或让用户缩小问题范围后重试。";

  if (emit) emit("delta", { content: fallback });



  return {

    ok: true,

    message: { role: "assistant", content: fallback },

    toolTrace,

    usage,

    steps: maxToolSteps,

    truncated: true,

    trace: buildTrace(),

  };

}



module.exports = {

  runChat,

  runChatStream,

  sanitizeClientMessages,

  buildChatContext,

};


