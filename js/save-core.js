/**
 * VNSave — 存档 schema、槽位读写、引擎胶水
 * 浏览器 + Node 共用（不依赖 HTML/DOM）
 *
 * 槽位无数量上限：任意非负整数 slot 均可读写，通过 localStorage 键名扫描发现已有槽位。
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.VNSave = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const SAVE_VERSION = 1;
  /** 自动存档默认槽（约定：0 为快存/自动存，手动存建议从 1 起） */
  const DEFAULT_AUTO_SLOT = 0;
  /** 存档页 UI 单页默认展示槽位数（非上限） */
  const DEFAULT_PAGE_SIZE = 100;
  const SLOT_KEY_PREFIX = "vn_save_slot_";

  let _storage = null;

  function defaultStorage() {
    if (_storage) return _storage;
    if (typeof localStorage !== "undefined") return localStorage;
    return null;
  }

  function setStorageForTest(storage) {
    _storage = storage || null;
  }

  function parseSlotFromKey(key) {
    if (!key || !key.startsWith(SLOT_KEY_PREFIX)) return null;
    const n = Number(key.slice(SLOT_KEY_PREFIX.length));
    if (!Number.isInteger(n) || n < 0) return null;
    return n;
  }

  function slotKey(slot) {
    const n = Number(slot);
    if (!Number.isInteger(n) || n < 0) {
      throw new Error(`无效槽位: ${slot}`);
    }
    return `${SLOT_KEY_PREFIX}${n}`;
  }

  /** 扫描存储中所有已占用的槽位编号（无上限） */
  function discoverSlotNumbers(storage = defaultStorage()) {
    if (!storage) return [];
    const found = new Set();

    if (typeof storage.length === "number" && typeof storage.key === "function") {
      for (let i = 0; i < storage.length; i++) {
        const n = parseSlotFromKey(storage.key(i));
        if (n != null) found.add(n);
      }
      return [...found].sort((a, b) => a - b);
    }

    if (storage instanceof Map) {
      for (const key of storage.keys()) {
        const n = parseSlotFromKey(key);
        if (n != null) found.add(n);
      }
      return [...found].sort((a, b) => a - b);
    }

    return [];
  }

  function isPlainObject(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
  }

  function coerceStepIndex(value) {
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) return 0;
    return Math.trunc(n);
  }

  function clampNumber(value, min, max, fallback) {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  }

  function normalizeRotation(value) {
    let n = Number(value);
    if (!Number.isFinite(n)) return 0;
    while (n > 180) n -= 360;
    while (n < -180) n += 360;
    return n;
  }

  /** 可选镜头姿态（v1 扩展字段；缺省表示 identity，读档时由运行时默认） */
  function normalizeSceneCamera(raw) {
    if (raw == null) return undefined;
    if (!isPlainObject(raw)) return undefined;
    return {
      panX: clampNumber(raw.panX, -1e6, 1e6, 0),
      panY: clampNumber(raw.panY, -1e6, 1e6, 0),
      zoom: clampNumber(raw.zoom, 0.01, 10, 1),
      rotation: normalizeRotation(raw.rotation),
      originX: clampNumber(raw.originX, 0, 100, 50),
      originY: clampNumber(raw.originY, 0, 100, 50),
    };
  }

  function defaultLabel(data) {
    const chapter = String(data?.chapterId || "").trim() || "未知章节";
    const step = coerceStepIndex(data?.stepIndex);
    return `${chapter} · 步骤 ${step}`;
  }

  function slotSummary(slot, data) {
    return {
      slot,
      hasData: !!data,
      label: data?.label || "",
      savedAt: data?.savedAt || "",
      chapterId: data?.chapterId || "",
      stepIndex: data?.stepIndex ?? 0,
    };
  }

  /**
   * 校验并规范化存档对象。非法旧档直接抛错（不做迁移）。
   * @returns {object|null} null 表示空输入
   */
  function normalize(raw) {
    if (raw == null) return null;
    if (!isPlainObject(raw)) {
      throw new Error("存档格式无效");
    }
    if (Number(raw.version) !== SAVE_VERSION) {
      throw new Error(`不支持的存档版本: ${raw.version ?? "无"}`);
    }

    const chapterId = String(raw.chapterId || "").trim();
    if (!chapterId) {
      throw new Error("存档缺少 chapterId");
    }

    const keys = isPlainObject(raw.keys) ? { ...raw.keys } : {};
    const vars = isPlainObject(raw.vars) ? { ...raw.vars } : {};
    const sceneCamera = normalizeSceneCamera(raw.sceneCamera);

    const out = {
      version: SAVE_VERSION,
      savedAt: String(raw.savedAt || new Date().toISOString()),
      slot: raw.slot == null ? undefined : Number(raw.slot),
      chapterId,
      stepIndex: coerceStepIndex(raw.stepIndex),
      keys,
      vars,
      flowNodeId: String(raw.flowNodeId || ""),
      prevConnId: String(raw.prevConnId || ""),
      label: String(raw.label || defaultLabel(raw)),
    };
    if (sceneCamera) out.sceneCamera = sceneCamera;
    if (raw.parallaxEnabled === false) out.parallaxEnabled = false;
    return out;
  }

  function createNew({
    chapterId,
    keys = {},
    vars = {},
    flowNodeId = "",
    prevConnId = "",
    label = "",
    slot,
    sceneCamera,
  } = {}) {
    const id = String(chapterId || "").trim();
    if (!id) throw new Error("createNew 需要 chapterId");

    const draft = {
      version: SAVE_VERSION,
      savedAt: new Date().toISOString(),
      chapterId: id,
      stepIndex: 0,
      keys: isPlainObject(keys) ? { ...keys } : {},
      vars: isPlainObject(vars) ? { ...vars } : {},
      flowNodeId: String(flowNodeId || ""),
      prevConnId: String(prevConnId || ""),
      label: String(label || "").trim() || undefined,
    };
    if (slot != null) draft.slot = Number(slot);
    const cam = normalizeSceneCamera(sceneCamera);
    if (cam) draft.sceneCamera = cam;
    return normalize(draft);
  }

  function fromEngine(engine, meta = {}) {
    if (!engine || typeof engine.getSaveData !== "function") {
      throw new Error("fromEngine 需要 ScriptEngine 实例");
    }
    const raw = engine.getSaveData();
    return normalize({
      ...raw,
      version: SAVE_VERSION,
      savedAt: new Date().toISOString(),
      slot: meta.slot,
      label: meta.label,
    });
  }

  function applyToEngine(save, engine) {
    if (!engine || typeof engine.loadSave !== "function") {
      throw new Error("applyToEngine 需要 ScriptEngine 实例");
    }
    const data = normalize(save);
    engine.loadSave(data);
    return {
      stepIndex: data.stepIndex,
      chapterId: data.chapterId,
    };
  }

  /** 章末/跳转时写入下一章进度，保留 keys/vars/sceneCamera */
  function transitionSave(base, patch = {}) {
    const src = normalize(base);
    const next = {
      ...src,
      version: SAVE_VERSION,
      savedAt: new Date().toISOString(),
      chapterId: patch.chapterId != null ? patch.chapterId : src.chapterId,
      stepIndex: patch.stepIndex != null ? patch.stepIndex : 0,
      keys: patch.keys != null ? patch.keys : src.keys,
      vars: patch.vars != null ? patch.vars : src.vars,
      flowNodeId: patch.flowNodeId != null ? patch.flowNodeId : src.flowNodeId,
      prevConnId: patch.prevConnId != null ? patch.prevConnId : src.prevConnId,
      label: patch.label,
      slot: patch.slot != null ? patch.slot : src.slot,
    };
    if (patch.sceneCamera !== undefined) {
      const cam = normalizeSceneCamera(patch.sceneCamera);
      if (cam) next.sceneCamera = cam;
      else delete next.sceneCamera;
    } else if (src.sceneCamera) {
      next.sceneCamera = src.sceneCamera;
    }
    if (patch.parallaxEnabled !== undefined) {
      if (patch.parallaxEnabled === false) next.parallaxEnabled = false;
      else delete next.parallaxEnabled;
    } else if (src.parallaxEnabled === false) {
      next.parallaxEnabled = false;
    }
    return normalize(next);
  }

  function writeSlot(slot, save, storage = defaultStorage()) {
    const data = normalize(save);
    data.slot = Number(slot);
    if (!storage) throw new Error("localStorage 不可用");
    storage.setItem(slotKey(slot), JSON.stringify(data));
    return data;
  }

  function readSlot(slot, storage = defaultStorage()) {
    if (!storage) return null;
    const raw = storage.getItem(slotKey(slot));
    if (!raw) return null;
    try {
      return normalize(JSON.parse(raw));
    } catch (e) {
      console.warn(`[VNSave] 槽 ${slot} 无效:`, e.message);
      return null;
    }
  }

  function clearSlot(slot, storage = defaultStorage()) {
    if (!storage) return;
    storage.removeItem(slotKey(slot));
  }

  function hasSlot(slot, storage = defaultStorage()) {
    return readSlot(slot, storage) != null;
  }

  /**
   * 列出指定范围内的槽位（含空槽），用于存档页 UI 分页。
   * @param {number} from 起始槽位（含），默认 1（跳过自动存档位 0）
   * @param {number} count 数量，默认 DEFAULT_PAGE_SIZE
   */
  function listSlotRange(from = 1, count = DEFAULT_PAGE_SIZE, storage = defaultStorage()) {
    const start = Math.max(0, Math.trunc(from));
    const n = Math.max(1, Math.trunc(count));
    const out = [];
    for (let i = 0; i < n; i++) {
      const slot = start + i;
      out.push(slotSummary(slot, readSlot(slot, storage)));
    }
    return out;
  }

  /** 仅返回已有存档的槽位（数量无上限） */
  function listSlots(storage = defaultStorage()) {
    return discoverSlotNumbers(storage).map((slot) =>
      slotSummary(slot, readSlot(slot, storage)),
    );
  }

  /** 从 from 起向前扫描，返回第一个空槽（用于手动存档） */
  function findFirstEmptySlot(from = 1, maxScan = 10000, storage = defaultStorage()) {
    const start = Math.max(0, Math.trunc(from));
    const limit = Math.max(1, Math.trunc(maxScan));
    for (let i = 0; i < limit; i++) {
      const slot = start + i;
      if (!hasSlot(slot, storage)) return slot;
    }
    return start + limit;
  }

  function getLatestSlot(storage = defaultStorage()) {
    let best = null;
    for (const slot of discoverSlotNumbers(storage)) {
      const data = readSlot(slot, storage);
      if (!data) continue;
      if (!best || String(data.savedAt) > String(best.savedAt)) {
        best = { slot, ...data };
      }
    }
    return best;
  }

  return {
    SAVE_VERSION,
    DEFAULT_AUTO_SLOT,
    DEFAULT_PAGE_SIZE,
    SLOT_KEY_PREFIX,
    slotKey,
    parseSlotFromKey,
    discoverSlotNumbers,
    normalize,
    createNew,
    fromEngine,
    applyToEngine,
    transitionSave,
    writeSlot,
    readSlot,
    clearSlot,
    hasSlot,
    listSlots,
    listSlotRange,
    findFirstEmptySlot,
    getLatestSlot,
    setStorageForTest,
  };
});
