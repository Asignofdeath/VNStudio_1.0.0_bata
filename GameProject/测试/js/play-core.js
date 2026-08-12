/**

 * 玩法扩展 manifest — 浏览器 + Node 共用。

 * 薄兼容层：委托 ExtensionCore，保留 { version, plays } 旧 API。

 */

(function (root, factory) {

  const api = factory();

  if (typeof module === "object" && module.exports) {

    module.exports = api;

  } else {

    root.PlayCore = api;

  }

})(typeof globalThis !== "undefined" ? globalThis : this, function () {

  "use strict";



  const ExtensionCore =

    typeof require === "function"

      ? require("./extension-core.js")

      : typeof globalThis !== "undefined" && globalThis.ExtensionCore

        ? globalThis.ExtensionCore

        : null;



  if (!ExtensionCore) {

    throw new Error("PlayCore 依赖 ExtensionCore");

  }



  const PLAY_VERSION = ExtensionCore.EXTENSION_VERSION;



  function defaultManifest() {

    return ExtensionCore.toLegacyPlayManifest(ExtensionCore.defaultManifest());

  }



  /** 兼容旧 play-manifest 单条归一化 */

  function normalizePlay(raw) {

    const legacy = ExtensionCore.fromLegacyPlayManifest({ version: PLAY_VERSION, plays: [raw] });

    return ExtensionCore.getPlayById(legacy, raw?.id);

  }



  /**

   * 归一化 manifest：支持新 extensions 格式与旧 plays 格式。

   * 返回值恒为 { version, plays } 供 PlayUI 等旧消费者使用。

   */

  function normalizeManifest(raw) {

    if (!raw || typeof raw !== "object") return defaultManifest();

    if (Array.isArray(raw.extensions)) {

      return ExtensionCore.toLegacyPlayManifest(ExtensionCore.normalizeManifest(raw));

    }

    return ExtensionCore.toLegacyPlayManifest(ExtensionCore.fromLegacyPlayManifest(raw));

  }



  function getPlayById(manifest, playId) {

    if (Array.isArray(manifest?.extensions)) {

      return ExtensionCore.getPlayById(manifest, playId);

    }

    const id = String(playId ?? "").trim();

    if (!id) return null;

    return (manifest?.plays || []).find((play) => play.id === id) || null;

  }



  function listPlayIds(manifest) {

    if (Array.isArray(manifest?.extensions)) {

      return ExtensionCore.listPlayIds(manifest);

    }

    return (manifest?.plays || []).map((play) => play.id).filter(Boolean);

  }



  return {

    PLAY_VERSION,

    defaultManifest,

    normalizePlay,

    normalizeManifest,

    getPlayById,

    listPlayIds,

  };

});

