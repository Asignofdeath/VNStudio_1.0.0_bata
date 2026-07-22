/**

 * AI 对话记录 — 按游戏项目 folder 存于 ~/.vn-studio/chats/<folder>/（不进仓库）。

 * 每个 chatId 对应一个会话文件；meta.json 维护会话列表。

 * entries 用于界面回放；messages 为发给模型的 user/assistant 序列。

 */

const fs = require("fs");

const os = require("os");

const path = require("path");

const crypto = require("crypto");

const { resolveProjectDir } = require("./project-core.js");

const { formatToolLabel } = require("./ai-tool-labels.js");

const {
  defaultPlan,
  normalizePlan,
  mergeParsedPlan,
  parsePlanFromAssistantReply,
  advancePlanAfterExecute,
  applyPlanAction,
} = require("./ai-plan.js");



const CHATS_ROOT = path.join(os.homedir(), ".vn-studio", "chats");

const HISTORY_VERSION = 2;

const DEFAULT_TITLE = "新对话";

/** 单会话最多保留的对话轮数（user 消息算一轮） */

const MAX_TURNS = 100;

/** 单项目最多会话数 */

const MAX_SESSIONS = 50;

const TITLE_MAX_LEN = 32;



function ensureDir(dir) {

  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

}



function sanitizeFolderKey(folder) {

  const key = String(folder || "").trim();

  if (!key) throw new Error("缺少 folder");

  return key.replace(/[<>:"/\\|?*]/g, "_");

}



function sanitizeChatId(chatId) {

  const id = String(chatId || "").trim();

  if (!/^[a-zA-Z0-9_-]{8,64}$/.test(id)) {

    throw new Error("无效的 chatId");

  }

  return id;

}



function projectChatsDir(folder) {

  resolveProjectDir(folder);

  const dir = path.join(CHATS_ROOT, sanitizeFolderKey(folder));

  ensureDir(dir);

  return dir;

}



function metaFilePath(folder) {

  return path.join(projectChatsDir(folder), "meta.json");

}



function sessionFilePath(folder, chatId) {

  return path.join(projectChatsDir(folder), `${sanitizeChatId(chatId)}.json`);

}



function newChatId() {

  return `${Date.now().toString(36)}${crypto.randomBytes(4).toString("hex")}`;

}



function writeJsonSecure(file, data) {

  fs.writeFileSync(file, JSON.stringify(data, null, 2) + "\n", "utf8");

  try {

    fs.chmodSync(file, 0o600);

  } catch {

    /* ignore */

  }

}



function readJson(file, fallback) {

  if (!fs.existsSync(file)) return fallback;

  try {

    return JSON.parse(fs.readFileSync(file, "utf8"));

  } catch (e) {

    throw new Error(`聊天记录读取失败: ${e.message}`);

  }

}



function defaultMeta(folder) {

  return {

    version: HISTORY_VERSION,

    folder: String(folder || "").trim(),

    chats: [],

  };

}



function defaultSession(folder, chatId, title) {

  const now = new Date().toISOString();

  return {

    version: HISTORY_VERSION,

    id: chatId,

    folder: String(folder || "").trim(),

    title: title || DEFAULT_TITLE,

    createdAt: now,

    updatedAt: now,

    messages: [],

    entries: [],

    compaction: { summary: "", droppedTurnCount: 0, updatedAt: null },

    plan: defaultPlan(),

  };

}



function normalizeCompaction(raw) {

  if (!raw || typeof raw !== "object") {

    return { summary: "", droppedTurnCount: 0, updatedAt: null };

  }

  return {

    summary: String(raw.summary || "").trim(),

    droppedTurnCount: Number(raw.droppedTurnCount) || 0,

    updatedAt: raw.updatedAt || null,

  };

}



function normalizeTraceItems(trace) {

  if (!Array.isArray(trace) || !trace.length) return [];

  // 新格式：时间线 items
  if (trace[0]?.kind) return trace;

  // 旧格式：按 step 分组 → 展平为时间线
  const items = [];

  for (const step of trace) {

    if (!step || typeof step !== "object") continue;

    if (step.reasoning) {

      items.push({

        kind: "reasoning",

        content: String(step.reasoning),

        durationMs: step.durationMs,

      });

    }

    if (step.thought) {

      items.push({ kind: "plan", content: String(step.thought) });

    }

    if (Array.isArray(step.tools)) {

      for (const t of step.tools) {

        if (!t?.name) continue;

        const args = t.args || "";

        items.push({

          kind: "tool",

          name: t.name,

          args,

          label: t.label || formatToolLabel(t.name, args),

          ok: t.ok !== false,

          ...(t.backupId ? { backupId: t.backupId } : {}),

          ...(t.result ? { result: t.result } : {}),

          ...(t.diff ? { diff: t.diff } : {}),

        });

      }

    }

  }

  return items;

}



function normalizeEntry(raw) {

  if (!raw || typeof raw !== "object") return null;

  const type = String(raw.type || "").trim();

  if (type === "trace") {

    const trace = normalizeTraceItems(raw.trace);

    if (!trace.length) return null;

    const entry = { type: "trace", trace };

    if (raw.at) entry.at = String(raw.at);

    return entry;

  }

  if (!["user", "assistant", "tool", "error"].includes(type)) return null;

  const content = String(raw.content ?? "").trim();

  if (!content) return null;

  const entry = { type, content };

  if (raw.at) entry.at = String(raw.at);

  return entry;

}



function entriesToMessages(entries) {

  const out = [];

  for (const ent of entries || []) {

    if (ent.type === "user" || ent.type === "assistant") {

      out.push({ role: ent.type, content: ent.content });

    }

  }

  return out;

}



function trimSession(session) {

  const entries = [...(session.entries || [])];

  let turnCount = 0;

  for (const e of entries) {

    if (e.type === "user") turnCount++;

  }

  while (turnCount > MAX_TURNS && entries.length) {

    const removed = entries.shift();

    if (removed?.type === "user") turnCount--;

  }

  session.entries = entries;

  session.messages = entriesToMessages(entries);

  return session;

}



function normalizeSession(data, folder, chatId) {

  const base = defaultSession(folder, chatId, data?.title);

  if (!data || typeof data !== "object") return base;



  const entries = Array.isArray(data.entries)

    ? data.entries.map(normalizeEntry).filter(Boolean)

    : [];



  const messages = Array.isArray(data.messages)

    ? data.messages

        .filter((m) => m && (m.role === "user" || m.role === "assistant"))

        .map((m) => ({

          role: m.role,

          content: String(m.content ?? "").trim(),

        }))

        .filter((m) => m.content)

    : entriesToMessages(entries);



  return {

    version: HISTORY_VERSION,

    id: sanitizeChatId(data.id || chatId),

    folder: String(data.folder || folder || "").trim() || folder,

    title: String(data.title || DEFAULT_TITLE).trim() || DEFAULT_TITLE,

    createdAt: data.createdAt || base.createdAt,

    updatedAt: data.updatedAt || base.updatedAt,

    messages,

    entries,

    compaction: normalizeCompaction(data.compaction),

    plan: normalizePlan(data.plan),

  };

}



function readMeta(folder) {

  const file = metaFilePath(folder);

  const data = readJson(file, defaultMeta(folder));

  const meta = {

    version: HISTORY_VERSION,

    folder: String(data.folder || folder || "").trim() || folder,

    chats: Array.isArray(data.chats) ? data.chats : [],

  };

  return { ...meta, exists: fs.existsSync(file) };

}



function writeMeta(folder, meta) {

  const normalized = {

    version: HISTORY_VERSION,

    folder: String(folder || "").trim(),

    chats: (meta.chats || []).map((c) => ({

      id: sanitizeChatId(c.id),

      title: String(c.title || DEFAULT_TITLE).trim() || DEFAULT_TITLE,

      createdAt: c.createdAt,

      updatedAt: c.updatedAt,

      messageCount: Number(c.messageCount) || 0,

      archived: !!c.archived,

      archivedAt: c.archivedAt || null,

    })),

  };

  writeJsonSecure(metaFilePath(folder), normalized);

  return normalized;

}



function sessionSummary(session) {

  const userCount = (session.entries || []).filter((e) => e.type === "user").length;

  return {

    id: session.id,

    title: session.title,

    createdAt: session.createdAt,

    updatedAt: session.updatedAt,

    messageCount: userCount,

  };

}



function upsertMetaEntry(folder, summary) {

  const meta = readMeta(folder);

  const prev = meta.chats.find((c) => c.id === summary.id);

  const merged = {

    ...summary,

    archived: summary.archived ?? prev?.archived ?? false,

    archivedAt: summary.archivedAt ?? prev?.archivedAt ?? null,

  };

  const chats = meta.chats.filter((c) => c.id !== summary.id);

  chats.push(merged);

  chats.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));

  while (chats.length > MAX_SESSIONS) {

    const removed = chats.pop();

    if (removed?.id) {

      const file = sessionFilePath(folder, removed.id);

      if (fs.existsSync(file)) fs.unlinkSync(file);

    }

  }

  writeMeta(folder, { ...meta, chats });

}



