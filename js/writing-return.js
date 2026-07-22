/**
 * 自由写作 ↔ 工作台：返回笔记上下文与模块导航
 */
(function (global) {
  "use strict";

  const STORAGE_KEY = "vn_writing_return_v1";

  const MODULES = {
    scripts: { page: "script-editor.html", icon: "≡" },
    flow: { page: "flow.html", icon: "◆" },
    resources: { page: "resources-panel.html", icon: "⊞" },
    variables: { page: "variables-panel.html", icon: "†" },
    ui: { page: "ui-editor.html", icon: "◐" },
    "play-ext": { page: "play-panel.html", icon: "⊕" },
    hub: { page: "game-hub.html", icon: "⌂" },
  };

  const UI_SCREEN_IDS = ["game", "title", "save", "settings"];

  function isUiScreenId(screenId) {
    return UI_SCREEN_IDS.includes(String(screenId || "").toLowerCase());
  }

  const COMPACT_BACK_CLASSES = new Set(["flow-back", "se-back", "we-back"]);

  function ensureReturnStyles() {
    if (document.getElementById("writing-return-styles")) return;
    const style = document.createElement("style");
    style.id = "writing-return-styles";
    style.textContent = `
      .writing-return-label {
        font-size: 14px;
        color: #c4a882;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        max-width: min(180px, 28vw);
        flex-shrink: 1;
        min-width: 0;
      }
      .flow-header-left .writing-return-label { color: var(--flow-accent, #c4a882); }
      .se-header-left .writing-return-label { color: var(--vn-accent, #c4a882); }
      .we-header-left .writing-return-label { color: var(--vn-accent, #c4a882); }
    `;
    document.head.appendChild(style);
  }

  function isCompactBackButton(btn) {
    if (!btn) return false;
    if (btn.dataset.writingReturnCompact === "1") return true;
    if (btn.dataset.writingReturnCompact === "0") return false;
    for (const cls of btn.classList) {
      if (COMPACT_BACK_CLASSES.has(cls)) return true;
    }
    return false;
  }

  function ensureReturnLabel(btn) {
    let label = btn.nextElementSibling;
    if (!label?.classList?.contains("writing-return-label")) {
      label = document.createElement("span");
      label.className = "writing-return-label";
      btn.insertAdjacentElement("afterend", label);
    }
    return label;
  }

  function clearReturnLabel(btn) {
    const next = btn?.nextElementSibling;
    if (next?.classList?.contains("writing-return-label")) {
      next.remove();
    }
  }

  function listModules() {
    return Object.entries(MODULES).map(([id, meta]) => ({ id, ...meta }));
  }

  function getModule(id) {
    return MODULES[id] || null;
  }

  function getModuleIcon(id) {
    return MODULES[id]?.icon || "⚒";
  }

  function save(ctx) {
    if (!ctx?.gameId) return;
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(ctx));
    } catch (_) {
      /* ignore */
    }
  }

  function read() {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (!data?.gameId) return null;
      return data;
    } catch (_) {
      return null;
    }
  }

  function clear() {
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch (_) {
      /* ignore */
    }
  }

  function buildWritingEditorUrl(ctx) {
    if (!ctx?.gameId) return "writing-editor.html";
    const q = new URLSearchParams();
    q.set("game", ctx.gameId);
    if (ctx.bookId) q.set("book", ctx.bookId);
    if (ctx.chapterId) q.set("chapter", ctx.chapterId);
    if (ctx.highlight) q.set("highlight", ctx.highlight);
    if (Number.isFinite(ctx.scrollLeft)) q.set("scrollX", String(Math.round(ctx.scrollLeft)));
    if (Number.isFinite(ctx.scrollTop)) q.set("scrollY", String(Math.round(ctx.scrollTop)));
    return `writing-editor.html?${q.toString()}`;
  }

  function modulePageUrl(gameId, moduleId) {
    const mod = getModule(moduleId);
    if (!mod) return null;
    return `${mod.page}?game=${encodeURIComponent(gameId)}`;
  }

  function navigateToModule(gameId, moduleId) {
    const url = modulePageUrl(gameId, moduleId);
    if (!url) return;
    if (typeof GameStore !== "undefined") {
      const game = GameStore.findGame(gameId);
      if (game) GameStore.setNavGame(game);
    }
    location.href = url;
  }

  function buildGameSaveUrl(game, slot) {
    if (!game?.id) return null;
    const page =
      typeof GameStore !== "undefined" ? GameStore.gamePage(game, "game.html") : null;
    if (!page) return null;
    const q = new URLSearchParams();
    q.set("continue", "1");
    q.set("slot", String(slot));
    q.set("game", game.id);
    return `${page}?${q.toString()}`;
  }

  function navigateToGameSave(game, slot) {
    const url = buildGameSaveUrl(game, slot);
    if (!url) return;
    if (typeof GameStore !== "undefined") {
      GameStore.setNavGame(game);
    }
    location.href = url;
  }

  function buildScriptEditorUrl(game, script, line) {
    if (!game?.id || !script) return null;
    const q = new URLSearchParams();
    q.set("game", game.id);
    q.set("script", script);
    const n = Number(line);
    if (Number.isInteger(n) && n > 0) q.set("line", String(n));
    return `script-editor.html?${q.toString()}`;
  }

  function navigateToScript(game, script, line) {
    const url = buildScriptEditorUrl(game, script, line);
    if (!url) return;
    if (typeof GameStore !== "undefined") {
      GameStore.setNavGame(game);
    }
    location.href = url;
  }

  function buildResourcesPanelUrl(gameId, tab, resourceId) {
    if (!gameId) return null;
    const q = new URLSearchParams();
    q.set("game", gameId);
    if (tab && ["sprite", "image", "bgm", "se"].includes(String(tab).toLowerCase())) {
      q.set("tab", String(tab).toLowerCase());
    }
    if (resourceId) q.set("resource", resourceId);
    return `resources-panel.html?${q.toString()}`;
  }

  function navigateToResource(game, tab, resourceId) {
    const url = buildResourcesPanelUrl(game?.id, tab, resourceId);
    if (!url) return;
    if (typeof GameStore !== "undefined") {
      GameStore.setNavGame(game);
    }
    location.href = url;
  }

  function buildUiEditorUrl(gameId, screenId) {
    if (!gameId) return null;
    const q = new URLSearchParams();
    q.set("game", gameId);
    if (screenId && isUiScreenId(screenId)) {
      q.set("screen", String(screenId).toLowerCase());
    }
    return `ui-editor.html?${q.toString()}`;
  }

  function navigateToUi(game, screenId) {
    const url = buildUiEditorUrl(game?.id, screenId);
    if (!url) return;
    if (typeof GameStore !== "undefined") {
      GameStore.setNavGame(game);
    }
    location.href = url;
  }

  function buildFlowEditorUrl(gameId, nodeId) {
    if (!gameId) return null;
    const q = new URLSearchParams();
    q.set("game", gameId);
    if (nodeId) q.set("node", nodeId);
    return `flow.html?${q.toString()}`;
  }

  function navigateToFlow(game, nodeId) {
    const url = buildFlowEditorUrl(game?.id, nodeId);
    if (!url) return;
    if (typeof GameStore !== "undefined") {
      GameStore.setNavGame(game);
    }
    location.href = url;
  }

  function applyBackButton(btn, gameId, fallbackHref, options = {}) {
    if (!btn) return;
    ensureReturnStyles();
    const ctx = read();
    const fallbackLabel = options.fallbackLabel ?? btn.textContent ?? "‹";
    if (!ctx || ctx.gameId !== gameId) {
      btn.href = fallbackHref;
      if (options.fallbackLabel != null) btn.textContent = fallbackLabel;
      btn.removeAttribute("data-writing-return");
      clearReturnLabel(btn);
      return;
    }
    btn.href = buildWritingEditorUrl(ctx);
    btn.dataset.writingReturn = "1";
    const name = ctx.chapterTitle || ctx.bookTitle || "";
    const returnLabel = options.returnLabel || "‹ 笔记";
    if (typeof options.formatLabel === "function") {
      btn.textContent = options.formatLabel(ctx, fallbackLabel);
      clearReturnLabel(btn);
    } else if (isCompactBackButton(btn)) {
      btn.textContent = "‹";
      const label = ensureReturnLabel(btn);
      label.textContent = name || returnLabel.replace(/^‹\s*/, "");
      label.title = name || returnLabel;
    } else if (name) {
      clearReturnLabel(btn);
      btn.textContent = `‹ ${name}`;
    } else {
      clearReturnLabel(btn);
      btn.textContent = returnLabel;
    }
    if (options.title !== false) {
      btn.title = name ? `${returnLabel}: ${name}` : returnLabel;
    }
  }

  function bindModuleBackButton(btn, gameId) {
    if (!btn || !gameId) return;
    const fallbackLabel = btn.textContent.trim() || "‹";
    const fallbackHref = `game-hub.html?game=${encodeURIComponent(gameId)}`;
    let returnLabel = "‹ 笔记";
    if (typeof StudioLocale !== "undefined") {
      returnLabel = StudioLocale.getText("writingEditor.returnToNotesShort") || returnLabel;
    }
    applyBackButton(btn, gameId, fallbackHref, { fallbackLabel, returnLabel });
  }

  global.WritingReturn = {
    STORAGE_KEY,
    MODULES,
    listModules,
    getModule,
    getModuleIcon,
    save,
    read,
    clear,
    buildWritingEditorUrl,
    modulePageUrl,
    navigateToModule,
    buildGameSaveUrl,
    navigateToGameSave,
    buildScriptEditorUrl,
    navigateToScript,
    buildResourcesPanelUrl,
    navigateToResource,
    buildUiEditorUrl,
    navigateToUi,
    buildFlowEditorUrl,
    navigateToFlow,
    clearReturnLabel,
    applyBackButton,
    bindModuleBackButton,
  };
})(window);
