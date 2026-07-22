(function () {
  "use strict";

  const state = {
    games: [],
    currentTab: "games",
    serverMode: true,
  };

  const elements = {
    gamesGrid: document.getElementById("games-grid"),
    gameCountLabel: document.getElementById("game-count-label"),
    btnNew: document.getElementById("btn-new-game"),
    btnOpen: document.getElementById("btn-open-game"),
    btnEdit: document.getElementById("btn-edit-game"),
    btnRename: document.getElementById("btn-rename-game"),
    btnDuplicate: document.getElementById("btn-duplicate-game"),
    btnDelete: document.getElementById("btn-delete-game"),
    inspector: document.getElementById("project-inspector"),
    inspectorEmpty: document.getElementById("project-inspector-empty"),
    inspectorTitle: document.getElementById("inspector-title"),
    inspectorTagline: document.getElementById("inspector-tagline"),
    inspectorScriptCount: document.getElementById("inspector-script-count"),
    inspectorVersion: document.getElementById("inspector-version"),
    inspectorEdited: document.getElementById("inspector-edited"),
    inspectorDesc: document.getElementById("inspector-desc"),
    modalNew: document.getElementById("modal-new-game"),
    modalRename: document.getElementById("modal-rename-game"),
    modalAnnouncement: document.getElementById("modal-announcement"),
    btnAnnouncement: document.getElementById("btn-announcement"),
    studioVersion: document.getElementById("studio-version"),
    announcementBody: document.getElementById("announcement-body"),
    navItems: document.querySelectorAll(".vn-nav-item"),
    tabContents: document.querySelectorAll(".vn-tab-content"),
  };

  function t(key, vars) {
    if (typeof StudioLocale !== "undefined") {
      return StudioLocale.getText(key, vars);
    }
    return "";
  }

  function today() {
    const locale = typeof StudioLocale !== "undefined" ? StudioLocale.getActiveLocale() : "zh";
    const tag = locale === "en" ? "en-US" : locale === "ja" ? "ja-JP" : "zh-CN";
    return new Date().toLocaleDateString(tag);
  }

  function joinNames(names) {
    const locale = typeof StudioLocale !== "undefined" ? StudioLocale.getActiveLocale() : "zh";
    return names.join(locale === "en" ? ", " : "、");
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function syncLocales(locale) {
    if (typeof StudioLocale !== "undefined") {
      StudioLocale.setActiveLocale(locale);
    }
    if (typeof ScriptCommands !== "undefined") {
      ScriptCommands.setActiveLocale(locale);
    }
    try {
      localStorage.setItem("vn_script_locale", locale);
    } catch {
      /* ignore */
    }
  }

  function updateGameCountLabel(count = state.games.length) {
    if (!elements.gameCountLabel) return;
    elements.gameCountLabel.textContent = t("home.toolbar.gameCount", { count });
  }

  function applyHomeLabels() {
    if (typeof StudioLocale === "undefined") return;
    StudioLocale.syncActiveLocale();
    StudioLocale.applyDocumentLocale();
    StudioLocale.applyDomLabels();

    document.title = t("home.documentTitle");

    const localeSelect = document.getElementById("studio-locale");
    if (localeSelect) {
      localeSelect.setAttribute("aria-label", t("home.localeSelect.ariaLabel"));
    }

    updateGameCountLabel();
    renderStudioChrome();
    renderProjectInspector();
  }

  /** 版本角标与公告正文（版本号来自 studio-version.js） */
  function renderStudioChrome() {
    const version = typeof STUDIO_VERSION !== "undefined" ? STUDIO_VERSION : "";
    if (elements.studioVersion) {
      elements.studioVersion.textContent = version;
    }
    if (elements.announcementBody) {
      elements.announcementBody.textContent = t("home.announcement.body", { version });
    }
  }

  function loadFromStorage() {
    state.games = GameStore.loadRegistry().map((g) => ({
      ...g,
      selected: !!g.selected,
      lastEdited: g.lastEdited || today(),
    }));
    if (state.games.length === 0) {
      state.games = GameStore.loadRegistry().map((g) => ({ ...g, selected: false }));
    }
    if (!localStorage.getItem(GameStore.STORAGE_KEY)) {
      GameStore.saveRegistry(state.games);
    }
  }

  function saveToStorage() {
    GameStore.saveRegistry(state.games);
  }

  function getSelectedGames() {
    return state.games.filter((g) => g.selected);
  }

  function getSingleSelected() {
    const sel = getSelectedGames();
    return sel.length === 1 ? sel[0] : null;
  }

  function selectGame(id) {
    state.games.forEach((g) => {
      g.selected = g.id === id;
    });
    renderGames();
    updateToolbar();
  }

  function updateToolbar() {
    const hasOne = getSelectedGames().length === 1;
    [elements.btnOpen, elements.btnEdit, elements.btnRename, elements.btnDuplicate, elements.btnDelete].forEach((btn) => {
      btn.classList.toggle("active", hasOne);
      btn.disabled = !hasOne;
    });
    elements.modalRename?.querySelector("#btn-cancel-rename")?.classList.toggle("active", true);
  }

  function plainText(key, fallback, vars) {
    const text = t(key, vars);
    return text || fallback;
  }

  function renderProjectInspector() {
    const game = getSingleSelected();
    if (!elements.inspector || !elements.inspectorEmpty) return;

    elements.inspector.hidden = !game;
    elements.inspectorEmpty.hidden = !!game;

    if (!game) return;

    const scriptCount = plainText("home.card.scriptCount", `${game.scriptCount ?? 0} 个剧本`, {
      count: game.scriptCount ?? 0,
    });
    const lastEdited = game.lastEdited || "—";

    elements.inspectorTitle.textContent = game.name || "Untitled";
    elements.inspectorTagline.textContent = game.tagline || t("home.inspectorDefaultTagline");
    elements.inspectorScriptCount.textContent = scriptCount;
    elements.inspectorVersion.textContent = `v${game.version || "0.1.0"}`;
    elements.inspectorEdited.textContent = lastEdited;
    elements.inspectorDesc.textContent = game.description || t("home.inspectorDefaultDesc");
  }

  const COVER_GRADIENTS = [
    ["#534AB7", "#378ADD"],
    ["#1D9E75", "#5DCAA5"],
    ["#D85A30", "#EF9F27"],
    ["#D4537E", "#ED93B1"],
    ["#378ADD", "#85B7EB"],
    ["#639922", "#97C459"],
  ];

  function getCoverGradient(name) {
    let hash = 0;
    for (let i = 0; i < name.length; i++) {
      hash = (hash * 31 + name.charCodeAt(i)) | 0;
    }
    const pair = COVER_GRADIENTS[Math.abs(hash) % COVER_GRADIENTS.length];
    return `linear-gradient(135deg, ${pair[0]}, ${pair[1]})`;
  }

  /** publish.json 中的发行图标 URL（供项目列表封面） */
  function getProjectCoverIconUrl(game) {
    const rel = String(game?.publishIcon || "").trim();
    if (!rel || !game?.folder) return "";
    const root = typeof GameStore !== "undefined" ? GameStore.gameRoot(game) : game.root;
    return `${root}/${rel.split("/").map(encodeURIComponent).join("/")}`;
  }

  function renderCardCover(game) {
    const iconUrl = getProjectCoverIconUrl(game);
    const checkboxClass = `vn-card-checkbox ${game.selected ? "checked" : ""}`;
    if (iconUrl) {
      const gradient = getCoverGradient(game.name);
      return `
        <div class="vn-card-cover vn-card-cover--has-icon" style="background: ${gradient};">
          <img class="vn-card-cover-img" src="${escapeHtml(iconUrl)}" alt="" loading="lazy" onerror="this.style.display='none'">
          <div class="vn-card-cover-inner"></div>
          <div class="${checkboxClass}"></div>
        </div>`;
    }
    const coverGradient = getCoverGradient(game.name);
    return `
        <div class="vn-card-cover" style="background: ${coverGradient};">
          <div class="vn-card-cover-inner"></div>
          <div class="${checkboxClass}"></div>
        </div>`;
  }

  function renderEmptyGames() {
    elements.gamesGrid.innerHTML = `
      <div class="vn-empty">
        <svg class="vn-empty-icon" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
          <path d="M32 4L8 10v28l24-6V4z"/>
          <path d="M32 4l8 6-8 6"/>
          <path d="M8 38l24-6 8 6"/>
          <line x1="14" y1="16" x2="28" y2="13"/>
          <line x1="14" y1="22" x2="28" y2="19"/>
        </svg>
        <p>${escapeHtml(t("home.empty.noGames"))}</p>
        <p>${escapeHtml(t("home.empty.createFirst"))}</p>
      </div>`;
    updateGameCountLabel(0);
    renderProjectInspector();
  }

  function renderServerModeEmpty() {
    elements.gamesGrid.innerHTML = `
      <div class="vn-empty">
        <p>${t("home.serverMode.title")}</p>
        <p>${escapeHtml(t("home.serverMode.hint"))}</p>
      </div>`;
    updateGameCountLabel(0);
    renderProjectInspector();
  }

  function renderGames() {
    if (!state.serverMode) {
      renderServerModeEmpty();
      return;
    }

    elements.gamesGrid.innerHTML = "";

    if (state.games.length === 0) {
      renderEmptyGames();
      return;
    }

    state.games.forEach((game) => {
      const card = document.createElement("div");
      card.className = `vn-game-card${game.selected ? " selected" : ""}`;
      card.dataset.id = game.id;

      const tagline = game.tagline
        ? `<p class="vn-card-tagline">${escapeHtml(game.tagline)}</p>`
        : "";
      const desc = game.description
        ? `<p class="vn-card-desc">${escapeHtml(game.description)}</p>`
        : "";

      const coverHtml = renderCardCover(game);

      card.innerHTML = `
        ${coverHtml}
        <div class="vn-card-body">
          <div class="vn-card-header">
            <h3 class="vn-card-title">${escapeHtml(game.name)}</h3>
          </div>
          ${tagline}
          <div class="vn-card-stats">
            <span>${escapeHtml(t("home.card.scriptCount", { count: game.scriptCount ?? 0 }))}</span>
            <span class="vn-card-stats-sep">·</span>
            <span>v${escapeHtml(game.version || "0.1.0")}</span>
          </div>
          ${desc}
          <div class="vn-card-meta">${escapeHtml(t("home.card.lastEdited", { date: game.lastEdited || "—" }))}</div>
        </div>
      `;

      card.addEventListener("click", () => selectGame(game.id));
      card.addEventListener("dblclick", () => {
        selectGame(game.id);
        openGameEditor();
      });

      elements.gamesGrid.appendChild(card);
    });

    updateGameCountLabel();
    renderProjectInspector();
  }

  function openModal(modal) {
    modal.classList.add("active");
    const input = modal.querySelector("input");
    if (input) input.focus();
  }

  function closeModal(modal) {
    modal.classList.remove("active");
  }

  function switchTab(tabName) {
    state.currentTab = tabName;
    elements.navItems.forEach((item) => {
      item.classList.toggle("active", item.dataset.tab === tabName);
    });
    elements.tabContents.forEach((content) => {
      content.classList.toggle("active", content.id === `tab-${tabName}`);
    });
  }

  async function refreshGames() {
    const diskGames = await ProjectLoader.loadFromGameProject();
    state.games = diskGames.map((g) => ({
      ...g,
      selected: state.games.find((x) => x.id === g.id)?.selected || false,
      lastEdited: g.lastEdited || today(),
      publishIcon: g.publishIcon || "",
    }));
    GameStore.saveRegistry(state.games);
    renderGames();
    updateToolbar();
  }

  async function newGame() {
    const name = document.getElementById("new-game-name").value.trim();
    if (!name) {
      alert(t("home.messages.enterGameName"));
      return;
    }

    const tagline = document.getElementById("new-game-tagline").value.trim();
    const description = document.getElementById("new-game-desc").value.trim();
    const btn = document.getElementById("btn-confirm-new");
    btn.disabled = true;

    try {
      if (!(await ProjectLoader.isServerMode())) {
        throw new Error(t("home.messages.startBatRequired"));
      }

      const game = await ProjectLoader.createProject({ name, tagline, description });

      document.getElementById("new-game-name").value = "";
      document.getElementById("new-game-tagline").value = "";
      document.getElementById("new-game-desc").value = "";
      closeModal(elements.modalNew);

      await refreshGames();
      selectGame(game.id);
    } catch (e) {
      alert(t("home.messages.createFailed", { message: e.message }));
    } finally {
      btn.disabled = false;
    }
  }

  function renameGame() {
    const selected = getSingleSelected();
    if (!selected) return;

    const newName = document.getElementById("rename-game-name").value.trim();
    if (!newName) {
      alert(t("home.messages.enterNewName"));
      return;
    }

    selected.name = newName;
    selected.lastEdited = today();
    saveToStorage();
    document.getElementById("rename-game-name").value = "";
    closeModal(elements.modalRename);
    renderGames();
    updateToolbar();
  }

  function duplicateGame() {
    const selected = getSingleSelected();
    if (!selected) return;

    const copy = {
      ...JSON.parse(JSON.stringify(selected)),
      id: `game_${Date.now()}`,
      name: `${selected.name}${t("home.duplicateSuffix")}`,
      lastEdited: today(),
      selected: false,
      builtin: false,
    };

    state.games.push(copy);
    saveToStorage();
    renderGames();
    updateToolbar();
  }

  function deleteGame() {
    const selected = getSelectedGames();
    if (selected.length === 0) return;

    const names = joinNames(selected.map((g) => g.name));
    if (!confirm(t("home.messages.deleteConfirm", { names }))) return;

    state.games = state.games.filter((g) => !g.selected);
    saveToStorage();
    renderGames();
    updateToolbar();
  }

  function openGameTitle() {
    const game = getSingleSelected();
    if (!game) return;
    GameStore.openGame(game, "index.html");
  }

  function openGameEditor() {
    const game = getSingleSelected();
    if (!game) return;

    const card = document.querySelector(".vn-game-card.selected");
    if (card) {
      card.classList.add("vn-card-popping");
      card.style.transition = "transform 0.25s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.25s ease";
      card.style.transform = "scale(1.04)";
      card.style.opacity = "0.85";
    }

    const overlay = document.createElement("div");
    overlay.className = "vn-page-overlay";
    document.body.appendChild(overlay);
    requestAnimationFrame(() => overlay.classList.add("active"));

    setTimeout(() => {
      GameStore.navigateTo(game, "game-hub.html");
    }, 350);
  }

  function bindLocale() {
    const sel = document.getElementById("studio-locale");
    if (!sel) return;

    const readLocale = () => {
      if (typeof StudioLocale !== "undefined") {
        return StudioLocale.syncActiveLocale();
      }
      if (typeof ScriptCommands !== "undefined") {
        return ScriptCommands.getActiveLocale();
      }
      try {
        const stored = localStorage.getItem("vn_script_locale");
        if (stored === "en" || stored === "ja" || stored === "zh") return stored;
      } catch {
        /* ignore */
      }
      return "zh";
    };

    sel.value = readLocale();
    sel.addEventListener("change", () => {
      syncLocales(sel.value);
      applyHomeLabels();
      renderGames();
    });

    window.addEventListener("storage", (e) => {
      if (e.key !== "vn_script_locale") return;
      sel.value = readLocale();
      applyHomeLabels();
      renderGames();
    });
  }

  function bindEvents() {
    bindLocale();
    elements.btnNew.addEventListener("click", () => openModal(elements.modalNew));
    elements.btnOpen.addEventListener("click", openGameTitle);
    elements.btnEdit.addEventListener("click", openGameEditor);
    elements.btnRename.addEventListener("click", () => {
      const sel = getSingleSelected();
      if (!sel) return;
      document.getElementById("rename-game-name").value = sel.name;
      openModal(elements.modalRename);
    });
    elements.btnDuplicate.addEventListener("click", duplicateGame);
    elements.btnDelete.addEventListener("click", deleteGame);

    elements.btnAnnouncement?.addEventListener("click", () => {
      openModal(elements.modalAnnouncement);
    });
    document.getElementById("btn-dismiss-announcement")?.addEventListener("click", () => {
      closeModal(elements.modalAnnouncement);
    });

    document.getElementById("btn-confirm-new").addEventListener("click", newGame);
    document.getElementById("btn-cancel-new").addEventListener("click", () => closeModal(elements.modalNew));
    document.getElementById("btn-confirm-rename").addEventListener("click", renameGame);
    document.getElementById("btn-cancel-rename").addEventListener("click", () => closeModal(elements.modalRename));

    document.querySelectorAll(".vn-modal-close").forEach((btn) => {
      btn.addEventListener("click", () => {
        closeModal(btn.closest(".vn-modal"));
      });
    });

    elements.navItems.forEach((item) => {
      item.addEventListener("click", (e) => {
        e.preventDefault();
        switchTab(item.dataset.tab);
      });
    });

    document.querySelectorAll(".vn-modal").forEach((modal) => {
      modal.addEventListener("click", (e) => {
        if (e.target === modal) closeModal(modal);
      });
    });

    document.getElementById("new-game-name")?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") newGame();
    });
    document.getElementById("rename-game-name")?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") renameGame();
    });
  }

  async function bootstrap() {
    if (typeof StudioSplash !== "undefined") {
      StudioSplash.init();
    }

    applyHomeLabels();

    if (!(await ProjectLoader.isServerMode())) {
      state.serverMode = false;
      renderServerModeEmpty();
      bindEvents();
      return;
    }

    await refreshGames();
    bindEvents();
    document.querySelector("#btn-cancel-new")?.classList.add("active");
    document.querySelector("#btn-cancel-rename")?.classList.add("active");

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && state.serverMode) {
        refreshGames();
      }
    });
  }

  bootstrap();
})();
