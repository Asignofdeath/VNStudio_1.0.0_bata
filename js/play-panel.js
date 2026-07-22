(function () {
  "use strict";

  const params = new URLSearchParams(location.search);
  let game = null;
  let manifest = ExtensionCore.defaultManifest();

  const els = {
    btnBack: document.getElementById("btn-back"),
    pageTitle: document.getElementById("page-title"),
    pageSubtitle: document.getElementById("page-subtitle"),
    hint: document.getElementById("page-hint"),
    godotNote: document.getElementById("page-godot-note"),
    listHost: document.getElementById("list-host"),
    statusLine: document.getElementById("status-line"),
  };

  function t(key, vars) {
    if (typeof StudioLocale === "undefined") return "";
    const path = key.startsWith("play.") ? key : `play.${key}`;
    return StudioLocale.getText(path, vars);
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function setStatus(text) {
    els.statusLine.textContent = text || "";
  }

  function playUrl(entry) {
    if (!game?.folder || !entry) return "#";
    return `${ProjectLoader.projectPath(game.folder)}/${entry}`;
  }

  function scriptExample(play) {
    const scoreVar = play.resultVars?.[0] || "";
    const scoreSuffix = scoreVar ? ` — 分数变量：${scoreVar}` : "";
    return `[玩法开始：${play.id}${scoreSuffix}]\n…\n[玩法结束：${play.id}${scoreSuffix}]`;
  }

  function renderList() {
    const plays = ExtensionCore.listByType(manifest, "play");
    if (!plays.length) {
      els.listHost.innerHTML = `<div class="pp-empty">${t("empty")}</div>`;
      return;
    }

    els.listHost.innerHTML = `<div class="pp-list">${plays
      .map((play) => {
        const example = scriptExample(play);
        const vars = (play.resultVars || []).join("、") || "—";
        return `
          <article class="pp-card">
            <div class="pp-card-head">
              <div class="pp-card-name">${escapeHtml(play.name || play.id)}</div>
              <div class="pp-card-id">${escapeHtml(play.id)}</div>
            </div>
            <p class="pp-card-desc">${escapeHtml(t("card.entry", { entry: play.entry }))}</p>
            <p class="pp-card-meta"><strong>${escapeHtml(t("card.resultVars"))}</strong> ${escapeHtml(vars)}</p>
            <p class="pp-card-meta"><strong>${escapeHtml(t("card.script"))}</strong> <code>${escapeHtml(example)}</code></p>
            <div class="pp-card-actions">
              <a class="pp-btn pp-btn-primary" href="${escapeHtml(playUrl(play.entry))}" target="_blank" rel="noopener">${escapeHtml(t("card.preview"))}</a>
            </div>
          </article>`;
      })
      .join("")}</div>`;
  }

  function applyPlayLabels() {
    if (typeof StudioLocale === "undefined") return;
    StudioLocale.syncActiveLocale();
    StudioLocale.applyDomLabels();
    if (game) {
      document.title = t("pageTitle", { name: game.name });
      els.pageTitle.textContent = t("pageTitle", { name: game.name });
      els.pageSubtitle.textContent = game.tagline || t("pageSubtitle");
    } else {
      document.title = t("documentTitle");
    }
    els.hint.innerHTML = t("hint");
    if (els.godotNote) els.godotNote.innerHTML = t("godotNote");
    renderList();
  }

  function bindLocaleSync() {
    window.addEventListener("storage", (e) => {
      if (e.key !== "vn_script_locale") return;
      applyPlayLabels();
    });
  }

  async function loadManifest() {
    if (!game?.folder) return ExtensionCore.defaultManifest();
    const root = GameStore.gameRoot(game);
    try {
      const res = await fetch(`${root}/extensions/manifest.json`);
      if (res.ok) {
        return ExtensionCore.normalizeManifest(await res.json());
      }
    } catch {
      /* 回退旧路径 */
    }
    try {
      const res = await fetch(`${root}/play-manifest.json`);
      if (res.ok) {
        return ExtensionCore.fromLegacyPlayManifest(await res.json());
      }
    } catch {
      /* ignore */
    }
    return ExtensionCore.defaultManifest();
  }

  async function init() {
    game = GameStore.resolveGame(params.get("game"));
    if (!game) {
      document.querySelector(".pp-main").innerHTML =
        `<p style="color:#8a9aaa;padding:20px">${t("messages.gameNotFound")}</p>`;
      applyPlayLabels();
      return;
    }

    GameStore.setNavGame(game);
    els.btnBack.href = `game-hub.html?game=${encodeURIComponent(game.id)}`;
    if (typeof WritingReturn !== "undefined") {
      WritingReturn.bindModuleBackButton(els.btnBack, game.id);
    }
    manifest = await loadManifest();
    applyPlayLabels();
    bindLocaleSync();
    setStatus(t("messages.loaded", { count: ExtensionCore.listByType(manifest, "play").length }));
  }

  init();
})();
