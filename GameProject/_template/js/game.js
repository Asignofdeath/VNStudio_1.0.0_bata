(function () {
  "use strict";

  const DEBUG_STATE_KEY = "vn_debug_nav_state";

  const container = document.getElementById("game-container");
  const btnMenu = document.getElementById("btn-menu");
  const btnWritingReturn = document.getElementById("btn-writing-return");
  const btnSave = document.getElementById("btn-save");
  const btnLoad = document.getElementById("btn-load");
  const btnSettings = document.getElementById("btn-settings");
  const btnHistory = document.getElementById("btn-history");
  const btnLog = document.getElementById("btn-log");
  const btnFullscreen = document.getElementById("btn-fullscreen");
  const saveScreenEl = document.getElementById("save-screen");
  const settingsScreenEl = document.getElementById("settings-screen");
  const historyScreenEl = document.getElementById("history-screen");

  let wasRunningBeforeSaveUI = false;
  let wasRunningBeforeSettingsUI = false;
  let wasRunningBeforeHistoryUI = false;
  let renderer = null;
  let engine = null;
  let saveScreen = null;
  let settingsScreen = null;
  let historyScreen = null;
  let playUI = null;
  let runtimeUiConfig = null;
  let playManifest = null;
  let resourceRegistry = null;
  let animationRuntime = null;
  let uiLayerAnimationRuntime = null;
  let sceneCameraAnimationRuntime = null;
  let parallaxRuntime = null;
  let screenEffectRuntime = null;
  let masterScriptData = null;
  let scriptLanEntries = null;

  function t(key, vars) {
    return typeof GameLocale !== "undefined" ? GameLocale.getText(key, vars) : "";
  }

  function getContentLocale() {
    if (typeof VNSettings !== "undefined") {
      const loc = String(VNSettings.read().locale || "").trim();
      if (typeof ScriptLocale !== "undefined" && ScriptLocale.CONTENT_LOCALES.includes(loc)) {
        return loc;
      }
    }
    return typeof ScriptLocale !== "undefined" ? ScriptLocale.DEFAULT_PLAYER_LOCALE : "zh";
  }

  async function loadScriptLanEntries(id, locale) {
    const loc = String(locale || "").trim();
    if (!loc || typeof ScriptLocale === "undefined" || !ScriptLocale.isLanLocale(loc)) return null;
    try {
      const cacheRes = await fetch(
        `data/${encodeURIComponent(id)}.i18n.${encodeURIComponent(loc)}.json`,
      );
      if (cacheRes.ok) {
        const cache = await cacheRes.json();
        return cache.entries || null;
      }
    } catch (e) {
      console.warn("加载剧本译文缓存失败:", e);
    }
    try {
      const lanRes = await fetch(
        `文本/${encodeURIComponent(id)}.${encodeURIComponent(loc)}.script.lan.txt`,
      );
      if (!lanRes.ok) return null;
      const parsed = ScriptLocale.parseScriptLanFile(await lanRes.text());
      return ScriptLocale.entriesToObject(parsed.entries);
    } catch (e) {
      console.warn("加载剧本译文失败:", e);
      return null;
    }
  }

  function resolveScriptForLocale() {
    if (!masterScriptData || typeof ScriptLocale === "undefined") return masterScriptData;
    if (!scriptLanEntries) return masterScriptData;
    return ScriptLocale.applyScriptLocale(
      masterScriptData,
      scriptLanEntries,
      getContentLocale(),
    );
  }

  async function reloadScriptLocale() {
    scriptLanEntries = await loadScriptLanEntries(chapterId, getContentLocale());
    if (!engine || !masterScriptData) return;
    const wasRunning = engine.running;
    const wasWaitingClick = engine.waitingClick;
    const wasWaitingChoice = engine.waitingChoice;
    const step = engine.stepIndex;
    engine.loadData(resolveScriptForLocale());
    if (wasRunning || wasWaitingClick || wasWaitingChoice) {
      engine.start(step);
    }
  }

  function applyToolbarLabels() {
    const buttons = [
      ["btn-save", "toolbar.save", "toolbar.saveTitle"],
      ["btn-load", "toolbar.load", "toolbar.loadTitle"],
      ["btn-settings", "toolbar.settings", "toolbar.settingsTitle"],
      ["btn-history", "toolbar.history", "toolbar.historyTitle"],
      ["btn-menu", "toolbar.menu", "toolbar.menuTitle"],
      ["btn-log", "toolbar.log", "toolbar.logTitle"],
      ["btn-fullscreen", "toolbar.fullscreen", "toolbar.fullscreenTitle"],
    ];
    for (const [id, labelKey, titleKey] of buttons) {
      const el = document.getElementById(id);
      if (!el) continue;
      const label = t(labelKey);
      const title = t(titleKey);
      if (label) el.textContent = label;
      if (title) el.title = title;
    }
    const overlayText = document.getElementById("overlay-text");
    if (overlayText) overlayText.textContent = t("overlay.loading") || overlayText.textContent;
  }

  async function loadExtensionManifest() {
    try {
      const res = await fetch("extensions/manifest.json");
      if (res.ok) {
        return ExtensionCore.normalizeManifest(await res.json());
      }
    } catch (e) {
      console.warn("extensions/manifest.json 加载失败:", e);
    }
    try {
      const res = await fetch("play-manifest.json");
      if (res.ok) {
        return ExtensionCore.fromLegacyPlayManifest(await res.json());
      }
    } catch (e) {
      console.warn("play-manifest.json 加载失败:", e);
    }
    return ExtensionCore.defaultManifest();
  }

  function applyPlayResult(result, scoreVar) {
    if (!engine || !result || typeof result !== "object") return;
    if (scoreVar && Object.prototype.hasOwnProperty.call(result, scoreVar)) {
      engine.assignVar(scoreVar, result[scoreVar], ["int", "double"]);
      return;
    }
    for (const [key, value] of Object.entries(result)) {
      engine.assignVar(key, value, ["bool", "int", "double"]);
    }
  }

  function resolvePlayScoreVar(cmd) {
    if (cmd.scoreVar) return cmd.scoreVar;
    const play = ExtensionCore.getPlayById(playManifest, cmd.playId);
    return play?.resultVars?.[0] || "";
  }

  function createPlayEmbed() {
    const hostEl = document.getElementById("play-host");
    const bgLayerEl = document.getElementById("bg-layer");
    if (!hostEl || typeof PlayUI === "undefined") return null;
    return PlayUI.create({
      hostEl,
      bgLayerEl,
      manifest: ExtensionCore.toLegacyPlayManifest(playManifest),
      uiConfig: runtimeUiConfig,
    });
  }

  function syncPlaySessionUi() {
    const active = !!engine?.playSession || !!playUI?.isActive?.();
    container.classList.toggle("is-play-session", active);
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

  function createRenderer(uiConfig) {
    if (uiConfig && typeof LayoutRenderer !== "undefined" && typeof UICore !== "undefined") {
      return new LayoutRenderer(container, uiConfig);
    }
    return new GameRenderer(container);
  }

  function createSaveScreen(uiConfig) {
    saveScreen = SaveUI.create({
      screenEl: saveScreenEl,
      uiConfig,
      onSave(slot) {
        VNSave.writeSlot(slot, VNSave.fromEngine(engine, { slot }));
      },
      onLoad(slot, data) {
        saveScreen.close();
        if (data.chapterId === chapterId) {
          const applied = VNSave.applyToEngine(data, engine);
          if (engine.sceneCameraPose && sceneCameraAnimationRuntime) {
            sceneCameraAnimationRuntime.setPose(engine.sceneCameraPose);
          } else {
            sceneCameraAnimationRuntime?.reset();
          }
          if (typeof engine.parallaxEnabled === "boolean") {
            parallaxRuntime?.setEnabled(engine.parallaxEnabled);
          } else {
            parallaxRuntime?.setEnabled(true);
          }
          engine.start(applied.stepIndex);
          return;
        }
        const url = new URL("game.html", window.location.href);
        url.searchParams.set("chapter", data.chapterId);
        url.searchParams.set("continue", "1");
        url.searchParams.set("slot", String(slot));
        window.location.href = url.toString();
      },
      onClose() {
        if (wasRunningBeforeSaveUI && !isDebug) {
          engine.start(engine.stepIndex);
        }
        wasRunningBeforeSaveUI = false;
      },
    });
    return saveScreen;
  }

  function applySettingsToAudio(settings) {
    if (!renderer?.audio || typeof VNSettings === "undefined") return;
    VNSettings.applyToAudio(renderer.audio, settings);
    syncGameHudState();
  }

  function hudControlRoleToAction(role) {
    const m = String(role || "").match(/^control-(auto|skip)-hit$/);
    return m ? m[1] : null;
  }

  function setHudRoleText(role, text) {
    if (!text) return;
    document.querySelectorAll(`[data-internal-role="${role}"]`).forEach((el) => {
      el.textContent = text;
    });
  }

  // HUD 文案依赖启动后写入的 runtimeUiConfig（勿引用 bootstrap 内局部 uiConfig）
  function applyHudLabels() {
    if (!runtimeUiConfig || typeof UICore === "undefined") return;
    const locale =
      typeof VNSettings !== "undefined" ? VNSettings.read().locale : undefined;
    const copy = UICore.getHudRuntimeCopy(runtimeUiConfig, locale);
    const settings =
      typeof VNSettings !== "undefined"
        ? VNSettings.read()
        : { autoMode: false, skipMode: "off" };
    const autoOn = settings.autoMode === true;
    const skipMode = settings.skipMode || "off";

    const autoOff = copy.auto || "自动";
    let autoOnLabel = autoOff;
    let skipOff = copy.skip || "跳过";
    let skipOnLabel = skipOff;
    if (typeof GameLocale !== "undefined") {
      autoOnLabel = GameLocale.getText("hud.auto.on") || `${autoOff}·开`;
      if (skipMode === "read") {
        skipOnLabel = GameLocale.getText("hud.skip.read") || "已读";
      } else if (skipMode === "all") {
        skipOnLabel = GameLocale.getText("hud.skip.all") || "全部";
      } else {
        skipOnLabel = GameLocale.getText("hud.skip.all") || "全部";
      }
    } else {
      autoOnLabel = `${autoOff}·开`;
      skipOnLabel = skipMode === "read" ? "已读" : "全部";
    }

    setHudRoleText("control-auto-off-deco-label", autoOff);
    setHudRoleText("control-auto-on-deco-label", autoOnLabel);
    setHudRoleText("control-skip-off-deco-label", skipOff);
    setHudRoleText("control-skip-on-deco-label", skipOnLabel);

    const autoTitle = autoOn ? autoOnLabel : autoOff;
    const skipTitle = skipMode === "off" ? skipOff : skipOnLabel;
    document
      .querySelectorAll('[data-internal-role="control-auto-hit"]')
      .forEach((el) => {
        el.setAttribute("aria-pressed", autoOn ? "true" : "false");
        el.title = autoTitle;
      });
    document
      .querySelectorAll('[data-internal-role="control-skip-hit"]')
      .forEach((el) => {
        el.setAttribute("aria-pressed", skipMode !== "off" ? "true" : "false");
        el.title = skipTitle;
      });
  }

  function syncGameHudState() {
    const settings =
      typeof VNSettings !== "undefined"
        ? VNSettings.read()
        : { autoMode: false, skipMode: "off" };
    const autoOn = settings.autoMode === true;
    const skipOn = settings.skipMode !== "off";
    const hud = document.getElementById("game-hud");
    if (typeof UICore !== "undefined" && UICore.applyGameHudToggleVisibility) {
      UICore.applyGameHudToggleVisibility(hud, { autoOn, skipOn });
    }
    applyHudLabels();
  }

  function toggleAutoMode() {
    if (typeof VNSettings === "undefined") return;
    const cur = VNSettings.read();
    const next = !cur.autoMode;
    VNSettings.patch({ autoMode: next });
    syncGameHudState();
    if (next) engine?.nudgePlaybackMode?.();
  }

  function cycleSkipMode() {
    if (typeof VNSettings === "undefined") return;
    const order = ["off", "read", "all"];
    const cur = VNSettings.read().skipMode || "off";
    const idx = order.indexOf(cur);
    const next = order[(idx + 1) % order.length];
    VNSettings.patch({ skipMode: next });
    syncGameHudState();
    if (next !== "off") engine?.nudgePlaybackMode?.();
  }

  function initGameHud(uiConfig) {
    const hud = document.getElementById("game-hud");
    if (!hud) return;
    if (uiConfig && typeof UICore !== "undefined") {
      const vis = UICore.getLayerEditor(uiConfig, "game-hud", "game").visible;
      hud.hidden = !vis;
    } else {
      hud.hidden = false;
    }
    if (hud._vnHudBound) {
      syncGameHudState();
      return;
    }
    hud._vnHudBound = true;
    hud.addEventListener("click", (e) => {
      const target = e.target.closest("[data-internal-role]");
      if (!target) return;
      e.stopPropagation();
      if (isDebug) return;
      const action = hudControlRoleToAction(target.dataset.internalRole);
      if (action === "auto") toggleAutoMode();
      else if (action === "skip") cycleSkipMode();
    });
    syncGameHudState();
  }

  async function loadResourceRegistry() {
    try {
      const res = await fetch("resources.json");
      if (!res.ok) return ResourceCore.defaultRegistry();
      return ResourceCore.normalizeRegistry(await res.json());
    } catch {
      return ResourceCore.defaultRegistry();
    }
  }

  function initAnimationRuntime() {
    if (typeof AnimationRuntime === "undefined") return null;
    const layerEl = document.getElementById("animation-layer");
    if (!layerEl) return null;
    return AnimationRuntime.create({
      layerEl,
      getResourceRegistry: () => resourceRegistry,
    });
  }

  function initUiLayerAnimationRuntime() {
    if (typeof VNUiAnimation === "undefined") return null;
    return VNUiAnimation.create({
      getRenderer: () => renderer,
      // 播放时用当前 ui.json 布局合成相对关键帧
      getUi: () => runtimeUiConfig,
    });
  }

  function initSceneCameraAnimationRuntime() {
    if (typeof VNSceneCamera === "undefined") return null;
    return VNSceneCamera.create({
      onPoseChange(pose) {
        if (engine) engine.sceneCameraPose = pose ? { ...pose } : null;
        parallaxRuntime?.syncFromPose(pose);
      },
    });
  }

  function initParallaxRuntime() {
    if (typeof VNParallax === "undefined") return null;
    return VNParallax.create({
      enabled: true,
      getRoot: () => document.getElementById("scene-stack") || document,
    });
  }

  function initTransitionRuntime() {
    if (typeof VNTransition === "undefined") return null;
    const effectLayer = document.getElementById("effect-layer");
    if (!effectLayer) return null;
    return VNTransition.create({
      effectLayer,
      basePath: ".",
    });
  }

  function initScreenEffectRuntime() {
    if (typeof VNScreenEffect === "undefined") return null;
    const shakeHost = document.getElementById("scene-shake-host");
    const sceneStack = document.getElementById("scene-stack");
    const gradeOverlay = document.getElementById("scene-grade-overlay");
    const effectLayer = document.getElementById("effect-layer");
    const particleCanvas = document.getElementById("particle-layer");
    const materialCanvas = document.getElementById("material-layer");
    if (!shakeHost || !sceneStack) return null;
    return VNScreenEffect.create({
      shakeHost,
      sceneStack,
      gradeOverlay,
      effectLayer,
      particleCanvas,
      materialCanvas,
      resolveTextureUrl: (name) => {
        if (!name || typeof ResourceCore === "undefined") return "";
        const hit = ResourceCore.resolveImage(resourceRegistry, name);
        return hit?.file || "";
      },
    });
  }

  function resolveHistoryAvatarFile(speaker) {
    if (!speaker || typeof ResourceCore === "undefined") return "";
    const imageName = String(speaker).trim();
    if (!imageName) return "";
    const hit = ResourceCore.resolveImage(resourceRegistry, imageName);
    return hit?.file || "";
  }

  function initDialogueHistory(uiConfig) {
    if (typeof DialogueHistoryCore === "undefined") return;
    const maxEntries =
      uiConfig && typeof UICore !== "undefined"
        ? UICore.getHistoryMaxEntries(uiConfig)
        : DialogueHistoryCore.DEFAULT_MAX_ENTRIES;
    if (isNewGame && !isDebug) {
      DialogueHistoryCore.resetHistory({ maxEntries });
    } else {
      DialogueHistoryCore.getHistory({ maxEntries });
    }
  }

  function createHistoryScreen(uiConfig) {
    if (typeof HistoryUI === "undefined" || !historyScreenEl) return null;
    historyScreen = HistoryUI.create({
      screenEl: historyScreenEl,
      uiConfig,
      getEntries() {
        return typeof DialogueHistoryCore !== "undefined"
          ? DialogueHistoryCore.getHistory().list()
          : [];
      },
      onPlayVoice(entry) {
        renderer?.playVoice?.({
          voice: entry.voiceName,
          voiceFile: entry.voiceFile,
        });
      },
      resolveAvatarFile(speaker) {
        return resolveHistoryAvatarFile(speaker);
      },
      onClose() {
        if (wasRunningBeforeHistoryUI && !isDebug) {
          engine.start(engine.stepIndex);
        }
        wasRunningBeforeHistoryUI = false;
      },
    });
    return historyScreen;
  }

  function openHistoryUI() {
    if (!engine || isDebug || !historyScreen) return;
    if (saveScreen?.isOpen()) saveScreen.close();
    if (settingsScreen?.isOpen()) settingsScreen.close();
    wasRunningBeforeHistoryUI = engine.running;
    engine.stop();
    historyScreen.open();
  }

  function createSettingsScreen(uiConfig) {
    settingsScreen = SettingsUI.create({
      screenEl: settingsScreenEl,
      uiConfig,
      onChange(settings) {
        applySettingsToAudio(settings);
        syncGameHudState();
      },
      onLocaleChange() {
        if (typeof GameLocale !== "undefined") GameLocale.syncDocumentLang();
        applyToolbarLabels();
        syncGameHudState();
        saveScreen?.refreshLocale?.();
        settingsScreen?.refreshLocale?.();
        historyScreen?.refreshLocale?.();
        reloadScriptLocale();
      },
      onClose() {
        syncGameHudState();
        if (wasRunningBeforeSettingsUI && !isDebug) {
          engine.start(engine.stepIndex);
        }
        wasRunningBeforeSettingsUI = false;
      },
    });
    return settingsScreen;
  }

  function openSettingsUI() {
    if (!engine || isDebug || !settingsScreen) return;
    if (saveScreen?.isOpen()) saveScreen.close();
    if (historyScreen?.isOpen()) historyScreen.close();
    wasRunningBeforeSettingsUI = engine.running;
    engine.stop();
    settingsScreen.open();
  }

  function openSaveUI(mode) {
    if (!engine || isDebug || !saveScreen) return;
    if (settingsScreen?.isOpen()) settingsScreen.close();
    if (historyScreen?.isOpen()) historyScreen.close();
    wasRunningBeforeSaveUI = engine.running;
    engine.stop();
    saveScreen.open(mode);
  }

  const params = new URLSearchParams(window.location.search);
  const isDebug = params.get("debug") === "1";
  const isNewGame = params.get("new") === "1";
  const debugOrigin = isDebug ? params.get("debugOrigin") || "game" : null;
  const targetChapterParam = params.get("targetChapter") || "";
  const previewGameId = params.get("game") || "";
  let gameId = previewGameId || "default";
  // 开局章节：仅 URL ?chapter= 或导图 Start 出边，无硬编码默认名
  let chapterId = String(params.get("chapter") || "").trim();
  let flowGraph = null;
  let debugStarted = false;

  function activeSlot() {
    const n = Number(params.get("slot"));
    if (Number.isInteger(n) && n >= 0) return n;
    return VNSave.DEFAULT_AUTO_SLOT;
  }

  function persistAutoSave() {
    const slot = activeSlot();
    VNSave.writeSlot(slot, VNSave.fromEngine(engine, { slot }));
  }

  function buildChapterJumpSave(targetChapter) {
    const slot = activeSlot();
    const base = VNSave.fromEngine(engine, { slot });
    const scriptNode = flowGraph
      ? FlowRuntime.findScriptNode(flowGraph, targetChapter)
      : null;
    return VNSave.transitionSave(base, {
      chapterId: targetChapter,
      stepIndex: 0,
      flowNodeId: scriptNode?.id || "",
      prevConnId: "",
      slot,
    });
  }

  function buildFlowNextSave(next) {
    const slot = activeSlot();
    const base = VNSave.fromEngine(engine, { slot });
    return VNSave.transitionSave(base, {
      chapterId: next.scriptId,
      stepIndex: 0,
      flowNodeId: next.flowNodeId,
      prevConnId: next.prevConnId,
      slot,
    });
  }

  function createEngineOptions() {
    const opts = {
      onStepChange() {
        if (!isDebug) persistAutoSave();
      },
      onEnd() {
        if (isDebug) {
          if (
            engine.debug.phase === "leaping" &&
            isGameOriginDebug() &&
            !engine._isOnDebugTargetChapter()
          ) {
            handleDebugLeapNext();
            return;
          }
          persistDebugState();
          window.parent.postMessage({ type: "vn-debug-end", chapterId }, "*");
          renderer.showOverlay(t("overlay.chapterComplete", { chapter: chapterId }) || `${chapterId} 完`);
          return;
        }
        handleScriptFinished();
      },
      async onJumpChapter(targetChapter) {
        if (isDebug && engine.debug.phase === "leaping" && isGameOriginDebug()) {
          VNSave.writeSlot(activeSlot(), buildChapterJumpSave(targetChapter));
          navigateToChapterLeap(targetChapter);
          return;
        }
        if (isDebug) {
          engine.running = false;
          engine._jumpPending = true;
          persistDebugState();
          window.parent.postMessage(
            { type: "vn-debug-jump", chapterId, targetChapter },
            "*",
          );
          renderer.showOverlay(t("overlay.jumpChapter", { chapter: targetChapter }) || `跳转剧本：${targetChapter}`);
          return;
        }
        VNSave.writeSlot(activeSlot(), buildChapterJumpSave(targetChapter));
        navigateToChapter(targetChapter);
      },
      async onPlayEmbed(cmd) {
        if (!playUI) return {};
        syncPlaySessionUi();
        try {
          const result = await playUI.runPlay(cmd, engine.vars);
          applyPlayResult(result, resolvePlayScoreVar(cmd));
          return result;
        } finally {
          syncPlaySessionUi();
        }
      },
      onPlayEmbedStart(cmd) {
        if (!playUI) return;
        if (engine.playSession) {
          console.warn("已有进行中的玩法:", engine.playSession.playId);
          return;
        }
        const scoreVarName = resolvePlayScoreVar(cmd);
        const ok = playUI.startPlay({ ...cmd, scoreVar: scoreVarName || cmd.scoreVar }, engine.vars);
        if (!ok) return;
        engine.playSession = {
          playId: cmd.playId,
          scoreVar: scoreVarName,
        };
        syncPlaySessionUi();
      },
      async onPlayEmbedEnd(cmd) {
        if (!playUI) return {};
        if (!engine.playSession) {
          console.warn("没有进行中的玩法可结束");
          return {};
        }
        if (cmd.playId && cmd.playId !== engine.playSession.playId) {
          console.warn("玩法结束 id 不匹配:", cmd.playId, engine.playSession.playId);
        }
        const scoreVarName = cmd.scoreVar || engine.playSession.scoreVar || resolvePlayScoreVar(cmd);
        const result = playUI.endPlay(cmd);
        applyPlayResult(result, scoreVarName);
        engine.playSession = null;
        syncPlaySessionUi();
        return result;
      },
      async onAnimationPlay(cmd) {
        if (!animationRuntime) return;
        if (cmd.blocking === false) {
          void animationRuntime.play(cmd);
          return;
        }
        await animationRuntime.play(cmd);
      },
      onAnimationStop(cmd) {
        animationRuntime?.stop(cmd);
      },
      async onUiAnimationPlay(cmd) {
        if (!uiLayerAnimationRuntime) return;
        if (cmd.blocking === false) {
          void uiLayerAnimationRuntime.play(cmd);
          return;
        }
        await uiLayerAnimationRuntime.play(cmd);
      },
      onUiAnimationStop(cmd) {
        uiLayerAnimationRuntime?.stop(cmd);
      },
      async onSceneCameraPlay(cmd) {
        if (!sceneCameraAnimationRuntime) return;
        if (cmd.blocking === false) {
          void sceneCameraAnimationRuntime.play(cmd);
          return;
        }
        await sceneCameraAnimationRuntime.play(cmd);
      },
      onSceneCameraStop(cmd) {
        sceneCameraAnimationRuntime?.stop(cmd);
      },
      async onSceneCameraSnap(cmd) {
        if (!sceneCameraAnimationRuntime) return;
        if (cmd?.reset) {
          sceneCameraAnimationRuntime.reset();
          return;
        }
        await sceneCameraAnimationRuntime.snapToEnd(cmd);
      },
      onParallaxSet(cmd) {
        const enabled = cmd?.enabled !== false;
        if (engine) engine.parallaxEnabled = enabled;
        parallaxRuntime?.setEnabled(enabled);
        if (enabled && sceneCameraAnimationRuntime) {
          parallaxRuntime?.syncFromPose(sceneCameraAnimationRuntime.getPose());
        }
      },
      async onExtensionCall(cmd) {
        if (typeof VNExtension === "undefined") return;
        await VNExtension.executeExtensionCall(cmd, engine);
      },
    };

    if (isDebug) {
      opts.onDebugPause = (info) =>
        new Promise((resolve) => {
          engine.debug._resumeResolve = resolve;
          persistDebugState();
          window.parent.postMessage(
            {
              type: "vn-debug-pause",
              chapterId,
              stepIndex: info.stepIndex,
              lines: info.lines,
              reason: info.reason || "step",
              keys: info.keys,
              vars: info.vars,
            },
            "*",
          );
        });
      opts.onDebugRangeEnd = () => {
        clearDebugState();
        window.parent.postMessage({ type: "vn-debug-range-end", chapterId }, "*");
      };
      opts.onDebugRangeMiss = (startLine) => {
        clearDebugState();
        window.parent.postMessage(
          { type: "vn-debug-range-miss", chapterId, startLine },
          "*",
        );
      };
    }

    return opts;
  }

  function setupWritingReturn() {
    if (!btnWritingReturn || typeof WritingReturn === "undefined") return;
    const gameId = previewGameId;
    if (!gameId) {
      btnWritingReturn.hidden = true;
      return;
    }
    const ctx = WritingReturn.read();
    if (!ctx || ctx.gameId !== gameId) {
      btnWritingReturn.hidden = true;
      return;
    }
    WritingReturn.bindModuleBackButton(btnWritingReturn, gameId);
    btnWritingReturn.hidden = false;
    btnWritingReturn.addEventListener("click", () => {
      if (!isDebug) persistAutoSave();
    });
  }

  async function loadProjectMeta() {
    try {
      const res = await fetch("project.json");
      if (!res.ok) return { id: previewGameId || "default" };
      const proj = await res.json();
      return { id: String(proj.id || previewGameId || "default").trim() || "default" };
    } catch {
      return { id: previewGameId || "default" };
    }
  }

  function bindSkipHold() {
    const release = () => engine?.setHoldSkip?.(false);
    window.addEventListener("keydown", (e) => {
      if (!engine || isDebug) return;
      if (e.key === "Control" && !e.repeat) engine.setHoldSkip(true);
    });
    window.addEventListener("keyup", (e) => {
      if (e.key === "Control") release();
    });
    window.addEventListener("blur", release);
  }

  async function bootstrap() {
    if (typeof GameLocale !== "undefined") GameLocale.syncDocumentLang();
    const projectMeta = await loadProjectMeta();
    gameId = projectMeta.id;
    playManifest = await loadExtensionManifest();
    if (typeof VNExtension !== "undefined") {
      await VNExtension.loadScriptExtensions(playManifest);
    }
    const uiConfig = await loadUiConfig();
    runtimeUiConfig = uiConfig && typeof UICore !== "undefined"
      ? UICore.normalizeUi(uiConfig)
      : uiConfig;
    resourceRegistry = await loadResourceRegistry();
    animationRuntime = initAnimationRuntime();
    screenEffectRuntime = initScreenEffectRuntime();
    const transitionRuntime = initTransitionRuntime();
    createSaveScreen(runtimeUiConfig);
    createSettingsScreen(runtimeUiConfig);
    createHistoryScreen(runtimeUiConfig);
    initDialogueHistory(runtimeUiConfig);
    playUI = createPlayEmbed();
    renderer = createRenderer(runtimeUiConfig);
    if (screenEffectRuntime) {
      await screenEffectRuntime.init();
      renderer?.setScreenEffect?.(screenEffectRuntime);
      window.VNScreenEffect = screenEffectRuntime;
    }
    if (transitionRuntime) {
      renderer?.setTransition?.(transitionRuntime);
      window.VNTransitionRuntime = transitionRuntime;
    }
    uiLayerAnimationRuntime = initUiLayerAnimationRuntime();
    window.VNUiAnimation = uiLayerAnimationRuntime;
    sceneCameraAnimationRuntime = initSceneCameraAnimationRuntime();
    window.VNSceneCamera = sceneCameraAnimationRuntime;
    parallaxRuntime = initParallaxRuntime();
    window.VNParallax = parallaxRuntime;
    if (renderer) {
      renderer.onBackgroundApplied = () => {
        if (parallaxRuntime && sceneCameraAnimationRuntime) {
          parallaxRuntime.syncFromPose(sceneCameraAnimationRuntime.getPose());
        } else {
          parallaxRuntime?.refresh();
        }
      };
    }
    applySettingsToAudio(VNSettings.read());
    initGameHud(runtimeUiConfig);
    applyToolbarLabels();
    engine = new ScriptEngine(renderer, { ...createEngineOptions(), gameId });
    if (typeof VNExtension !== "undefined") {
      VNExtension.bindEngine(() => engine);
      VNExtension.mountHudExtensions(playManifest, engine);
    }
    bindSkipHold();
    await init();
    setupWritingReturn();
  }

  function isGameOriginDebug() {
    return isDebug && debugOrigin === "game";
  }

  function isChapterOriginDebug() {
    return isDebug && debugOrigin === "chapter";
  }

  function persistDebugState() {
    if (!isDebug) return;
    try {
      sessionStorage.setItem(
        DEBUG_STATE_KEY,
        JSON.stringify({
          phase: engine.debug.phase,
          startLine: engine.debug.startLine,
          endLine: engine.debug.endLine,
          targetChapterId: engine.debug.targetChapterId,
          debugOrigin,
        }),
      );
    } catch (e) {
      console.warn("调试状态保存失败:", e);
    }
  }

  function restoreDebugState() {
    try {
      const raw = sessionStorage.getItem(DEBUG_STATE_KEY);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  function clearDebugState() {
    try {
      sessionStorage.removeItem(DEBUG_STATE_KEY);
    } catch { /* ignore */ }
  }

  function navigateToChapter(targetChapter, continuePlay = true) {
    const url = new URL(window.location.href);
    url.searchParams.set("chapter", targetChapter);
    url.searchParams.set("slot", String(activeSlot()));
    url.searchParams.delete("new");
    if (continuePlay) url.searchParams.set("continue", "1");
    else url.searchParams.delete("continue");
    window.location.href = url.toString();
  }

  function navigateToChapterLeap(targetChapter) {
    persistDebugState();
    const url = new URL(window.location.href);
    url.searchParams.set("chapter", targetChapter);
    url.searchParams.set("continue", "1");
    url.searchParams.set("slot", String(activeSlot()));
    url.searchParams.delete("new");
    url.searchParams.set("debug", "1");
    url.searchParams.set("debugOrigin", "game");
    if (previewGameId) url.searchParams.set("game", previewGameId);
    if (targetChapterParam) {
      url.searchParams.set("targetChapter", targetChapterParam);
    }
    if (params.get("preview") === "1") url.searchParams.set("preview", "1");
    window.location.href = url.toString();
  }

  function handleDebugLeapNext() {
    const save = engine.getSaveData();
    if (!flowGraph) {
      clearDebugState();
      window.parent.postMessage(
        {
          type: "vn-debug-path-error",
          chapterId,
          message: "无 flow.json，无法继续跃进",
        },
        "*",
      );
      renderer.showOverlay(t("overlay.flowMissing") || "无 flow.json，无法继续跃进");
      return;
    }

    const next = FlowRuntime.resolveAfterScriptEnd(flowGraph, save);
    if (next.kind === "script") {
      VNSave.writeSlot(activeSlot(), buildFlowNextSave(next));
      navigateToChapterLeap(next.scriptId);
      return;
    }

    clearDebugState();
    if (next.kind === "end") {
      const targetId = engine.debug.targetChapterId || targetChapterParam;
      window.parent.postMessage(
        {
          type: "vn-debug-range-miss",
          chapterId,
          startLine: engine.debug.startLine,
          targetChapter: targetId,
          message: `流程已结束，未到达「${targetId}」的断点区间`,
        },
        "*",
      );
      renderer.showOverlay(
        t("overlay.flowEnd", { target: targetId }) ||
          `流程结束，未到达「${targetId}」的断点区间`,
      );
      return;
    }

    window.parent.postMessage(
      {
        type: "vn-debug-path-error",
        chapterId,
        message: next.message || "流程错误",
      },
      "*",
    );
    renderer.showOverlay(next.message || t("overlay.flowError") || "流程错误");
  }

  function handleScriptFinished() {
    const save = engine.getSaveData();
    if (!flowGraph) {
      VNSave.clearSlot(activeSlot());
      renderer.showOverlay(
        t("overlay.chapterComplete", { chapter: save.chapterId || chapterId }) ||
          `${save.chapterId || chapterId} 完`,
      );
      return;
    }

    const next = FlowRuntime.resolveAfterScriptEnd(flowGraph, save);
    if (next.kind === "script") {
      VNSave.writeSlot(activeSlot(), buildFlowNextSave(next));
      navigateToChapter(next.scriptId);
      return;
    }

    if (next.kind === "end") {
      VNSave.clearSlot(activeSlot());
      engine.stop();
      // 流程到达结束节点：直接回标题页（与菜单「回标题」一致，跳过启动 LOGO）
      try {
        sessionStorage.setItem("vn_game_skip_splash", "1");
      } catch {
        /* ignore */
      }
      window.location.href = "index.html";
      return;
    }

    renderer.showOverlay(next.message || t("overlay.flowError") || "流程错误");
  }

  container.addEventListener("click", (e) => {
    if (!engine) return;
    if (e.target.closest(".game-toolbar")) return;
    if (e.target.closest("#game-hud")) return;
    if (e.target.closest(".choice-box")) return;
    if (e.target.closest(".save-screen")) return;
    if (e.target.closest(".settings-screen")) return;
    if (e.target.closest(".history-screen")) return;
    if (saveScreen?.isOpen()) return;
    if (settingsScreen?.isOpen()) return;
    if (historyScreen?.isOpen()) return;
    if (engine.playSession || playUI?.isActive?.()) {
      if (e.target.closest("#play-host") || e.target.closest(".play-embed-frame")) return;
      return;
    }
    engine.handleClick();
  });

  btnMenu.addEventListener("click", (e) => {
    e.stopPropagation();
    if (saveScreen?.isOpen()) saveScreen.close();
    if (settingsScreen?.isOpen()) settingsScreen.close();
    if (historyScreen?.isOpen()) historyScreen.close();
    engine.stop();
    if (isDebug) {
      clearDebugState();
      window.parent.postMessage({ type: "vn-debug-end", chapterId }, "*");
      renderer.showOverlay(t("overlay.debugStopped") || "调试已停止");
      return;
    }
    if (!isDebug) persistAutoSave();
    // 回标题跳过启动 LOGO（与 game-splash.js 的 SKIP_SPLASH_KEY 一致）
    try {
      sessionStorage.setItem("vn_game_skip_splash", "1");
    } catch {
      /* ignore */
    }
    window.location.href = "index.html";
  });

  btnSave?.addEventListener("click", (e) => {
    e.stopPropagation();
    openSaveUI("save");
  });

  btnLoad?.addEventListener("click", (e) => {
    e.stopPropagation();
    openSaveUI("load");
  });

  btnSettings?.addEventListener("click", (e) => {
    e.stopPropagation();
    openSettingsUI();
  });

  btnHistory?.addEventListener("click", (e) => {
    e.stopPropagation();
    openHistoryUI();
  });

  btnLog.addEventListener("click", (e) => {
    e.stopPropagation();
    const visible = renderer.toggleLog();
    btnLog.textContent = visible ? "隐藏日志" : "日志";
  });

  btnFullscreen.addEventListener("click", async (e) => {
    e.stopPropagation();
    try {
      if (!document.fullscreenElement) await container.requestFullscreen();
      else await document.exitFullscreen();
    } catch (err) {
      console.warn("全屏切换失败:", err);
    }
  });

  document.addEventListener("fullscreenchange", () => {
    btnFullscreen.textContent = document.fullscreenElement ? "退出全屏" : "全屏";
  });

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = src;
      script.onload = resolve;
      script.onerror = () => reject(new Error(`无法加载 ${src}`));
      document.head.appendChild(script);
    });
  }

  /** 加载章节剧本：加密导出走 ExportLoader，否则加载 js/<章节>.js */
  async function loadChapterScript(id) {
    const chapterKey = String(id || "").trim();
    if (!chapterKey) throw new Error("缺少章节 ID");

    if (typeof ExportLoader !== "undefined") {
      const build = await ExportLoader.ensureConfig();
      if (build?.encryptedScripts) {
        return ExportLoader.loadChapter(chapterKey);
      }
    }

    await loadScript(`js/${chapterKey}.js`);
    return window[chapterKey];
  }

  async function loadFlowGraph() {
    try {
      const res = await fetch("flow.json");
      if (!res.ok) return null;
      const raw = await res.json();
      return FlowRuntime.normalizeGraph(raw);
    } catch (e) {
      console.warn("flow.json 加载失败:", e);
      return null;
    }
  }

  function coerceVarDefault(type, raw) {
    if (type === "bool") {
      return raw === true || raw === "true" || raw === 1 || raw === "1";
    }
    if (type === "int") {
      const n = Number(raw);
      return Number.isFinite(n) ? Math.trunc(n) : 0;
    }
    if (type === "double") {
      const n = Number(raw);
      return Number.isFinite(n) ? n : 0;
    }
    return raw;
  }

  async function loadProjectVariableContext() {
    try {
      const res = await fetch("project.json");
      if (!res.ok) return { defaults: {}, registry: [] };
      const proj = await res.json();
      const registry = Array.isArray(proj.variables) ? proj.variables : [];
      const defaults = {};
      for (const item of registry) {
        const name = String(item?.name || "").trim();
        if (!name) continue;
        if (item.type === "key") continue;
        defaults[name] = coerceVarDefault(item.type, item.default);
      }
      return { defaults, registry };
    } catch (e) {
      console.warn("project.json 加载失败:", e);
      return { defaults: {}, registry: [] };
    }
  }

  function applyFlowPositionForChapter(graph, scriptChapterId) {
    const scriptNode = FlowRuntime.findScriptNode(graph, scriptChapterId);
    if (!scriptNode) return;
    engine.flowNodeId = scriptNode.id;
    const incoming = graph.connections.find(
      (c) =>
        String(c.toNodeId) === String(scriptNode.id) &&
        (BranchCore.isNormalConnection(c) || BranchCore.isRouteConnection(c)),
    );
    if (incoming) engine.prevConnId = incoming.id;
  }

  function applyDebugConfig(msg = {}) {
    const saved = restoreDebugState();
    const targetChapterId =
      msg.targetChapterId ||
      targetChapterParam ||
      (isChapterOriginDebug() ? chapterId : null) ||
      saved?.targetChapterId ||
      chapterId;

    engine.debug.targetChapterId = targetChapterId;
    engine.debug.startLine = msg.startLine ?? saved?.startLine ?? null;
    engine.debug.endLine = msg.endLine ?? saved?.endLine ?? null;

    const phase = saved?.phase;
    if (phase === "stepping" || phase === "leaping") {
      engine.debug.phase = phase;
    } else {
      engine.debug.phase = "leaping";
    }
  }

  function setupDebugBridge(startIndex = 0) {
    engine.debug.enabled = true;

    window.addEventListener("message", (event) => {
      const msg = event.data;
      if (!msg || typeof msg.type !== "string") return;

      if (msg.type === "vn-debug-init") {
        if (debugStarted) return;
        debugStarted = true;
        applyDebugConfig(msg);
        engine.start(msg.startStep ?? startIndex);
        return;
      }
      if (msg.type === "vn-debug-continue") engine.debugContinue();
    });

    renderer.hideOverlay();
    window.parent.postMessage(
      {
        type: "vn-debug-ready",
        chapterId,
        debugOrigin,
        targetChapter: engine.debug.targetChapterId || targetChapterParam,
      },
      "*",
    );
  }

  async function init() {
    const slot = activeSlot();

    if (isNewGame && !isDebug) {
      VNSave.clearSlot(slot);
    }

    flowGraph = await loadFlowGraph();
    const { defaults: varDefaults, registry: varRegistry } = await loadProjectVariableContext();

    if (flowGraph && params.get("continue") !== "1") {
      if (isChapterOriginDebug()) {
        // 本章起点：保留 URL chapter
      } else if (isGameOriginDebug()) {
        const entry = FlowRuntime.resolveEntryScript(flowGraph, {
          keys: {},
          vars: varDefaults,
        });
        if (entry?.kind === "script") {
          chapterId = entry.scriptId;
        } else if (entry?.kind === "error") {
          console.warn("[flow] 入口解析失败:", entry.message);
        }
      } else if (!isDebug) {
        const entry = FlowRuntime.resolveEntryScript(flowGraph, {
          keys: {},
          vars: varDefaults,
        });
        if (entry?.kind === "script") {
          chapterId = entry.scriptId;
        } else if (entry?.kind === "error") {
          console.warn("[flow] 入口解析失败:", entry.message);
        }
      }
    }

    if (!chapterId) {
      renderer.showOverlay(
        t("overlay.needEntryChapter") ||
          "无法确定开局章节：请在导图中从 Start 连到剧本节点，或使用带 ?chapter= 的链接",
      );
      return;
    }

    let scriptData = null;

    // preview=1：优先磁盘 js/<章节>.js；localStorage 仅离线/磁盘失败时回退。
    // 否则服务端编译只写磁盘时，过期 vn_compiled_* 会抢先注入空/旧剧本 → 黑屏仅剩工具栏。
    if (params.get("preview") === "1") {
      try {
        scriptData = await loadChapterScript(chapterId);
      } catch (e) {
        console.warn("预览磁盘剧本加载失败，回退缓存:", e);
      }
      if (!scriptData) {
        try {
          const cacheKey = previewGameId
            ? `vn_compiled_${previewGameId}_${chapterId}`
            : `vn_compiled_${chapterId}`;
          const cached = JSON.parse(localStorage.getItem(cacheKey) || "null");
          if (cached?.js) {
            const el = document.createElement("script");
            el.textContent = cached.js;
            document.head.appendChild(el);
            scriptData = window[chapterId];
          }
        } catch (e) {
          console.warn("预览缓存读取失败:", e);
        }
      }
    }

    if (!scriptData) {
      try {
        scriptData = await loadChapterScript(chapterId);
      } catch (err) {
        renderer.showOverlay(
          t("overlay.loadScriptFailed", { chapter: chapterId }) ||
            `加载失败：找不到章节剧本 ${chapterId}\n请先在 Wheel of Fate 中编译剧本`,
        );
        console.error(err);
        return;
      }
    }

    if (!scriptData) {
      renderer.showOverlay(t("overlay.loadDataMissing") || "加载失败：剧本数据缺失");
      return;
    }

    masterScriptData = JSON.parse(JSON.stringify(scriptData));
    scriptLanEntries = await loadScriptLanEntries(chapterId, getContentLocale());
    scriptData = resolveScriptForLocale();

    engine.loadData(scriptData);
    engine.initVariableRegistry(varRegistry);
    engine.initVars(varDefaults);

    let startIndex = 0;
    if (params.get("continue") === "1") {
      const saved = VNSave.readSlot(slot);
      if (saved) {
        if (saved.chapterId !== chapterId) {
          navigateToChapter(saved.chapterId, true);
          return;
        }
        const applied = VNSave.applyToEngine(saved, engine);
        if (applied.stepIndex > 0) startIndex = applied.stepIndex;
        if (engine.sceneCameraPose && sceneCameraAnimationRuntime) {
          sceneCameraAnimationRuntime.setPose(engine.sceneCameraPose);
        }
        if (typeof engine.parallaxEnabled === "boolean" && parallaxRuntime) {
          parallaxRuntime.setEnabled(engine.parallaxEnabled);
        }
      }
    } else if (flowGraph) {
      applyFlowPositionForChapter(flowGraph, chapterId);
    }

    if (isNewGame && !isDebug) {
      VNSave.writeSlot(
        slot,
        VNSave.createNew({
          chapterId,
          vars: varDefaults,
          flowNodeId: engine.flowNodeId,
          prevConnId: engine.prevConnId,
          slot,
        }),
      );
    }

    if (isDebug) {
      if (isGameOriginDebug() && !flowGraph) {
        renderer.showOverlay(t("overlay.needFlowForJump") || "从游戏开头跃进需要 flow.json");
        window.parent.postMessage(
          {
            type: "vn-debug-path-error",
            chapterId,
            message: "从游戏开头跃进需要 flow.json",
          },
          "*",
        );
        return;
      }
      applyDebugConfig();
      setupDebugBridge(startIndex);
    } else {
      engine.start(startIndex);
    }
  }

  bootstrap().catch((err) => {
    console.error(err);
    if (container) {
      const overlay = document.getElementById("overlay-text");
      if (overlay) overlay.textContent = t("overlay.bootstrapFailed", { message: err.message }) || `启动失败：${err.message}`;
    }
  });
})();
