/**
 * AI 连接配置 — 存于用户目录 ~/.vn-studio/ai.json（不进仓库、不暴露给前端完整 Key）。
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { resolveContextWindow } = require("./ai-chat-tokens.js");

const SETTINGS_DIR = path.join(os.homedir(), ".vn-studio");
const SETTINGS_FILE = path.join(SETTINGS_DIR, "ai.json");

const DEFAULTS = {
  provider: "openai-compatible",
  baseUrl: "https://api.openai.com/v1",
  model: "gpt-4o-mini",
  apiKey: "",
  maxToolSteps: 30,
  /** 0 表示自动；>0 时强制覆盖当前模型的上下文窗口 */
  contextWindow: 0,
  /** 从 /v1/models 解析并缓存的各模型上下文上限 */
  modelContextWindows: {},
};

/** 工具调用轮数上下限（每轮可并行多个 tool） */
const MIN_MAX_TOOL_STEPS = 1;
const MAX_MAX_TOOL_STEPS = 100;

/** 用户可配置的上下文窗口上下限（token） */
const MIN_CONTEXT_WINDOW = 1024;
const MAX_CONTEXT_WINDOW = 10_000_000;

function parseMaxToolSteps(value, fallback = DEFAULTS.maxToolSteps) {
  const n = Number.parseInt(value, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(MAX_MAX_TOOL_STEPS, Math.max(MIN_MAX_TOOL_STEPS, n));
}

/** 0 表示自动检测；正数表示用户手动覆盖 */
function parseContextWindow(value, fallback = DEFAULTS.contextWindow) {
  if (value == null || value === "") return fallback;
  const n = Number.parseInt(value, 10);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(MAX_CONTEXT_WINDOW, Math.max(MIN_CONTEXT_WINDOW, n));
}

/** 规范化 models API 缓存的上下文表 */
function normalizeModelContextWindows(raw) {
  const out = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [id, value] of Object.entries(raw)) {
    const key = String(id || "").trim();
    const n = Number(value);
    if (!key || !Number.isFinite(n) || n <= 0) continue;
    out[key] = Math.min(MAX_CONTEXT_WINDOW, Math.max(MIN_CONTEXT_WINDOW, Math.floor(n)));
  }
  return out;
}

function ensureSettingsDir() {
  if (!fs.existsSync(SETTINGS_DIR)) {
    fs.mkdirSync(SETTINGS_DIR, { recursive: true });
  }
}

function readAiSettingsRaw() {
  ensureSettingsDir();
  if (!fs.existsSync(SETTINGS_FILE)) {
    return { ...DEFAULTS };
  }
  try {
    const data = JSON.parse(fs.readFileSync(SETTINGS_FILE, "utf8"));
    return {
      provider: data.provider || DEFAULTS.provider,
      baseUrl: String(data.baseUrl || DEFAULTS.baseUrl).trim() || DEFAULTS.baseUrl,
      model: String(data.model || DEFAULTS.model).trim() || DEFAULTS.model,
      apiKey: String(data.apiKey || ""),
      maxToolSteps: parseMaxToolSteps(data.maxToolSteps),
      contextWindow: parseContextWindow(data.contextWindow),
      modelContextWindows: normalizeModelContextWindows(data.modelContextWindows),
    };
  } catch {
    return { ...DEFAULTS };
  }
}

function writeAiSettingsFile(settings) {
  ensureSettingsDir();
  const payload = {
    ...settings,
    updatedAt: new Date().toISOString(),
  };
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify(payload, null, 2) + "\n", "utf8");
  try {
    fs.chmodSync(SETTINGS_FILE, 0o600);
  } catch {
    /* Windows 上可能无效，忽略 */
  }
}

/** 脱敏展示 API Key */
function maskApiKey(apiKey) {
  const key = String(apiKey || "").trim();
  if (!key) return "";
  if (key.length <= 8) return "***";
  return `${key.slice(0, 3)}***${key.slice(-4)}`;
}

