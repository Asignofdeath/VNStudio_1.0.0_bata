/**
 * 将已保存的 tool trace 格式化为模型可读的对话上下文。
 * 注入在 assistant 回复之前，便于跨轮次回忆 backupId 等关键结果。
 */
const { formatToolLabel } = require("./ai-tool-labels.js");

/** 单条 tool 结果写入 trace / 注入模型的最大 JSON 字符数 */
const MAX_RESULT_JSON_CHARS = 1200;

/**
 * 从 tool 返回值提取轻量摘要（避免把整文件内容塞进历史）。
 * @param {string} name
 * @param {object} result executeTool 返回值
 */
function summarizeToolResult(name, result) {
  if (!result || result.ok === false) {
    return { ok: false, error: String(result?.error || "失败").slice(0, 300) };
  }

  const out = { ok: true };

  switch (name) {
    case "write_project_file":
    case "delete_project_file":
    case "search_replace_in_project_file":
    case "rename_project_file":
      if (result.path) out.path = result.path;
      if (result.from) out.from = result.from;
      if (result.to) out.to = result.to;
      if (result.bytes != null) out.bytes = result.bytes;
      if (result.changed != null) out.changed = result.changed;
      if (Array.isArray(result.applied)) out.appliedCount = result.applied.length;
      if (result.backupId) out.backupId = result.backupId;
      break;
    case "delete_project_directory":
    case "move_project_directory":
      if (result.path) out.path = result.path;
      if (result.from) out.from = result.from;
      if (result.to) out.to = result.to;
      if (result.deletedFileCount != null) out.deletedFileCount = result.deletedFileCount;
      if (result.movedFileCount != null) out.movedFileCount = result.movedFileCount;
      if (Array.isArray(result.backups)) {
        out.backups = result.backups.slice(0, 20);
      }
      if (result.backupId) out.backupId = result.backupId;
      break;
    case "restore_ai_write_backup":
      if (result.path) out.path = result.path;
      if (result.backupId) out.backupId = result.backupId;
      break;
    case "list_ai_write_backups":
      out.total = result.total;
      out.backups = (result.backups || []).slice(0, 15).map((b) => ({
        id: b.id,
        path: b.path,
        createdAt: b.createdAt,
        operation: b.operation,
      }));
      break;
    case "search_chat_history":
      out.matchCount = result.matchCount;
      out.query = result.query;
      break;
    case "read_project_file":
    case "read_studio_file":
      if (result.path) out.path = result.path;
      if (result.size != null) out.size = result.size;
      if (result.partial) {
        out.partial = true;
        out.startLine = result.startLine;
        out.endLine = result.endLine;
        out.totalLines = result.totalLines;
      }
      break;
    case "search_project_text":
    case "search_studio_text":
      if (result.query) out.query = result.query;
      if (result.outputMode) out.outputMode = result.outputMode;
      if (result.outputMode === "count") {
        out.totalMatches = result.totalMatches;
        out.fileCount = result.fileCount;
      } else if (result.outputMode === "files") {
        out.fileCount = result.fileCount;
      } else {
        out.matchCount = Array.isArray(result.matches)
          ? result.matches.length
          : result.matchCount;
      }
      break;
    case "validate_script":
      if (result.scriptName) out.scriptName = result.scriptName;
      break;
    case "validate_extensions":
      if (result.summary) out.extensionCounts = {
        plays: result.summary.plays?.length,
        scripts: result.summary.scripts?.length,
      };
      if (Array.isArray(result.errors)) out.errorCount = result.errors.length;
      if (Array.isArray(result.warnings)) out.warningCount = result.warnings.length;
      break;
    case "read_script_ir":
      if (result.scriptName) out.scriptName = result.scriptName;
      if (result.stepCount != null) out.stepCount = result.stepCount;
      break;
    case "patch_script":
      if (result.scriptName) out.scriptName = result.scriptName;
      if (result.opsApplied != null) out.opsApplied = result.opsApplied;
      if (result.backupId) out.backupId = result.backupId;
      break;
    case "patch_flow":
      if (result.opsApplied != null) out.opsApplied = result.opsApplied;
      if (result.backupId) out.backupId = result.backupId;
      if (Array.isArray(result.branches)) out.branchCount = result.branches.length;
      break;
    case "compile_script":
      if (result.scriptName) out.scriptName = result.scriptName;
      if (result.path) out.path = result.path;
      break;
    case "compile_all_scripts":
      if (result.compiled != null) out.compiled = result.compiled;
      break;
    case "create_script":
    case "delete_script":
      if (result.scriptName) out.scriptName = result.scriptName;
      if (result.path) out.path = result.path;
      if (result.backupId) out.backupId = result.backupId;
      break;
    case "rename_script":
      if (result.oldName) out.oldName = result.oldName;
      if (result.newName) out.newName = result.newName;
      break;
    case "write_project_rule":
    case "delete_project_rule":
    case "read_project_rule":
      if (result.path) out.path = result.path;
      if (result.backupId) out.backupId = result.backupId;
      break;
    case "list_project_files":
    case "list_studio_files":
      if (result.path != null) out.path = result.path;
      out.entryCount = Array.isArray(result.entries) ? result.entries.length : undefined;
      break;
    case "read_flow_summary":
    case "read_flow_ir":
      if (result.stats) out.stats = result.stats;
      if (Array.isArray(result.warnings)) out.warningCount = result.warnings.length;
      break;
    case "read_project_summary":
      break;
    default:
      break;
  }

  return out;
}