function readChatSession(folder, chatId) {

  projectChatsDir(folder);

  const id = sanitizeChatId(chatId);

  const file = sessionFilePath(folder, id);

  if (!fs.existsSync(file)) {

    return { ...defaultSession(folder, id), exists: false };

  }

  const data = readJson(file, null);

  return { ...normalizeSession(data, folder, id), exists: true };

}



function writeChatSession(folder, session) {

  const normalized = trimSession(normalizeSession(session, folder, session.id));

  normalized.updatedAt = new Date().toISOString();

  writeJsonSecure(sessionFilePath(folder, normalized.id), normalized);

  upsertMetaEntry(folder, sessionSummary(normalized));

  return normalized;

}



function listChatSessions(folder, options = {}) {

  projectChatsDir(folder);

  const meta = readMeta(folder);

  const includeArchived = !!options.includeArchived;

  let chats = meta.chats;

  if (!includeArchived) {

    chats = chats.filter((c) => !c.archived);

  }

  chats = [...chats].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));

  return {

    folder,

    chats: chats.map((c) => ({

      id: c.id,

      title: c.title,

      createdAt: c.createdAt,

      updatedAt: c.updatedAt,

      messageCount: Number(c.messageCount) || 0,

      archived: !!c.archived,

      archivedAt: c.archivedAt || null,

    })),

  };

}



