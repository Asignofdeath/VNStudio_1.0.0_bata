(function () {
  "use strict";

  const container = document.getElementById("game-container");
  const menuPanel = document.getElementById("menu-panel");
  const settingsScreenEl = document.getElementById("settings-screen");
  const saveScreenEl = document.getElementById("save-screen");

  let saveScreen = null;
  let settingsScreen = null;
  let screenRuntime = null;
  let uiConfig = null;
  /** title 页 Behaviour 用的轻量变量袋（无剧本引擎时） */
  const titleVars = Object.create(null);

  function createSaveScreen(config) {
    saveScreen = SaveUI.create({
      screenEl: saveScreenEl,
      uiConfig: config,
      allowSave: false,
      allowLoad: true,
      onLoad(_slot, data) {
        saveScreen.close();
        window.location.href =
          `game.html?chapter=${encodeURIComponent(data.chapterId)}` +
          `&continue=1&slot=${data.slot ?? _slot}`;
      },
    });
    return saveScreen;
  }

  function createSettingsScreen(config) {
    settingsScreen = SettingsUI.create({
      screenEl: settingsScreenEl,
      uiConfig: config,
      onLocaleChange() {
        if (typeof GameLocale !== "undefined") GameLocale.syncDocumentLang();
        applyTitleLabels();
        saveScreen?.refreshLocale?.();
        settingsScreen?.refreshLocale?.();
      },
    });
    return settingsScreen;
  }

  async function loadUiConfig() {
    try {
      const res = await fetch("ui.json");
      if (res.ok) return await res.json();
    } catch {
      /* ignore */
    }
    return typeof UICore !== "undefined" ? UICore.defaultUi() : null;
  }

  async function loadResources() {
    try {
      const res = await fetch("resources.json");
      if (res.ok) return ResourceCore.normalizeRegistry(await res.json());
    } catch {
      /* ignore */
    }
    return typeof ResourceCore !== "undefined" ? ResourceCore.defaultRegistry() : null;
  }

  function makeImageResolver(registry) {
    if (!registry || typeof ResourceCore === "undefined") return null;
    return (name) => {
      const hit = ResourceCore.resolveImage(registry, name);
      return hit?.file || "";
    };
  }

  function menuRoleToAction(role) {
    const m = String(role || "").match(/^menu-(start|continue|load|settings|fullscreen)-hit$/);
    return m ? m[1] : null;
  }

  function t(key, vars) {
    return typeof GameLocale !== "undefined" ? GameLocale.getText(key, vars) : "";
  }

  function resolveTitleCopy() {
    if (!uiConfig || typeof UICore === "undefined") return null;
    const locale =
      typeof VNSettings !== "undefined" ? VNSettings.read().locale : undefined;
    return UICore.getTitleRuntimeCopy(uiConfig, locale);
  }

  function setRoleText(role, text) {
    if (!text) return;
    document.querySelectorAll(`[data-internal-role="${role}"]`).forEach((el) => {
      el.textContent = text;
    });
  }

  function applyTitleLabels() {
    const copy = resolveTitleCopy();
    if (!copy) return;
    setRoleText("subtitle", copy.subtitle);
    setRoleText("title", copy.title);
    setRoleText("tagline", copy.tagline);
    setRoleText("credits", copy.credits);
    setRoleText("menu-start-deco-label", copy.start);
    setRoleText("menu-continue-deco-label", copy.continue);
    setRoleText("menu-load-deco-label", copy.load);
    setRoleText("menu-settings-deco-label", copy.settings);
    updateFullscreenLabel();
  }

  function handleMenuAction(action) {
    switch (action) {
      case "start":
        window.location.href = `game.html?new=1&slot=${VNSave.DEFAULT_AUTO_SLOT}`;
        break;
      case "continue": {
        const latest = VNSave.getLatestSlot();
        if (!latest) {
          alert(t("system.noSave") || "暂无存档。");
          return;
        }
        window.location.href =
          `game.html?chapter=${encodeURIComponent(latest.chapterId)}` +
          `&continue=1&slot=${latest.slot}`;
        break;
      }
      case "load":
        if (!VNSave.listSlots().some((s) => s.hasData && s.slot !== VNSave.DEFAULT_AUTO_SLOT)) {
          alert(t("system.noManualSave") || "暂无手动存档。");
          return;
        }
        saveScreen?.open("load");
        break;
      case "settings":
        settingsScreen?.open();
        break;
      case "fullscreen":
        toggleFullscreen();
        break;
    }
  }

  function updateContinueMenuState() {
    const enabled = !!VNSave.getLatestSlot();
    for (const role of ["menu-continue-hit", "menu-continue-deco-bg", "menu-continue-deco-label"]) {
      document.querySelectorAll(`[data-internal-role="${role}"]`).forEach((el) => {
        el.style.pointerEvents = enabled ? "" : "none";
        el.style.opacity = enabled ? "" : "0.45";
      });
    }
  }

  function updateFullscreenLabel() {
    const copy = resolveTitleCopy();
    const label = document.querySelector('[data-internal-role="menu-fullscreen-deco-label"]');
    if (!label) return;
    label.textContent = document.fullscreenElement
      ? copy?.exitFullscreen || t("menu.exitFullscreen") || "退出全屏"
      : copy?.fullscreen || t("menu.fullscreen") || "全屏";
  }

  menuPanel?.addEventListener("click", (e) => {
    const target = e.target.closest("[data-internal-role]");
    if (!target) return;
    const action = menuRoleToAction(target.dataset.internalRole);
    if (action) handleMenuAction(action);
  });

  async function toggleFullscreen() {
    try {
      if (!document.fullscreenElement) await container.requestFullscreen();
      else await document.exitFullscreen();
    } catch (err) {
      console.warn("全屏切换失败:", err);
    }
  }

  document.addEventListener("fullscreenchange", () => {
    updateFullscreenLabel();
  });

  async function init() {
    if (typeof GameLocale !== "undefined") GameLocale.syncDocumentLang();

    // 启动 LOGO 盖在标题之上；播完（或跳过）后再初始化菜单交互
    if (typeof GameSplash !== "undefined") {
      await GameSplash.run();
    }

    const [config, registry] = await Promise.all([loadUiConfig(), loadResources()]);
    uiConfig = config;
    const imageResolver = makeImageResolver(registry);
    createSaveScreen(config);
    createSettingsScreen(config);
    if (config && typeof UICore !== "undefined") {
      UICore.applyToDocument(document, config, {
        screenId: "title",
        imageResolver: imageResolver || undefined,
      });
    }
    applyTitleLabels();
    updateContinueMenuState();
    if (typeof ScreenRuntime !== "undefined" && config) {
      try {
        const behaviourCtx = {
          getVar(name) {
            return titleVars[String(name ?? "").trim()];
          },
          setVar(name, value) {
            const key = String(name ?? "").trim();
            if (!key) return;
            titleVars[key] = value;
          },
          openPlay(playId) {
            const id = String(playId ?? "").trim();
            if (!id) return;
            window.location.href = `play/${encodeURIComponent(id)}/index.html`;
          },
          openScreen(overlayId) {
            screenRuntime?.openScreen(overlayId);
          },
          closeScreen(overlayId) {
            screenRuntime?.closeScreen(overlayId);
          },
          getOpenOverlayId() {
            return screenRuntime?.getOpenOverlayId?.() ?? null;
          },
        };
        screenRuntime = ScreenRuntime.create({
          getUi: () => uiConfig,
          getDoc: () => document,
          mountOptions: behaviourCtx,
        });
      } catch (e) {
        console.warn("[ScreenRuntime] init failed:", e);
      }
    }
    if (typeof VNUiAnimation !== "undefined") {
      window.VNUiAnimation = VNUiAnimation.create({
        getUi: () => uiConfig,
      });
    }
  }

  init();
})();
