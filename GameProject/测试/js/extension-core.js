/**
 * 项目级运行时扩展 manifest — 浏览器 + Node 共用。
 * 已实现 type：play、script、command、hud。
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.ExtensionCore = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const EXTENSION_VERSION = 1;

  const EXTENSION_TYPES = {
    PLAY: "play",
    COMMAND: "command",
    HUD: "hud",
    SCRIPT: "script",
  };

  const IMPLEMENTED_TYPES = new Set([
    EXTENSION_TYPES.PLAY,
    EXTENSION_TYPES.SCRIPT,
    EXTENSION_TYPES.COMMAND,
    EXTENSION_TYPES.HUD,
  ]);

  const ID_PATTERN = /^[a-z][a-z0-9-]*$/;

  function trim(value) {
    return String(value ?? "").trim();
  }

  function normalizeEntryPath(entry) {
    const p = trim(entry).replace(/\\/g, "/");
    if (!p) return null;
    if (p.includes("..")) return null;
    return p;
  }

  function normalizeStringList(list) {
    if (!Array.isArray(list)) return [];
    return list.map(trim).filter((item) => item && ID_PATTERN.test(item));
  }

  function defaultManifest() {
    return { version: EXTENSION_VERSION, extensions: [] };
  }

  /**
   * 单条扩展归一化；非法条目返回 null。
   * @param {object} raw
   */
  function normalizeExtension(raw) {
    if (!raw || typeof raw !== "object") return null;

    const id = trim(raw.id);
    const type = trim(raw.type) || EXTENSION_TYPES.PLAY;
    const name = trim(raw.name) || id;

    if (!id || !ID_PATTERN.test(id)) return null;
    if (!IMPLEMENTED_TYPES.has(type)) {
      if (typeof console !== "undefined" && console.warn) {
        console.warn(`[extension] type "${type}" 尚未实现，已忽略: ${id}`);
      }
      return null;
    }

    if (type === EXTENSION_TYPES.PLAY) {
      const entry = normalizeEntryPath(raw.entry);
      if (!entry) return null;
      const uiKit = raw.uiKit !== false;
      return {
        id,
        type,
        name,
        entry,
        resultVars: normalizeStringList(raw.resultVars),
        uiKit,
      };
    }

    if (type === EXTENSION_TYPES.SCRIPT) {
      const entry = normalizeEntryPath(raw.entry);
      if (!entry) return null;
      return {
        id,
        type,
        name,
        entry,
        commands: normalizeStringList(raw.commands),
      };
    }

    if (type === EXTENSION_TYPES.COMMAND) {
      return { id, type, name };
    }

    if (type === EXTENSION_TYPES.HUD) {
      const action = trim(raw.action);
      if (!action || !ID_PATTERN.test(action)) return null;
      const label = trim(raw.label) || name;
      return { id, type, name, label, action };
    }

    return null;
  }

  function normalizeManifest(raw) {
    if (!raw || typeof raw !== "object") return defaultManifest();
    const version = Number(raw.version) || EXTENSION_VERSION;
    const extensions = Array.isArray(raw.extensions)
      ? raw.extensions.map(normalizeExtension).filter(Boolean)
      : [];
    return { version, extensions };
  }

  function fromLegacyPlayManifest(legacy) {
    if (!legacy || typeof legacy !== "object") return defaultManifest();
    const version = Number(legacy.version) || EXTENSION_VERSION;
    const plays = Array.isArray(legacy.plays) ? legacy.plays : [];

    const extensions = plays
      .map((raw) => {
        if (!raw || typeof raw !== "object") return null;
        const id = trim(raw.id);
        const name = trim(raw.name) || id;
        const entry = normalizeEntryPath(raw.entry);
        if (!id || !entry) return null;
        return {
          id,
          type: EXTENSION_TYPES.PLAY,
          name,
          entry,
          resultVars: normalizeStringList(raw.resultVars),
        };
      })
      .filter(Boolean);

    return { version, extensions };
  }

  function toLegacyPlayManifest(manifest) {
    const version = manifest?.version || EXTENSION_VERSION;
    const plays = listByType(manifest, EXTENSION_TYPES.PLAY).map((ext) => ({
      id: ext.id,
      name: ext.name,
      entry: ext.entry,
      resultVars: ext.resultVars || [],
    }));
    return { version, plays };
  }

  function listByType(manifest, type) {
    const wanted = trim(type);
    if (!wanted) return [];
    return (manifest?.extensions || []).filter((ext) => ext.type === wanted);
  }

  function listPlayIds(manifest) {
    return listByType(manifest, EXTENSION_TYPES.PLAY).map((ext) => ext.id).filter(Boolean);
  }

  /**
   * 编译期校验：manifest 声明的扩展指令 id（script.commands + type:command）。
   * @param {object} manifest
   */
  function listExtensionCommandIds(manifest) {
    const ids = new Set();
    for (const ext of manifest?.extensions || []) {
      if (ext.type === EXTENSION_TYPES.COMMAND) {
        ids.add(ext.id);
      }
      if (ext.type === EXTENSION_TYPES.SCRIPT && Array.isArray(ext.commands)) {
        for (const cmdId of ext.commands) {
          if (cmdId) ids.add(cmdId);
        }
      }
    }
    return [...ids];
  }

  function getExtensionById(manifest, id) {
    const wanted = trim(id);
    if (!wanted) return null;
    return (manifest?.extensions || []).find((ext) => ext.id === wanted) || null;
  }

  function getPlayById(manifest, playId) {
    const ext = getExtensionById(manifest, playId);
    if (!ext || ext.type !== EXTENSION_TYPES.PLAY) return null;
    return {
      id: ext.id,
      name: ext.name,
      entry: ext.entry,
      resultVars: ext.resultVars || [],
    };
  }

  return {
    EXTENSION_VERSION,
    EXTENSION_TYPES,
    IMPLEMENTED_TYPES,
    defaultManifest,
    normalizeExtension,
    normalizeManifest,
    fromLegacyPlayManifest,
    toLegacyPlayManifest,
    listByType,
    listPlayIds,
    listExtensionCommandIds,
    getExtensionById,
    getPlayById,
    normalizeEntryPath,
  };
});
