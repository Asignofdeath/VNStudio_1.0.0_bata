/**
 * GameApi — 用户脚本 / 官方 UI 共用的能力门面
 *
 * ctx.screen  → overlay open/close（ScreenRuntime）
 * ctx.save    → 存档槽（VNSave）
 * ctx.settings → 设置读写（VNSettings）
 *
 * 宿主可通过 mount options 注入：
 *   openScreen / closeScreen / getOpenOverlayId
 *   getEngine / getAudio（可选，供读档进引擎、应用音量）
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root) root.GameApi = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function getVNSave() {
    return typeof globalThis !== "undefined" ? globalThis.VNSave || null : null;
  }

  function getVNSettings() {
    return typeof globalThis !== "undefined" ? globalThis.VNSettings || null : null;
  }

  function ScreenApi(host) {
    this._host = host && typeof host === "object" ? host : {};
  }

  ScreenApi.prototype.open = function open(overlayId) {
    const id = String(overlayId ?? "").trim();
    if (!id) return;
    if (typeof this._host.openScreen === "function") {
      return this._host.openScreen(id);
    }
    console.warn("[GameApi.screen] openScreen 未注入");
  };

  ScreenApi.prototype.close = function close(overlayId) {
    if (typeof this._host.closeScreen === "function") {
      return this._host.closeScreen(overlayId);
    }
    console.warn("[GameApi.screen] closeScreen 未注入");
  };

  ScreenApi.prototype.current = function current() {
    if (typeof this._host.getOpenOverlayId === "function") {
      return this._host.getOpenOverlayId();
    }
    return null;
  };

  function SaveApi(host) {
    this._host = host && typeof host === "object" ? host : {};
  }

  SaveApi.prototype._core = function _core() {
    const core = getVNSave();
    if (!core) {
      console.warn("[GameApi.save] VNSave 未加载");
      return null;
    }
    return core;
  };

  SaveApi.prototype.listSlots = function listSlots() {
    const core = this._core();
    return core ? core.listSlots() : [];
  };

  SaveApi.prototype.listSlotRange = function listSlotRange(from, count) {
    const core = this._core();
    return core ? core.listSlotRange(from, count) : [];
  };

  SaveApi.prototype.hasSlot = function hasSlot(slot) {
    const core = this._core();
    return core ? !!core.hasSlot(slot) : false;
  };

  SaveApi.prototype.readSlot = function readSlot(slot) {
    const core = this._core();
    return core ? core.readSlot(slot) : null;
  };

  SaveApi.prototype.writeSlot = function writeSlot(slot, save) {
    const core = this._core();
    if (!core) return false;
    return core.writeSlot(slot, save);
  };

  SaveApi.prototype.clearSlot = function clearSlot(slot) {
    const core = this._core();
    if (!core) return false;
    return core.clearSlot(slot);
  };

  SaveApi.prototype.findFirstEmptySlot = function findFirstEmptySlot(from, maxScan) {
    const core = this._core();
    return core ? core.findFirstEmptySlot(from, maxScan) : null;
  };

  SaveApi.prototype.getLatestSlot = function getLatestSlot() {
    const core = this._core();
    return core ? core.getLatestSlot() : null;
  };

  SaveApi.prototype.createNew = function createNew(meta) {
    const core = this._core();
    return core ? core.createNew(meta || {}) : null;
  };

  /** 从当前引擎快照生成存档数据（需宿主 getEngine） */
  SaveApi.prototype.fromEngine = function fromEngine(meta) {
    const core = this._core();
    if (!core) return null;
    const engine =
      typeof this._host.getEngine === "function" ? this._host.getEngine() : null;
    if (!engine) {
      console.warn("[GameApi.save] fromEngine 需要宿主 getEngine()");
      return null;
    }
    return core.fromEngine(engine, meta || {});
  };

  /** 将存档应用到引擎（需宿主 getEngine） */
  SaveApi.prototype.applyToEngine = function applyToEngine(save) {
    const core = this._core();
    if (!core) return null;
    const engine =
      typeof this._host.getEngine === "function" ? this._host.getEngine() : null;
    if (!engine) {
      console.warn("[GameApi.save] applyToEngine 需要宿主 getEngine()");
      return null;
    }
    return core.applyToEngine(save, engine);
  };

  /**
   * 读档并应用到引擎：readSlot + applyToEngine。
   * @returns {object|null} apply 结果或 null
   */
  SaveApi.prototype.loadSlot = function loadSlot(slot) {
    const save = this.readSlot(slot);
    if (!save) return null;
    return this.applyToEngine(save);
  };

  /**
   * 从引擎写入槽位：fromEngine + writeSlot。
   * @returns {boolean}
   */
  SaveApi.prototype.saveSlot = function saveSlot(slot, meta) {
    const save = this.fromEngine(meta);
    if (!save) return false;
    return !!this.writeSlot(slot, save);
  };

  function SettingsApi(host) {
    this._host = host && typeof host === "object" ? host : {};
  }

  SettingsApi.prototype._core = function _core() {
    const core = getVNSettings();
    if (!core) {
      console.warn("[GameApi.settings] VNSettings 未加载");
      return null;
    }
    return core;
  };

  SettingsApi.prototype.read = function read() {
    const core = this._core();
    return core ? core.read() : null;
  };

  SettingsApi.prototype.write = function write(settings) {
    const core = this._core();
    if (!core) return null;
    return core.write(settings);
  };

  SettingsApi.prototype.patch = function patch(partial) {
    const core = this._core();
    if (!core) return null;
    return core.patch(partial || {});
  };

  SettingsApi.prototype.applyToAudio = function applyToAudio(audio) {
    const core = this._core();
    if (!core) return null;
    const target =
      audio != null
        ? audio
        : typeof this._host.getAudio === "function"
          ? this._host.getAudio()
          : null;
    if (!target) {
      console.warn("[GameApi.settings] applyToAudio 需要 audio 或宿主 getAudio()");
      return null;
    }
    const cfg = this.read();
    return core.applyToAudio(target, cfg);
  };

  SettingsApi.prototype.isSkipActive = function isSkipActive(settings) {
    const core = this._core();
    return core ? core.isSkipActive(settings != null ? settings : this.read()) : false;
  };

  SettingsApi.prototype.isAutoActive = function isAutoActive(settings) {
    const core = this._core();
    return core ? core.isAutoActive(settings != null ? settings : this.read()) : false;
  };

  /**
   * 根据宿主选项创建挂到 ctx 上的门面实例。
   * @param {object} [host] mount options（openScreen / getEngine / …）
   * @returns {{ screen: ScreenApi, save: SaveApi, settings: SettingsApi }}
   */
  function createFacades(host) {
    const h = host && typeof host === "object" ? host : {};
    return {
      screen: new ScreenApi(h),
      save: new SaveApi(h),
      settings: new SettingsApi(h),
    };
  }

  /**
   * 把门面挂到已有 ctx 上（会覆盖同名字段）。
   * @param {object} ctx
   * @param {object} [host]
   * @returns {object} ctx
   */
  function attachToCtx(ctx, host) {
    if (!ctx || typeof ctx !== "object") return ctx;
    const facades = createFacades(host);
    ctx.screen = facades.screen;
    ctx.save = facades.save;
    ctx.settings = facades.settings;
    return ctx;
  }

  return {
    ScreenApi,
    SaveApi,
    SettingsApi,
    createFacades,
    attachToCtx,
  };
});