function createChatSession(folder, title) {

  const id = newChatId();

  const session = defaultSession(folder, id, title);

  writeChatSession(folder, session);

  return session;

}



function deleteChatSession(folder, chatId) {

  projectChatsDir(folder);

  const id = sanitizeChatId(chatId);

  const file = sessionFilePath(folder, id);

  if (fs.existsSync(file)) fs.unlinkSync(file);



  const meta = readMeta(folder);

  meta.chats = meta.chats.filter((c) => c.id !== id);

  writeMeta(folder, meta);

  return { ok: true, folder, chatId: id };

}



/**

 * 更新会话元数据：重命名、归档/取消归档。

 * @param {string} folder

 * @param {string} chatId

 * @param {{ title?: string, archived?: boolean }} patch

 */

function updateChatSession(folder, chatId, patch = {}) {

  const id = sanitizeChatId(chatId);

  const meta = readMeta(folder);

  const entry = meta.chats.find((c) => c.id === id);

  if (!entry) throw new Error("会话不存在");



  if (patch.title != null) {

    const title = String(patch.title || "").trim() || DEFAULT_TITLE;

    entry.title = title;

    const session = readChatSession(folder, id);

    if (session.exists) {

      session.title = title;

      writeJsonSecure(sessionFilePath(folder, id), {

        ...normalizeSession(session, folder, id),

        title,

      });

    }

  }



  if (patch.archived != null) {

    entry.archived = !!patch.archived;

    entry.archivedAt = entry.archived ? new Date().toISOString() : null;

  }



  writeMeta(folder, meta);

  return {

    ok: true,

    id: entry.id,

    title: entry.title,

    archived: !!entry.archived,

    archivedAt: entry.archivedAt || null,

  };

}



/** 更新会话上下文压缩摘要（裁剪对话时持久化） */

function updateSessionCompaction(folder, chatId, patch = {}) {

  const id = sanitizeChatId(chatId);

  const session = readChatSession(folder, id);

  if (!session.exists) throw new Error("会话不存在");

  const prev = normalizeCompaction(session.compaction);

  const summary = patch.summary != null ? String(patch.summary).trim() : prev.summary;

  const droppedTurnCount =

    patch.droppedTurnCount != null

      ? Math.max(0, Number(patch.droppedTurnCount) || 0)

      : prev.droppedTurnCount;

  session.compaction = {

    summary,

    droppedTurnCount,

    updatedAt: new Date().toISOString(),

  };

  return writeChatSession(folder, session);

}