/** 按优先级解析指定模型的上下文窗口 */
function resolveContextWindowForModel(model, settings = null) {
  const raw = settings || readAiSettingsRaw();
  return resolveContextWindow(model || raw.model, {
    userContextWindow: raw.contextWindow,
    modelContextCache: raw.modelContextWindows,
  });
}

/** 供 GET /api/ai/settings：不含完整 Key */
function getPublicAiSettings() {
  const raw = readAiSettingsRaw();
  const configured = !!raw.apiKey;
  const resolved = resolveContextWindowForModel(raw.model, raw);
  return {
    configured,
    provider: raw.provider,
    baseUrl: raw.baseUrl,
    model: raw.model,
    apiKeyHint: configured ? maskApiKey(raw.apiKey) : "",
    maxToolSteps: raw.maxToolSteps,
    maxToolStepsMin: MIN_MAX_TOOL_STEPS,
    maxToolStepsMax: MAX_MAX_TOOL_STEPS,
    contextWindow: raw.contextWindow,
    contextWindowMin: MIN_CONTEXT_WINDOW,
    contextWindowMax: MAX_CONTEXT_WINDOW,
    resolvedContextWindow: resolved.contextWindow,
    contextWindowSource: resolved.source,
  };
}

/** 供服务端调 LLM：含完整 Key */
function getAiCredentials() {
  const raw = readAiSettingsRaw();
  if (!raw.apiKey) {
    const err = new Error("未配置 API Key");
    err.code = "AI_NOT_CONFIGURED";
    throw err;
  }
  return {
    provider: raw.provider,
    baseUrl: raw.baseUrl.replace(/\/+$/, ""),
    model: raw.model,
    apiKey: raw.apiKey,
    maxToolSteps: raw.maxToolSteps,
  };
}

/**
 * 合并写入配置。apiKey 传空字符串表示保留原 Key（仅改 baseUrl/model）。
 */
function writeAiSettings(partial = {}) {
  const current = readAiSettingsRaw();
  const next = {
    provider: partial.provider != null ? String(partial.provider).trim() : current.provider,
    baseUrl:
      partial.baseUrl != null
        ? String(partial.baseUrl).trim() || DEFAULTS.baseUrl
        : current.baseUrl,
    model:
      partial.model != null ? String(partial.model).trim() || DEFAULTS.model : current.model,
    apiKey: current.apiKey,
    maxToolSteps:
      partial.maxToolSteps != null
        ? parseMaxToolSteps(partial.maxToolSteps)
        : current.maxToolSteps,
    contextWindow:
      partial.contextWindow != null
        ? parseContextWindow(partial.contextWindow)
        : current.contextWindow,
    modelContextWindows:
      partial.modelContextWindows != null
        ? normalizeModelContextWindows(partial.modelContextWindows)
        : current.modelContextWindows,
  };

  if (partial.apiKey != null && String(partial.apiKey).trim()) {
    next.apiKey = String(partial.apiKey).trim();
  }

  writeAiSettingsFile(next);
  return getPublicAiSettings();
}

/**
 * 合并 models API 返回的上下文元数据到本地缓存（不覆盖用户手动 contextWindow）。
 * @param {Record<string, number>} incoming
 */
function mergeModelContextCache(incoming) {
  const patch = normalizeModelContextWindows(incoming);
  if (!Object.keys(patch).length) return readAiSettingsRaw();

  const current = readAiSettingsRaw();
  const next = {
    ...current,
    modelContextWindows: {
      ...current.modelContextWindows,
      ...patch,
    },
  };
  writeAiSettingsFile(next);
  return next;
}

module.exports = {
  SETTINGS_FILE,
  readAiSettingsRaw,
  getPublicAiSettings,
  getAiCredentials,
  writeAiSettings,
  mergeModelContextCache,
  resolveContextWindowForModel,
  maskApiKey,
  parseMaxToolSteps,
  parseContextWindow,
  MIN_MAX_TOOL_STEPS,
  MAX_MAX_TOOL_STEPS,
  MIN_CONTEXT_WINDOW,
  MAX_CONTEXT_WINDOW,
};
