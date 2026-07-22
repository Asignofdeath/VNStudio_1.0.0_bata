/**
 * 游戏项目存储（本地多页面共享）
 * - 默认数据来自 games-registry.js
 * - localStorage 作同页缓存
 * - 跨页跳转用 window.name 传递当前游戏
 */
(function (global) {
  "use strict";

  const STORAGE_KEY = "vn_games_registry_v1";
  const NAV_KEY = "vn_nav_game";

  function defaultRegistry() {
    if (Array.isArray(global.VN_GAMES_REGISTRY)) {
      return JSON.parse(JSON.stringify(global.VN_GAMES_REGISTRY));
    }
    return [];
  }

  function loadRegistry() {
    const defaults = defaultRegistry();
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaults;
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed) || parsed.length === 0) return defaults;
      return parsed;
    } catch {
      return defaults;
    }
  }

  function saveRegistry(games) {
    const toSave = games.map((g) => {
      const { selected, ...rest } = g;
      return rest;
    });
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(toSave));
    } catch (e) {
      console.warn("[GameStore] localStorage 保存失败:", e);
    }
    return toSave;
  }

  function findGame(id) {
    if (!id) return null;
    const games = loadRegistry();
    return games.find((g) => g.id === id) || null;
  }

  function setNavGame(game) {
    try {
      window.name = JSON.stringify({ [NAV_KEY]: game });
    } catch (e) {
      console.warn("[GameStore] window.name 写入失败:", e);
    }
    try {
      sessionStorage.setItem("vn_active_game", game.id);
    } catch { /* ignore */ }
  }

  function getNavGame(expectedId) {
    try {
      const raw = window.name;
      if (raw) {
        const data = JSON.parse(raw);
        const game = data[NAV_KEY];
        if (game && (!expectedId || game.id === expectedId)) return game;
      }
    } catch { /* ignore */ }

    try {
      const id = sessionStorage.getItem("vn_active_game");
      if (id && (!expectedId || id === expectedId)) {
        return findGame(id);
      }
    } catch { /* ignore */ }

    return null;
  }

  function resolveGame(explicitId) {
    const id =
      explicitId ||
      new URLSearchParams(location.search).get("game") ||
      sessionStorage.getItem("vn_active_game");

    if (!id) return null;

    let game = findGame(id);
    if (game) return game;

    game = getNavGame(id);
    if (game) {
      const games = loadRegistry();
      if (!games.some((g) => g.id === game.id)) {
        games.push(game);
        saveRegistry(games);
      }
      return game;
    }

    return null;
  }

  function navigateTo(game, page) {
    setNavGame(game);
    location.href = `${page}?game=${encodeURIComponent(game.id)}`;
  }

  function openGame(game, page) {
    setNavGame(game);
    location.href = gamePage(game, page);
  }

  function normalizeRoot(root) {
    if (!root || root === ".") return ".";
    return String(root).replace(/\/$/, "");
  }

  function gameRoot(game) {
    return normalizeRoot(game?.root);
  }

  function gameFolder(game) {
    if (!game) return null;
    const explicit = String(game.folder || "").trim();
    if (explicit) return explicit;
    const root = String(game.root || "").replace(/\\/g, "/");
    const m = root.match(/(?:^|\/)GameProject\/([^/]+)\/?$/i);
    return m ? decodeURIComponent(m[1]) : null;
  }

  function gamePage(game, page) {
    const root = gameRoot(game);
    const p = page || "index.html";
    return root === "." ? p : `${root}/${p}`;
  }

  global.GameStore = {
    STORAGE_KEY,
    loadRegistry,
    saveRegistry,
    findGame,
    resolveGame,
    setNavGame,
    navigateTo,
    openGame,
    gameRoot,
    gameFolder,
    gamePage,
  };
})(window);
