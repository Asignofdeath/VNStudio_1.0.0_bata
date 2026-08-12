/**
 * DialogueHistoryCore — 会话内对话历史（条数上限，不持久化）
 */
(function (global) {
  "use strict";

  const DEFAULT_MAX_ENTRIES = 100;

  class DialogueHistory {
    constructor(options = {}) {
      this.maxEntries = normalizeMaxEntries(options.maxEntries);
      this.entries = [];
      this._seq = 0;
    }

    setMaxEntries(value) {
      this.maxEntries = normalizeMaxEntries(value);
      this._trim();
      return this;
    }

    getMaxEntries() {
      return this.maxEntries;
    }

    push(entry) {
      const item = {
        id: String(++this._seq),
        speaker: String(entry?.speaker ?? ""),
        text: String(entry?.text ?? ""),
        chapterId: String(entry?.chapterId ?? ""),
        line: entry?.line ?? null,
        voiceFile: String(entry?.voiceFile ?? ""),
        voiceName: String(entry?.voiceName ?? ""),
        at: Date.now(),
      };
      this.entries.push(item);
      this._trim();
      return item;
    }

    list() {
      return [...this.entries];
    }

    clear() {
      this.entries = [];
    }

    _trim() {
      while (this.entries.length > this.maxEntries) {
        this.entries.shift();
      }
    }
  }

  function normalizeMaxEntries(value) {
    const n = Number(value);
    if (!Number.isFinite(n) || n < 1) return DEFAULT_MAX_ENTRIES;
    return Math.min(500, Math.floor(n));
  }

  let singleton = null;

  function getHistory(options = {}) {
    if (!singleton) {
      singleton = new DialogueHistory(options);
      return singleton;
    }
    if (options.maxEntries != null) {
      singleton.setMaxEntries(options.maxEntries);
    }
    return singleton;
  }

  function resetHistory(options = {}) {
    singleton = new DialogueHistory(options);
    return singleton;
  }

  global.DialogueHistoryCore = {
    DialogueHistory,
    DEFAULT_MAX_ENTRIES,
    getHistory,
    resetHistory,
    normalizeMaxEntries,
  };
})(typeof window !== "undefined" ? window : globalThis);