function compactJson(value) {
  let text = JSON.stringify(value);
  if (text.length <= MAX_RESULT_JSON_CHARS) return text;
  return `${text.slice(0, MAX_RESULT_JSON_CHARS)}…`;
}

/**
 * 将单轮 trace 时间线格式化为 assistant 消息块。
 * @param {object[]} trace
 * @returns {string}
 */
function formatTraceForModel(trace) {
  if (!Array.isArray(trace) || !trace.length) return "";

  const toolLines = [];

  for (const item of trace) {
    if (!item || item.kind !== "tool") continue;

    const label = item.label || formatToolLabel(item.name, item.args || "");
    const status = item.ok === false ? "失败" : "成功";
    const parts = [`- [${status}] ${label}`];

    if (item.backupId) parts.push(`backupId=${item.backupId}`);
    if (item.result && Object.keys(item.result).length) {
      parts.push(`result=${compactJson(item.result)}`);
    }

    toolLines.push(parts.join(" | "));
  }

  if (!toolLines.length) return "";

  return [
    "【工具调用记录】以下是本轮你已执行的工具摘要（含 backupId 等），请据此回答撤销/恢复类问题，勿声称「没有记录」。",
    ...toolLines,
  ].join("\n");
}

/**
 * 从会话 entries 按顺序取出各轮 trace。
 * @param {object[]} entries
 * @returns {object[][]}
 */
function collectTraceBlocks(entries) {
  const blocks = [];
  for (const entry of entries || []) {
    if (entry?.type === "trace" && Array.isArray(entry.trace) && entry.trace.length) {
      blocks.push(entry.trace);
    }
  }
  return blocks;
}

/**
 * 在 client 的 user/assistant 序列中，于每条 assistant 前插入对应轮次的工具记录。
 * @param {object[]} entries 会话 entries（含 trace）
 * @param {{ role: string, content: string }[]} clientMessages
 */
function mergeClientMessagesWithToolTraces(entries, clientMessages) {
  const traces = collectTraceBlocks(entries);
  const out = [];
  let traceIdx = 0;

  for (const msg of clientMessages || []) {
    if (msg.role === "user") {
      out.push(msg);
      continue;
    }

    if (msg.role === "assistant") {
      if (traceIdx < traces.length) {
        const block = formatTraceForModel(traces[traceIdx]);
        traceIdx += 1;
        if (block) {
          out.push({ role: "assistant", content: block });
        }
      }
      out.push(msg);
    }
  }

  return out;
}

module.exports = {
  summarizeToolResult,
  formatTraceForModel,
  mergeClientMessagesWithToolTraces,
};
