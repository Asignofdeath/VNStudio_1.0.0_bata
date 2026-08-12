/**
 * VNReadLog — 已读台词记录（按游戏 + 章节 + 源行号）
 * 浏览器 + Node 共用
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.VNReadLog = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const KEY_PREFIX = "vn_read_log_";

  let _storage = null;

  function defaultStorage() {
    if (_storage) return _storage;
    if (typeof localStorage !== "undefined") return localStorage;
    return null;
  }

  function setStorageForTest(storage) {
    _storage = storage || null;
  }

  function normalizeGameId(gameId) {
    const id = String(gameId ?? "").trim();
    return id || "default";
  }

  function normalizeChapterId(chapterId) {
    return String(chapterId ?? "").trim();
  }

  function normalizeLine(line) {
    const n = Number(line);
    if (!Number.isFinite(n) || n < 1) return null;
    return Math.trunc(n);
  }

  function makeEntryKey(chapterId, line) {
    const ch = normalizeChapterId(chapterId);
    const ln = normalizeLine(line);
    if (!ch || ln == null) return null;
    return `${ch}:${ln}`;
  }

  function storageKey(gameId) {
    return `${KEY_PREFIX}${normalizeGameId(gameId)}`;
  }

  function readSet(gameId, storage = defaultStorage()) {
    if (!storage) return new Set();
    const raw = storage.getItem(storageKey(gameId));
    if (!raw) return new Set();
    try {
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return new Set();
      return new Set(parsed.filter((k) => typeof k === "string" && k.includes(":")));
    } catch {
      return new Set();
    }
  }

  function writeSet(gameId, set, storage = defaultStorage()) {
    if (!storage) return;
    const keys = [...set].sort();
    storage.setItem(storageKey(gameId), JSON.stringify(keys));
  }

  function isRead(gameId, chapterId, line, storage = defaultStorage()) {
    const key = makeEntryKey(chapterId, line);
    if (!key) return false;
    return readSet(gameId, storage).has(key);
  }

  function markRead(gameId, chapterId, line, storage = defaultStorage()) {
    const key = makeEntryKey(chapterId, line);
    if (!key) return false;
    const set = readSet(gameId, storage);
    if (set.has(key)) return false;
    set.add(key);
    writeSet(gameId, set, storage);
    return true;
  }

  function clearGame(gameId, storage = defaultStorage()) {
    if (!storage) return;
    storage.removeItem(storageKey(gameId));
  }

  return {
    KEY_PREFIX,
    normalizeGameId,
    makeEntryKey,
    isRead,
    markRead,
    clearGame,
    readSet,
    setStorageForTest,
  };
});
