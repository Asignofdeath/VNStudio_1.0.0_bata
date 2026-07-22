(function () {
  "use strict";

  const params = new URLSearchParams(window.location.search);
  let game = null;
  let notFound = false;

  function t(key, vars) {
    if (typeof StudioLocale !== "undefined") {
      return StudioLocale.getText(key, vars);
    }
    return "";
  }

  function joinList(items) {
    const locale = typeof StudioLocale !== "undefined" ? StudioLocale.getActiveLocale() : "zh";
    return items.join(locale === "en" ? ", " : "、");
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function applyHubLabels() {
    if (typeof StudioLocale === "undefined") return;
    StudioLocale.syncActiveLocale();
    if (typeof ScriptCommands !== "undefined") {
      ScriptCommands.setActiveLocale(StudioLocale.getActiveLocale());
    }
    StudioLocale.applyDomLabels();

    if (game) {
      document.title = t("hub.documentTitle", { name: game.name });
      document.getElementById("hub-game-name").textContent = game.name;
      renderMeta();
    } else {
      document.title = t("hub.defaultTitle");
    }

    if (notFound) {
      showGameNotFound();
    }
  }

  function bindLocaleSync() {
    window.addEventListener("storage", (e) => {
      if (e.key !== "vn_script_locale") return;
      applyHubLabels();
    });
  }

  function renderMeta() {
    const metaEl = document.getElementById("hub-meta");
    if (!metaEl || !game) return;

    const projectPath = GameStore.gameRoot(game);
    metaEl.innerHTML = `
      <dt>${escapeHtml(t("hub.meta.id"))}</dt><dd>${escapeHtml(game.id)}</dd>
      <dt>${escapeHtml(t("hub.meta.path"))}</dt><dd>${escapeHtml(projectPath)}</dd>
      <dt>${escapeHtml(t("hub.meta.version"))}</dt><dd>v${escapeHtml(game.version || "0.1.0")}</dd>
      <dt>${escapeHtml(t("hub.meta.scriptCount"))}</dt><dd>${game.scriptCount ?? 0}</dd>
      <dt>${escapeHtml(t("hub.meta.lastEdited"))}</dt><dd>${escapeHtml(game.lastEdited || "—")}</dd>
      ${game.description ? `<dt>${escapeHtml(t("hub.meta.description"))}</dt><dd>${escapeHtml(game.description)}</dd>` : ""}
    `;
  }

  function showGameNotFound() {
    notFound = true;
    document.querySelector(".vn-hub-main").innerHTML =
      `<p style="color:#8a9aaa;padding:20px">${t("hub.messages.gameNotFound")}</p>`;
    document.title = t("hub.defaultTitle");
  }

  function spineLicenseStorageKey() {
    return `vn_spine_license_ack_${game?.id || game?.folder || "default"}`;
  }

  async function projectUsesSpine() {
    if (!game?.folder || typeof ResourceCore === "undefined") return false;
    try {
      const data = await ProjectLoader.getResources(game.folder);
      const reg = ResourceCore.normalizeRegistry(data?.resources);
      return Array.isArray(reg.spineCharacters) && reg.spineCharacters.length > 0;
    } catch {
      return false;
    }
  }

  /** 项目含 Spine 时提示许可；用户确认后同项目不再重复弹窗 */
  async function ensureSpineLicenseAcknowledged() {
    if (!(await projectUsesSpine())) return true;
    try {
      if (localStorage.getItem(spineLicenseStorageKey()) === "1") return true;
    } catch {
      /* ignore */
    }
    const ok = confirm(t("hub.messages.spineLicenseConfirm"));
    if (!ok) return false;
    try {
      localStorage.setItem(spineLicenseStorageKey(), "1");
    } catch {
      /* ignore */
    }
    return true;
  }

  function bindSpineLicenseGate(linkId) {
    const link = document.getElementById(linkId);
    if (!link) return;
    link.addEventListener("click", async (e) => {
      if (!(await ensureSpineLicenseAcknowledged())) {
        e.preventDefault();
      }
    });
  }

  function exitToStudio(url) {
    // 返回首页时不播启动 LOGO（与 studio-splash.js 的 SKIP_SPLASH_KEY 一致）
    try {
      sessionStorage.setItem("vn_skip_splash", "1");
    } catch {
      /* ignore */
    }

    const overlay = document.createElement("div");
    overlay.className = "vn-page-overlay";
    document.body.appendChild(overlay);

    const hub = document.querySelector(".vn-hub");
    if (hub) hub.classList.add("exiting");

    requestAnimationFrame(() => overlay.classList.add("active"));
    setTimeout(() => { window.location.href = url; }, 350);
  }

  function bindBackToStudio() {
    const back = document.querySelector(".vn-hub-back");
    if (!back) return;
    back.addEventListener("click", (e) => {
      e.preventDefault();
      exitToStudio("studio.html");
    });
  }

  function init() {
    game = GameStore.resolveGame(params.get("game"));

    if (!game) {
      applyHubLabels();
      showGameNotFound();
      return;
    }
    GameStore.setNavGame(game);

    applyHubLabels();
    document.getElementById("hub-game-tagline").textContent = game.tagline || "";

    const q = `?game=${encodeURIComponent(game.id)}`;
    document.getElementById("link-play").href = GameStore.gamePage(game, "index.html");
    document.getElementById("link-direct-play").href = GameStore.gamePage(game, "game.html");

    document.getElementById("link-flow").href = `flow.html${q}`;
    document.getElementById("link-scripts").href = `script-editor.html${q}`;
    document.getElementById("link-writing").href = `writing-editor.html${q}`;
    document.getElementById("link-variables").href = `variables-panel.html${q}`;
    document.getElementById("link-resources").href = `resources-panel.html${q}`;
    document.getElementById("link-ui").href = `ui-editor.html${q}`;
    document.getElementById("link-animation").href = `animation-editor.html${q}`;
    document.getElementById("link-screen-effect").href = `screen-effect-editor.html${q}`;
    document.getElementById("link-play-ext").href = `play-panel.html${q}`;
    document.getElementById("link-ai-chat").href = `ai-chat.html${q}`;
    document.getElementById("link-export-html").href = `export.html${q}`;

    document.getElementById("link-folder-backup")?.addEventListener("click", async (e) => {
      e.preventDefault();
      if (!(await ProjectLoader.isServerMode())) {
        alert(t("hub.messages.startBatRequired"));
        return;
      }
      try {
        const statusRes = await fetch("/api/tools/folder-backup/status");
        const status = await statusRes.json();
        if (!statusRes.ok || !status.ok) {
          throw new Error(status.error || statusRes.statusText);
        }
        if (!status.installed) {
          const url = status.downloadUrl || "https://github.com/Asignofdeath/FolderBackup/releases/download/1.0.0/FolderBackup.exe";
          const tip =
            t("hub.messages.folderBackupDownloadConfirm", { url }) ||
            `未找到 FolderBackup 工具。是否从以下地址下载？\n${url}\n\n保存位置：tools\\FolderBackup\\FolderBackup.exe\n文件约 100MB。确定后请看 start.bat 黑色窗口的下载进度。`;
          if (!confirm(tip)) return;
          const dlRes = await fetch("/api/tools/folder-backup/download", { method: "POST" });
          let dlData = {};
          try {
            dlData = await dlRes.json();
          } catch {
            /* ignore */
          }
          if (!dlRes.ok || !dlData.ok) {
            throw new Error(dlData.error || dlRes.statusText || "download failed");
          }
        }
        const res = await fetch("/api/tools/folder-backup/launch", { method: "POST" });
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.error || res.statusText);
      } catch (err) {
        alert(
          t("hub.messages.folderBackupLaunchFailed", { message: err.message }) ||
            `无法启动文件夹备份：${err.message}`,
        );
      }
    });

    document.getElementById("link-compile").addEventListener("click", async (e) => {
      e.preventDefault();
      if (!game.folder) {
        window.location.href = `script-editor.html${q}`;
        return;
      }
      if (!(await ProjectLoader.isServerMode())) {
        alert(t("hub.messages.startBatRequired"));
        return;
      }
      if (!(await ensureSpineLicenseAcknowledged())) return;
      const card = document.getElementById("link-compile");
      const label = card.querySelector("strong");
      label.textContent = t("hub.cards.compile.compiling");
      try {
        const out = await ProjectLoader.compileAll(game.folder);
        const n = out.results?.length ?? 0;
        const scripts = out.scripts;
        const scriptHint = Array.isArray(scripts)
          ? t("hub.messages.compileScriptList", { scripts: joinList(scripts) })
          : "";
        const gameRoot = GameStore.gameRoot(game);
        alert(
          t("hub.messages.compileSuccess", {
            count: n,
            dataPath: `${gameRoot}/data`,
            jsPath: "js/",
            scriptHint,
          }),
        );
      } catch (err) {
        alert(t("hub.messages.compileFailed", { message: err.message }));
      } finally {
        label.textContent = t("hub.cards.compile.label");
      }
    });

    bindSpineLicenseGate("link-play");
    bindSpineLicenseGate("link-direct-play");
    bindSpineLicenseGate("link-export-html");
  }

  async function bootstrap() {
    applyHubLabels();
    bindLocaleSync();
    bindBackToStudio();

    const diskGames = await ProjectLoader.loadFromGameProject();
    if (diskGames.length) {
      const merged = ProjectLoader.mergeWithStored(diskGames, GameStore.loadRegistry());
      GameStore.saveRegistry(merged);
    }
    init();
  }

  bootstrap();
})();