function titleFromUserMessage(text) {

  const oneLine = String(text || "").replace(/\s+/g, " ").trim();

  if (!oneLine) return DEFAULT_TITLE;

  return oneLine.length > TITLE_MAX_LEN

    ? `${oneLine.slice(0, TITLE_MAX_LEN)}…`

    : oneLine;

}



/**

 * 追加一轮对话到指定会话。

 * @param {string} folder

 * @param {string} chatId

 * @param {{ user: string, assistant?: string, toolTrace?: object[], error?: string }} turn

 */

function appendChatTurn(folder, chatId, turn) {

  const user = String(turn?.user || "").trim();

  if (!user) throw new Error("缺少 user 内容");



  const id = sanitizeChatId(chatId);

  let session = readChatSession(folder, id);

  if (!session.exists) {

    session = defaultSession(folder, id);

  }



  const at = new Date().toISOString();

  const isFirstUser = !(session.entries || []).some((e) => e.type === "user");

  if (isFirstUser && session.title === DEFAULT_TITLE) {

    session.title = titleFromUserMessage(user);

  }



  session.entries.push({ type: "user", content: user, at });



  const trace =

    Array.isArray(turn.trace) && turn.trace.length

      ? normalizeTraceItems(turn.trace)

      : Array.isArray(turn.toolTrace) && turn.toolTrace.length

        ? turn.toolTrace.map((t) => ({

            kind: "tool",

            name: t.name,

            args: t.args || "",

            label: formatToolLabel(t.name, t.args || ""),

            ok: t.ok !== false,

            ...(t.backupId ? { backupId: t.backupId } : {}),

            ...(t.result ? { result: t.result } : {}),

            ...(t.diff ? { diff: t.diff } : {}),

          }))

        : [];



  if (trace.length) {

    session.entries.push({ type: "trace", trace, at });

  }



  if (turn.error) {

    session.entries.push({

      type: "error",

      content: String(turn.error).trim(),

      at,

    });

  } else {

    const assistant = String(turn.assistant || "").trim() || "（无回复内容）";

    session.entries.push({ type: "assistant", content: assistant, at });

  }



  return writeChatSession(folder, session);

}



/**
 * 规划阶段：从 assistant 回复解析并合并 plan。
 * @returns {object} 更新后的 plan
 */
function updatePlanFromAssistantReply(folder, chatId, assistantContent) {
  const id = sanitizeChatId(chatId);
  let session = readChatSession(folder, id);
  if (!session.exists) session = defaultSession(folder, id);

  const parsed = parsePlanFromAssistantReply(assistantContent);
  if (!parsed) return session.plan || defaultPlan();

  session.plan = mergeParsedPlan(session.plan, parsed);
  writeChatSession(folder, session);
  return session.plan;
}



/** 执行阶段：一轮对话完成后推进步骤 */
function advancePlanStep(folder, chatId) {
  const id = sanitizeChatId(chatId);
  const session = readChatSession(folder, id);
  if (!session.exists) return defaultPlan();

  session.plan = advancePlanAfterExecute(session.plan);
  writeChatSession(folder, session);
  return session.plan;
}



/** UI 触发的 plan 状态变更（开始执行 / 下一步 / 回到规划等） */
function mutatePlanAction(folder, chatId, action) {
  const id = sanitizeChatId(chatId);
  let session = readChatSession(folder, id);
  if (!session.exists) session = defaultSession(folder, id);

  session.plan = applyPlanAction(session.plan, action);
  writeChatSession(folder, session);
  return session.plan;
}



/** 查找尚无用户消息的空白会话，供「新聊天」复用 */

function findEmptyChatSession(folder) {

  const { chats } = listChatSessions(folder);

  for (const item of chats) {

    if (!item.messageCount) {

      const session = readChatSession(folder, item.id);

      if (session.exists) return session;

    }

  }

  return null;

}



module.exports = {

  listChatSessions,

  createChatSession,

  readChatSession,

  deleteChatSession,

  updateChatSession,

  updateSessionCompaction,

  appendChatTurn,

  updatePlanFromAssistantReply,

  advancePlanStep,

  mutatePlanAction,

  findEmptyChatSession,

  entriesToMessages,

  DEFAULT_TITLE,

  MAX_TURNS,

  MAX_SESSIONS,

};


