/**
 * AI 提供商代理 — OpenAI 兼容接口（测试连接等）。
 */
const OpenAI = require("openai");

const TEST_TIMEOUT_MS = 30_000;

function createClient(credentials, timeoutMs = TEST_TIMEOUT_MS) {
  const baseURL = String(credentials?.baseUrl || "").replace(/\/+$/, "");
  const apiKey = String(credentials?.apiKey || "").trim();
  return new OpenAI({ apiKey, baseURL, timeout: timeoutMs });
}

/**
 * 发送最小 chat 请求，验证 Key / baseUrl / model 是否可用。
 * @param {{ baseUrl: string, apiKey: string, model: string }} credentials
 */
async function testConnection(credentials) {
  const baseURL = String(credentials?.baseUrl || "").replace(/\/+$/, "");
  const apiKey = String(credentials?.apiKey || "").trim();
  const model = String(credentials?.model || "").trim();

  if (!baseURL || !apiKey || !model) {
    return { ok: false, error: "缺少 baseUrl、apiKey 或 model" };
  }

  const client = createClient(credentials);

  const started = Date.now();
  try {
    await client.chat.completions.create({
      model,
      messages: [{ role: "user", content: "ping" }],
      max_tokens: 5,
    });
    return { ok: true, latencyMs: Date.now() - started };
  } catch (e) {
    const message = e?.message || String(e);
    return { ok: false, error: message, latencyMs: Date.now() - started };
  }
}

/** 过滤明显非对话用途的模型 id */
function filterChatModelIds(ids) {
  return ids.filter((id) => {
    const l = String(id).toLowerCase();
    return !/(embed|embedding|tts|whisper|dall-e|moderation|transcribe|realtime|audio|vision-preview)/.test(
      l,
    );
  });
}

/**
 * 从 OpenAI 兼容 models 条目提取上下文长度（各厂商字段名不统一）。
 * @param {object} model
 * @returns {number|null}
 */
function extractContextLengthFromModelMeta(model) {
  if (!model || typeof model !== "object") return null;

  const pick = (value) => {
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0 || n > 10_000_000) return null;
    return Math.floor(n);
  };

  const directKeys = [
    "context_length",
    "max_model_len",
    "max_context_length",
    "context_window",
  ];
  for (const key of directKeys) {
    const n = pick(model[key]);
    if (n) return n;
  }

  for (const nested of [model.capabilities, model.metadata, model.config]) {
    if (!nested || typeof nested !== "object") continue;
    for (const key of directKeys) {
      const n = pick(nested[key]);
      if (n) return n;
    }
  }

  return null;
}

/**
 * 拉取 OpenAI 兼容 /v1/models 列表。
 * @param {{ baseUrl: string, apiKey: string }} credentials
 */
async function listModels(credentials) {
  const baseURL = String(credentials?.baseUrl || "").replace(/\/+$/, "");
  const apiKey = String(credentials?.apiKey || "").trim();

  if (!baseURL || !apiKey) {
    return { ok: false, error: "缺少 baseUrl 或 apiKey" };
  }

  const client = createClient(credentials);

  try {
    const response = await client.models.list();
    const raw = Array.isArray(response?.data) ? response.data : [];

    const modelDetails = [];
    const contextWindows = {};

    for (const item of raw) {
      const id = item?.id;
      if (!id) continue;
      const contextWindow = extractContextLengthFromModelMeta(item);
      modelDetails.push({ id, contextWindow });
      if (contextWindow) contextWindows[id] = contextWindow;
    }

    const models = filterChatModelIds(modelDetails.map((item) => item.id)).sort((a, b) =>
      a.localeCompare(b),
    );

    if (!models.length) {
      return { ok: false, error: "未获取到可用模型（接口可能不支持 models 列表）" };
    }

    return { ok: true, models, modelDetails, contextWindows };
  } catch (e) {
    const message = e?.message || String(e);
    return { ok: false, error: message };
  }
}

module.exports = {
  createClient,
  testConnection,
  listModels,
  extractContextLengthFromModelMeta,
};
