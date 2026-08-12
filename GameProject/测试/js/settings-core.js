/**
 * VNSettings — 游戏设置 schema、持久化、运行时应用
 * 浏览器 + Node 共用（不依赖 HTML/DOM）
 *
 * 持久化字段：locale / bgmVolume / seVolume / textSpeed
 * 会话态字段（不进 localStorage）：autoMode / skipMode
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.VNSettings = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const SETTINGS_VERSION = 3;
  const STORAGE_KEY = "vn_settings";

  const SUPPORTED_LOCALES = ["zh", "en", "ja", "ru"];
  const DEFAULT_LOCALE = "zh";

  const SKIP_MODES = ["off", "all", "read"];
  const DEFAULT_SKIP_MODE = "off";

  const DEFAULT_BGM_VOLUME = 80;
  const DEFAULT_SE_VOLUME = 80;
  const DEFAULT_TEXT_SPEED = 5;

  const TEXT_SPEED_MIN = 1;
  const TEXT_SPEED_MAX = 10;

  let _storage = null;
  let _session = {
    autoMode: false,
    skipMode: DEFAULT_SKIP_MODE,
  };

  function defaultStorage() {
    if (_storage) return _storage;
    if (typeof localStorage !== "undefined") return localStorage;
    return null;
  }

  function defaultSession() {
    return {
      autoMode: false,
      skipMode: DEFAULT_SKIP_MODE,
    };
  }

  function resetSession() {
    _session = defaultSession();
  }

  function setStorageForTest(storage) {
    _storage = storage || null;
    resetSession();
  }

  function clampInt(value, min, max, fallback) {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, Math.trunc(n)));
  }

  function resolveLocale(raw) {
    const loc = String(raw ?? "").trim();
    return SUPPORTED_LOCALES.includes(loc) ? loc : DEFAULT_LOCALE;
  }

  function resolveSkipMode(raw) {
    const mode = String(raw ?? "").trim();
    return SKIP_MODES.includes(mode) ? mode : DEFAULT_SKIP_MODE;
  }

  function defaultPersisted() {
    return {
      version: SETTINGS_VERSION,
      locale: DEFAULT_LOCALE,
      bgmVolume: DEFAULT_BGM_VOLUME,
      seVolume: DEFAULT_SE_VOLUME,
      textSpeed: DEFAULT_TEXT_SPEED,
    };
  }

  function defaultSettings() {
    return {
      ...defaultPersisted(),
      ...defaultSession(),
    };
  }

  /**
   * 仅校验持久化字段。非法旧数据直接抛错（不做迁移）。
   * 磁盘上遗留的 autoMode / skipMode 一律忽略。
   */
  function normalizePersisted(raw) {
    if (raw == null) return defaultPersisted();
    if (typeof raw !== "object" || Array.isArray(raw)) {
      throw new Error("设置格式无效");
    }
    if (Number(raw.version) !== SETTINGS_VERSION) {
      throw new Error(`不支持的设置版本: ${raw.version ?? "无"}`);
    }
    return {
      version: SETTINGS_VERSION,
      locale: resolveLocale(raw.locale),
      bgmVolume: clampInt(raw.bgmVolume, 0, 100, DEFAULT_BGM_VOLUME),
      seVolume: clampInt(raw.seVolume, 0, 100, DEFAULT_SE_VOLUME),
      textSpeed: clampInt(raw.textSpeed, TEXT_SPEED_MIN, TEXT_SPEED_MAX, DEFAULT_TEXT_SPEED),
    };
  }

  /**
   * 校验完整设置（含会话态）。用于 write/patch 入参规范化。
   */
  function normalize(raw) {
    if (raw == null) return defaultSettings();
    const persisted = normalizePersisted(raw);
    return {
      ...persisted,
      autoMode: raw.autoMode === true,
      skipMode: resolveSkipMode(raw.skipMode),
    };
  }

  function readPersisted(storage = defaultStorage()) {
    if (!storage) return defaultPersisted();
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return defaultPersisted();
    try {
      return normalizePersisted(JSON.parse(raw));
    } catch (e) {
      console.warn("[VNSettings] 读取失败，使用默认值:", e.message);
      return defaultPersisted();
    }
  }

  function read(storage = defaultStorage()) {
    return {
      ...readPersisted(storage),
      autoMode: _session.autoMode === true,
      skipMode: resolveSkipMode(_session.skipMode),
    };
  }

  function write(settings, storage = defaultStorage()) {
    const data = normalize(settings);
    _session.autoMode = data.autoMode;
    _session.skipMode = data.skipMode;
    if (!storage) throw new Error("localStorage 不可用");
    // 只落盘持久化字段，顺带清掉历史遗留的 autoMode / skipMode
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: data.version,
        locale: data.locale,
        bgmVolume: data.bgmVolume,
        seVolume: data.seVolume,
        textSpeed: data.textSpeed,
      }),
    );
    return data;
  }

  function patch(partial, storage = defaultStorage()) {
    const cur = read(storage);
    return write({ ...cur, ...partial }, storage);
  }

  /** 0–100 百分比 → 0–1 音量增益 */
  function volumeToGain(percent) {
    return clampInt(percent, 0, 100, DEFAULT_BGM_VOLUME) / 100;
  }

  /**
   * 文字速度档位 → 每字延迟（毫秒），供打字机效果使用。
   * 1 最慢，10 最快；10 时为 0（即时显示）。
   */
  function textSpeedToCharDelayMs(textSpeed) {
    const speed = clampInt(textSpeed, TEXT_SPEED_MIN, TEXT_SPEED_MAX, DEFAULT_TEXT_SPEED);
    if (speed >= TEXT_SPEED_MAX) return 0;
    return Math.round(120 - (speed - 1) * 12);
  }

  function applyToAudio(audio, settings) {
    if (!audio) return normalize(settings);
    const cfg = normalize(settings);
    if (audio.bgmEl) {
      audio.bgmEl.volume = volumeToGain(cfg.bgmVolume);
    }
    if (typeof audio.seVolumeGain === "number") {
      audio.seVolumeGain = volumeToGain(cfg.seVolume);
    } else {
      audio.seVolumeGain = volumeToGain(cfg.seVolume);
    }
    for (const el of audio.seEls || []) {
      if (el) el.volume = volumeToGain(cfg.seVolume);
    }
    return cfg;
  }

  function isSkipActive(settings) {
    const cfg = normalize(settings);
    return cfg.skipMode !== "off";
  }

  function isAutoActive(settings) {
    const cfg = normalize(settings);
    return cfg.autoMode === true;
  }

  return {
    SETTINGS_VERSION,
    STORAGE_KEY,
    SUPPORTED_LOCALES,
    DEFAULT_LOCALE,
    SKIP_MODES,
    DEFAULT_SKIP_MODE,
    DEFAULT_BGM_VOLUME,
    DEFAULT_SE_VOLUME,
    DEFAULT_TEXT_SPEED,
    TEXT_SPEED_MIN,
    TEXT_SPEED_MAX,
    defaultSettings,
    normalize,
    normalizePersisted,
    read,
    write,
    patch,
    volumeToGain,
    textSpeedToCharDelayMs,
    applyToAudio,
    isSkipActive,
    isAutoActive,
    resolveSkipMode,
    setStorageForTest,
    resetSession,
    resolveLocale,
  };
});
