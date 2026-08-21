(function () {
  "use strict";

  const params = new URLSearchParams(location.search);
  let game = null;
  let ui = UICore.defaultUi();
  let manifest = ExtensionCore.defaultManifest();
  let currentScreenId = UICore.DEFAULT_SCREEN_ID;
  const screenUiState = {
    game: { selectedLayer: "dialogue-box", selectedInternalLayerId: null, previewMode: "dialogue", previewHudAuto: false, previewHudSkip: "off" },
    title: { selectedLayer: "title-header", selectedInternalLayerId: null, previewMode: "dialogue" },
    save: { selectedLayer: "save-header", selectedInternalLayerId: null, previewMode: "save" },
    settings: { selectedLayer: "settings-header", selectedInternalLayerId: null, previewMode: "dialogue" },
    history: { selectedLayer: "history-header", selectedInternalLayerId: null, previewMode: "dialogue" },
  };
  let selectedLayer = "dialogue-box";
  let selectedInternalLayerId = null;
  let previewMode = "dialogue";
  let dirty = false;
  const dirtyLayerIds = new Set();
  let draftSaveTimer = null;
  let draftRestored = false;
  const history = {
    stack: [],
    pointer: -1,
    isOperation: false,
    debounceTimer: null,
  };
  let previewZoom = 1;
  let displayScale = 1;
  const PREVIEW_ZOOM_MIN = 0.25;
  const PREVIEW_ZOOM_MAX = 4;
  let canvasDrag = null;
  let overlaySubTarget = null;
  let activeSnapGuides = { vertical: [], horizontal: [] };
  let ctxMenuPos = { x: 960, y: 540 };
  let resources = { version: 1, sprites: [], spineCharacters: [], images: [], audio: [] };
  let previewSpineManager = null;
  let activeRuntimeCopyLocale = "zh";
  /** @type {string[] | null} */
  let behaviourCatalogCache = null;
  let behaviourPickerActiveIndex = 0;
  let behaviourPickerCloseHandler = null;

  const RUNTIME_COPY_LOCALES = ["zh", "en", "ja"];

  const PREVIEW_W = UICore.CANVAS_W;
  const PREVIEW_H = UICore.CANVAS_H;
  const HISTORY_MAX = 80;
  const HISTORY_DEBOUNCE_MS = 600;
  const HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
  const CORNER_ROTATE = ["nw", "ne", "se", "sw"];

  const SAVE_INTERNAL_COMPONENTS = [
    "save-overlay",
    "save-header",
    "save-slot-template",
    "save-hint",
    "save-toast",
  ];

  const SETTINGS_INTERNAL_COMPONENTS = [
    "settings-overlay",
    "settings-header",
    "settings-body",
  ];

  const HISTORY_INTERNAL_COMPONENTS = [
    "history-overlay",
    "history-header",
    "history-list",
    "history-entry-template",
  ];

  const PLAY_INTERNAL_COMPONENTS = [
    "play-overlay",
    "play-header",
    "play-body",
  ];

  const PALETTE_FIELDS = [
    { key: "text", type: "color" },
    { key: "textMuted", type: "color" },
    { key: "accent", type: "color" },
    { key: "surface", type: "text" },
    { key: "bgPlaceholder", type: "color" },
  ];

  const els = {
    btnBack: document.getElementById("btn-back"),
    pageTitle: document.getElementById("page-title"),
    pageSubtitle: document.getElementById("page-subtitle"),
    btnSave: document.getElementById("btn-save"),
    btnUndo: document.getElementById("btn-undo"),
    btnRedo: document.getElementById("btn-redo"),
    btnReset: document.getElementById("btn-reset"),
    btnPreview: document.getElementById("btn-preview"),
    previewViewport: document.getElementById("preview-viewport"),
    previewScaler: document.getElementById("preview-scaler"),
    previewFrame: document.getElementById("preview-frame"),
    canvasOverlay: document.getElementById("canvas-overlay"),
    selZoom: document.getElementById("sel-zoom"),
    layerList: document.getElementById("layer-list"),
    btnLayerNew: document.getElementById("btn-layer-new"),
    btnLayerRename: document.getElementById("btn-layer-rename"),
    btnLayerDelete: document.getElementById("btn-layer-delete"),
    layerNewMenu: document.getElementById("layer-new-menu"),
    ctxMenu: document.getElementById("ctx-menu"),
    paletteColors: document.getElementById("palette-colors"),
    propContent: document.getElementById("prop-content"),
    coordBar: document.getElementById("coord-bar"),
    coordX: document.getElementById("coord-x"),
    coordY: document.getElementById("coord-y"),
    coordW: document.getElementById("coord-w"),
    coordH: document.getElementById("coord-h"),
    coordR: document.getElementById("coord-r"),
    modeBtns: document.getElementById("mode-btns"),
    saveModeBtns: document.getElementById("save-mode-btns"),
    selScreen: document.getElementById("sel-screen"),
    btnNewOverlayScreen: document.getElementById("btn-new-overlay-screen"),
    statusLine: document.getElementById("status-line"),
    ueMain: document.getElementById("ue-main"),
    resizeLeft: document.getElementById("ue-resize-left"),
    resizeRight: document.getElementById("ue-resize-right"),
  };

  function t(key, vars) {
    if (typeof StudioLocale === "undefined") return "";
    const pathKey = key.startsWith("uiEditor.") ? key : `uiEditor.${key}`;
    return StudioLocale.getText(pathKey, vars);
  }

  function localeTag() {
    const locale = typeof StudioLocale !== "undefined" ? StudioLocale.getActiveLocale() : "zh";
    if (locale === "en") return "en-US";
    if (locale === "ja") return "ja-JP";
    return "zh-CN";
  }

  function fitOptionsHtml(selected) {
    return ["contain", "cover", "fill"]
      .map((v) => `<option value="${v}"${selected === v ? " selected" : ""}>${t(`fit.${v}`)}</option>`)
      .join("");
  }

  function alignOptionsHtml(selected) {
    return ["left", "center", "right"]
      .map((v) => `<option value="${v}"${selected === v ? " selected" : ""}>${t(`align.${v}`)}</option>`)
      .join("");
  }

  function bgFitOptionsHtml(selected) {
    return ["cover", "contain"]
      .map((v) => `<option value="${v}"${selected === v ? " selected" : ""}>${t(`fit.${v}`)}</option>`)
      .join("");
  }

  function saveCopyLabel(key) {
    return t(`saveCopy.${key}`) || key;
  }

  function settingsCopyLabel(key) {
    return t(`settingsCopy.${key}`) || key;
  }

  function playCopyLabel(key) {
    const fallback = {
      title: "标题",
      closeLabel: "关闭按钮",
      hint: "提示文案",
      primaryLabel: "主操作按钮",
    };
    return t(`playCopy.${key}`) || fallback[key] || key;
  }

  function historyCopyLabel(key) {
    return t(`historyCopy.${key}`) || key;
  }

  function titleCopyLabel(key) {
    return t(`titleCopy.${key}`) || key;
  }

  function hudCopyLabel(key) {
    return t(`hudCopy.${key}`) || key;
  }

  function getActiveRuntimeCopyLocale() {
    return RUNTIME_COPY_LOCALES.includes(activeRuntimeCopyLocale)
      ? activeRuntimeCopyLocale
      : "zh";
  }

  function runtimeCopyLocaleLabel(locale) {
    return t(`runtimeCopyLocales.${locale}`) || locale;
  }

  function buildRuntimeCopyLocaleFieldHtml() {
    const active = getActiveRuntimeCopyLocale();
    const options = RUNTIME_COPY_LOCALES.map(
      (loc) =>
        `<option value="${loc}"${loc === active ? " selected" : ""}>${escHtml(runtimeCopyLocaleLabel(loc))}</option>`,
    ).join("");
    return `
      <div class="ue-prop-field">
        <span>${t("props.runtimeCopyLocale")}</span>
        <select id="prop-runtime-copy-locale">${options}</select>
      </div>`;
  }

  function buildRuntimeCopySectionHtml(fieldsHtml) {
    return `
      <p class="ue-prop-hint">${t("props.runtimeCopy")}</p>
      ${buildRuntimeCopyLocaleFieldHtml()}
      ${fieldsHtml}`;
  }

  function bindRuntimeCopyLocaleField() {
    const sel = document.getElementById("prop-runtime-copy-locale");
    if (!sel) return;
    sel.addEventListener("change", () => {
      if (!RUNTIME_COPY_LOCALES.includes(sel.value)) return;
      activeRuntimeCopyLocale = sel.value;
      renderPropertyPanel();
      applyPreviewUi();
    });
  }

  function applyUiEditorLabels() {
    if (typeof StudioLocale === "undefined") return;
    StudioLocale.syncActiveLocale();
    StudioLocale.applyDomLabels();
    if (game) {
      document.title = t("pageTitle", { name: game.name });
      els.pageTitle.textContent = t("pageTitle", { name: game.name });
      els.pageSubtitle.textContent = t("pageSubtitle");
    } else {
      document.title = t("documentTitle");
    }
    renderLayerList();
    renderPalette();
    renderPropertyPanel();
    renderOverlay();
    if (dirty) setStatus(t("messages.unsavedChanges"));
  }

  function bindLocaleSync() {
    window.addEventListener("storage", (e) => {
      if (e.key !== "vn_script_locale") return;
      applyUiEditorLabels();
    });
  }

  function saveScreenUiState() {
    const base = screenUiState[currentScreenId] || {};
    screenUiState[currentScreenId] = {
      ...base,
      selectedLayer,
      selectedInternalLayerId,
      previewMode,
      ...(currentScreenId === "game"
        ? {
            previewHudAuto: base.previewHudAuto === true,
            previewHudSkip: base.previewHudSkip || "off",
          }
        : {}),
    };
  }

  function applyScreenUiState(screenId) {
    const st = screenUiState[screenId] || {
      selectedLayer: UICore.getDefaultSelectedLayer(screenId, ui),
      selectedInternalLayerId: null,
      previewMode: screenId === "save" ? "save" : "dialogue",
    };
    selectedLayer = "selectedLayer" in st ? st.selectedLayer : UICore.getDefaultSelectedLayer(screenId, ui);
    selectedInternalLayerId = st.selectedInternalLayerId || null;
    previewMode = st.previewMode || (screenId === "save" ? "save" : "dialogue");
  }

  function syncScreenSelect() {
    populateScreenSelect();
  }

  function isSaveInternalComponent(id) {
    return SAVE_INTERNAL_COMPONENTS.includes(id);
  }

  function isSettingsInternalComponent(id) {
    return SETTINGS_INTERNAL_COMPONENTS.includes(id);
  }

  function isHistoryInternalComponent(id) {
    return HISTORY_INTERNAL_COMPONENTS.includes(id);
  }

  function isPlayInternalComponent(id) {
    return PLAY_INTERNAL_COMPONENTS.includes(id);
  }

  function getPlayDefs() {
    return ExtensionCore.listByType(manifest, "play").filter((play) => play.uiKit !== false);
  }

  function populateScreenSelect() {
    if (!els.selScreen) return;
    const prev = currentScreenId;
    const kindSuffix = {
      system: "",
      overlay: " · overlay",
      play: " · play",
    };
    const assets = UICore.listScreenAssets(ui, getPlayDefs());
    els.selScreen.innerHTML = assets
      .map((asset) => {
        const label =
          asset.kind === "system" ? t(`screens.${asset.id}`) : escHtml(asset.name);
        const suffix = kindSuffix[asset.kind] || "";
        return `<option value="${asset.editorId}">${label}${suffix}</option>`;
      })
      .join("");
    const validIds = assets.map((a) => a.editorId);
    currentScreenId = validIds.includes(prev) ? prev : UICore.DEFAULT_SCREEN_ID;
    els.selScreen.value = currentScreenId;
  }

  function isSavePreviewLoadMode() {
    return UICore.screenUsesSaveRuntime(currentScreenId) && previewMode === "load";
  }

  function updateScreenToolbar() {
    syncScreenSelect();
    const isGame = UICore.screenUsesGameRuntime(currentScreenId);
    const isSave = UICore.screenUsesSaveRuntime(currentScreenId);
    els.modeBtns?.toggleAttribute("hidden", !isGame);
    els.saveModeBtns?.toggleAttribute("hidden", !isSave);
  }

  function switchScreen(screenId) {
    const next = UICore.resolveEditorScreenId(screenId);
    if (next === currentScreenId) return;
    saveScreenUiState();
    currentScreenId = next;
    applyScreenUiState(next);
    ensureValidSelectedLayer();
    updateScreenToolbar();
    initPreviewFrame();
    renderLayerList();
    renderPalette();
    renderPropertyPanel();
    renderPreview();
    updateLayerToolState();
  }


  function isImageLayer(id) {
    return !!UICore.parseImageLayerLayerId(id);
  }

  function isVideoLayer(id) {
    return !!UICore.parseVideoLayerLayerId(id);
  }

  function isSystemBackgroundLayer(id) {
    return UICore.isSystemBackgroundImageLayerId(id);
  }

  function isComponentWithInternalLayers(id) {
    return UICore.componentSupportsInternalLayers(id, currentScreenId);
  }

  function clearInternalLayerSelection() {
    selectedInternalLayerId = null;
  }

  function listEditorLayerIds() {
    return UICore.listLayerIds(ui, currentScreenId).filter((id) => id !== "bg-layer");
  }

  function listEditorDraggableLayerIds() {
    return UICore.listDraggableLayerIds(ui, currentScreenId).filter((id) => id !== "bg-layer");
  }

  function clampLayerRect(layerId, rect) {
    if (selectedInternalLayerId && isComponentWithInternalLayers(layerId)) {
      const compRect = UICore.getLayoutRect(ui, layerId, currentScreenId);
      const local = UICore.canvasRectToLocal(compRect, rect);
      const clampedLocal = UICore.clampInternalLayerLocalRect(ui, layerId, local, currentScreenId);
      return UICore.localRectToCanvas(compRect, clampedLocal);
    }
    return UICore.clampRectForLayer(ui, layerId, rect);
  }

  function resolveImageUrlForPreview(name) {
    const entry = findRegistryImage(name);
    return entry?.file ? assetUrlForPreview(entry.file) : "";
  }

  function ensureValidSelectedLayer() {
    if (!selectedLayer) {
      selectedInternalLayerId = null;
      return;
    }
    if (!listEditorLayerIds().includes(selectedLayer)) {
      selectedLayer = UICore.getDefaultSelectedLayer(currentScreenId, ui);
      selectedInternalLayerId = null;
      return;
    }
    if (selectedInternalLayerId && isComponentWithInternalLayers(selectedLayer)) {
      if (!UICore.getInternalLayer(ui, selectedLayer, selectedInternalLayerId, currentScreenId)) {
        selectedInternalLayerId = null;
      }
    } else {
      selectedInternalLayerId = null;
    }
  }

  function imageLayerAssetActive(layerId) {
    if (!isImageLayer(layerId)) return false;
    const layer = UICore.getImageLayer(ui, UICore.parseImageLayerLayerId(layerId), currentScreenId);
    return !!String(layer?.assetName || "").trim();
  }

  function layerSupportsRotation(layerId) {
    if (isSystemBackgroundLayer(layerId)) return imageLayerAssetActive(layerId);
    if (isImageLayer(layerId)) return imageLayerAssetActive(layerId);
    if (isSpriteLayer(layerId)) return spriteLayerActive(layerId);
    return false;
  }

  function getEditableRect(layerId, subTarget) {
    if (selectedInternalLayerId && isComponentWithInternalLayers(layerId)) {
      return UICore.getInternalLayerCanvasRect(ui, layerId, selectedInternalLayerId, currentScreenId);
    }
    if (isSpriteSlotLayer(layerId)) {
      return UICore.getSpriteSlotEditorRect(ui, UICore.parseSpriteSlotLayerId(layerId));
    }
    if (isSpriteLayer(layerId)) {
      return UICore.getSpriteLayerRect(ui, UICore.parseSpriteLayerLayerId(layerId));
    }
    return UICore.getLayerRect(ui, layerId, currentScreenId);
  }

  function applyLayerRect(layerId, subTarget, rect) {
    if (selectedInternalLayerId && isComponentWithInternalLayers(layerId)) {
      ui = UICore.setInternalLayerCanvasRect(ui, layerId, selectedInternalLayerId, rect, currentScreenId);
      return;
    }
    if (isSpriteSlotLayer(layerId)) {
      ui = UICore.setSpriteSlotRect(ui, UICore.parseSpriteSlotLayerId(layerId), rect);
      return;
    }
    if (isSpriteLayer(layerId)) {
      ui = UICore.setSpriteLayerRect(ui, UICore.parseSpriteLayerLayerId(layerId), rect);
      return;
    }
    ui = UICore.setLayerRect(ui, layerId, rect, currentScreenId);
  }

  function pointerAngleDeg(cx, cy, x, y) {
    return Math.atan2(y - cy, x - cx) * (180 / Math.PI);
  }

  function applyBoxRotationStyle(box, rotation) {
    const rot = UICore.normalizeRotation(rotation);
    if (rot) {
      box.style.transform = `rotate(${rot}deg)`;
      box.style.transformOrigin = "center center";
    } else {
      box.style.transform = "";
      box.style.transformOrigin = "";
    }
  }

  function appendResizeHandles(box) {
    for (const h of HANDLES) {
      const handle = document.createElement("div");
      handle.className = `ue-handle ue-handle-${h}`;
      handle.dataset.handle = h;
      box.appendChild(handle);
    }
  }

  function appendCornerRotateZones(box) {
    for (const c of CORNER_ROTATE) {
      const zone = document.createElement("div");
      zone.className = `ue-rotate-zone ue-rotate-zone-${c}`;
      zone.dataset.handle = "rotate";
      zone.title = t("overlay.rotateTitle");
      box.appendChild(zone);
    }
  }

  function appendTransformHandles(box, withRotate) {
    appendResizeHandles(box);
    if (withRotate) appendCornerRotateZones(box);
  }

  const PREVIEW_CSS_GAME = "GameProject/_template/css/game.css";
  const PREVIEW_CSS_TITLE = "GameProject/_template/css/style.css";

  function setStatus(text, kind) {
    els.statusLine.textContent = text || "";
    els.statusLine.className = `ue-status${kind ? ` ue-status-${kind}` : ""}`;
  }

  function isLayoutTrackedLayer(layerId) {
    if (isSystemBackgroundLayer(layerId)) return true;
    if (isImageLayer(layerId)) return imageLayerAssetActive(layerId);
    if (isSpriteLayer(layerId)) return spriteLayerActive(layerId);
    return isSpriteSlotLayer(layerId);
  }

  function gameKey() {
    return game?.id || params.get("game") || "";
  }

  function uiDraftKey() {
    return `vn_ui_draft_${gameKey()}`;
  }

  function stableUiJson(cfg) {
    return JSON.stringify(UICore.normalizeUi(cfg));
  }

  function readUiDraftPayload() {
    try {
      const raw = localStorage.getItem(uiDraftKey());
      if (!raw) return null;
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  function saveUiDraft(options = {}) {
    const key = gameKey();
    if (!key) return false;
    try {
      ui.version = UICore.UI_VERSION;
      localStorage.setItem(
        uiDraftKey(),
        JSON.stringify({
          savedAt: Date.now(),
          ui,
          currentScreenId,
          screenUiState,
          selectedLayer,
          selectedInternalLayerId,
          previewMode: UICore.screenUsesSaveRuntime(currentScreenId)
            ? (previewMode === "load" ? "load" : "save")
            : (isChoicePreviewActive() ? "choice" : "dialogue"),
        }),
      );
      if (!options.silent) {
        const now = new Date().toLocaleTimeString(localeTag(), { hour: "2-digit", minute: "2-digit" });
        setStatus(t("messages.draftSaved", { time: now }));
      }
      return true;
    } catch (e) {
      console.warn("界面草稿保存失败:", e);
      return false;
    }
  }

  function scheduleDraftSave() {
    clearTimeout(draftSaveTimer);
    draftSaveTimer = setTimeout(() => saveUiDraft({ silent: true }), 600);
  }

  function flushDraftSave() {
    clearTimeout(draftSaveTimer);
    draftSaveTimer = null;
    saveUiDraft({ silent: true });
  }

  function captureUiSnapshot() {
    saveScreenUiState();
    return {
      ui: JSON.parse(JSON.stringify(ui)),
      currentScreenId,
      screenUiState: JSON.parse(JSON.stringify(screenUiState)),
      selectedLayer,
      selectedInternalLayerId,
      overlaySubTarget,
      previewMode: isChoicePreviewActive() ? "choice" : "dialogue",
    };
  }

  function snapshotsEqual(a, b) {
    if (!a || !b) return false;
    return stableUiJson(a.ui) === stableUiJson(b.ui)
      && a.currentScreenId === b.currentScreenId
      && stableUiJson(a.screenUiState || {}) === stableUiJson(b.screenUiState || {})
      && a.selectedLayer === b.selectedLayer
      && a.selectedInternalLayerId === b.selectedInternalLayerId
      && a.overlaySubTarget === b.overlaySubTarget;
  }

  function updateUndoRedoButtons() {
    if (els.btnUndo) els.btnUndo.disabled = history.pointer <= 0;
    if (els.btnRedo) els.btnRedo.disabled = history.pointer >= history.stack.length - 1;
  }

  function initHistory() {
    clearTimeout(history.debounceTimer);
    history.debounceTimer = null;
    history.isOperation = true;
    history.stack = [captureUiSnapshot()];
    history.pointer = 0;
    history.isOperation = false;
    updateUndoRedoButtons();
  }

  function pushHistoryNow() {
    if (history.isOperation) return;

    clearTimeout(history.debounceTimer);
    history.debounceTimer = null;

    const snap = captureUiSnapshot();
    const top = history.stack[history.pointer];
    if (top && snapshotsEqual(top, snap)) return;

    if (history.pointer < history.stack.length - 1) {
      history.stack = history.stack.slice(0, history.pointer + 1);
    }

    history.stack.push(snap);
    if (history.stack.length > HISTORY_MAX) {
      history.stack.shift();
    } else {
      history.pointer++;
    }
    updateUndoRedoButtons();
  }

  function scheduleHistoryPush() {
    if (history.isOperation) return;
    clearTimeout(history.debounceTimer);
    history.debounceTimer = setTimeout(() => pushHistoryNow(), HISTORY_DEBOUNCE_MS);
  }

  function flushHistory() {
    if (history.debounceTimer) {
      clearTimeout(history.debounceTimer);
      history.debounceTimer = null;
      pushHistoryNow();
    }
  }

  function recordHistoryNow() {
    flushHistory();
    pushHistoryNow();
  }

  function applyHistorySnapshot(snap) {
    history.isOperation = true;
    const prevScreen = currentScreenId;
    ui = UICore.normalizeUi(JSON.parse(JSON.stringify(snap.ui)));
    if (snap.currentScreenId) currentScreenId = UICore.resolveEditorScreenId(snap.currentScreenId);
    if (snap.screenUiState) {
      for (const id of UICore.SCREEN_IDS) {
        if (snap.screenUiState[id]) screenUiState[id] = { ...screenUiState[id], ...snap.screenUiState[id] };
      }
    }
    selectedLayer = snap.selectedLayer;
    selectedInternalLayerId = snap.selectedInternalLayerId || null;
    overlaySubTarget = snap.overlaySubTarget;
    ensureValidSelectedLayer();
    updatePreviewModeUi();
    clearDirtyLayers();
    history.isOperation = false;

    updateScreenToolbar();
    if (prevScreen !== currentScreenId) initPreviewFrame();

    markDirty({ skipHistory: true });
    renderLayerList();
    renderPalette();
    renderPropertyPanel();
    renderPreview();
    updateLayerToolState();
    updateUndoRedoButtons();
  }

  function undo() {
    flushHistory();
    if (history.pointer <= 0) return;
    history.pointer--;
    applyHistorySnapshot(history.stack[history.pointer]);
  }

  function redo() {
    if (history.pointer >= history.stack.length - 1) return;
    history.pointer++;
    applyHistorySnapshot(history.stack[history.pointer]);
  }

  function markDirty(options = {}) {
    dirty = true;
    setStatus(t("messages.unsavedChanges"));
    scheduleDraftSave();
    if (options.skipHistory || history.isOperation) return;
    if (options.immediate) {
      recordHistoryNow();
    } else {
      scheduleHistoryPush();
    }
  }

  function markLayoutDirty(layerId, options = {}) {
    if (layerId && isLayoutTrackedLayer(layerId)) {
      dirtyLayerIds.add(layerId);
    }
    markDirty(options);
  }

  function clearDirtyLayers() {
    dirtyLayerIds.clear();
  }

  function isDraggableLayer(id) {
    return listEditorDraggableLayerIds().includes(id);
  }

  function isSpriteSlotLayer(id) {
    return !!UICore.parseSpriteSlotLayerId(id);
  }

  function isSpriteLayer(id) {
    return !!UICore.parseSpriteLayerLayerId(id);
  }

  function spriteLayerActive(id) {
    if (!isSpriteLayer(id)) return false;
    const layer = UICore.getSpriteLayer(ui, UICore.parseSpriteLayerLayerId(id));
    return !!(String(layer?.character || "").trim() && String(layer?.expression || "").trim());
  }

  function getRegistrySprites() {
    return Array.isArray(resources?.sprites) ? resources.sprites : [];
  }

  function getRegistrySpineCharacters() {
    return Array.isArray(resources?.spineCharacters) ? resources.spineCharacters : [];
  }

  function getPreviewSpineManager() {
    if (!previewSpineManager && typeof SpineRuntime !== "undefined") {
      previewSpineManager = SpineRuntime.createManager();
    }
    return previewSpineManager;
  }

  function clearPreviewSpineHosts() {
    getPreviewSpineManager()?.disposeAll();
  }

  /** 预览 iframe 内需用游戏项目绝对 URL，Spine AssetManager 才能正确加载 atlas 贴图 */
  function spineConfigForPreview(config) {
    if (!config) return null;
    return {
      ...config,
      skeleton: assetUrlForPreview(config.skeleton),
      atlas: assetUrlForPreview(config.atlas),
    };
  }

  function resolveVisualForPreview(character, expression) {
    if (typeof ResourceCore === "undefined") {
      return findRegistrySprite(character, expression);
    }
    return ResourceCore.resolveSprite(resources, character, expression);
  }

  function mountPreviewSpine(container, hostKey, spineConfig) {
    const manager = getPreviewSpineManager();
    if (!manager || !container || !spineConfig) return;
    container.style.position = container.style.position || "relative";
    manager.show(hostKey, container, spineConfigForPreview(spineConfig));
  }

  function appendSpriteVisualToWrap(wrap, character, expression, hostKey) {
    const hit = resolveVisualForPreview(character, expression);
    if (hit?.kind === "spine") {
      const badge = document.createElement("span");
      badge.className = "ui-sprite__spine-badge";
      badge.textContent = "Spine";
      wrap.appendChild(badge);
      mountPreviewSpine(wrap, hostKey, hit);
      return;
    }
    const file = hit?.file || hit;
    if (file && typeof file === "string") {
      const img = wrap.ownerDocument.createElement("img");
      img.className = wrap.classList.contains("sprite") ? "sprite-image" : "ui-sprite__img";
      img.src = assetUrlForPreview(file);
      img.alt = character;
      wrap.appendChild(img);
      return;
    }
    const ph = wrap.ownerDocument.createElement("span");
    ph.className = wrap.classList.contains("sprite") ? "sprite-name" : "ui-sprite__placeholder";
    ph.textContent = `${character}·${expression}`;
    wrap.appendChild(ph);
  }

  function getRegistryImages() {
    return Array.isArray(resources?.images) ? resources.images : [];
  }

  function getRegistryBackgroundGroups() {
    return Array.isArray(resources?.backgroundGroups) ? resources.backgroundGroups : [];
  }

  function findRegistryBackgroundGroup(name) {
    const n = String(name || "").trim();
    return getRegistryBackgroundGroups().find((g) => g.name === n) || null;
  }

  function buildBgGroupOptions(selectedName) {
    const assetName = String(selectedName || "").trim();
    const groups = getRegistryBackgroundGroups();
    if (!groups.length) {
      return `<option value="">${t("options.noBgGroupsInResources")}</option>`;
    }
    const noneOpt = `<option value=""${!assetName ? " selected" : ""}>${t("options.none")}</option>`;
    const opts = groups.map((g) => {
      const name = String(g.name);
      return `<option value="${name.replace(/"/g, "&quot;")}"${name === assetName ? " selected" : ""}>${name}</option>`;
    }).join("");
    return noneOpt + opts;
  }

  function buildBgPlaneOptions(groupName, selectedPlane) {
    const group = findRegistryBackgroundGroup(groupName);
    const plane = String(selectedPlane || "").trim();
    if (!group?.layers?.length) {
      return `<option value="">${t("options.none")}</option>`;
    }
    return group.layers.map((layer) => {
      const id = String(layer.id);
      return `<option value="${id.replace(/"/g, "&quot;")}"${id === plane ? " selected" : ""}>${id}</option>`;
    }).join("");
  }

  function buildImageAssetOptions(selectedName) {
    const assetName = String(selectedName || "").trim();
    const images = getRegistryImages();
    if (!images.length) {
      return `<option value="">${t("options.noImagesInResources")}</option>`;
    }
    const noneOpt = `<option value=""${!assetName ? " selected" : ""}>${t("options.none")}</option>`;
    const opts = images.map((img) => {
      const name = String(img.name);
      return `<option value="${name.replace(/"/g, "&quot;")}"${name === assetName ? " selected" : ""}>${name}</option>`;
    }).join("");
    return noneOpt + opts;
  }

  function buildSpriteCharOptions(selectedChar) {
    const character = String(selectedChar || "").trim();
    const sprites = getRegistrySprites();
    const spineChars = getRegistrySpineCharacters();
    const characters = [...new Set([
      ...sprites.map((s) => s.character),
      ...spineChars.map((s) => s.character),
    ])];
    if (!characters.length) {
      return `<option value="">${t("options.noSpritesInResources")}</option>`;
    }
    const noneOpt = `<option value=""${!character ? " selected" : ""}>${t("options.none")}</option>`;
    const opts = characters.map((c) => {
      const name = String(c);
      return `<option value="${name.replace(/"/g, "&quot;")}"${name === character ? " selected" : ""}>${name}</option>`;
    }).join("");
    return noneOpt + opts;
  }

  function buildSpriteExprOptions(character, selectedExpr) {
    const expr = String(selectedExpr || "").trim();
    const char = String(character || "").trim();
    if (!char) {
      return `<option value="">${t("options.none")}</option>`;
    }
    const exprs = [
      ...new Set([
        ...getRegistrySprites()
          .filter((s) => s.character === char)
          .map((s) => s.expression),
        ...Object.keys(
          getRegistrySpineCharacters().find((s) => s.character === char)?.expressions || {},
        ),
      ]),
    ];
    if (!exprs.length) {
      return `<option value="">${t("options.noExpression")}</option>`;
    }
    const noneOpt = `<option value=""${!expr ? " selected" : ""}>${t("options.none")}</option>`;
    const opts = exprs.map((e) => {
      const name = String(e);
      return `<option value="${name.replace(/"/g, "&quot;")}"${name === expr ? " selected" : ""}>${name}</option>`;
    }).join("");
    return noneOpt + opts;
  }

  function findRegistrySprite(character, expression) {
    const ch = String(character || "").trim();
    const ex = String(expression || "").trim();
    return getRegistrySprites().find((s) => s.character === ch && s.expression === ex) || null;
  }

  function findRegistryImage(name) {
    const n = String(name || "").trim();
    return getRegistryImages().find((img) => img.name === n) || null;
  }

  function clearPreviewBackgroundImage(doc) {
    const ph = doc.getElementById("bg-placeholder");
    ph?.querySelectorAll(".bg-image, .bg-group, .se-preview-bg-error").forEach((el) => el.remove());
  }

  function applyPreviewBackgroundGroup(doc) {
    clearPreviewBackgroundImage(doc);
    const placeholder = doc.getElementById("bg-placeholder");
    if (!placeholder) return;

    const sys = UICore.getImageLayer(ui, UICore.SYSTEM_BG_IMAGE_ID, currentScreenId);
    const groupName =
      String(sys?.assetName || "").trim() ||
      String(UICore.getEditorPreview(ui).background || "").trim();
    if (!groupName) return;

    const group = findRegistryBackgroundGroup(groupName);
    if (!group?.layers?.length) {
      const err = doc.createElement("div");
      err.className = "se-preview-bg-error";
      err.textContent = `未找到背景组：${groupName}`;
      err.style.cssText =
        "position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#ffb4b4;background:#142018;z-index:8;";
      placeholder.appendChild(err);
      return;
    }

    ui = UICore.ensureBgGroupPlanes(
      ui,
      groupName,
      group.layers.map((l) => l.id),
    );
    placeholder.style.background = "#0a0e12";
    const host = doc.createElement("div");
    host.className = "bg-group";
    host.dataset.bgGroup = groupName;
    const sorted = [...group.layers].sort((a, b) => (a.z || 0) - (b.z || 0));
    for (const layer of sorted) {
      const entry = findRegistryImage(layer.assetName);
      const plane = doc.createElement("div");
      plane.className = "bg-plane";
      plane.dataset.planeId = layer.id;
      plane.dataset.bgGroup = groupName;
      plane.dataset.depth = String(layer.depth ?? 1);
      if (entry?.file) {
        const img = doc.createElement("img");
        img.className = "bg-plane__img";
        img.src = assetUrlForPreview(entry.file);
        img.alt = layer.assetName || layer.id;
        plane.appendChild(img);
      } else {
        const ph = doc.createElement("span");
        ph.textContent = layer.assetName || layer.id;
        ph.style.cssText = "display:flex;align-items:center;justify-content:center;height:100%;color:#ccc;";
        plane.appendChild(ph);
      }
      host.appendChild(plane);
    }
    placeholder.appendChild(host);
  }

  function applyPreviewImageLayersToPreview(doc) {
    let container = doc.getElementById("image-layer");
    if (!container) {
      container = doc.createElement("div");
      container.id = "image-layer";
      container.className = "image-layer";
      const spriteLayer = doc.getElementById("sprite-layer");
      if (spriteLayer?.parentNode) spriteLayer.parentNode.insertBefore(container, spriteLayer);
    }
    container.innerHTML = "";

    for (const layer of UICore.getImageLayers(ui, currentScreenId)) {
      if (UICore.isSystemBackgroundImageLayer?.(layer) || layer.id === UICore.SYSTEM_BG_IMAGE_ID) {
        continue;
      }
      const assetName = String(layer.assetName || "").trim();
      if (!assetName) continue;

      const entry = findRegistryImage(assetName);
      const wrap = doc.createElement("div");
      wrap.className = "ui-image";
      wrap.dataset.imageAsset = assetName;
      wrap.dataset.imageId = layer.id;

      if (entry?.file) {
        const img = doc.createElement("img");
        img.className = "ui-image__img";
        img.src = assetUrlForPreview(entry.file);
        img.alt = assetName;
        wrap.appendChild(img);
      } else {
        const ph = doc.createElement("span");
        ph.className = "ui-image__placeholder";
        ph.textContent = assetName;
        wrap.appendChild(ph);
      }
      container.appendChild(wrap);
    }
  }

  /** 编辑器预览：始终画出视频槽占位，便于拖拽窗口；运行时播放才用真正的 <video> */
  function applyPreviewVideoLayersToPreview(doc) {
    if (!UICore.screenUsesGameRuntime(currentScreenId)) return;
    let container = doc.getElementById("video-layer");
    if (!container) {
      container = doc.createElement("div");
      container.id = "video-layer";
      container.className = "video-layer";
      const spriteLayer = doc.getElementById("sprite-layer");
      if (spriteLayer?.parentNode) {
        spriteLayer.parentNode.insertBefore(container, spriteLayer);
      } else {
        const imageLayer = doc.getElementById("image-layer");
        if (imageLayer?.parentNode) {
          imageLayer.parentNode.insertBefore(container, imageLayer.nextSibling);
        }
      }
    }
    container.innerHTML = "";

    for (const layer of UICore.getVideoLayers(ui, currentScreenId)) {
      const wrap = doc.createElement("div");
      wrap.className = "ui-video";
      wrap.dataset.videoId = layer.id;
      const ph = doc.createElement("div");
      ph.className = "ui-video__placeholder";
      ph.textContent = layer.name || layer.id;
      wrap.appendChild(ph);
      container.appendChild(wrap);
    }
  }

  function applyPreviewSpriteLayersToPreview(doc) {
    clearPreviewSpineHosts();

    let container = doc.getElementById("sprite-layer");
    if (!container) {
      container = doc.createElement("div");
      container.id = "sprite-layer";
      container.className = "sprite-layer";
      const gameContainer = doc.getElementById("game-container");
      if (gameContainer) gameContainer.appendChild(container);
    }
    container.innerHTML = "";

    for (const layer of UICore.getSpriteLayers(ui)) {
      const character = String(layer.character || "").trim();
      const expression = String(layer.expression || "").trim();
      if (!character || !expression) continue;

      const entry = findRegistrySprite(character, expression);
      const wrap = doc.createElement("div");
      wrap.className = "ui-sprite";
      wrap.dataset.spriteId = layer.id;
      wrap.dataset.spriteAsset = UICore.spriteAssetKey(character, expression);

      if (entry?.file) {
        const img = doc.createElement("img");
        img.className = "ui-sprite__img";
        img.src = assetUrlForPreview(entry.file);
        img.alt = character;
        wrap.appendChild(img);
      } else {
        appendSpriteVisualToWrap(wrap, character, expression, `ui-sprite-${layer.id}`);
      }
      container.appendChild(wrap);
    }

    applyPreviewSlotSpriteToPreview(doc, container);
  }

  function applyPreviewSlotSpriteToPreview(doc, container) {
    const slotLayer = container || doc.getElementById("sprite-layer");
    if (!slotLayer) return;
    if (UICore.parseSpriteLayerLayerId(selectedLayer)) return;

    const preview = UICore.getEditorPreview(ui);
    const character = String(preview.character || "").trim();
    const expression = String(preview.expression || "").trim();
    if (!character || !expression) return;
    const staticEntry = findRegistrySprite(character, expression);

    let slotId = UICore.parseSpriteSlotLayerId(selectedLayer);
    if (!slotId) {
      slotId = UICore.getSpriteSlots(ui)[0]?.id;
    }
    const slot = UICore.getSpriteSlot(ui, slotId);
    if (!slot) return;

    const el = doc.createElement("div");
    el.className = "sprite";
    el.dataset.slotId = slot.id;
    el.dataset.spriteAsset = UICore.spriteAssetKey(character, expression);

    if (staticEntry?.file) {
      const img = doc.createElement("img");
      img.className = "sprite-image";
      img.src = assetUrlForPreview(staticEntry.file);
      img.alt = character;
      el.appendChild(img);
    } else {
      appendSpriteVisualToWrap(el, character, expression, `slot-${slot.id}`);
    }
    slotLayer.appendChild(el);
  }

  function applyPreviewSpriteToPreview(doc) {
    applyPreviewSpriteLayersToPreview(doc);
  }

  function assetUrlForPreview(file) {
    const f = String(file || "").trim();
    if (!f) return "";
    if (/^https?:\/\//i.test(f) || f.startsWith("data:")) return f;
    const root = GameStore.gameRoot(game);
    return `${root}/${f.replace(/^\//, "")}`;
  }

  function layerLabel(id) {
    return UICore.getLayerLabel(ui, id, currentScreenId);
  }

  function previewCssForScreen() {
    if (
      UICore.screenUsesGameRuntime(currentScreenId)
      || UICore.screenUsesSaveRuntime(currentScreenId)
      || UICore.screenUsesSettingsRuntime(currentScreenId)
      || UICore.screenUsesHistoryRuntime(currentScreenId)
      || UICore.screenUsesPlayRuntime(currentScreenId)
      || UICore.screenUsesOverlayRuntime(currentScreenId)
    ) {
      return PREVIEW_CSS_GAME;
    }
    return PREVIEW_CSS_TITLE;
  }

  function previewBodyHtml() {
    if (UICore.screenUsesSaveRuntime(currentScreenId)) {
      return `<div id="game-container">
    <div id="save-screen" class="save-screen">
      <div id="save-overlay" class="ui-component-root"></div>
      <div id="save-header" class="ui-component-root"></div>
      <div id="save-slot-grid" class="ui-component-root"></div>
      <div id="save-slot-template" class="ui-component-root" aria-hidden="true"></div>
      <div id="save-hint" class="ui-component-root"></div>
      <div id="save-toast" class="ui-component-root" hidden></div>
    </div>
  </div>`;
    }
    if (UICore.screenUsesSettingsRuntime(currentScreenId)) {
      return `<div id="game-container">
    <div id="settings-screen" class="settings-screen">
      <div id="settings-overlay" class="ui-component-root"></div>
      <div id="settings-header" class="ui-component-root"></div>
      <div id="settings-body" class="ui-component-root"></div>
    </div>
  </div>`;
    }
    if (UICore.screenUsesPlayRuntime(currentScreenId)) {
      return `<div id="game-container">
    <div id="play-screen" class="play-screen">
      <div id="play-overlay" class="ui-component-root"></div>
      <div id="play-header" class="ui-component-root"></div>
      <div id="play-body" class="ui-component-root"></div>
    </div>
  </div>`;
    }
    if (UICore.screenUsesHistoryRuntime(currentScreenId)) {
      return `<div id="game-container">
    <div id="history-screen" class="history-screen">
      <div id="history-overlay" class="ui-component-root"></div>
      <div id="history-header" class="ui-component-root"></div>
      <div id="history-list" class="ui-component-root"></div>
      <div id="history-entry-template" class="ui-component-root" aria-hidden="true"></div>
    </div>
  </div>`;
    }
    if (UICore.screenUsesOverlayRuntime(currentScreenId)) {
      const hostId = UICore.uiEntitiesHostId(currentScreenId);
      return `<div id="game-container">
    <div id="custom-overlay-root" class="custom-overlay-root">
      <div class="custom-overlay-backdrop"></div>
      <div id="${hostId}" class="ui-entities-host"></div>
    </div>
  </div>`;
    }
    if (UICore.screenUsesGameRuntime(currentScreenId)) {
      return `<div id="game-container">
    <div id="bg-layer" class="bg-layer">
      <div id="bg-placeholder" class="bg-placeholder"></div>
      <p id="bg-label" class="bg-label">林间小道</p>
    </div>
    <div id="effect-layer" class="effect-layer" hidden></div>
    <div id="image-layer" class="image-layer"></div>
    <div id="video-layer" class="video-layer"></div>
    <div id="sprite-layer" class="sprite-layer"></div>
    <div id="scene-banner" class="scene-banner">
      <p id="scene-location" class="scene-location">林间小道</p>
      <p id="scene-time" class="scene-time">午后</p>
    </div>
    <div id="dialogue-box" class="dialogue-box ui-component-root"></div>
    <div id="choice-box" class="choice-box ui-component-root" hidden></div>
    <div id="game-hud" class="game-hud ui-component-root"></div>
    <nav class="game-toolbar" aria-hidden="true">
      <button type="button" class="toolbar-btn" disabled>存档</button>
      <button type="button" class="toolbar-btn" disabled>读档</button>
      <button type="button" class="toolbar-btn" disabled>设置</button>
      <button type="button" class="toolbar-btn" disabled>历史</button>
      <button type="button" class="toolbar-btn" disabled>菜单</button>
      <button type="button" class="toolbar-btn" disabled>日志</button>
      <button type="button" class="toolbar-btn" disabled>全屏</button>
    </nav>
  </div>`;
    }
    return `<div id="game-container">
    <div id="bg-layer" class="bg-layer">
      <div id="bg-placeholder" class="bg-placeholder"></div>
    </div>
    <div id="image-layer" class="image-layer"></div>
    <div id="title-header" class="title-header ui-component-root"></div>
    <div id="menu-panel" class="menu-panel ui-component-root"></div>
    <div id="title-footer" class="title-footer ui-component-root"></div>
  </div>`;
  }

  function previewHtml() {
    const css = previewCssForScreen();
    const body = previewBodyHtml();
    const gameToolbarPreviewCss = UICore.screenUsesGameRuntime(currentScreenId)
      ? `
    .game-toolbar { pointer-events: none; }
    .game-toolbar .toolbar-btn { cursor: default; }`
      : "";
    const historyPreviewCss = UICore.screenUsesHistoryRuntime(currentScreenId)
      ? `
    #history-entry-template { visibility: visible !important; pointer-events: none !important; }
    #history-list { overflow: hidden !important; }`
      : "";
    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <link rel="stylesheet" href="${css}">
  <style>
    html, body, #game-container { width: 1920px; height: 1080px; overflow: hidden; margin: 0; position: relative; }
    #game-container { background: #0d1117; }${gameToolbarPreviewCss}${historyPreviewCss}
  </style>
</head>
<body>
  ${body}
</body>
</html>`;
  }

  function initPreviewFrame() {
    const doc = els.previewFrame.contentDocument;
    doc.open();
    doc.write(previewHtml());
    doc.close();
  }

  function isChoicePreviewActive() {
    return UICore.screenUsesGameRuntime(currentScreenId) && selectedLayer === "choice-box";
  }

  function updatePreviewModeUi() {
    if (UICore.screenUsesSaveRuntime(currentScreenId)) {
      const mode = previewMode === "load" ? "load" : "save";
      els.saveModeBtns?.querySelectorAll(".ue-mode-btn").forEach((btn) => {
        btn.classList.toggle("is-active", btn.dataset.saveMode === mode);
      });
      return;
    }
    if (!UICore.screenUsesGameRuntime(currentScreenId)) return;
    previewMode = isChoicePreviewActive() ? "choice" : "dialogue";
    els.modeBtns?.querySelectorAll(".ue-mode-btn").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.mode === previewMode);
    });
  }

  function isLayerVisibleInMode(layerId) {
    if (UICore.screenUsesSaveRuntime(currentScreenId)) {
      if (layerId === "save-slot-template") return selectedLayer === "save-slot-template";
      return true;
    }
    if (!UICore.screenUsesGameRuntime(currentScreenId)) return true;
    if (isChoicePreviewActive()) {
      if (layerId === "dialogue-box") return false;
      return true;
    }
    if (layerId === "choice-box") return false;
    return true;
  }

  function isLayerEditorVisible(layerId) {
    return UICore.getLayerEditor(ui, layerId, currentScreenId).visible;
  }

  function applyPreviewChoiceSamples(doc) {
    const choiceBox = doc.getElementById("choice-box");
    if (!choiceBox) return;

    choiceBox.querySelector(".choice-runtime-list")?.remove();

    if (choiceBox.hidden) return;

    const btnLayer = UICore.getInternalLayer(ui, "choice-box", "ch_hit", currentScreenId);
    const btnRect = btnLayer?.rect || { x: 660, y: 400, w: 600, h: 48 };
    const gap = 10;
    const samples = ["左边的小径", "右边的大路", "返回"];

    const list = doc.createElement("div");
    list.className = "choice-runtime-list";
    list.style.cssText = "position:absolute;inset:0;pointer-events:none;z-index:9999;";

    for (const [index, label] of samples.entries()) {
      const btn = doc.createElement("div");
      btn.className = "choice-btn choice-runtime-btn";
      btn.textContent = label;
      btn.style.position = "absolute";
      btn.style.left = `${btnRect.x}px`;
      btn.style.top = `${btnRect.y + index * (btnRect.h + gap)}px`;
      btn.style.width = `${btnRect.w}px`;
      btn.style.height = `${btnRect.h}px`;
      btn.style.pointerEvents = "none";
      list.appendChild(btn);
    }

    choiceBox.appendChild(list);

    for (const role of ["choice-hit", "choice-deco-bg", "choice-deco-label"]) {
      const el = choiceBox.querySelector(`[data-internal-role="${role}"]`);
      if (el) el.style.visibility = "hidden";
    }
  }

  function applyPreviewSaveTexts(doc) {
    const copy = UICore.getSaveRuntimeCopy(ui, getActiveRuntimeCopyLocale());
    const loadMode = isSavePreviewLoadMode();
    const titleEl = doc.querySelector('[data-internal-role="save-title"]');
    const hintEl = doc.querySelector('[data-internal-role="save-hint-text"]');
    if (titleEl) titleEl.textContent = loadMode ? copy.titleLoad : copy.titleSave;
    if (hintEl) hintEl.textContent = loadMode ? copy.hintLoad : copy.hintSave;
  }

  function applyPreviewTitleTexts(doc) {
    const copy = UICore.getTitleRuntimeCopy(ui, getActiveRuntimeCopyLocale());
    const map = {
      subtitle: "subtitle",
      title: "title",
      tagline: "tagline",
      credits: "credits",
      start: "menu-start-deco-label",
      continue: "menu-continue-deco-label",
      load: "menu-load-deco-label",
      settings: "menu-settings-deco-label",
      fullscreen: "menu-fullscreen-deco-label",
    };
    for (const [key, role] of Object.entries(map)) {
      const text = copy[key];
      if (!text) continue;
      doc.querySelectorAll(`[data-internal-role="${role}"]`).forEach((el) => {
        el.textContent = text;
      });
    }
  }

  function applyPreviewSaveSamples(doc) {
    const grid = doc.getElementById("save-slot-grid");
    const template = doc.getElementById("save-slot-template");
    if (!grid || !template) return;

    grid.innerHTML = "";
    const copy = UICore.getSaveRuntimeCopy(ui, getActiveRuntimeCopyLocale());
    const emptyLabel = copy.emptySlot || UICore.getSaveInternalPreviewText(ui, "save-slot-template", "save-slot-empty");
    const loadMode = isSavePreviewLoadMode();
    const gridCfg = UICore.getSaveGrid(ui);
    const pageSize = Math.min(gridCfg.cols * gridCfg.rows, 6);
    const samples = [
      { slot: 1, hasData: true, label: "示例章节 · 步骤 3", savedAt: new Date().toISOString() },
      { slot: 2, hasData: true, label: "第二章 · 步骤 8", savedAt: new Date().toISOString() },
      { slot: 3, hasData: false },
      { slot: 4, hasData: false },
    ].slice(0, pageSize);

    for (const item of samples) {
      const btn = doc.createElement("button");
      btn.type = "button";
      btn.className = "save-runtime-slot";
      btn.style.pointerEvents = "none";
      btn.innerHTML = template.innerHTML;

      const noEl = btn.querySelector('[data-internal-role="save-slot-no"]');
      const labelEl = btn.querySelector('[data-internal-role="save-slot-label"]');
      const timeEl = btn.querySelector('[data-internal-role="save-slot-time"]');
      const emptyEl = btn.querySelector('[data-internal-role="save-slot-empty"]');

      if (noEl) noEl.textContent = `${item.slot} 号`;
      btn.classList.remove("save-runtime-slot--filled", "save-runtime-slot--empty");

      if (item.hasData) {
        btn.classList.add("save-runtime-slot--filled");
        if (labelEl) labelEl.textContent = item.label;
        if (timeEl) {
          timeEl.textContent = new Date(item.savedAt).toLocaleString("zh-CN", {
            month: "numeric",
            day: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          });
        }
        if (emptyEl) emptyEl.hidden = true;
      } else {
        btn.classList.add("save-runtime-slot--empty");
        if (labelEl) labelEl.textContent = "";
        if (timeEl) timeEl.textContent = "";
        if (emptyEl) {
          emptyEl.hidden = false;
          emptyEl.textContent = emptyLabel;
        }
        if (loadMode) btn.disabled = true;
      }

      grid.appendChild(btn);
    }

    template.style.visibility = selectedLayer === "save-slot-template" ? "visible" : "hidden";
    applyPreviewSaveTexts(doc);
  }

  function applyPreviewSettingsTexts(doc) {
    const copy = UICore.getSettingsRuntimeCopy(ui, getActiveRuntimeCopyLocale());
    const map = {
      "settings-title": copy.title,
      "settings-close-deco-label": copy.closeLabel,
      "settings-bgm-label": copy.bgmLabel,
      "settings-se-label": copy.seLabel,
      "settings-text-speed-label": copy.textSpeedLabel,
    };
    for (const [role, text] of Object.entries(map)) {
      const el = doc.querySelector(`[data-internal-role="${role}"]`);
      if (el) el.textContent = text;
    }
  }

  function applyPreviewHistorySamples(doc) {
    const list = doc.getElementById("history-list");
    const template = doc.getElementById("history-entry-template");
    if (!list || !template) return;

    const copy = UICore.getHistoryRuntimeCopy(ui, getActiveRuntimeCopyLocale());
    const titleEl = doc.querySelector('[data-internal-role="history-title"]');
    if (titleEl) titleEl.textContent = copy.title;

    list.innerHTML = "";

    template.removeAttribute("aria-hidden");
    template.style.setProperty("visibility", "visible", "important");

    const avatarEl = template.querySelector('[data-internal-role="history-entry-avatar"]');
    if (avatarEl) {
      avatarEl.innerHTML = "";
      const placeholder = doc.createElement("span");
      placeholder.className = "history-avatar-placeholder";
      placeholder.textContent = "头像";
      avatarEl.appendChild(placeholder);
    }
  }

  function applyPreviewSettingsSamples(doc) {
    const defs = [
      { role: "settings-bgm-control", min: 0, max: 100, value: 80 },
      { role: "settings-se-control", min: 0, max: 100, value: 80 },
      { role: "settings-text-speed-control", min: 1, max: 10, value: 5 },
    ];
    for (const def of defs) {
      const host = doc.querySelector(`[data-internal-role="${def.role}"]`);
      if (!host) continue;
      host.innerHTML = "";
      const input = doc.createElement("input");
      input.type = "range";
      input.className = "settings-runtime-range";
      input.min = String(def.min);
      input.max = String(def.max);
      input.value = String(def.value);
      input.style.pointerEvents = "none";
      host.appendChild(input);
    }
    applyPreviewSettingsTexts(doc);
  }

  function applyPreviewPlayTexts(doc) {
    const playId = UICore.parsePlayEditorScreenId(currentScreenId);
    if (!playId) return;
    const copy = UICore.getPlayRuntimeCopy(ui, playId, getActiveRuntimeCopyLocale());
    const map = {
      title: "play-title",
      closeLabel: "play-close-deco-label",
      hint: "play-hint",
      primaryLabel: "play-primary-deco-label",
    };
    for (const [key, role] of Object.entries(map)) {
      const text = copy[key];
      if (!text) continue;
      doc.querySelectorAll(`[data-internal-role="${role}"]`).forEach((el) => {
        el.textContent = text;
      });
    }
  }

  function applyPreviewGameHudState(doc) {
    const hud = doc.getElementById("game-hud");
    if (!hud) return;
    const copy = UICore.getHudRuntimeCopy(ui, getActiveRuntimeCopyLocale());
    const st = screenUiState.game || {};
    const autoOn = st.previewHudAuto === true;
    const skipMode = st.previewHudSkip || "off";
    const skipOn = skipMode !== "off";

    if (UICore.applyGameHudToggleVisibility) {
      UICore.applyGameHudToggleVisibility(hud, { autoOn, skipOn });
    }

    const autoOff = copy.auto || "自动";
    const skipOff = copy.skip || "跳过";
    let autoOnLabel = autoOff;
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

    hud.querySelectorAll('[data-internal-role="control-auto-off-deco-label"]').forEach((el) => {
      el.textContent = autoOff;
    });
    hud.querySelectorAll('[data-internal-role="control-auto-on-deco-label"]').forEach((el) => {
      el.textContent = autoOnLabel;
    });
    hud.querySelectorAll('[data-internal-role="control-skip-off-deco-label"]').forEach((el) => {
      el.textContent = skipOff;
    });
    hud.querySelectorAll('[data-internal-role="control-skip-on-deco-label"]').forEach((el) => {
      el.textContent = skipOnLabel;
    });
  }

  function applyPreviewUi() {
    updatePreviewModeUi();
    const doc = els.previewFrame.contentDocument;
    if (!doc || !doc.getElementById("game-container")) return;

    ui = UICore.normalizeUi(ui);
    if (UICore.screenUsesPlayRuntime(currentScreenId)) {
      UICore.applyPlayScreenToDocument(doc, ui, currentScreenId, {
        imageResolver: (name) => resolveImageUrlForPreview(name),
      });
      applyPreviewPlayTexts(doc);
    } else if (UICore.screenUsesOverlayRuntime(currentScreenId)) {
      UICore.applyOverlayScreenToDocument(doc, ui, currentScreenId, { hidden: false });
    } else {
      UICore.applyToDocument(doc, ui, {
        screenId: currentScreenId,
        imageResolver: (name) => resolveImageUrlForPreview(name),
      });
    }

    if (UICore.screenUsesGameRuntime(currentScreenId)) {
      const choiceBox = doc.getElementById("choice-box");
      const dialogueBox = doc.getElementById("dialogue-box");
      const gameHud = doc.getElementById("game-hud");
      if (choiceBox && dialogueBox) {
        const showChoice = isChoicePreviewActive();
        const dlgEd = UICore.getLayerEditor(ui, "dialogue-box", currentScreenId);
        const chEd = UICore.getLayerEditor(ui, "choice-box", currentScreenId);
        choiceBox.hidden = !showChoice || !chEd.visible;
        dialogueBox.hidden = showChoice || !dlgEd.visible;
      }
      if (gameHud) {
        const hudEd = UICore.getLayerEditor(ui, "game-hud", currentScreenId);
        gameHud.hidden = !hudEd.visible;
        applyPreviewGameHudState(doc);
      }
      applyPreviewChoiceSamples(doc);
      clearPreviewBackgroundImage(doc);
      applyPreviewBackgroundGroup(doc);
      applyPreviewImageLayersToPreview(doc);
      applyPreviewVideoLayersToPreview(doc);
      applyPreviewSpriteToPreview(doc);
    } else if (UICore.screenUsesSaveRuntime(currentScreenId)) {
      applyPreviewSaveSamples(doc);
    } else if (UICore.screenUsesSettingsRuntime(currentScreenId)) {
      applyPreviewSettingsSamples(doc);
    } else if (UICore.screenUsesPlayRuntime(currentScreenId)) {
      applyPreviewPlayTexts(doc);
    } else if (UICore.screenUsesHistoryRuntime(currentScreenId)) {
      applyPreviewHistorySamples(doc);
    } else if (UICore.screenUsesTitleRuntime(currentScreenId)) {
      applyPreviewTitleTexts(doc);
      applyPreviewImageLayersToPreview(doc);
    }

    const layerIds = UICore.screenUsesOverlayRuntime(currentScreenId)
      ? UICore.listLayerIds(ui, currentScreenId)
      : ["bg-layer", ...UICore.listLayerIds(ui, currentScreenId)];
    for (const id of layerIds) {
      const domId = UICore.getLayerDomId(id, currentScreenId);
      if (!domId) continue;
      const el = doc.getElementById(domId);
      if (!el || el.hidden) continue;
      el.style.opacity = String(UICore.getLayerEditor(ui, id, currentScreenId).opacity);
    }
  }

  function renderPreview() {
    applyPreviewUi();
    updatePreviewLayout();
    renderOverlay();
    syncCoordInputs();
  }

  function updatePreviewLayout() {
    const vp = els.previewViewport;
    const scaler = els.previewScaler;
    const frame = els.previewFrame;
    const overlay = els.canvasOverlay;
    if (!vp || !scaler || !frame) return;

    const pad = 32;
    const availW = Math.max(100, vp.clientWidth - pad);
    const availH = Math.max(100, vp.clientHeight - pad);
    const fit = Math.min(availW / PREVIEW_W, availH / PREVIEW_H);
    displayScale = fit * previewZoom;
    const displayW = PREVIEW_W * displayScale;
    const displayH = PREVIEW_H * displayScale;

    scaler.style.width = `${displayW}px`;
    scaler.style.height = `${displayH}px`;
    frame.style.width = `${PREVIEW_W}px`;
    frame.style.height = `${PREVIEW_H}px`;
    frame.style.transform = `scale(${displayScale})`;

    if (overlay) {
      overlay.style.width = `${PREVIEW_W}px`;
      overlay.style.height = `${PREVIEW_H}px`;
      overlay.style.transform = `scale(${displayScale})`;
    }

    const needsScroll = displayW > availW + 2 || displayH > availH + 2;
    vp.classList.toggle("is-scrollable", needsScroll);
  }

  function syncZoomSelect() {
    if (!els.selZoom) return;
    const presets = [...els.selZoom.options].filter((o) => !o.dataset.customZoom);
    for (const opt of presets) {
      if (Math.abs(Number(opt.value) - previewZoom) < 0.001) {
        els.selZoom.value = opt.value;
        return;
      }
    }
    const pct = Math.round(previewZoom * 100);
    const val = String(Number(previewZoom.toFixed(4)));
    let custom = els.selZoom.querySelector("option[data-custom-zoom]");
    if (!custom) {
      custom = document.createElement("option");
      custom.dataset.customZoom = "1";
      els.selZoom.appendChild(custom);
    }
    custom.value = val;
    custom.textContent = `${pct}%`;
    els.selZoom.value = val;
  }

  function zoomPreviewByWheel(deltaY) {
    const factor = Math.exp(-deltaY * 0.0005);
    const next = Math.min(PREVIEW_ZOOM_MAX, Math.max(PREVIEW_ZOOM_MIN, previewZoom * factor));
    if (Math.abs(next - previewZoom) < 1e-5) return;
    previewZoom = next;
    syncZoomSelect();
    updatePreviewLayout();
    renderOverlay();
  }

  function handlePreviewWheel(e) {
    e.preventDefault();
    e.stopPropagation();
    zoomPreviewByWheel(e.deltaY);
  }

  function bindPreviewZoom() {
    const opts = { passive: false, capture: true };
    els.previewViewport?.addEventListener("wheel", handlePreviewWheel, opts);
    els.previewScaler?.addEventListener("wheel", handlePreviewWheel, opts);
    els.canvasOverlay?.addEventListener("wheel", handlePreviewWheel, opts);
    if (els.previewViewport) {
      els.previewViewport.title = t("canvas.previewZoomTitle");
    }
  }

  function syncCoordInputs() {
    const editingInternal = selectedInternalLayerId && isComponentWithInternalLayers(selectedLayer);
    const editable = editingInternal || isDraggableLayer(selectedLayer);
    const slotOnlyPos = !editingInternal && isSpriteSlotLayer(selectedLayer);
    const rotEnabled = !editingInternal && layerSupportsRotation(selectedLayer);
    [els.coordX, els.coordY, els.coordW, els.coordH].forEach((input) => {
      if (input) input.disabled = !editable;
    });
    if (els.coordW) els.coordW.disabled = !editable || slotOnlyPos;
    if (els.coordH) els.coordH.disabled = !editable || slotOnlyPos;
    if (els.coordR) {
      els.coordR.disabled = !editable || !rotEnabled;
      if (!rotEnabled) els.coordR.value = "";
    }
    if (!editable) return;

    if (slotOnlyPos) {
      const slotId = UICore.parseSpriteSlotLayerId(selectedLayer);
      const pos = UICore.getSpriteSlotPosition(ui, slotId);
      if (els.coordX) els.coordX.value = String(pos.x);
      if (els.coordY) els.coordY.value = String(pos.y);
      if (els.coordW) els.coordW.value = "";
      if (els.coordH) els.coordH.value = "";
      return;
    }

    const r = getEditableRect(selectedLayer, overlaySubTarget);
    if (els.coordX) els.coordX.value = String(r.x);
    if (els.coordY) els.coordY.value = String(r.y);
    if (els.coordW) els.coordW.value = String(r.w);
    if (els.coordH) els.coordH.value = String(r.h);
    if (els.coordR && rotEnabled) els.coordR.value = String(r.rotation || 0);
  }

  function applyCoordFromInputs() {
    if (!selectedLayer) return;
    if (selectedInternalLayerId && isComponentWithInternalLayers(selectedLayer)) {
      const r = {
        x: Number(els.coordX?.value),
        y: Number(els.coordY?.value),
        w: Number(els.coordW?.value),
        h: Number(els.coordH?.value),
      };
      if (![r.x, r.y, r.w, r.h].every(Number.isFinite)) return;
      applyLayerRect(selectedLayer, null, clampLayerRect(selectedLayer, r));
      markLayoutDirty(selectedLayer, { immediate: true });
      applyPreviewUi();
      renderOverlay();
      syncCoordInputs();
      return;
    }
    if (!isDraggableLayer(selectedLayer)) return;
    if (isSpriteSlotLayer(selectedLayer)) {
      const slotId = UICore.parseSpriteSlotLayerId(selectedLayer);
      const x = Number(els.coordX?.value);
      const y = Number(els.coordY?.value);
      if (![x, y].every(Number.isFinite)) return;
      ui = UICore.setSpriteSlotPosition(ui, slotId, { x, y });
      markLayoutDirty(selectedLayer, { immediate: true });
      applyPreviewUi();
      renderOverlay();
      syncCoordInputs();
      renderLayerList();
      return;
    }
    const r = {
      x: Number(els.coordX?.value),
      y: Number(els.coordY?.value),
      w: Number(els.coordW?.value),
      h: Number(els.coordH?.value),
    };
    if (![r.x, r.y, r.w, r.h].every(Number.isFinite)) return;
    if (layerSupportsRotation(selectedLayer)) {
      const rot = Number(els.coordR?.value);
      if (Number.isFinite(rot)) r.rotation = UICore.normalizeRotation(rot);
    }
    applyLayerRect(selectedLayer, overlaySubTarget, clampLayerRect(selectedLayer, r));
    markLayoutDirty(selectedLayer, { immediate: true });
    applyPreviewUi();
    renderOverlay();
    syncCoordInputs();
    renderLayerList();
  }

  function clientToLogical(clientX, clientY) {
    const rect = els.previewScaler.getBoundingClientRect();
    return {
      x: (clientX - rect.left) / displayScale,
      y: (clientY - rect.top) / displayScale,
    };
  }

  function renderGuides(container) {
    const guides = UICore.getLayoutGuides();
    const wrap = document.createElement("div");
    wrap.className = "ue-guides";

    const frame = document.createElement("div");
    frame.className = "ue-canvas-frame";
    wrap.appendChild(frame);

    for (const x of guides.vertical) {
      const line = document.createElement("div");
      line.className = "ue-guide-v";
      if (activeSnapGuides.vertical.includes(x)) line.classList.add("is-active");
      line.style.left = `${x}px`;
      wrap.appendChild(line);
    }
    for (const y of guides.horizontal) {
      const line = document.createElement("div");
      line.className = "ue-guide-h";
      if (activeSnapGuides.horizontal.includes(y)) line.classList.add("is-active");
      line.style.top = `${y}px`;
      wrap.appendChild(line);
    }
    container.appendChild(wrap);
  }

  function renderOverlay() {
    updatePreviewModeUi();
    const overlay = els.canvasOverlay;
    if (!overlay) return;
    overlay.innerHTML = "";
    renderGuides(overlay);

    const draggable = new Set(listEditorDraggableLayerIds());
    for (const id of listEditorLayerIds()) {
      if (!draggable.has(id)) continue;
      if (!isLayerVisibleInMode(id)) continue;
      const ed = UICore.getLayerEditor(ui, id, currentScreenId);
      const r = UICore.getLayerRect(ui, id, currentScreenId);
      const box = document.createElement("div");
      box.className = "ue-layer-box";
      if (isSpriteSlotLayer(id)) box.classList.add("ue-layer-box--slot-marker");
      box.dataset.id = id;
      const isSelected = id === selectedLayer && !selectedInternalLayerId;
      if (isSelected) box.classList.add("is-selected");
      if (!ed.visible) box.classList.add("is-editor-hidden");
      box.style.pointerEvents = isSelected ? "auto" : "none";
      box.style.opacity = String(ed.opacity);
      box.style.zIndex = String(UICore.getLayerZIndex(ui, id, currentScreenId));
      box.style.left = `${r.x}px`;
      box.style.top = `${r.y}px`;
      box.style.width = `${r.w}px`;
      box.style.height = `${r.h}px`;

      if (isSpriteSlotLayer(id)) {
        const slotId = UICore.parseSpriteSlotLayerId(id);
        const slot = UICore.getSpriteSlot(ui, slotId);
        const tag = document.createElement("span");
        tag.className = "ue-layer-box-label";
        tag.textContent = slot?.name || slotId;
        box.appendChild(tag);
      } else if (isSpriteLayer(id)) {
        const sprId = UICore.parseSpriteLayerLayerId(id);
        const layer = UICore.getSpriteLayer(ui, sprId);
        const tag = document.createElement("span");
        tag.className = "ue-layer-box-label";
        tag.textContent = layer?.name || sprId;
        box.appendChild(tag);
      } else if (isImageLayer(id)) {
        const imageId = UICore.parseImageLayerLayerId(id);
        const layer = UICore.getImageLayer(ui, imageId, currentScreenId);
        const tag = document.createElement("span");
        tag.className = "ue-layer-box-label";
        tag.textContent = layer?.assetName || layer?.name || imageId;
        box.appendChild(tag);
      } else if (isVideoLayer(id)) {
        const videoId = UICore.parseVideoLayerLayerId(id);
        const layer = UICore.getVideoLayer(ui, videoId, currentScreenId);
        const tag = document.createElement("span");
        tag.className = "ue-layer-box-label";
        tag.textContent = layer?.name || videoId;
        box.appendChild(tag);
      }

      const withRotate = layerSupportsRotation(id);
      if (withRotate) applyBoxRotationStyle(box, r.rotation);

      if (isSelected && isLayerVisibleInMode(id) && ed.visible && !isSpriteSlotLayer(id)) {
        appendTransformHandles(box, withRotate);
      }

      overlay.appendChild(box);

      if (isComponentWithInternalLayers(id) && id === selectedLayer && isLayerVisibleInMode(id) && ed.visible) {
        const order = UICore.getInternalLayerOrder(ui, id, currentScreenId);
        const layers = UICore.getInternalLayers(ui, id, currentScreenId);
        const sorted = [...layers].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
        for (const il of sorted) {
          const isLogic = UICore.isLogicInternalLayer(il);
          if (!isLogic && il.editor?.visible === false) continue;
          const ir = UICore.getInternalLayerCanvasRect(ui, id, il.id, currentScreenId);
          const ibox = document.createElement("div");
          ibox.className = "ue-layer-box ue-layer-box--internal";
          if (isLogic) ibox.classList.add("ue-layer-box--logic");
          ibox.dataset.id = id;
          ibox.dataset.internalId = il.id;
          if (selectedInternalLayerId === il.id) ibox.classList.add("is-selected");
          if (!isLogic && il.editor?.visible === false) ibox.classList.add("is-editor-hidden");
          const isInternalSelected = selectedInternalLayerId === il.id;
          ibox.style.pointerEvents = isInternalSelected ? "auto" : "none";
          ibox.style.opacity = String(il.editor?.opacity ?? 1);
          ibox.style.zIndex = String(UICore.getLayerZIndex(ui, id, currentScreenId) + 1 + order.indexOf(il.id));
          ibox.style.left = `${ir.x}px`;
          ibox.style.top = `${ir.y}px`;
          ibox.style.width = `${ir.w}px`;
          ibox.style.height = `${ir.h}px`;
          const tag = document.createElement("span");
          tag.className = "ue-layer-box-label";
          tag.textContent = il.name;
          ibox.appendChild(tag);
          if (selectedInternalLayerId === il.id) appendTransformHandles(ibox, false);
          overlay.appendChild(ibox);
        }
      }
    }
  }

  function applyRectWithSnap(layerId, subTarget, rect, snap) {
    let next = clampLayerRect(layerId, rect);
    if (snap) {
      const snapped = UICore.snapRectForLayer(ui, layerId, next);
      next = snapped.rect;
      activeSnapGuides = snapped.activeGuides;
    } else {
      activeSnapGuides = { vertical: [], horizontal: [] };
    }
    if (next.rotation === undefined && rect.rotation !== undefined) {
      next.rotation = rect.rotation;
    }
    applyLayerRect(layerId, subTarget, next);
  }

  function resizeRectFromHandle(orig, handle, dx, dy, layerId, lockAspect) {
    let { x, y, w, h } = { ...orig };
    const min = UICore.MIN_RECT_SIZE;

    if (handle.includes("e")) w = orig.w + dx;
    if (handle.includes("w")) {
      w = orig.w - dx;
      x = orig.x + dx;
    }
    if (handle.includes("s")) h = orig.h + dy;
    if (handle.includes("n")) {
      h = orig.h - dy;
      y = orig.y + dy;
    }

    if (w < min) {
      if (handle.includes("w")) x -= min - w;
      w = min;
    }
    if (h < min) {
      if (handle.includes("n")) y -= min - h;
      h = min;
    }

    if (lockAspect && isSpriteLayer(layerId)) {
      const aspect = UICore.SPRITE_ASPECT;
      const corner = handle.length === 2;
      if (corner) {
        if (Math.abs(dx) >= Math.abs(dy)) {
          h = Math.round(w / aspect);
        } else {
          w = Math.round(h * aspect);
        }
        if (handle.includes("w")) x = orig.x + orig.w - w;
        if (handle.includes("n")) y = orig.y + orig.h - h;
      } else if (handle === "e" || handle === "w") {
        h = Math.round(w / aspect);
        if (handle === "w") x = orig.x + orig.w - w;
        if (handle.includes("n")) y = orig.y + orig.h - h;
        else if (handle.includes("s")) y = orig.y;
      } else if (handle === "n" || handle === "s") {
        w = Math.round(h * aspect);
        if (handle.includes("w")) x = orig.x + orig.w - w;
      }
    }

    return {
      x: Math.round(x),
      y: Math.round(y),
      w: Math.round(w),
      h: Math.round(h),
      rotation: orig.rotation,
    };
  }

  function isKnownLayer(id) {
    return listEditorLayerIds().includes(id);
  }

  function deselectLayer() {
    selectedLayer = null;
    selectedInternalLayerId = null;
    overlaySubTarget = null;
    activeSnapGuides = { vertical: [], horizontal: [] };
    renderLayerList();
    renderOverlay();
    renderPropertyPanel();
    syncCoordInputs();
    applyPreviewUi();
    updateLayerToolState();
  }

  function selectLayer(id, subTarget = null, internalId = null) {
    if (!id || !isKnownLayer(id)) return;
    selectedLayer = id;
    overlaySubTarget = null;
    if (internalId && UICore.getInternalLayer(ui, id, internalId, currentScreenId)) {
      selectedInternalLayerId = internalId;
    } else {
      selectedInternalLayerId = null;
    }
    activeSnapGuides = { vertical: [], horizontal: [] };
    renderLayerList();
    renderOverlay();
    renderPropertyPanel();
    syncCoordInputs();
    applyPreviewUi();
    updateLayerToolState();
  }

  function syncLayerAddActionsMenu(menuEl) {
    if (!menuEl) return;
    const onGame = UICore.screenUsesGameRuntime(currentScreenId);
    const onOverlay = UICore.screenUsesOverlayRuntime(currentScreenId);
    const onTitle = UICore.screenUsesTitleRuntime(currentScreenId);
    const supportsEntities = UICore.screenSupportsEntities?.(currentScreenId);
    const onSave = UICore.screenUsesSaveRuntime(currentScreenId);
    const onSettings = UICore.screenUsesSettingsRuntime(currentScreenId);
    const onHistory = UICore.screenUsesHistoryRuntime(currentScreenId);
    const slotsFull = UICore.getSpriteSlots(ui).length >= UICore.MAX_SPRITE_SLOTS;
    const spritesFull = UICore.getSpriteLayers(ui).length >= UICore.MAX_SPRITE_LAYERS;
    const imagesFull = UICore.getImageLayers(ui, currentScreenId).length >= UICore.MAX_IMAGE_LAYERS;
    const videosFull = UICore.getVideoLayers(ui, currentScreenId).length >= UICore.MAX_VIDEO_LAYERS;
    const entitiesFull =
      supportsEntities &&
      UICore.getEntities(ui, currentScreenId).length >= UICore.MAX_ENTITIES_PER_SCREEN;

    const slotBtn = menuEl.querySelector('[data-action="add-sprite-slot"]');
    const spriteBtn = menuEl.querySelector('[data-action="add-sprite-layer"]');
    const imageBtn = menuEl.querySelector('[data-action="add-image-layer"]');
    const videoBtn = menuEl.querySelector('[data-action="add-video-layer"]');
    const entityBtn = menuEl.querySelector('[data-action="add-entity"]');

    if (onOverlay) {
      if (slotBtn) slotBtn.hidden = true;
      if (spriteBtn) spriteBtn.hidden = true;
      if (imageBtn) imageBtn.hidden = true;
      if (videoBtn) videoBtn.hidden = true;
      if (entityBtn) {
        entityBtn.hidden = false;
        entityBtn.disabled = !!entitiesFull;
      }
      return;
    }

    if (slotBtn) {
      slotBtn.hidden = !onGame;
      slotBtn.disabled = slotsFull;
    }
    if (spriteBtn) {
      spriteBtn.hidden = !onGame;
      spriteBtn.disabled = spritesFull;
    }
    if (imageBtn) {
      imageBtn.hidden = onSave || onSettings || onHistory || !(onGame || onTitle);
      imageBtn.disabled = imagesFull;
    }
    if (videoBtn) {
      videoBtn.hidden = !onGame;
      videoBtn.disabled = videosFull;
    }
    if (entityBtn) {
      entityBtn.hidden = !supportsEntities;
      entityBtn.disabled = !!entitiesFull;
    }
  }

  function updateLayerToolState() {
    syncLayerAddActionsMenu(els.layerNewMenu);

    const onGame = UICore.screenUsesGameRuntime(currentScreenId);
    const supportsEntities = UICore.screenSupportsEntities?.(currentScreenId);
    const onSave = UICore.screenUsesSaveRuntime(currentScreenId);
    const onSettings = UICore.screenUsesSettingsRuntime(currentScreenId);
    const onPlay = UICore.screenUsesPlayRuntime(currentScreenId);
    const onHistory = UICore.screenUsesHistoryRuntime(currentScreenId);
    const slotsFull = UICore.getSpriteSlots(ui).length >= UICore.MAX_SPRITE_SLOTS;
    const spritesFull = UICore.getSpriteLayers(ui).length >= UICore.MAX_SPRITE_LAYERS;
    const imagesFull = UICore.getImageLayers(ui, currentScreenId).length >= UICore.MAX_IMAGE_LAYERS;
    const entitiesFull =
      supportsEntities &&
      UICore.getEntities(ui, currentScreenId).length >= UICore.MAX_ENTITIES_PER_SCREEN;
    const canAddOnGame = onGame && !(slotsFull && spritesFull && imagesFull);
    const canAddOnEntities = !!supportsEntities && !entitiesFull;

    if (!selectedLayer) {
      if (els.btnLayerRename) els.btnLayerRename.disabled = true;
      if (els.btnLayerDelete) els.btnLayerDelete.disabled = true;
      if (els.btnLayerNew) {
        els.btnLayerNew.disabled =
          !(canAddOnGame || canAddOnEntities) || onSave || onSettings || onPlay || onHistory;
      }
      return;
    }
    const userLayer = UICore.isUserLayer(selectedLayer, currentScreenId);
    if (els.btnLayerRename) els.btnLayerRename.disabled = !userLayer;
    if (els.btnLayerDelete) {
      const slotId = UICore.parseSpriteSlotLayerId(selectedLayer);
      const sprId = UICore.parseSpriteLayerLayerId(selectedLayer);
      const imageId = UICore.parseImageLayerLayerId(selectedLayer);
      const entityId = UICore.parseEntityLayerId?.(selectedLayer);
      let canDelete = false;
      if (entityId) canDelete = true;
      else if (imageId) canDelete = UICore.isUserLayer(selectedLayer, currentScreenId);
      else if (sprId) canDelete = true;
      else if (slotId) canDelete = UICore.getSpriteSlots(ui).length > UICore.MIN_SPRITE_SLOTS;
      els.btnLayerDelete.disabled = !canDelete;
    }
    if (els.btnLayerNew) {
      els.btnLayerNew.disabled =
        !(canAddOnGame || canAddOnEntities) || onSave || onSettings || onPlay || onHistory;
    }
  }

  function toggleLayerVisibility(layerId) {
    if (!isKnownLayer(layerId)) return;
    const ed = UICore.getLayerEditor(ui, layerId, currentScreenId);
    ui = UICore.setLayerVisibility(ui, layerId, !ed.visible, currentScreenId);
    markDirty({ immediate: true });
    renderLayerList();
    renderPreview();
    updateLayerToolState();
  }

  function renameSelectedLayer() {
    if (!UICore.isUserLayer(selectedLayer, currentScreenId)) {
      setStatus(t("messages.systemLayerNoRename"), "err");
      return;
    }
    const imageId = UICore.parseImageLayerLayerId(selectedLayer);
    const videoId = UICore.parseVideoLayerLayerId(selectedLayer);
    const sprId = UICore.parseSpriteLayerLayerId(selectedLayer);
    const slotId = UICore.parseSpriteSlotLayerId(selectedLayer);
    const entityId = UICore.parseEntityLayerId?.(selectedLayer);
    const current = entityId
      ? UICore.getEntity(ui, entityId, currentScreenId)
      : imageId
        ? UICore.getImageLayer(ui, imageId, currentScreenId)
        : videoId
          ? UICore.getVideoLayer(ui, videoId, currentScreenId)
          : sprId
            ? UICore.getSpriteLayer(ui, sprId)
            : UICore.getSpriteSlot(ui, slotId);
    if (!current) return;
    const label = entityId
      ? t("rename.entity")
      : imageId
        ? t("rename.imageLayer")
        : videoId
          ? t("rename.videoLayer")
          : sprId
            ? t("rename.spriteLayer")
            : t("rename.spriteSlot");
    const next = prompt(label, current.name);
    if (next == null) return;
    const name = String(next).trim();
    if (!name) {
      setStatus(t("messages.nameRequired"), "err");
      return;
    }
    if (entityId) ui = UICore.renameEntity(ui, entityId, name, currentScreenId);
    else if (imageId) ui = UICore.renameImageLayer(ui, imageId, name, currentScreenId);
    else if (videoId) ui = UICore.renameVideoLayer(ui, videoId, name, currentScreenId);
    else if (sprId) ui = UICore.renameSpriteLayer(ui, sprId, name);
    else ui = UICore.renameSpriteSlot(ui, slotId, name);
    markDirty({ immediate: true });
    renderLayerList();
    renderOverlay();
    renderPropertyPanel();
    setStatus(t("messages.renamed", { name }));
  }

  function deleteSelectedLayer() {
    if (!UICore.isUserLayer(selectedLayer, currentScreenId)) {
      setStatus(t("messages.systemLayerNoDelete"), "err");
      return;
    }
    const imageId = UICore.parseImageLayerLayerId(selectedLayer);
    const videoId = UICore.parseVideoLayerLayerId(selectedLayer);
    const sprId = UICore.parseSpriteLayerLayerId(selectedLayer);
    const slotId = UICore.parseSpriteSlotLayerId(selectedLayer);
    const entityId = UICore.parseEntityLayerId?.(selectedLayer);
    if (entityId) {
      const ent = UICore.getEntity(ui, entityId, currentScreenId);
      if (!ent) return;
      if (!confirm(t("messages.confirmDeleteEntity", { name: ent.name }))) return;
      ui = UICore.removeEntity(ui, entityId, currentScreenId);
      selectedLayer = UICore.getDefaultSelectedLayer(currentScreenId, ui);
      setStatus(t("messages.deleted", { name: ent.name }));
    } else if (imageId) {
      const layer = UICore.getImageLayer(ui, imageId, currentScreenId);
      if (!layer) return;
      const deletedName = layer.name;
      if (!confirm(t("messages.confirmDeleteImage", { name: deletedName }))) return;
      ui = UICore.removeImageLayer(ui, imageId, currentScreenId);
      const images = UICore.getImageLayers(ui, currentScreenId);
      const firstSlot = UICore.getSpriteSlots(ui)[0];
      selectedLayer = images.length
        ? UICore.imageLayerLayerId(images[images.length - 1].id)
        : (UICore.screenUsesGameRuntime(currentScreenId)
          ? (firstSlot ? UICore.spriteSlotLayerId(firstSlot.id) : "dialogue-box")
          : UICore.getDefaultSelectedLayer(currentScreenId, ui));
      setStatus(t("messages.deleted", { name: deletedName }));
    } else if (videoId) {
      const layer = UICore.getVideoLayer(ui, videoId, currentScreenId);
      if (!layer) return;
      if (UICore.getVideoLayers(ui, currentScreenId).length <= 1) {
        setStatus(t("messages.minVideoLayers"), "err");
        return;
      }
      if (!confirm(t("messages.confirmDeleteVideo", { name: layer.name }))) return;
      ui = UICore.removeVideoLayer(ui, videoId, currentScreenId);
      const videos = UICore.getVideoLayers(ui, currentScreenId);
      selectedLayer = videos.length
        ? UICore.videoLayerLayerId(videos[videos.length - 1].id)
        : "dialogue-box";
      setStatus(t("messages.deleted", { name: layer.name }));
    } else if (sprId) {
      const layer = UICore.getSpriteLayer(ui, sprId);
      if (!layer) return;
      if (!confirm(t("messages.confirmDeleteSpriteLayer", { name: layer.name }))) return;
      ui = UICore.removeSpriteLayer(ui, sprId);
      const spriteLayers = UICore.getSpriteLayers(ui);
      const firstSlot = UICore.getSpriteSlots(ui)[0];
      selectedLayer = spriteLayers.length
        ? UICore.spriteLayerLayerId(spriteLayers[spriteLayers.length - 1].id)
        : (firstSlot ? UICore.spriteSlotLayerId(firstSlot.id) : "dialogue-box");
      setStatus(t("messages.deleted", { name: layer.name }));
    } else {
      const slot = UICore.getSpriteSlot(ui, slotId);
      if (!slot) return;
      if (UICore.getSpriteSlots(ui).length <= UICore.MIN_SPRITE_SLOTS) {
        setStatus(t("messages.minSpriteSlots"), "err");
        return;
      }
      if (!confirm(t("messages.confirmDeleteSlot", { name: slot.name }))) return;
      ui = UICore.removeSpriteSlot(ui, slotId);
      const firstSlot = UICore.getSpriteSlots(ui)[0];
      selectedLayer = firstSlot ? UICore.spriteSlotLayerId(firstSlot.id) : "dialogue-box";
      setStatus(t("messages.deleted", { name: slot.name }));
    }
    markDirty({ immediate: true });
    renderLayerList();
    renderPropertyPanel();
    renderPreview();
    updateLayerToolState();
  }

  function renderLayerList() {
    if (!els.layerList) return;
    const draggable = new Set(listEditorDraggableLayerIds());
    els.layerList.innerHTML = listEditorLayerIds()
      .map((id) => {
        const isDraggable = draggable.has(id);
        const selected = id === selectedLayer ? " is-selected" : "";
        const dragClass = isDraggable ? " is-draggable" : "";
        const ed = UICore.getLayerEditor(ui, id, currentScreenId);
        const rowOff = ed.visible ? "" : " is-layer-off";
        const eyeOff = ed.visible ? "" : " is-off";
        const eyeLabel = ed.visible ? t("layerEye.hide") : t("layerEye.show");
        const eyeChar = ed.visible ? "◉" : "○";
        const systemBadge = UICore.isSystemLayer(id, currentScreenId) ? `<span class="ue-layer-badge">${t("layerBadge.system")}</span>` : "";
        const unsavedClass = dirtyLayerIds.has(id) ? " is-unsaved" : "";
        return `<li class="ue-layer-row${rowOff}${unsavedClass}" data-layer-id="${id}">
          <button type="button" class="ue-layer-grip" data-layer-grip title="${t("layerGrip.title")}" aria-label="${t("layerGrip.title")}">⠿</button>
          <button type="button" class="ue-layer-eye${eyeOff}" data-eye-layer="${id}" title="${eyeLabel}" aria-label="${eyeLabel}">${eyeChar}</button>
          <button type="button" class="ue-layer-item${selected}${dragClass}" data-layer="${id}">
            <span class="ue-layer-name">${layerLabel(id)}</span>
            ${systemBadge}
          </button>
        </li>`;
      })
      .join("");

    els.layerList.querySelectorAll("[data-layer]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.layer;
        if (id === selectedLayer) deselectLayer();
        else selectLayer(id);
      });
      if (UICore.isUserLayer(btn.dataset.layer, currentScreenId)) {
        btn.addEventListener("dblclick", (e) => {
          e.preventDefault();
          selectLayer(btn.dataset.layer);
          renameSelectedLayer();
        });
      }
    });

    els.layerList.querySelectorAll("[data-eye-layer]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        toggleLayerVisibility(btn.dataset.eyeLayer);
      });
    });

    updateLayerToolState();
  }

  let layerListDrag = null;
  let layerDropIndicator = null;

  function layerListRows() {
    if (!els.layerList) return [];
    return [...els.layerList.querySelectorAll(".ue-layer-row:not(.ue-layer-drop-indicator)")];
  }

  function layerDropIndexAt(clientY) {
    const rows = layerListRows();
    for (let i = 0; i < rows.length; i++) {
      const rect = rows[i].getBoundingClientRect();
      if (clientY < rect.top + rect.height / 2) return i;
    }
    return rows.length;
  }

  function showLayerDropIndicator(clientY) {
    if (!els.layerList) return;
    const idx = layerDropIndexAt(clientY);
    if (!layerDropIndicator) {
      layerDropIndicator = document.createElement("li");
      layerDropIndicator.className = "ue-layer-drop-indicator";
      layerDropIndicator.setAttribute("aria-hidden", "true");
    }
    const rows = layerListRows();
    if (idx >= rows.length) els.layerList.appendChild(layerDropIndicator);
    else els.layerList.insertBefore(layerDropIndicator, rows[idx]);
  }

  function clearLayerDropIndicator() {
    layerDropIndicator?.remove();
    layerDropIndicator = null;
  }

  function finishLayerListDrag(clientY) {
    if (!layerListDrag) return;
    const { layerId } = layerListDrag;
    const order = UICore.listLayerIds(ui, currentScreenId);
    const fromIndex = order.indexOf(layerId);
    let toIndex = layerDropIndexAt(clientY);
    if (fromIndex >= 0 && toIndex > fromIndex) toIndex -= 1;
    if (fromIndex >= 0 && toIndex !== fromIndex) {
      ui = UICore.moveLayerInOrder(ui, layerId, toIndex, currentScreenId);
      markDirty({ immediate: true });
      renderPreview();
      setStatus(t("messages.layerOrderChanged"));
    }
    layerListDrag = null;
    clearLayerDropIndicator();
    document.body.classList.remove("ue-is-layer-reorder");
    renderLayerList();
  }

  function bindLayerListReorder() {
    if (!els.layerList || els.layerList.dataset.reorderBound) return;
    els.layerList.dataset.reorderBound = "1";

    els.layerList.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;
      const grip = e.target.closest("[data-layer-grip]");
      if (!grip) return;
      const row = grip.closest(".ue-layer-row");
      const layerId = row?.dataset.layerId;
      if (!layerId) return;
      e.preventDefault();
      layerListDrag = { layerId, row };
      document.body.classList.add("ue-is-layer-reorder");
    });

    document.addEventListener("mousemove", (e) => {
      if (!layerListDrag) return;
      showLayerDropIndicator(e.clientY);
    });

    document.addEventListener("mouseup", (e) => {
      if (!layerListDrag) return;
      finishLayerListDrag(e.clientY);
    });
  }

  function bindPaletteField(key, type) {
    const input = document.getElementById(`palette-${key}`);
    if (!input) return;
    const eventName = type === "color" ? "input" : "change";
    input.addEventListener(eventName, () => {
      ui.theme.colors[key] = input.value;
      ui = UICore.normalizeUi(ui);
      markDirty({ immediate: true });
      renderPreview();
      renderPropertyPanel();
    });
  }

  function renderPalette() {
    if (!els.paletteColors) return;
    const colors = ui.theme.colors;
    els.paletteColors.innerHTML = PALETTE_FIELDS.map((f) => {
      const val = colors[f.key] ?? "";
      if (f.type === "color") {
        const display = /^#[0-9a-f]{6}$/i.test(val) ? val : "#1e3028";
        return `<div class="ue-palette-row">
          <label for="palette-${f.key}">${t(`palette.${f.key}`)}</label>
          <input type="color" id="palette-${f.key}" value="${display}">
        </div>`;
      }
      return `<div class="ue-palette-row">
        <label for="palette-${f.key}">${f.label}</label>
        <input type="text" id="palette-${f.key}" value="${String(val).replace(/"/g, "&quot;")}">
      </div>`;
    }).join("");

    PALETTE_FIELDS.forEach((f) => bindPaletteField(f.key, f.type));
  }

  function tierButtons(id, currentTier) {
    return ["small", "medium", "large"]
      .map((tier) => {
        const label = t(`tier.${tier}`);
        const active = tier === currentTier ? " is-active" : "";
        return `<button type="button" class="ue-tier-btn${active}" data-tier-id="${id}" data-tier="${tier}">${label}</button>`;
      })
      .join("");
  }

  function internalLayerTypeLabel(type) {
    if (type === "shape") return t("internalTypes.shape");
    if (type === "text") return t("internalTypes.text");
    if (type === "image") return t("internalTypes.image");
    return type;
  }

  function buildComponentInternalPanelHtml(componentId) {
    const order = UICore.getInternalLayerOrder(ui, componentId, currentScreenId);
    const layers = UICore.getInternalLayers(ui, componentId, currentScreenId);
    const sorted = [...layers].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
    const listItems = sorted.map((layer) => {
      const selected = selectedInternalLayerId === layer.id ? " is-selected" : "";
      const isLogic = UICore.isLogicInternalLayer(layer);
      const badges = [
        layer.system ? `<span class="ue-layer-badge">${t("layerBadge.system")}</span>` : "",
        isLogic ? `<span class="ue-layer-badge ue-layer-badge--logic">${t("layerBadge.logic")}</span>` : "",
      ].join("");
      const visible = layer.editor?.visible !== false;
      const eyeOff = visible ? "" : " is-off";
      const eyeLabel = visible ? t("layerEye.hide") : t("layerEye.show");
      return `<li class="ue-internal-row${selected}" data-internal-id="${layer.id}">
        <span class="ue-internal-row-name">${String(layer.name).replace(/</g, "&lt;")}${badges}</span>
        <span class="ue-internal-row-actions">
          <button type="button" class="ue-internal-eye${eyeOff}" data-internal-eye="${layer.id}" title="${eyeLabel}" aria-label="${eyeLabel}">${visible ? "◉" : "○"}</button>
          <button type="button" class="ue-internal-move" data-internal-move="up" title="${t("internalMove.up")}">▲</button>
          <button type="button" class="ue-internal-move" data-internal-move="down" title="${t("internalMove.down")}">▼</button>
          <span class="ue-internal-row-type">${internalLayerTypeLabel(layer.type)}</span>
        </span>
      </li>`;
    }).join("");

    let detail = "";
    const active = selectedInternalLayerId
      ? UICore.getInternalLayer(ui, componentId, selectedInternalLayerId, currentScreenId)
      : null;
    if (active) {
      const local = UICore.getInternalLayerLocalRect(ui, componentId, active.id);
      detail += `<div class="ue-prop-field">
        <span>${t("props.name")}</span>
        <input type="text" id="prop-internal-name" value="${String(active.name).replace(/"/g, "&quot;")}"${active.system ? " disabled" : ""}>
      </div>`;
      detail += `<div class="ue-prop-field">
        <span>${t("props.type")}</span>
        <input type="text" value="${internalLayerTypeLabel(active.type)}" disabled>
      </div>`;
      const internalOpacityPct = Math.round((active.editor?.opacity ?? 1) * 100);
      detail += `<div class="ue-prop-field">
        <span>${t("props.opacity")}</span>
        <input type="range" id="prop-internal-opacity" min="0" max="100" value="${internalOpacityPct}">
      </div>`;
      if (UICore.isLogicInternalLayer(active)) {
        detail += `<p class="ue-prop-hint">${t("hints.internalLogic")}</p>`;
      }
      detail += `<p class="ue-prop-hint">${t("hints.internalCoords")}</p>`;
      if (active.type === "shape") {
        detail += `
        <div class="ue-prop-field">
          <span>${t("props.background")}</span>
          <input type="text" id="prop-internal-bg" value="${String(active.shape?.background || "").replace(/"/g, "&quot;")}">
        </div>
        <div class="ue-prop-field">
          <span>${t("props.radius")}</span>
          <input type="range" id="prop-internal-radius" min="0" max="48" value="${Number(active.shape?.borderRadius) || 0}">
        </div>`;
      }
      if (active.type === "text") {
        detail += `
        <div class="ue-prop-field">
          <span>${t("props.previewText")}</span>
          <input type="text" id="prop-internal-preview-text" value="${String(active.previewText || "").replace(/"/g, "&quot;")}">
        </div>
        <div class="ue-prop-field">
          <span>${t("props.fontSize")}</span>
          <input type="number" id="prop-internal-font-size" min="8" max="96" value="${Number(active.textStyle?.fontSize) || 16}">
        </div>
        <div class="ue-prop-field">
          <span>${t("props.align")}</span>
          <select id="prop-internal-text-align">${alignOptionsHtml(active.textStyle?.textAlign || "left")}</select>
        </div>`;
      }
      if (active.type === "image") {
        const assetName = String(active.assetName || "").trim();
        const assetOptions = buildImageAssetOptions(assetName);
        detail += `
        <div class="ue-prop-field">
          <span>${t("props.imageAsset")}</span>
          <select id="prop-internal-image-asset">${assetOptions}</select>
        </div>
        <div class="ue-prop-field">
          <span>${t("props.fit")}</span>
          <select id="prop-internal-image-fit">${fitOptionsHtml(active.fit || "contain")}</select>
        </div>`;
      }
      if (!active.system) {
        detail += `<button type="button" class="ue-btn ue-btn-sm ue-btn-danger" id="prop-internal-delete">${t("props.deleteInternal")}</button>`;
      }
    } else {
      detail += `<p class="ue-prop-hint">${t("hints.selectInternal")}</p>`;
    }

    return `
      <div class="ue-internal-panel">
        <div class="ue-internal-head">
          <span>${t("props.internalLayers")}</span>
          <div class="ue-internal-add-btns">
            <button type="button" class="ue-btn ue-btn-sm" data-internal-add="shape">${t("internalAdd.shape")}</button>
            <button type="button" class="ue-btn ue-btn-sm" data-internal-add="text">${t("internalAdd.text")}</button>
            <button type="button" class="ue-btn ue-btn-sm" data-internal-add="image">${t("internalAdd.image")}</button>
          </div>
        </div>
        <ul class="ue-internal-list">${listItems}</ul>
        ${detail}
      </div>`;
  }

  function bindComponentInternalPanel(componentId) {
    document.querySelectorAll("[data-internal-eye]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const layerId = btn.dataset.internalEye;
        if (!layerId) return;
        const cur = UICore.getInternalLayerEditor(ui, componentId, layerId, currentScreenId);
        ui = UICore.setInternalLayerEditor(ui, componentId, layerId, { visible: !cur.visible }, currentScreenId);
        markDirty({ immediate: true });
        renderPropertyPanel();
        applyPreviewUi();
        renderOverlay();
      });
    });

    document.querySelectorAll(".ue-internal-row").forEach((row) => {
      row.addEventListener("click", (e) => {
        if (e.target.closest(".ue-internal-move")) return;
        const id = row.dataset.internalId;
        if (!id) return;
        selectLayer(componentId, null, id);
      });
    });

    document.querySelectorAll("[data-internal-move]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const row = btn.closest(".ue-internal-row");
        const layerId = row?.dataset.internalId;
        if (!layerId) return;
        const order = UICore.getInternalLayerOrder(ui, componentId, currentScreenId);
        const from = order.indexOf(layerId);
        if (from < 0) return;
        const to = btn.dataset.internalMove === "up" ? from - 1 : from + 1;
        if (to < 0 || to >= order.length) return;
        ui = UICore.moveInternalLayerInOrder(ui, componentId, layerId, to, currentScreenId);
        markDirty({ immediate: true });
        renderPropertyPanel();
        applyPreviewUi();
        renderOverlay();
      });
    });

    document.querySelectorAll("[data-internal-add]").forEach((btn) => {
      btn.addEventListener("click", () => {
        ui = UICore.addInternalLayer(ui, componentId, { type: btn.dataset.internalAdd }, currentScreenId);
        const layers = UICore.getInternalLayers(ui, componentId, currentScreenId);
        const last = layers[layers.length - 1];
        markDirty({ immediate: true });
        selectLayer(componentId, null, last?.id || null);
      });
    });

    const activeId = selectedInternalLayerId;
    if (!activeId) return;
    const active = UICore.getInternalLayer(ui, componentId, activeId, currentScreenId);
    if (!active) return;

    const opacityInput = document.getElementById("prop-internal-opacity");
    if (opacityInput) {
      opacityInput.addEventListener("input", () => {
        ui = UICore.setInternalLayerEditor(
          ui,
          componentId,
          activeId,
          { opacity: Number(opacityInput.value) / 100 },
          currentScreenId,
        );
        markDirty({ immediate: true });
        applyPreviewUi();
        renderOverlay();
      });
    }

    const nameInput = document.getElementById("prop-internal-name");
    if (nameInput && !active.system) {
      nameInput.addEventListener("change", () => {
        ui = UICore.renameInternalLayer(ui, componentId, activeId, nameInput.value, currentScreenId);
        markDirty({ immediate: true });
        renderPropertyPanel();
        renderOverlay();
      });
    }

    const bgInput = document.getElementById("prop-internal-bg");
    if (bgInput) {
      bgInput.addEventListener("change", () => {
        ui = UICore.setInternalLayerShape(ui, componentId, activeId, { background: bgInput.value }, currentScreenId);
        markDirty({ immediate: true });
        applyPreviewUi();
      });
    }

    const radiusInput = document.getElementById("prop-internal-radius");
    if (radiusInput) {
      radiusInput.addEventListener("input", () => {
        ui = UICore.setInternalLayerShape(ui, componentId, activeId, { borderRadius: Number(radiusInput.value) }, currentScreenId);
        markDirty({ immediate: true });
        applyPreviewUi();
      });
    }

    const previewTextInput = document.getElementById("prop-internal-preview-text");
    if (previewTextInput) {
      previewTextInput.addEventListener("change", () => {
        ui = UICore.setInternalLayerPreviewText(ui, componentId, activeId, previewTextInput.value, currentScreenId);
        markDirty({ immediate: true });
        applyPreviewUi();
      });
    }

    const fontSizeInput = document.getElementById("prop-internal-font-size");
    if (fontSizeInput) {
      fontSizeInput.addEventListener("change", () => {
        ui = UICore.setInternalLayerTextStyle(ui, componentId, activeId, { fontSize: Number(fontSizeInput.value) }, currentScreenId);
        markDirty({ immediate: true });
        applyPreviewUi();
      });
    }

    const alignSelect = document.getElementById("prop-internal-text-align");
    if (alignSelect) {
      alignSelect.addEventListener("change", () => {
        ui = UICore.setInternalLayerTextStyle(ui, componentId, activeId, { textAlign: alignSelect.value }, currentScreenId);
        markDirty({ immediate: true });
        applyPreviewUi();
      });
    }

    const assetSelect = document.getElementById("prop-internal-image-asset");
    if (assetSelect) {
      assetSelect.addEventListener("change", () => {
        ui = UICore.setInternalLayerAssetName(ui, componentId, activeId, assetSelect.value, currentScreenId);
        markDirty({ immediate: true });
        applyPreviewUi();
        renderPropertyPanel();
      });
    }

    const fitSelect = document.getElementById("prop-internal-image-fit");
    if (fitSelect) {
      fitSelect.addEventListener("change", () => {
        ui = UICore.setInternalLayerFit(ui, componentId, activeId, fitSelect.value, currentScreenId);
        markDirty({ immediate: true });
        applyPreviewUi();
      });
    }

    const btnDelete = document.getElementById("prop-internal-delete");
    if (btnDelete) {
      btnDelete.addEventListener("click", () => {
        if (!confirm(t("messages.confirmDeleteInternal", { name: active.name }))) return;
        ui = UICore.removeInternalLayer(ui, componentId, activeId, currentScreenId);
        selectedInternalLayerId = null;
        markDirty({ immediate: true });
        renderPropertyPanel();
        renderPreview();
      });
    }
  }

  function bindDialogueProps() {
    const dlg = ui.screens.game.components["dialogue-box"];
    const currentMode = dlg.layout?.mode === "custom" ? "" : (dlg.layout?.mode || "");
    const currentReveal = UICore.getTextReveal(ui).mode;

    document.querySelectorAll("[data-dlg-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        ui = UICore.applyLayoutMode(ui, "dialogue-box", btn.dataset.dlgMode);
        markDirty({ immediate: true });
        renderPreview();
        renderPropertyPanel();
      });
      btn.classList.toggle("is-active", btn.dataset.dlgMode === currentMode);
    });

    document.querySelectorAll("[data-text-reveal-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        ui = UICore.setTextReveal(ui, { mode: btn.dataset.textRevealMode });
        markDirty({ immediate: true });
        renderPropertyPanel();
      });
      btn.classList.toggle("is-active", btn.dataset.textRevealMode === currentReveal);
    });

    bindComponentInternalPanel("dialogue-box");
  }

  function bindChoiceProps() {
    bindComponentInternalPanel("choice-box");
  }

  function bindHudRuntimeCopyInputs(keys) {
    for (const key of keys) {
      const input = document.getElementById(`prop-hud-copy-${key}`);
      if (!input) continue;
      input.addEventListener("change", () => {
        ui = UICore.setHudRuntimeCopy(ui, { [key]: input.value }, getActiveRuntimeCopyLocale());
        markDirty({ immediate: true });
        applyPreviewUi();
      });
    }
  }

  function bindGameHudProps() {
    const st = screenUiState.game || {};
    document.querySelectorAll("[data-hud-preview-auto]").forEach((btn) => {
      btn.addEventListener("click", () => {
        screenUiState.game.previewHudAuto = !screenUiState.game.previewHudAuto;
        markDirty({ immediate: true });
        renderPropertyPanel();
        applyPreviewGameHudState(els.previewFrame.contentDocument);
      });
      btn.classList.toggle("is-active", st.previewHudAuto === true);
    });

    document.querySelectorAll("[data-hud-preview-skip]").forEach((btn) => {
      const mode = btn.dataset.hudPreviewSkip;
      btn.addEventListener("click", () => {
        screenUiState.game.previewHudSkip = mode;
        markDirty({ immediate: true });
        renderPropertyPanel();
        applyPreviewGameHudState(els.previewFrame.contentDocument);
      });
      btn.classList.toggle("is-active", (st.previewHudSkip || "off") === mode);
    });

    bindComponentInternalPanel("game-hud");
    bindHudRuntimeCopyInputs(["auto", "skip"]);
  }

  function bindTitleRuntimeCopyInputs(keys) {
    for (const key of keys) {
      const input = document.getElementById(`prop-title-copy-${key}`);
      if (!input) continue;
      input.addEventListener("change", () => {
        ui = UICore.setTitleRuntimeCopy(ui, { [key]: input.value }, getActiveRuntimeCopyLocale());
        markDirty({ immediate: true });
        applyPreviewUi();
      });
    }
  }

  function bindTitleProps(componentId) {
    bindComponentInternalPanel(componentId);
    if (componentId === "title-header") {
      bindTitleRuntimeCopyInputs(["subtitle", "title", "tagline"]);
    } else if (componentId === "menu-panel") {
      bindTitleRuntimeCopyInputs(["start", "continue", "load", "settings", "fullscreen", "exitFullscreen"]);
    } else if (componentId === "title-footer") {
      bindTitleRuntimeCopyInputs(["credits"]);
    }
    if (componentId === "bg-layer") {
      const bgInput = document.getElementById("prop-title-bg-color");
      if (bgInput) {
        bgInput.addEventListener("change", () => {
          const comp = ui.screens.title.components["bg-layer"];
          if (comp) comp.placeholderColor = bgInput.value;
          markDirty({ immediate: true });
          applyPreviewUi();
        });
      }
      const fitSelect = document.getElementById("prop-title-bg-fit");
      if (fitSelect) {
        fitSelect.addEventListener("change", () => {
          const comp = ui.screens.title.components["bg-layer"];
          if (comp) comp.fit = fitSelect.value;
          markDirty({ immediate: true });
          applyPreviewUi();
        });
      }
    }
  }

  function bindSaveRuntimeCopyInputs(keys) {
    for (const key of keys) {
      const input = document.getElementById(`prop-save-copy-${key}`);
      if (!input) continue;
      input.addEventListener("change", () => {
        ui = UICore.setSaveRuntimeCopy(ui, { [key]: input.value }, getActiveRuntimeCopyLocale());
        markDirty({ immediate: true });
        applyPreviewUi();
      });
    }
  }

  function bindSaveGridProps() {
    const applyGrid = () => {
      const cols = Number(document.getElementById("prop-save-grid-cols")?.value);
      const rows = Number(document.getElementById("prop-save-grid-rows")?.value);
      const gap = Number(document.getElementById("prop-save-grid-gap")?.value);
      ui = UICore.setSaveGrid(ui, {
        cols: Number.isFinite(cols) ? cols : undefined,
        rows: Number.isFinite(rows) ? rows : undefined,
        gap: Number.isFinite(gap) ? gap : undefined,
      });
      markDirty({ immediate: true });
      renderPropertyPanel();
      renderPreview();
    };
    ["prop-save-grid-cols", "prop-save-grid-rows", "prop-save-grid-gap"].forEach((id) => {
      document.getElementById(id)?.addEventListener("change", applyGrid);
    });
  }

  function bindSaveProps(componentId) {
    bindComponentInternalPanel(componentId);
    if (componentId === "save-header") bindSaveRuntimeCopyInputs(["titleSave", "titleLoad"]);
    if (componentId === "save-hint") bindSaveRuntimeCopyInputs(["hintSave", "hintLoad"]);
    if (componentId === "save-toast") bindSaveRuntimeCopyInputs(["savedToast"]);
    if (componentId === "save-slot-template") {
      bindSaveRuntimeCopyInputs(["emptySlot", "slotLabelFallback", "overwriteConfirm"]);
    }
  }

  function bindSettingsRuntimeCopyInputs(keys) {
    for (const key of keys) {
      const input = document.getElementById(`prop-settings-copy-${key}`);
      if (!input) continue;
      input.addEventListener("change", () => {
        ui = UICore.setSettingsRuntimeCopy(ui, { [key]: input.value }, getActiveRuntimeCopyLocale());
        markDirty({ immediate: true });
        applyPreviewUi();
      });
    }
  }

  function bindSettingsProps(componentId) {
    bindComponentInternalPanel(componentId);
    if (componentId === "settings-header") {
      bindSettingsRuntimeCopyInputs(["title", "closeLabel"]);
    }
    if (componentId === "settings-body") {
      bindSettingsRuntimeCopyInputs(["bgmLabel", "seLabel", "textSpeedLabel"]);
    }
  }

  function bindPlayRuntimeCopyInputs(playId, keys) {
    for (const key of keys) {
      const input = document.getElementById(`prop-play-copy-${key}`);
      if (!input) continue;
      input.addEventListener("change", () => {
        ui = UICore.setPlayRuntimeCopy(ui, playId, { [key]: input.value }, getActiveRuntimeCopyLocale());
        markDirty({ immediate: true });
        applyPreviewUi();
      });
    }
  }

  function bindPlayProps(componentId) {
    const playId = UICore.parsePlayEditorScreenId(currentScreenId);
    if (!playId) return;
    bindComponentInternalPanel(componentId);
    if (componentId === "play-header") {
      bindPlayRuntimeCopyInputs(playId, ["title", "closeLabel"]);
    }
    if (componentId === "play-body") {
      bindPlayRuntimeCopyInputs(playId, ["hint", "primaryLabel"]);
    }
  }

  function bindHistoryRuntimeCopyInputs(keys) {
    for (const key of keys) {
      const input = document.getElementById(`prop-history-copy-${key}`);
      if (!input) continue;
      input.addEventListener("change", () => {
        ui = UICore.setHistoryRuntimeCopy(ui, { [key]: input.value }, getActiveRuntimeCopyLocale());
        markDirty({ immediate: true });
        applyPreviewUi();
      });
    }
  }

  function bindHistoryProps(componentId) {
    bindComponentInternalPanel(componentId);
    if (componentId === "history-list") {
      const input = document.getElementById("prop-history-max-entries");
      if (input) {
        input.addEventListener("change", () => {
          ui = UICore.setHistoryMaxEntries(ui, Number(input.value));
          markDirty({ immediate: true });
        });
      }
      bindHistoryRuntimeCopyInputs(["empty"]);
    }
    if (componentId === "history-header") {
      bindHistoryRuntimeCopyInputs(["title"]);
    }
    if (componentId === "history-entry-template") {
      bindHistoryRuntimeCopyInputs(["playVoiceTitle", "voiceUnavailable"]);
    }
  }

  function bindImageLayerProps(imageId) {
    const isSysBg = imageId === UICore.SYSTEM_BG_IMAGE_ID;

    const nameInput = document.getElementById("prop-image-name");
    if (nameInput && !isSysBg) {
      nameInput.addEventListener("change", () => {
        ui = UICore.renameImageLayer(ui, imageId, nameInput.value, currentScreenId);
        markDirty({ immediate: true });
        renderLayerList();
        renderOverlay();
        renderPropertyPanel();
        applyPreviewUi();
      });
    }

    const assetSelect = document.getElementById("prop-image-asset");
    const fitSelect = document.getElementById("prop-image-fit");

    const applyAssetSelection = (assetName) => {
      ui = UICore.setImageLayerAssetName(ui, imageId, assetName, currentScreenId);
      if (isSysBg && assetName) {
        const group = findRegistryBackgroundGroup(assetName);
        if (group?.layers?.length) {
          ui = UICore.ensureBgGroupPlanes(
            ui,
            assetName,
            group.layers.map((l) => l.id),
          );
          ui = UICore.setEditorPreview(ui, {
            background: assetName,
            backgroundPlane: group.layers[0].id,
          });
        }
      }
      markDirty({ immediate: true });
      renderPropertyPanel();
      renderOverlay();
      syncCoordInputs();
      applyPreviewUi();
    };

    if (assetSelect) {
      assetSelect.addEventListener("change", () => {
        applyAssetSelection(assetSelect.value);
      });
    }

    const planeSelect = document.getElementById("prop-bg-plane");
    if (planeSelect && isSysBg) {
      planeSelect.addEventListener("change", () => {
        const assetName = String(
          UICore.getImageLayer(ui, imageId, currentScreenId)?.assetName || "",
        ).trim();
        ui = UICore.setEditorPreview(ui, {
          background: assetName,
          backgroundPlane: planeSelect.value,
        });
        markDirty({ immediate: true });
        renderOverlay();
        syncCoordInputs();
        applyPreviewUi();
      });
    }

    if (fitSelect) {
      fitSelect.addEventListener("change", () => {
        const assetName = String(UICore.getImageLayer(ui, imageId, currentScreenId)?.assetName || "").trim();
        if (assetName) {
          if (isSysBg) {
            const cur = UICore.getBgAssetLayout(ui, assetName);
            ui = UICore.setBgAssetLayout(ui, assetName, { ...cur, fit: fitSelect.value });
          } else {
            const cur = UICore.getImageAssetLayout(ui, assetName);
            ui = UICore.setImageAssetLayout(ui, assetName, { ...cur, fit: fitSelect.value });
          }
        } else if (isSysBg) {
          ui = UICore.setImageLayerFit(ui, imageId, fitSelect.value, currentScreenId);
        } else {
          return;
        }
        markDirty({ immediate: true });
        applyPreviewUi();
      });
    }

    const btnDelete = document.getElementById("prop-image-delete");
    if (btnDelete && !isSysBg) {
      btnDelete.addEventListener("click", () => {
        selectedLayer = UICore.imageLayerLayerId(imageId);
        deleteSelectedLayer();
      });
    }
  }

  function bindVideoLayerProps(videoId) {
    const nameInput = document.getElementById("prop-video-name");
    if (nameInput) {
      nameInput.addEventListener("change", () => {
        ui = UICore.renameVideoLayer(ui, videoId, nameInput.value, currentScreenId);
        markDirty({ immediate: true });
        renderLayerList();
        renderOverlay();
        renderPropertyPanel();
        applyPreviewUi();
      });
    }

    const fitSelect = document.getElementById("prop-video-fit");
    if (fitSelect) {
      fitSelect.addEventListener("change", () => {
        ui = UICore.setVideoLayerFit(ui, videoId, fitSelect.value, currentScreenId);
        markDirty({ immediate: true });
        applyPreviewUi();
      });
    }

    const btnDelete = document.getElementById("prop-video-delete");
    if (btnDelete) {
      btnDelete.addEventListener("click", () => {
        selectedLayer = UICore.videoLayerLayerId(videoId);
        deleteSelectedLayer();
      });
    }
  }

  function behaviourScriptPath(behaviourId) {
    const id = String(behaviourId || "").trim();
    return `js/behaviours/${id}.js`;
  }

  /** behaviourId → "loading" | "done" | "fail" */
  const behaviourSchemaLoadState = Object.create(null);

  function getBehaviourPropsSchema(behaviourId) {
    const id = String(behaviourId || "").trim();
    if (!id || typeof EntityBehaviour === "undefined" || !EntityBehaviour.getPropsSchema) {
      return {};
    }
    return EntityBehaviour.getPropsSchema(id) || {};
  }

  async function ensureBehaviourSchema(behaviourId) {
    const id = String(behaviourId || "").trim();
    if (!id || typeof EntityBehaviour === "undefined") return;
    const existing = getBehaviourPropsSchema(id);
    if (Object.keys(existing).length) {
      behaviourSchemaLoadState[id] = "done";
      return;
    }
    if (behaviourSchemaLoadState[id] === "loading") return;
    behaviourSchemaLoadState[id] = "loading";
    try {
      const url = game
        ? GameStore.gamePage(game, behaviourScriptPath(id))
        : behaviourScriptPath(id);
      await EntityBehaviour.loadScript(url);
      behaviourSchemaLoadState[id] = "done";
    } catch (e) {
      console.warn("[ui-editor] behaviour schema load failed:", id, e);
      behaviourSchemaLoadState[id] = "fail";
    }
    renderPropertyPanel();
  }

  function behaviourScriptTemplate(behaviourId) {
    const id = String(behaviourId || "").trim();
    const className = id
      .split(/[-_.]+/)
      .filter(Boolean)
      .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
      .join("") || "MyBehaviour";
    return `/**
 * EntityBehaviour: ${id}
 * Path: ${behaviourScriptPath(id)}
 *
 * 点击请用内置 Button；本脚本只写逻辑生命周期。
 * static props → Inspector；运行时 this.ctx.props
 */
class ${className} extends EntityBehaviour {
  static id = "${id}";
  static props = {
    // message: { type: "string", default: "hello", label: "Message" },
    // count: { type: "number", default: 1, min: 0, max: 99, label: "Count" },
    // enabled: { type: "boolean", default: true, label: "Enabled" },
    // mode: { type: "enum", options: ["a", "b"], default: "a", label: "Mode" },
  };

  onAttach() {
    // this.ctx.entity / this.ctx.props / this.ctx.getComponent("Text")
    // this.ctx.screen.open / this.ctx.save.listSlots / this.ctx.settings.read
  }

  onEnable() {}

  onDisable() {}

  onDetach() {}
}

EntityBehaviour.register(${className});
`;
  }

  function attachedScriptBehaviourIds(entityId) {
    const ent = UICore.getEntity(ui, entityId, currentScreenId);
    const out = new Set();
    for (const b of ent?.behaviours || []) {
      if (b?.type === "script" && b.props?.behaviourId) {
        out.add(String(b.props.behaviourId));
      }
    }
    return out;
  }

  function attachedBuiltinTypes(entityId) {
    const ent = UICore.getEntity(ui, entityId, currentScreenId);
    const out = new Set();
    for (const b of ent?.behaviours || []) {
      if (b?.type === "shape" || b?.type === "text" || b?.type === "button") {
        out.add(b.type);
      }
    }
    return out;
  }

  const BUILTIN_PICKER_ITEMS = [
    { type: "shape", label: "Shape", meta: "Fill / stroke / radius" },
    { type: "text", label: "Text", meta: "Label content & style" },
    { type: "button", label: "Button", meta: "Click → openPlay" },
  ];

  async function loadBehaviourCatalog(force) {
    if (!force && Array.isArray(behaviourCatalogCache)) {
      return behaviourCatalogCache;
    }
    if (!game?.folder || typeof ProjectLoader === "undefined") {
      behaviourCatalogCache = [];
      return behaviourCatalogCache;
    }
    if (!(await ProjectLoader.isServerMode())) {
      behaviourCatalogCache = [];
      return behaviourCatalogCache;
    }
    const result = await ProjectLoader.listProjectFiles(game.folder, "js/behaviours");
    if (result.error) {
      // 目录不存在时当作空目录
      behaviourCatalogCache = [];
      return behaviourCatalogCache;
    }
    const entries = Array.isArray(result.data?.entries) ? result.data.entries : [];
    const ids = [];
    for (const ent of entries) {
      if (ent?.type !== "file") continue;
      const name = String(ent.name || "");
      if (!name.toLowerCase().endsWith(".js")) continue;
      const id = name.slice(0, -3);
      if (UICore.isSafeBehaviourId?.(id)) ids.push(id);
    }
    ids.sort((a, b) => a.localeCompare(b, "zh-CN"));
    behaviourCatalogCache = ids;
    return behaviourCatalogCache;
  }

  function mountScriptBehaviour(entityId, behaviourId) {
    const id = String(behaviourId || "").trim();
    if (!id) {
      setStatus(t("messages.behaviourIdRequired"), "err");
      return false;
    }
    if (!UICore.isSafeBehaviourId?.(id)) {
      setStatus(t("messages.behaviourIdInvalid"), "err");
      return false;
    }
    const before = UICore.getEntity(ui, entityId, currentScreenId)?.behaviours?.length || 0;
    ui = UICore.addEntityScriptBehaviour(ui, entityId, id, currentScreenId);
    const after = UICore.getEntity(ui, entityId, currentScreenId)?.behaviours?.length || 0;
    if (after === before) {
      setStatus(t("messages.behaviourAddFailed", { id }), "err");
      return false;
    }
    markDirty({ immediate: true });
    renderPropertyPanel();
    applyPreviewUi();
    setStatus(t("messages.addedBehaviour", { id }));
    return true;
  }

  function mountBuiltinBehaviour(entityId, type) {
    const typeKey = String(type || "").trim().toLowerCase();
    if (!typeKey || !["shape", "text", "button"].includes(typeKey)) {
      setStatus(t("messages.behaviourAddFailed", { id: typeKey || "?" }), "err");
      return false;
    }
    const before = UICore.getEntity(ui, entityId, currentScreenId)?.behaviours?.length || 0;
    ui = UICore.addEntityBuiltinBehaviour(ui, entityId, typeKey, null, currentScreenId);
    const after = UICore.getEntity(ui, entityId, currentScreenId)?.behaviours?.length || 0;
    if (after === before) {
      setStatus(t("messages.builtinBehaviourAddFailed", { type: typeKey }), "err");
      return false;
    }
    markDirty({ immediate: true });
    renderPropertyPanel();
    applyPreviewUi();
    setStatus(t("messages.addedBuiltinBehaviour", { type: typeKey }));
    return true;
  }

  async function createAndMountScriptBehaviour(entityId, behaviourId) {
    const id = String(behaviourId || "").trim();
    if (!id) {
      setStatus(t("messages.behaviourIdRequired"), "err");
      return false;
    }
    if (!UICore.isSafeBehaviourId?.(id)) {
      setStatus(t("messages.behaviourIdInvalid"), "err");
      return false;
    }
    if (!game?.folder) {
      setStatus(t("messages.noFolder"), "err");
      return false;
    }
    if (!(await ProjectLoader.isServerMode())) {
      setStatus(t("messages.needServerSave", { origin: location.origin }), "err");
      return false;
    }
    const path = behaviourScriptPath(id);
    const existing = await ProjectLoader.readProjectFile(game.folder, path);
    if (existing.error) {
      const write = await ProjectLoader.writeProjectFile(
        game.folder,
        path,
        behaviourScriptTemplate(id),
      );
      if (write.error) {
        setStatus(t("messages.behaviourCreateFailed", { error: write.error }), "err");
        return false;
      }
      behaviourCatalogCache = null;
      setStatus(t("messages.behaviourScriptCreated", { id, path }));
    } else {
      behaviourCatalogCache = null;
    }
    return mountScriptBehaviour(entityId, id);
  }

  function closeBehaviourPicker() {
    const picker = document.getElementById("entity-behaviour-picker");
    if (picker) picker.hidden = true;
    if (behaviourPickerCloseHandler) {
      document.removeEventListener("click", behaviourPickerCloseHandler, true);
      behaviourPickerCloseHandler = null;
    }
  }

  function buildBehaviourPickerItems(catalog, query, attachedScripts, attachedBuiltins) {
    const q = String(query || "").trim();
    const qLower = q.toLowerCase();
    const items = [];
    const builtins = attachedBuiltins instanceof Set ? attachedBuiltins : new Set();
    for (const b of BUILTIN_PICKER_ITEMS) {
      if (qLower && !b.label.toLowerCase().includes(qLower) && !b.type.includes(qLower)) {
        continue;
      }
      items.push({
        kind: "builtin",
        id: b.type,
        attached: builtins.has(b.type),
        label: b.label,
        meta: b.meta,
      });
    }
    for (const id of catalog) {
      if (qLower && !id.toLowerCase().includes(qLower)) continue;
      items.push({
        kind: "existing",
        id,
        attached: attachedScripts.has(id),
        label: id,
        meta: behaviourScriptPath(id),
      });
    }
    if (q && UICore.isSafeBehaviourId?.(q)) {
      const exact = catalog.some((id) => id === q);
      const isBuiltinName = BUILTIN_PICKER_ITEMS.some((b) => b.type === qLower);
      if (!exact && !isBuiltinName) {
        items.push({
          kind: "create",
          id: q,
          attached: attachedScripts.has(q),
          label: t("props.createBehaviourScript", { id: q }),
          meta: t("props.createBehaviourMeta"),
        });
      }
    } else if (q && !UICore.isSafeBehaviourId?.(q)) {
      items.push({
        kind: "invalid",
        id: q,
        attached: false,
        label: t("messages.behaviourIdInvalid"),
        meta: "",
      });
    }
    return items;
  }

  function renderBehaviourPickerList(entityId) {
    const listEl = document.getElementById("entity-behaviour-list");
    const searchEl = document.getElementById("entity-behaviour-search");
    if (!listEl || !searchEl) return [];
    const catalog = Array.isArray(behaviourCatalogCache) ? behaviourCatalogCache : [];
    const attached = attachedScriptBehaviourIds(entityId);
    const attachedBuiltins = attachedBuiltinTypes(entityId);
    const items = buildBehaviourPickerItems(catalog, searchEl.value, attached, attachedBuiltins);
    if (!items.length) {
      listEl.innerHTML = `<div class="ue-beh-picker-empty">${t("hints.behaviourPickerEmpty")}</div>`;
      return items;
    }
    if (behaviourPickerActiveIndex >= items.length) behaviourPickerActiveIndex = 0;
    if (behaviourPickerActiveIndex < 0) behaviourPickerActiveIndex = 0;
    listEl.innerHTML = items
      .map((item, i) => {
        const active = i === behaviourPickerActiveIndex ? " is-active" : "";
        const attachedCls = item.attached ? " is-attached" : "";
        const createCls = item.kind === "create" ? " is-create" : "";
        const builtinCls = item.kind === "builtin" ? " is-builtin" : "";
        const invalidCls = item.kind === "invalid" ? " is-invalid" : "";
        const disabled = item.kind === "invalid" || item.attached;
        const meta =
          item.meta ||
          (item.kind === "create"
            ? t("props.createBehaviourMeta")
            : item.attached
              ? t("props.behaviourAlreadyAttached")
              : behaviourScriptPath(item.id));
        return `<button type="button" class="ue-beh-picker-item${active}${attachedCls}${createCls}${builtinCls}${invalidCls}" data-beh-kind="${item.kind}" data-beh-id="${String(item.id).replace(/"/g, "&quot;")}" ${disabled ? "disabled" : ""}>
          <span class="ue-beh-picker-name">${escHtml(item.label)}</span>
          <span class="ue-beh-picker-meta">${escHtml(meta)}</span>
        </button>`;
      })
      .join("");
    listEl.querySelectorAll("[data-beh-id]").forEach((btn, i) => {
      btn.addEventListener("mouseenter", () => {
        behaviourPickerActiveIndex = i;
        listEl.querySelectorAll(".ue-beh-picker-item").forEach((el, j) => {
          el.classList.toggle("is-active", j === i);
        });
      });
      btn.addEventListener("click", async (e) => {
        e.preventDefault();
        e.stopPropagation();
        const kind = btn.getAttribute("data-beh-kind");
        const id = btn.getAttribute("data-beh-id");
        if (kind === "invalid" || btn.disabled) return;
        closeBehaviourPicker();
        if (kind === "create") await createAndMountScriptBehaviour(entityId, id);
        else if (kind === "builtin") mountBuiltinBehaviour(entityId, id);
        else mountScriptBehaviour(entityId, id);
      });
    });
    return items;
  }

  async function openBehaviourPicker(entityId) {
    const picker = document.getElementById("entity-behaviour-picker");
    const searchEl = document.getElementById("entity-behaviour-search");
    if (!picker || !searchEl) return;
    picker.hidden = false;
    behaviourPickerActiveIndex = 0;
    searchEl.value = "";
    await loadBehaviourCatalog(true);
    renderBehaviourPickerList(entityId);
    searchEl.focus();

    if (behaviourPickerCloseHandler) {
      document.removeEventListener("click", behaviourPickerCloseHandler, true);
    }
    behaviourPickerCloseHandler = (e) => {
      if (picker.hidden) return;
      if (picker.contains(e.target)) return;
      if (e.target.closest?.("#prop-entity-add-behaviour")) return;
      closeBehaviourPicker();
    };
    // 下一帧再监听，避免打开瞬间被同一次 click 关掉
    setTimeout(() => {
      document.addEventListener("click", behaviourPickerCloseHandler, true);
    }, 0);
  }

  function bindEntityProps(entityId) {
    const nameInput = document.getElementById("prop-entity-name");
    if (nameInput) {
      nameInput.addEventListener("change", () => {
        ui = UICore.renameEntity(ui, entityId, nameInput.value, currentScreenId);
        markDirty({ immediate: true });
        renderLayerList();
        renderOverlay();
        renderPropertyPanel();
        applyPreviewUi();
      });
    }

    const activeChk = document.getElementById("prop-entity-active");
    if (activeChk) {
      activeChk.addEventListener("change", () => {
        ui = UICore.setLayerVisibility(
          ui,
          UICore.entityLayerLayerId(entityId),
          activeChk.checked,
          currentScreenId,
        );
        markDirty({ immediate: true });
        renderLayerList();
        renderOverlay();
        applyPreviewUi();
      });
    }

    const applyTransformFromInputs = () => {
      const x = Number(document.getElementById("prop-ent-x")?.value);
      const y = Number(document.getElementById("prop-ent-y")?.value);
      const w = Number(document.getElementById("prop-ent-w")?.value);
      const h = Number(document.getElementById("prop-ent-h")?.value);
      const cur = UICore.getEntityRect(ui, entityId, currentScreenId);
      ui = UICore.setEntityRect(
        ui,
        entityId,
        {
          x: Number.isFinite(x) ? x : cur.x,
          y: Number.isFinite(y) ? y : cur.y,
          w: Number.isFinite(w) ? w : cur.w,
          h: Number.isFinite(h) ? h : cur.h,
        },
        currentScreenId,
      );
      markDirty({ immediate: true });
      syncCoordInputs();
      renderOverlay();
      applyPreviewUi();
    };
    for (const id of ["prop-ent-x", "prop-ent-y", "prop-ent-w", "prop-ent-h"]) {
      const input = document.getElementById(id);
      if (!input) continue;
      input.addEventListener("change", applyTransformFromInputs);
    }

    els.propContent?.querySelectorAll("[data-comp-fold]")?.forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        btn.closest("[data-comp-block]")?.classList.toggle("is-collapsed");
      });
    });

    const btnAddBeh = document.getElementById("prop-entity-add-behaviour");
    const picker = document.getElementById("entity-behaviour-picker");
    const searchEl = document.getElementById("entity-behaviour-search");
    if (btnAddBeh && picker && searchEl) {
      btnAddBeh.addEventListener("click", (e) => {
        e.stopPropagation();
        if (picker.hidden) openBehaviourPicker(entityId);
        else closeBehaviourPicker();
      });
      searchEl.addEventListener("input", () => {
        behaviourPickerActiveIndex = 0;
        renderBehaviourPickerList(entityId);
      });
      searchEl.addEventListener("keydown", async (e) => {
        const items = buildBehaviourPickerItems(
          behaviourCatalogCache || [],
          searchEl.value,
          attachedScriptBehaviourIds(entityId),
          attachedBuiltinTypes(entityId),
        );
        if (e.key === "Escape") {
          e.preventDefault();
          closeBehaviourPicker();
          return;
        }
        if (e.key === "ArrowDown") {
          e.preventDefault();
          behaviourPickerActiveIndex = Math.min(items.length - 1, behaviourPickerActiveIndex + 1);
          renderBehaviourPickerList(entityId);
          return;
        }
        if (e.key === "ArrowUp") {
          e.preventDefault();
          behaviourPickerActiveIndex = Math.max(0, behaviourPickerActiveIndex - 1);
          renderBehaviourPickerList(entityId);
          return;
        }
        if (e.key === "Enter") {
          e.preventDefault();
          const item = items[behaviourPickerActiveIndex];
          if (!item || item.kind === "invalid" || item.attached) return;
          closeBehaviourPicker();
          if (item.kind === "create") await createAndMountScriptBehaviour(entityId, item.id);
          else if (item.kind === "builtin") mountBuiltinBehaviour(entityId, item.id);
          else mountScriptBehaviour(entityId, item.id);
        }
      });
    }

    els.propContent?.querySelectorAll("[data-remove-behaviour]")?.forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.getAttribute("data-remove-behaviour"));
        ui = UICore.removeEntityBehaviourAt(ui, entityId, idx, currentScreenId);
        markDirty({ immediate: true });
        renderPropertyPanel();
        applyPreviewUi();
        setStatus(t("messages.removedBehaviour"));
      });
    });

    const patchBehaviourProp = (index, patch) => {
      ui = UICore.updateEntityBehaviourProps(ui, entityId, index, patch, currentScreenId);
      markDirty({ immediate: true });
      applyPreviewUi();
    };

    els.propContent?.querySelectorAll("[data-beh-prop]")?.forEach((input) => {
      const idx = Number(input.getAttribute("data-beh-index"));
      const key = input.getAttribute("data-beh-prop");
      if (!key || !Number.isInteger(idx)) return;
      const apply = () => {
        let value = input.type === "number" ? Number(input.value) : input.value;
        if (input.type === "checkbox") value = input.checked;
        patchBehaviourProp(idx, { [key]: value });
        if (key === "action") renderPropertyPanel();
      };
      input.addEventListener("change", apply);
      if (input.tagName === "TEXTAREA" || input.type === "text") {
        input.addEventListener("blur", apply);
      }
    });

    els.propContent?.querySelectorAll("[data-beh-field]")?.forEach((input) => {
      const idx = Number(input.getAttribute("data-beh-index"));
      const field = input.getAttribute("data-beh-field");
      if (!field || !Number.isInteger(idx)) return;
      const apply = () => {
        let value = input.type === "number" ? Number(input.value) : input.value;
        if (input.type === "checkbox") value = input.checked;
        patchBehaviourProp(idx, { fields: { [field]: value } });
      };
      input.addEventListener("change", apply);
      if (input.tagName === "TEXTAREA" || input.type === "text") {
        input.addEventListener("blur", apply);
      }
    });

    const btnDelete = document.getElementById("prop-entity-delete");
    if (btnDelete) {
      btnDelete.addEventListener("click", () => {
        selectedLayer = UICore.entityLayerLayerId(entityId);
        deleteSelectedLayer();
      });
    }
  }

  function bindSpriteSlotProps(slotId) {
    const nameInput = document.getElementById("prop-slot-name");
    if (nameInput) {
      nameInput.addEventListener("change", () => {
        ui = UICore.renameSpriteSlot(ui, slotId, nameInput.value);
        markDirty({ immediate: true });
        renderLayerList();
        renderOverlay();
        renderPropertyPanel();
      });
    }

    const labelChk = document.getElementById("prop-slot-label");
    if (labelChk) {
      labelChk.addEventListener("change", () => {
        const slot = UICore.getSpriteSlot(ui, slotId);
        if (!slot) return;
        slot.showLabelWhenPlaceholder = labelChk.checked;
        ui = UICore.normalizeUi(ui);
        markDirty({ immediate: true });
        applyPreviewUi();
      });
    }

    const depthInput = document.getElementById("prop-sprite-layer-depth");
    if (depthInput) {
      depthInput.addEventListener("change", () => {
        ui = UICore.setSpriteLayerDepth(ui, depthInput.value);
        markDirty({ immediate: true });
        applyPreviewUi();
      });
    }

    const charSelect = document.getElementById("prop-slot-preview-char");
    const exprSelect = document.getElementById("prop-slot-preview-expr");
    const syncExprOptions = (character, selectedExpr) => {
      if (!exprSelect) return;
      exprSelect.innerHTML = buildSpriteExprOptions(character, selectedExpr);
    };

    const applyPreviewSelection = (character, expression) => {
      ui = UICore.setEditorPreview(ui, { character, expression });
      markDirty({ immediate: true });
      renderPropertyPanel();
      renderOverlay();
      syncCoordInputs();
      applyPreviewUi();
    };

    if (charSelect) {
      charSelect.addEventListener("change", () => {
        const character = charSelect.value;
        if (!character) {
          syncExprOptions("", "");
          applyPreviewSelection("", "");
          return;
        }
        const firstExpr = getRegistrySprites().find((s) => s.character === character)?.expression || "";
        syncExprOptions(character, firstExpr);
        applyPreviewSelection(character, firstExpr);
      });
    }

    if (exprSelect) {
      exprSelect.addEventListener("change", () => {
        applyPreviewSelection(charSelect?.value || "", exprSelect.value);
      });
    }

    const btnDelete = document.getElementById("prop-slot-delete");
    if (btnDelete) {
      btnDelete.addEventListener("click", () => {
        const slot = UICore.getSpriteSlot(ui, slotId);
        if (!slot) return;
        if (!confirm(t("messages.confirmDeleteSlot", { name: slot.name }))) return;
        ui = UICore.removeSpriteSlot(ui, slotId);
        const firstSlot = UICore.getSpriteSlots(ui)[0];
        selectedLayer = firstSlot ? UICore.spriteSlotLayerId(firstSlot.id) : "dialogue-box";
        markDirty({ immediate: true });
        renderLayerList();
        renderPropertyPanel();
        renderPreview();
      });
    }
  }

  function bindSpriteLayerProps(layerId) {
    const nameInput = document.getElementById("prop-sprite-name");
    if (nameInput) {
      nameInput.addEventListener("change", () => {
        ui = UICore.renameSpriteLayer(ui, layerId, nameInput.value);
        markDirty({ immediate: true });
        renderLayerList();
        renderOverlay();
        renderPropertyPanel();
      });
    }

    const charSelect = document.getElementById("prop-sprite-char");
    const exprSelect = document.getElementById("prop-sprite-expr");
    const fitSelect = document.getElementById("prop-sprite-fit");
    const syncExprOptions = (character, selectedExpr) => {
      if (!exprSelect) return;
      exprSelect.innerHTML = buildSpriteExprOptions(character, selectedExpr);
    };

    const applySpriteSelection = (character, expression) => {
      ui = UICore.setSpriteLayerAsset(ui, layerId, character, expression);
      markDirty({ immediate: true });
      renderLayerList();
      renderPropertyPanel();
      renderOverlay();
      syncCoordInputs();
      applyPreviewUi();
    };

    if (charSelect) {
      charSelect.addEventListener("change", () => {
        const character = charSelect.value;
        if (!character) {
          syncExprOptions("", "");
          applySpriteSelection("", "");
          return;
        }
        const firstExpr = getRegistrySprites().find((s) => s.character === character)?.expression || "";
        syncExprOptions(character, firstExpr);
        applySpriteSelection(character, firstExpr);
      });
    }

    if (exprSelect) {
      exprSelect.addEventListener("change", () => {
        applySpriteSelection(charSelect?.value || "", exprSelect.value);
      });
    }

    if (fitSelect) {
      fitSelect.addEventListener("change", () => {
        ui = UICore.setSpriteLayerFit(ui, layerId, fitSelect.value);
        markDirty({ immediate: true });
        applyPreviewUi();
      });
    }

    const btnUnifySize = document.getElementById("prop-sprite-unify-size");
    if (btnUnifySize) {
      btnUnifySize.addEventListener("click", () => {
        const layer = UICore.getSpriteLayer(ui, layerId);
        const character = String(layer?.character || "").trim();
        const expression = String(layer?.expression || "").trim();
        if (!character || !expression) {
          setStatus(t("messages.unifySpriteSizeNeedExpr"), "warn");
          return;
        }
        const expressions = getRegistrySprites()
          .filter((s) => s.character === character)
          .map((s) => s.expression);
        if (expressions.filter((ex) => ex !== expression).length === 0) {
          setStatus(t("messages.unifySpriteSizeNoOthers"), "warn");
          return;
        }
        const result = UICore.unifySpriteAssetLayoutSize(ui, character, expression, expressions);
        if (result.count === 0) {
          setStatus(t("messages.unifySpriteSizeNoOthers"), "warn");
          return;
        }
        ui = result.ui;
        markDirty({ immediate: true });
        applyPreviewUi();
        renderOverlay();
        syncCoordInputs();
        setStatus(t("messages.unifySpriteSizeDone", { expr: expression, count: result.count }), "ok");
      });
    }

    const btnDelete = document.getElementById("prop-sprite-delete");
    if (btnDelete) {
      btnDelete.addEventListener("click", () => {
        const layer = UICore.getSpriteLayer(ui, layerId);
        if (!layer) return;
        if (!confirm(t("messages.confirmDeleteSpriteLayer", { name: layer.name }))) return;
        ui = UICore.removeSpriteLayer(ui, layerId);
        const spriteLayers = UICore.getSpriteLayers(ui);
        const firstSlot = UICore.getSpriteSlots(ui)[0];
        selectedLayer = spriteLayers.length
          ? UICore.spriteLayerLayerId(spriteLayers[spriteLayers.length - 1].id)
          : (firstSlot ? UICore.spriteSlotLayerId(firstSlot.id) : "dialogue-box");
        markDirty({ immediate: true });
        renderLayerList();
        renderPropertyPanel();
        renderPreview();
      });
    }
  }

  function bindLayerProps(layerId) {
    const opacityInput = document.getElementById("prop-layer-opacity");
    const opacityVal = document.getElementById("prop-layer-opacity-val");
    if (!opacityInput) return;

    const syncOpacityLabel = () => {
      if (opacityVal) opacityVal.textContent = `${opacityInput.value}%`;
    };

    opacityInput.addEventListener("input", () => {
      const pct = Number(opacityInput.value);
      ui = UICore.setLayerOpacity(ui, layerId, pct / 100, currentScreenId);
      syncOpacityLabel();
      markDirty({ immediate: true });
      applyPreviewUi();
      renderOverlay();
    });
    syncOpacityLabel();
  }

  function layerOpacityField(layerId) {
    const pct = Math.round(UICore.getLayerEditor(ui, layerId, currentScreenId).opacity * 100);
    return `
      <div class="ue-prop-field">
        <span>${t("props.opacity")}</span>
        <div class="ue-opacity-row">
          <input type="range" id="prop-layer-opacity" min="0" max="100" step="1" value="${pct}">
          <span class="ue-opacity-val" id="prop-layer-opacity-val">${pct}%</span>
        </div>
      </div>`;
  }

  function escHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function escProp(value) {
    return String(value ?? "").replace(/"/g, "&quot;");
  }

  function buildSaveGridPanelHtml() {
    const grid = UICore.getSaveGrid(ui);
    const pageSize = UICore.getSavePageSize(ui);
    return `
      <p class="ue-prop-hint">${t("hints.saveGrid")}</p>
      <div class="ue-prop-field">
        <span>${t("props.gridCols")}</span>
        <input type="number" id="prop-save-grid-cols" min="1" max="20" step="1" value="${grid.cols}">
      </div>
      <div class="ue-prop-field">
        <span>${t("props.gridRows")}</span>
        <input type="number" id="prop-save-grid-rows" min="1" max="10" step="1" value="${grid.rows}">
      </div>
      <div class="ue-prop-field">
        <span>${t("props.gridGap")}</span>
        <input type="number" id="prop-save-grid-gap" min="0" max="64" step="1" value="${grid.gap}">
      </div>
      <div class="ue-prop-field">
        <span>${t("props.slotsPerPage")}</span>
        <input type="text" value="${pageSize}" disabled>
      </div>`;
  }

  function buildSaveRuntimeCopyFieldsHtml(keys) {
    const copy = UICore.getSaveRuntimeCopy(ui, getActiveRuntimeCopyLocale());
    return keys
      .map((key) => `
      <div class="ue-prop-field">
        <span>${saveCopyLabel(key)}</span>
        <input type="text" id="prop-save-copy-${key}" value="${escProp(copy[key])}">
      </div>`)
      .join("");
  }

  function buildSettingsRuntimeCopyFieldsHtml(keys) {
    const copy = UICore.getSettingsRuntimeCopy(ui, getActiveRuntimeCopyLocale());
    return keys
      .map((key) => `
      <div class="ue-prop-field">
        <span>${settingsCopyLabel(key)}</span>
        <input type="text" id="prop-settings-copy-${key}" value="${escProp(copy[key])}">
      </div>`)
      .join("");
  }

  function buildPlayRuntimeCopyFieldsHtml(playId, keys) {
    const copy = UICore.getPlayRuntimeCopy(ui, playId, getActiveRuntimeCopyLocale());
    return keys
      .map((key) => `
      <div class="ue-prop-field">
        <span>${playCopyLabel(key)}</span>
        <input type="text" id="prop-play-copy-${key}" value="${escProp(copy[key])}">
      </div>`)
      .join("");
  }

  function buildHistoryRuntimeCopyFieldsHtml(keys) {
    const copy = UICore.getHistoryRuntimeCopy(ui, getActiveRuntimeCopyLocale());
    return keys
      .map((key) => `
      <div class="ue-prop-field">
        <span>${historyCopyLabel(key)}</span>
        <input type="text" id="prop-history-copy-${key}" value="${escProp(copy[key])}">
      </div>`)
      .join("");
  }

  function buildTitleRuntimeCopyFieldsHtml(keys) {
    const copy = UICore.getTitleRuntimeCopy(ui, getActiveRuntimeCopyLocale());
    return keys
      .map((key) => `
      <div class="ue-prop-field">
        <span>${titleCopyLabel(key)}</span>
        <input type="text" id="prop-title-copy-${key}" value="${escProp(copy[key])}">
      </div>`)
      .join("");
  }

  function buildHudRuntimeCopyFieldsHtml(keys) {
    const copy = UICore.getHudRuntimeCopy(ui, getActiveRuntimeCopyLocale());
    return keys
      .map((key) => `
      <div class="ue-prop-field">
        <span>${hudCopyLabel(key)}</span>
        <input type="text" id="prop-hud-copy-${key}" value="${escProp(copy[key])}">
      </div>`)
      .join("");
  }

  function bindOverlayScreenProps(overlayId) {
    const nameInput = document.getElementById("prop-overlay-name");
    const backdropInput = document.getElementById("prop-overlay-backdrop");
    const deleteBtn = document.getElementById("btn-delete-overlay");

    nameInput?.addEventListener("change", () => {
      ui = UICore.renameOverlay(ui, overlayId, nameInput.value);
      markDirty({ immediate: true });
      populateScreenSelect();
      els.selScreen.value = currentScreenId;
      renderPropertyPanel();
    });

    backdropInput?.addEventListener("change", () => {
      ui = UICore.setOverlayBackdrop(ui, overlayId, backdropInput.value, currentScreenId);
      markDirty({ immediate: true });
      applyPreviewUi();
      renderOverlay();
    });

    deleteBtn?.addEventListener("click", () => {
      const ov = UICore.getOverlay(ui, overlayId);
      const label = ov?.name || overlayId;
      if (!window.confirm(t("confirm.deleteOverlayScreen", { name: label }) || `删除 overlay 界面「${label}」？`)) {
        return;
      }
      ui = UICore.removeOverlay(ui, overlayId);
      markDirty({ immediate: true });
      populateScreenSelect();
      switchScreen("title");
      setStatus(t("messages.deletedOverlay", { name: label }) || `已删除 overlay：${label}`);
    });
  }

  function createOverlayScreen() {
    const nextIndex = UICore.listOverlays(ui).length + 1;
    const defaultId = `screen_${nextIndex}`;
    const idRaw = window.prompt(t("prompts.overlayId") || "界面 ID（字母开头，如 screen_shop）", defaultId);
    if (idRaw == null) return;
    const id = String(idRaw).trim();
    if (!UICore.isSafeOverlayId(id)) {
      setStatus(t("messages.invalidOverlayId") || "ID 无效：需字母开头，仅含字母数字 _-", "err");
      return;
    }
    if (UICore.getOverlay(ui, id)) {
      setStatus(t("messages.overlayIdExists") || "该 ID 已存在。", "err");
      return;
    }
    const nameRaw = window.prompt(t("prompts.overlayName") || "显示名称", id);
    if (nameRaw == null) return;
    const name = String(nameRaw).trim() || id;
    ui = UICore.addOverlay(ui, { id, name });
    markDirty({ immediate: true });
    populateScreenSelect();
    switchScreen(UICore.makeOverlayEditorScreenId(id));
    setStatus(t("messages.addedOverlay", { name }) || `已创建 overlay：${name}`);
  }

  function renderPropertyPanel() {
    closeBehaviourPicker();
    if (!els.propContent) return;
    if (!selectedLayer) {
      if (UICore.screenUsesOverlayRuntime(currentScreenId)) {
        const overlayId = UICore.parseOverlayEditorScreenId(currentScreenId);
        const ov = UICore.getOverlay(ui, overlayId);
        els.propContent.innerHTML = `
          <div class="ue-prop-title">${escHtml(ov?.name || overlayId)}</div>
          <p class="ue-prop-hint">${t("hints.overlayScreen")}</p>
          <div class="ue-prop-field">
            <span>${t("props.overlayName")}</span>
            <input type="text" id="prop-overlay-name" value="${escProp(ov?.name || "")}">
          </div>
          <div class="ue-prop-field">
            <span>${t("props.overlayBackdrop")}</span>
            <input type="text" id="prop-overlay-backdrop" value="${escProp(ov?.backdrop || "")}">
          </div>
          <div class="ue-prop-field">
            <span>ID</span>
            <input type="text" value="${escProp(overlayId)}" disabled>
          </div>
          <button type="button" class="ue-btn ue-btn--danger" id="btn-delete-overlay">${t("actions.deleteOverlayScreen")}</button>`;
        bindOverlayScreenProps(overlayId);
        updateLayerToolState();
        return;
      }
      els.propContent.innerHTML = `
        <div class="ue-prop-title">${t("props.noLayerSelected")}</div>
        <p class="ue-prop-hint">${t("hints.noLayerSelected")}</p>`;
      updateLayerToolState();
      return;
    }
    const label = layerLabel(selectedLayer);
    const isEntityLayer = !!UICore.parseEntityLayerId?.(selectedLayer);
    let html = isEntityLayer ? "" : `<div class="ue-prop-title">${label}</div>`;
    if (!isEntityLayer) {
      html += layerOpacityField(selectedLayer);
    }

    if (UICore.isSystemLayer(selectedLayer, currentScreenId)) {
      html += `<p class="ue-prop-hint ue-prop-hint--muted">${t("hints.systemLayer")}</p>`;
    }

    if (selectedLayer === "dialogue-box") {
      const mode = ui.screens.game.components["dialogue-box"].layout?.mode === "custom"
        ? ""
        : (ui.screens.game.components["dialogue-box"].layout?.mode || "");
      const modeBtns = UICore.listDialogueLayoutModes()
        .map((m) => {
          const active = m.id === mode ? " is-active" : "";
          return `<button type="button" class="ue-mode-btn${active}" data-dlg-mode="${m.id}">${t(`dialogueModes.${m.id}`)}</button>`;
        })
        .join("");
      const textReveal = UICore.getTextReveal(ui);
      const revealBtns = (UICore.TEXT_REVEAL_MODES || ["instant", "typewriter"])
        .map((id) => {
          const active = id === textReveal.mode ? " is-active" : "";
          return `<button type="button" class="ue-mode-btn${active}" data-text-reveal-mode="${id}">${t(`textRevealModes.${id}`)}</button>`;
        })
        .join("");

      html += `
        <p class="ue-prop-hint">${t("hints.dialogueBox")}</p>
        <div class="ue-prop-field">
          <span>${t("props.form")}</span>
          <div class="ue-mode-btns ue-mode-btns--prop">${modeBtns}</div>
        </div>
        <div class="ue-prop-field">
          <span>${t("props.textReveal")}</span>
          <div class="ue-mode-btns ue-mode-btns--prop">${revealBtns}</div>
        </div>
        ${buildComponentInternalPanelHtml("dialogue-box")}`;
    } else if (selectedLayer === "choice-box") {
      html += `
        <p class="ue-prop-hint">${t("hints.choiceBox")}</p>
        ${buildComponentInternalPanelHtml("choice-box")}`;
    } else if (selectedLayer === "game-hud") {
      const st = screenUiState.game || {};
      const skipPreviewBtns = ["off", "read", "all"]
        .map((mode) => {
          const active = (st.previewHudSkip || "off") === mode ? " is-active" : "";
          return `<button type="button" class="ue-mode-btn${active}" data-hud-preview-skip="${mode}">${t(`hudPreviewSkip.${mode}`)}</button>`;
        })
        .join("");
      const autoActive = st.previewHudAuto === true ? " is-active" : "";
      html += `
        <p class="ue-prop-hint">${t("hints.gameHud")}</p>
        <div class="ue-prop-field">
          <span>${t("props.hudPreviewAuto")}</span>
          <div class="ue-mode-btns ue-mode-btns--prop">
            <button type="button" class="ue-mode-btn${autoActive}" data-hud-preview-auto>${t("hudPreviewAuto.on")}</button>
          </div>
        </div>
        <div class="ue-prop-field">
          <span>${t("props.hudPreviewSkip")}</span>
          <div class="ue-mode-btns ue-mode-btns--prop">${skipPreviewBtns}</div>
        </div>
        ${buildRuntimeCopySectionHtml(buildHudRuntimeCopyFieldsHtml(["auto", "skip"]))}
        ${buildComponentInternalPanelHtml("game-hud")}`;
    } else if (selectedLayer === "title-header" || selectedLayer === "menu-panel" || selectedLayer === "title-footer") {
      html += `
        <p class="ue-prop-hint">${t("hints.titleComponent")}</p>
        ${buildComponentInternalPanelHtml(selectedLayer)}`;
      if (selectedLayer === "title-header") {
        html += buildRuntimeCopySectionHtml(buildTitleRuntimeCopyFieldsHtml(["subtitle", "title", "tagline"]));
      } else if (selectedLayer === "menu-panel") {
        html += buildRuntimeCopySectionHtml(
          buildTitleRuntimeCopyFieldsHtml(["start", "continue", "load", "settings", "fullscreen", "exitFullscreen"]),
        );
      } else if (selectedLayer === "title-footer") {
        html += buildRuntimeCopySectionHtml(buildTitleRuntimeCopyFieldsHtml(["credits"]));
      }
    } else if (selectedLayer === "save-slot-grid") {
      html += buildSaveGridPanelHtml();
    } else if (isSaveInternalComponent(selectedLayer)) {
      html += `
        <p class="ue-prop-hint">${t("hints.saveComponent")}</p>
        ${buildComponentInternalPanelHtml(selectedLayer)}`;
      if (selectedLayer === "save-header") {
        html += buildRuntimeCopySectionHtml(buildSaveRuntimeCopyFieldsHtml(["titleSave", "titleLoad"]));
      } else if (selectedLayer === "save-hint") {
        html += buildRuntimeCopySectionHtml(buildSaveRuntimeCopyFieldsHtml(["hintSave", "hintLoad"]));
      } else if (selectedLayer === "save-toast") {
        html += buildRuntimeCopySectionHtml(buildSaveRuntimeCopyFieldsHtml(["savedToast"]));
      } else if (selectedLayer === "save-slot-template") {
        html += buildRuntimeCopySectionHtml(
          buildSaveRuntimeCopyFieldsHtml(["emptySlot", "slotLabelFallback", "overwriteConfirm"]),
        );
      }
    } else if (isSettingsInternalComponent(selectedLayer)) {
      html += `
        <p class="ue-prop-hint">${t("hints.settingsComponent")}</p>
        ${buildComponentInternalPanelHtml(selectedLayer)}`;
      if (selectedLayer === "settings-header") {
        html += buildRuntimeCopySectionHtml(buildSettingsRuntimeCopyFieldsHtml(["title", "closeLabel"]));
      } else if (selectedLayer === "settings-body") {
        html += buildRuntimeCopySectionHtml(buildSettingsRuntimeCopyFieldsHtml(["bgmLabel", "seLabel", "textSpeedLabel"]));
      }
    } else if (isPlayInternalComponent(selectedLayer)) {
      const playId = UICore.parsePlayEditorScreenId(currentScreenId);
      html += `
        <p class="ue-prop-hint">${t("hints.playComponent")}</p>
        ${buildComponentInternalPanelHtml(selectedLayer)}`;
      if (selectedLayer === "play-header") {
        html += buildRuntimeCopySectionHtml(buildPlayRuntimeCopyFieldsHtml(playId, ["title", "closeLabel"]));
      } else if (selectedLayer === "play-body") {
        html += buildRuntimeCopySectionHtml(buildPlayRuntimeCopyFieldsHtml(playId, ["hint", "primaryLabel"]));
      }
    } else if (isHistoryInternalComponent(selectedLayer)) {
      html += `
        <p class="ue-prop-hint">${t("hints.historyComponent")}</p>
        ${buildComponentInternalPanelHtml(selectedLayer)}`;
      if (selectedLayer === "history-list") {
        const maxEntries = UICore.getHistoryMaxEntries(ui);
        html += `
        <div class="ue-prop-field">
          <span>${t("props.historyMaxEntries")}</span>
          <input type="number" id="prop-history-max-entries" min="1" max="500" step="1" value="${maxEntries}">
        </div>`;
        html += buildRuntimeCopySectionHtml(buildHistoryRuntimeCopyFieldsHtml(["empty"]));
      } else if (selectedLayer === "history-header") {
        html += buildRuntimeCopySectionHtml(buildHistoryRuntimeCopyFieldsHtml(["title"]));
      } else if (selectedLayer === "history-entry-template") {
        html += buildRuntimeCopySectionHtml(buildHistoryRuntimeCopyFieldsHtml(["playVoiceTitle", "voiceUnavailable"]));
      }
    } else if (selectedLayer === "bg-layer" && !UICore.screenUsesGameRuntime(currentScreenId)) {
      const bg = ui.screens.title.components["bg-layer"] || {};
      const fit = bg.fit === "contain" ? "contain" : "cover";
      html += `
        <p class="ue-prop-hint">${t("hints.titleBgLayer")}</p>
        <div class="ue-prop-field">
          <span>${t("props.placeholderColor")}</span>
          <input type="text" id="prop-title-bg-color" value="${String(bg.placeholderColor || "").replace(/"/g, "&quot;")}">
        </div>
        <div class="ue-prop-field">
          <span>${t("props.bgFit")}</span>
          <select id="prop-title-bg-fit">${bgFitOptionsHtml(fit)}</select>
        </div>`;
    } else if (UICore.parseEntityLayerId?.(selectedLayer)) {
      const entId = UICore.parseEntityLayerId(selectedLayer);
      const ent = UICore.getEntity(ui, entId, currentScreenId);
      const rect = ent?.rect || { x: 0, y: 0, w: 160, h: 48 };
      const ed = UICore.getLayerEditor(ui, selectedLayer, currentScreenId);
      const opacityPct = Math.round((ed?.opacity ?? 1) * 100);
      const components = UICore.listEntityComponents?.(ent) || [];
      const scriptBlocks = components
        .filter((c) => c.kind === "behaviour")
        .map((c) => {
          const title = escHtml(c.title || c.behaviourId || c.type || "Component");
          const p = c.props || {};
          let body = "";
          if (c.type === "shape") {
            body = `
              <div class="ue-insp-row"><span class="ue-insp-label">${t("props.shapeFill")}</span>
                <input type="text" data-beh-index="${c.index}" data-beh-prop="fill" value="${escProp(p.fill || "")}"></div>
              <div class="ue-insp-row"><span class="ue-insp-label">${t("props.shapeStroke")}</span>
                <input type="text" data-beh-index="${c.index}" data-beh-prop="stroke" value="${escProp(p.stroke || "")}"></div>
              <div class="ue-insp-row"><span class="ue-insp-label">${t("props.shapeStrokeWidth")}</span>
                <input type="number" min="0" max="32" step="1" data-beh-index="${c.index}" data-beh-prop="strokeWidth" value="${Number(p.strokeWidth) || 0}"></div>
              <div class="ue-insp-row"><span class="ue-insp-label">${t("props.shapeRadius")}</span>
                <input type="number" min="0" max="999" step="1" data-beh-index="${c.index}" data-beh-prop="radius" value="${Number(p.radius) || 0}"></div>`;
          } else if (c.type === "text") {
            const align = p.align === "left" || p.align === "right" ? p.align : "center";
            body = `
              <div class="ue-insp-row"><span class="ue-insp-label">${t("props.textContent")}</span>
                <textarea rows="2" data-beh-index="${c.index}" data-beh-prop="content">${escHtml(p.content || "")}</textarea></div>
              <div class="ue-insp-row"><span class="ue-insp-label">${t("props.textColor")}</span>
                <input type="text" data-beh-index="${c.index}" data-beh-prop="color" value="${escProp(p.color || "")}"></div>
              <div class="ue-insp-row"><span class="ue-insp-label">${t("props.textAlign")}</span>
                <select data-beh-index="${c.index}" data-beh-prop="align">
                  <option value="left"${align === "left" ? " selected" : ""}>left</option>
                  <option value="center"${align === "center" ? " selected" : ""}>center</option>
                  <option value="right"${align === "right" ? " selected" : ""}>right</option>
                </select></div>
              <div class="ue-insp-row"><span class="ue-insp-label">${t("props.textFontSize")}</span>
                <input type="number" min="8" max="120" step="1" data-beh-index="${c.index}" data-beh-prop="fontSize" value="${Number(p.fontSize) || 20}"></div>
              <div class="ue-insp-row"><span class="ue-insp-label">${t("props.textFontWeight")}</span>
                <select data-beh-index="${c.index}" data-beh-prop="fontWeight">
                  <option value="normal"${p.fontWeight !== "bold" ? " selected" : ""}>normal</option>
                  <option value="bold"${p.fontWeight === "bold" ? " selected" : ""}>bold</option>
                </select></div>`;
          } else if (c.type === "button") {
            const action =
              p.action === "openPlay"
                ? "openPlay"
                : p.action === "openScreen"
                  ? "openScreen"
                  : p.action === "closeScreen"
                    ? "closeScreen"
                    : "none";
            const overlayOpts = UICore.listOverlays(ui)
              .map(
                (o) =>
                  `<option value="${escProp(o.id)}"${p.screenId === o.id ? " selected" : ""}>${escHtml(o.name)}</option>`,
              )
              .join("");
            body = `
              <div class="ue-insp-row"><span class="ue-insp-label">${t("props.buttonAction")}</span>
                <select data-beh-index="${c.index}" data-beh-prop="action">
                  <option value="none"${action === "none" ? " selected" : ""}>none</option>
                  <option value="openPlay"${action === "openPlay" ? " selected" : ""}>openPlay</option>
                  <option value="openScreen"${action === "openScreen" ? " selected" : ""}>openScreen</option>
                  <option value="closeScreen"${action === "closeScreen" ? " selected" : ""}>closeScreen</option>
                </select></div>
              <div class="ue-insp-row ue-btn-play-row"${action === "openPlay" ? "" : " hidden"}><span class="ue-insp-label">${t("props.buttonPlayId")}</span>
                <input type="text" data-beh-index="${c.index}" data-beh-prop="playId" value="${escProp(p.playId || "")}" placeholder="demo-panel"></div>
              <div class="ue-insp-row ue-btn-screen-row"${action === "openScreen" || action === "closeScreen" ? "" : " hidden"}><span class="ue-insp-label">${t("props.buttonScreenId")}</span>
                <select data-beh-index="${c.index}" data-beh-prop="screenId">
                  <option value="">${action === "closeScreen" ? t("props.buttonScreenCurrent") : ""}</option>
                  ${overlayOpts}
                </select></div>
              <p class="ue-insp-hint">${t("hints.entityButtonAction")}</p>`;
          } else if (c.type === "script") {
            const bid = c.behaviourId || p.behaviourId || "";
            const schema = getBehaviourPropsSchema(bid);
            const schemaKeys = Object.keys(schema);
            const loadState = behaviourSchemaLoadState[bid];
            if (bid && !schemaKeys.length && loadState !== "done" && loadState !== "fail") {
              ensureBehaviourSchema(bid);
              body = `<p class="ue-insp-hint">${t("hints.scriptPropsLoading")}</p>`;
            } else if (!schemaKeys.length) {
              body = `<p class="ue-insp-hint">${t("hints.scriptPropsEmpty")}</p>`;
            } else {
              const fields = p.fields && typeof p.fields === "object" ? p.fields : {};
              const resolved =
                typeof EntityBehaviour !== "undefined" && EntityBehaviour.resolveInstanceProps
                  ? EntityBehaviour.resolveInstanceProps(schema, fields)
                  : fields;
              body =
                schemaKeys
                  .map((key) => {
                    const def = schema[key];
                    const label = escHtml(def.label || key);
                    const val = Object.prototype.hasOwnProperty.call(resolved, key)
                      ? resolved[key]
                      : def.default;
                    if (def.type === "boolean") {
                      return `<div class="ue-insp-row"><span class="ue-insp-label">${label}</span>
                <input type="checkbox" data-beh-index="${c.index}" data-beh-field="${escProp(key)}"${val ? " checked" : ""}></div>`;
                    }
                    if (def.type === "number") {
                      const minAttr = Number.isFinite(def.min) ? ` min="${def.min}"` : "";
                      const maxAttr = Number.isFinite(def.max) ? ` max="${def.max}"` : "";
                      return `<div class="ue-insp-row"><span class="ue-insp-label">${label}</span>
                <input type="number" step="any"${minAttr}${maxAttr} data-beh-index="${c.index}" data-beh-field="${escProp(key)}" value="${escProp(val)}"></div>`;
                    }
                    if (def.type === "enum") {
                      const opts = (def.options || [])
                        .map(
                          (o) =>
                            `<option value="${escProp(o)}"${String(val) === String(o) ? " selected" : ""}>${escHtml(o)}</option>`,
                        )
                        .join("");
                      return `<div class="ue-insp-row"><span class="ue-insp-label">${label}</span>
                <select data-beh-index="${c.index}" data-beh-field="${escProp(key)}">${opts}</select></div>`;
                    }
                    return `<div class="ue-insp-row"><span class="ue-insp-label">${label}</span>
                <input type="text" data-beh-index="${c.index}" data-beh-field="${escProp(key)}" value="${escProp(val)}"></div>`;
                  })
                  .join("") + `<p class="ue-insp-hint">${t("hints.scriptPropsHint")}</p>`;
            }
          } else {
            body = `<p class="ue-insp-hint">${t("hints.scriptComponentPropsLater")}</p>`;
          }
          return `
          <section class="ue-insp-comp" data-comp-block>
            <div class="ue-insp-comp-head">
              <button type="button" class="ue-insp-fold" data-comp-fold aria-label="Fold">▾</button>
              <span class="ue-insp-comp-name">${title}</span>
              ${c.type !== "script" ? `<span class="ue-insp-comp-badge">Built-in</span>` : ""}
              <button type="button" class="ue-insp-comp-remove" data-remove-behaviour="${c.index}" title="Remove">×</button>
            </div>
            <div class="ue-insp-comp-body">
              ${body}
            </div>
          </section>`;
        })
        .join("");
      html += `
        <div class="ue-insp">
          <div class="ue-entity-header">
            <label class="ue-entity-active" title="Active">
              <input type="checkbox" id="prop-entity-active"${ed?.visible !== false ? " checked" : ""}>
            </label>
            <input type="text" class="ue-insp-name" id="prop-entity-name" value="${escProp(ent?.name || "")}" spellcheck="false">
          </div>
          <div class="ue-insp-meta">
            <div class="ue-insp-row">
              <span class="ue-insp-label">ID</span>
              <input type="text" value="${escProp(ent?.id || "")}" disabled>
            </div>
          </div>

          <section class="ue-insp-comp" data-comp-block>
            <div class="ue-insp-comp-head">
              <button type="button" class="ue-insp-fold" data-comp-fold aria-label="Fold">▾</button>
              <span class="ue-insp-comp-name">Transform</span>
              <span class="ue-insp-comp-badge">Built-in</span>
            </div>
            <div class="ue-insp-comp-body">
              <div class="ue-insp-row">
                <span class="ue-insp-label">Position</span>
                <div class="ue-insp-xyz">
                  <label><span class="ax ax-x">X</span><input type="number" id="prop-ent-x" step="1" value="${rect.x}"></label>
                  <label><span class="ax ax-y">Y</span><input type="number" id="prop-ent-y" step="1" value="${rect.y}"></label>
                </div>
              </div>
              <div class="ue-insp-row">
                <span class="ue-insp-label">Size</span>
                <div class="ue-insp-xyz">
                  <label><span class="ax ax-w">W</span><input type="number" id="prop-ent-w" min="1" step="1" value="${rect.w}"></label>
                  <label><span class="ax ax-h">H</span><input type="number" id="prop-ent-h" min="1" step="1" value="${rect.h}"></label>
                </div>
              </div>
              <div class="ue-insp-row">
                <span class="ue-insp-label">Opacity</span>
                <div class="ue-insp-opacity">
                  <input type="range" id="prop-layer-opacity" min="0" max="100" step="1" value="${opacityPct}">
                  <span class="ue-insp-opacity-val" id="prop-layer-opacity-val">${opacityPct}%</span>
                </div>
              </div>
            </div>
          </section>

          ${scriptBlocks}

          <div class="ue-insp-add-wrap ue-beh-picker-wrap">
            <button type="button" class="ue-insp-add-btn" id="prop-entity-add-behaviour">Add Component</button>
            <div class="ue-beh-picker" id="entity-behaviour-picker" hidden>
              <input type="search" id="entity-behaviour-search" class="ue-beh-picker-search" placeholder="${escProp(t("props.behaviourSearchPlaceholder"))}" autocomplete="off" spellcheck="false">
              <div class="ue-beh-picker-list" id="entity-behaviour-list"></div>
            </div>
          </div>
          <div class="ue-insp-footer">
            <button type="button" class="ue-btn ue-btn-sm ue-btn-danger" id="prop-entity-delete">Delete</button>
          </div>
        </div>`;
    } else if (isSpriteSlotLayer(selectedLayer)) {
      const slotId = UICore.parseSpriteSlotLayerId(selectedLayer);
      const slot = UICore.getSpriteSlot(ui, slotId);
      const legacy = slot?.legacyPos ? t("hints.legacyPos", { pos: slot.legacyPos }) : "";
      const preview = UICore.getEditorPreview(ui);
      const previewChar = preview.character;
      const previewExpr = preview.expression;
      const assetKey = previewChar && previewExpr ? UICore.spriteAssetKey(previewChar, previewExpr) : "";
      const charOptions = buildSpriteCharOptions(previewChar);
      const exprOptions = buildSpriteExprOptions(previewChar, previewExpr);
      html += `
        <p class="ue-prop-hint">${t("hints.spriteSlot")}</p>
        <p class="ue-prop-hint">${t("hints.spriteSlotScript", { slot: slot?.name || t("defaults.slotName"), legacy })}</p>
        <div class="ue-prop-field">
          <span>${t("props.slotName")}</span>
          <input type="text" id="prop-slot-name" value="${String(slot?.name || "").replace(/"/g, "&quot;")}">
        </div>
        <div class="ue-prop-field">
          <span>${t("props.previewSpriteChar")}</span>
          <select id="prop-slot-preview-char">${charOptions}</select>
        </div>
        <div class="ue-prop-field">
          <span>${t("props.previewSpriteExpr")}</span>
          <select id="prop-slot-preview-expr">${exprOptions}</select>
        </div>
        <div class="ue-prop-field">
          <span>${t("props.assetKey")}</span>
          <input type="text" value="${assetKey}" disabled>
        </div>
        <div class="ue-prop-field">
          <span>${t("props.slotId")}</span>
          <input type="text" value="${slot?.id || ""}" disabled>
        </div>
        <div class="ue-prop-field">
          <label class="ue-prop-check">
            <input type="checkbox" id="prop-slot-label"${slot?.showLabelWhenPlaceholder !== false ? " checked" : ""}>
            <span>${t("props.showLabelWhenNoSprite")}</span>
          </label>
        </div>
        <div class="ue-prop-field">
          <span>${t("props.spriteLayerDepth")}</span>
          <input type="number" id="prop-sprite-layer-depth" step="0.05" min="0" max="5" value="${UICore.getSpriteLayerDepth(ui)}">
        </div>
        <p class="ue-prop-hint">${t("hints.spriteLayerDepth")}</p>
        <button type="button" class="ue-btn ue-btn-sm ue-btn-danger" id="prop-slot-delete">${t("props.deleteSlot")}</button>`;
    } else if (isSpriteLayer(selectedLayer)) {
      const sprId = UICore.parseSpriteLayerLayerId(selectedLayer);
      const layer = UICore.getSpriteLayer(ui, sprId);
      const character = String(layer?.character || "").trim();
      const expression = String(layer?.expression || "").trim();
      const charOptions = buildSpriteCharOptions(character);
      const exprOptions = buildSpriteExprOptions(character, expression);
      const fit = character && expression
        ? UICore.getSpriteAssetLayout(ui, character, expression).fit
        : (layer?.fit || "contain");
      const assetKey = character && expression ? UICore.spriteAssetKey(character, expression) : "";
      html += `
        <p class="ue-prop-hint">${t("hints.spriteLayer")}</p>
        <div class="ue-prop-field">
          <span>${t("props.layerName")}</span>
          <input type="text" id="prop-sprite-name" value="${String(layer?.name || "").replace(/"/g, "&quot;")}">
        </div>
        <div class="ue-prop-field">
          <span>${t("props.previewSpriteChar")}</span>
          <select id="prop-sprite-char">${charOptions}</select>
        </div>
        <div class="ue-prop-field">
          <span>${t("props.previewSpriteExpr")}</span>
          <select id="prop-sprite-expr">${exprOptions}</select>
        </div>
        <div class="ue-prop-field">
          <span>${t("props.fit")}</span>
          <select id="prop-sprite-fit">${fitOptionsHtml(fit)}</select>
        </div>
        <div class="ue-prop-field">
          <span>${t("props.assetKey")}</span>
          <input type="text" value="${assetKey}" disabled>
        </div>
        <div class="ue-prop-field">
          <span>${t("props.layerId")}</span>
          <input type="text" value="${layer?.id || ""}" disabled>
        </div>
        ${character && expression ? `
        <button type="button" class="ue-btn ue-btn-sm" id="prop-sprite-unify-size">${t("props.unifySpriteSize")}</button>
        <p class="ue-prop-hint">${t("hints.unifySpriteSize")}</p>` : ""}
        <button type="button" class="ue-btn ue-btn-sm ue-btn-danger" id="prop-sprite-delete">${t("props.deleteSpriteLayer")}</button>`;
    } else if (isImageLayer(selectedLayer)) {
      const imageId = UICore.parseImageLayerLayerId(selectedLayer);
      const layer = UICore.getImageLayer(ui, imageId, currentScreenId);
      const isSysBg = isSystemBackgroundLayer(selectedLayer);
      const assetName = String(layer?.assetName || "").trim();
      const assetOptions = buildImageAssetOptions(assetName);
      const fit = assetName
        ? (isSysBg ? UICore.getBgAssetLayout(ui, assetName).fit : UICore.getImageAssetLayout(ui, assetName).fit)
        : (isSysBg ? (layer?.fit || "cover") : "contain");

      if (isSysBg) {
        const activePlane = UICore.getActiveBgPlaneId(ui, assetName);
        const planeOptions = buildBgPlaneOptions(assetName, activePlane);
        html += `
        <p class="ue-prop-hint">${t("hints.sysBgGroup")}</p>
        <p class="ue-prop-hint">${t("hints.sysBgScript", { name: assetName || t("defaults.assetName") })}</p>
        <div class="ue-prop-field">
          <span>${t("props.previewBgGroup")}</span>
          <select id="prop-image-asset">${buildBgGroupOptions(assetName)}</select>
        </div>
        <div class="ue-prop-field">
          <span>${t("props.editBgPlane")}</span>
          <select id="prop-bg-plane">${planeOptions}</select>
        </div>
        <div class="ue-prop-field">
          <span>${t("props.fit")}</span>
          <select id="prop-image-fit">${fitOptionsHtml(fit)}</select>
        </div>
        <div class="ue-prop-field">
          <span>${t("props.layerId")}</span>
          <input type="text" value="${layer?.id || ""}" disabled>
        </div>`;
      } else {
        html += `
        <p class="ue-prop-hint">${t("hints.userImage")}</p>
        <p class="ue-prop-hint">${t("hints.userImageScript", { name: assetName || t("defaults.assetName") })}</p>
        <div class="ue-prop-field">
          <span>${t("props.layerName")}</span>
          <input type="text" id="prop-image-name" value="${String(layer?.name || "").replace(/"/g, "&quot;")}">
        </div>
        <div class="ue-prop-field">
          <span>${t("props.previewImage")}</span>
          <select id="prop-image-asset">${assetOptions}</select>
        </div>
        <div class="ue-prop-field">
          <span>${t("props.fit")}</span>
          <select id="prop-image-fit"${assetName ? "" : " disabled"}>${fitOptionsHtml(fit)}</select>
        </div>
        <div class="ue-prop-field">
          <span>${t("props.layerId")}</span>
          <input type="text" value="${layer?.id || ""}" disabled>
        </div>
        <button type="button" class="ue-btn ue-btn-sm ue-btn-danger" id="prop-image-delete">${t("props.deleteImage")}</button>`;
      }
    } else if (isVideoLayer(selectedLayer)) {
      const videoId = UICore.parseVideoLayerLayerId(selectedLayer);
      const layer = UICore.getVideoLayer(ui, videoId, currentScreenId);
      const fit = layer?.fit || "contain";
      html += `
        <p class="ue-prop-hint">${t("hints.userVideo")}</p>
        <p class="ue-prop-hint">${t("hints.userVideoScript", { layer: layer?.id || "vid_main" })}</p>
        <div class="ue-prop-field">
          <span>${t("props.layerName")}</span>
          <input type="text" id="prop-video-name" value="${String(layer?.name || "").replace(/"/g, "&quot;")}">
        </div>
        <div class="ue-prop-field">
          <span>${t("props.fit")}</span>
          <select id="prop-video-fit">${fitOptionsHtml(fit)}</select>
        </div>
        <div class="ue-prop-field">
          <span>${t("props.layerId")}</span>
          <input type="text" value="${layer?.id || ""}" disabled>
        </div>
        <button type="button" class="ue-btn ue-btn-sm ue-btn-danger" id="prop-video-delete">${t("props.deleteVideo")}</button>`;
    } else if (isDraggableLayer(selectedLayer)) {
      html += `<p class="ue-prop-hint">${t("hints.draggable")}</p>`;
    } else {
      html += `<p class="ue-prop-hint">${t("hints.paletteOnly")}</p>`;
    }

    els.propContent.innerHTML = html;

    if (selectedLayer === "dialogue-box") bindDialogueProps();
    if (selectedLayer === "choice-box") bindChoiceProps();
    if (selectedLayer === "game-hud") bindGameHudProps();
    if (selectedLayer === "title-header" || selectedLayer === "menu-panel" || selectedLayer === "title-footer") {
      bindTitleProps(selectedLayer);
    }
    if (isSaveInternalComponent(selectedLayer)) {
      bindSaveProps(selectedLayer);
    }
    if (isSettingsInternalComponent(selectedLayer)) {
      bindSettingsProps(selectedLayer);
    }
    if (isPlayInternalComponent(selectedLayer)) {
      bindPlayProps(selectedLayer);
    }
    if (isHistoryInternalComponent(selectedLayer)) {
      bindHistoryProps(selectedLayer);
    }
    if (selectedLayer === "save-slot-grid") {
      bindSaveGridProps();
    }
    if (selectedLayer === "bg-layer" && !UICore.screenUsesGameRuntime(currentScreenId)) {
      bindTitleProps("bg-layer");
    }
    if (isSpriteSlotLayer(selectedLayer)) {
      bindSpriteSlotProps(UICore.parseSpriteSlotLayerId(selectedLayer));
    }
    if (isSpriteLayer(selectedLayer)) {
      bindSpriteLayerProps(UICore.parseSpriteLayerLayerId(selectedLayer));
    }
    if (isImageLayer(selectedLayer)) {
      bindImageLayerProps(UICore.parseImageLayerLayerId(selectedLayer));
    }
    if (isVideoLayer(selectedLayer)) {
      bindVideoLayerProps(UICore.parseVideoLayerLayerId(selectedLayer));
    }
    if (UICore.parseEntityLayerId?.(selectedLayer)) {
      bindEntityProps(UICore.parseEntityLayerId(selectedLayer));
    }
    bindRuntimeCopyLocaleField();
    bindLayerProps(selectedLayer);
  }

  function hideLayerNewMenu() {
    if (els.layerNewMenu) els.layerNewMenu.hidden = true;
  }

  function showLayerNewMenu(anchorEl) {
    const menu = els.layerNewMenu;
    if (!menu || !anchorEl) return;
    updateLayerToolState();
    menu.hidden = false;
    const rect = anchorEl.getBoundingClientRect();
    menu.style.left = `${rect.left}px`;
    menu.style.top = `${rect.bottom + 4}px`;
  }

  function hideContextMenu() {
    if (els.ctxMenu) els.ctxMenu.hidden = true;
  }

  function showContextMenu(clientX, clientY, logical) {
    ctxMenuPos = logical;
    const menu = els.ctxMenu;
    if (!menu) return;

    syncLayerAddActionsMenu(menu);

    const onGame = UICore.screenUsesGameRuntime(currentScreenId);
    const supportsEntities = UICore.screenSupportsEntities?.(currentScreenId);
    const onSave = UICore.screenUsesSaveRuntime(currentScreenId);
    const onSettings = UICore.screenUsesSettingsRuntime(currentScreenId);
    if (onSave || onSettings || UICore.screenUsesPlayRuntime(currentScreenId)) {
      menu.hidden = true;
      return;
    }
    if (!onGame && !supportsEntities) {
      menu.hidden = true;
      return;
    }

    menu.hidden = false;
    const pad = 8;
    const rect = menu.getBoundingClientRect();
    const maxX = window.innerWidth - rect.width - pad;
    const maxY = window.innerHeight - rect.height - pad;
    menu.style.left = `${Math.max(pad, Math.min(clientX, maxX))}px`;
    menu.style.top = `${Math.max(pad, Math.min(clientY, maxY))}px`;
  }

  function addImageLayerAt(logical) {
    if (UICore.getImageLayers(ui, currentScreenId).length >= UICore.MAX_IMAGE_LAYERS) {
      setStatus(t("messages.maxImageLayers", { max: UICore.MAX_IMAGE_LAYERS }), "err");
      return;
    }
    const w = 400;
    const h = 300;
    const rect = UICore.clampRectToCanvas({
      x: Math.round(logical.x - w / 2),
      y: Math.round(logical.y - h / 2),
      w,
      h,
    });
    ui = UICore.addImageLayer(ui, { rect }, currentScreenId);
    const layers = UICore.getImageLayers(ui, currentScreenId);
    const last = layers[layers.length - 1];
    if (last) selectedLayer = UICore.imageLayerLayerId(last.id);
    markDirty({ immediate: true });
    renderLayerList();
    renderPropertyPanel();
    renderPreview();
    setStatus(t("messages.addedImageLayer", { name: last?.name || "" }));
  }

  function addVideoLayerAt(logical) {
    if (UICore.getVideoLayers(ui, currentScreenId).length >= UICore.MAX_VIDEO_LAYERS) {
      setStatus(t("messages.maxVideoLayers", { max: UICore.MAX_VIDEO_LAYERS }), "err");
      return;
    }
    const w = 640;
    const h = 360;
    const rect = UICore.clampRectToCanvas({
      x: Math.round(logical.x - w / 2),
      y: Math.round(logical.y - h / 2),
      w,
      h,
    });
    ui = UICore.addVideoLayer(ui, { rect }, currentScreenId);
    const layers = UICore.getVideoLayers(ui, currentScreenId);
    const last = layers[layers.length - 1];
    if (last) selectedLayer = UICore.videoLayerLayerId(last.id);
    markDirty({ immediate: true });
    renderLayerList();
    renderPropertyPanel();
    renderPreview();
    setStatus(t("messages.addedVideoLayer", { name: last?.name || "" }));
  }

  function addSpriteLayerAt() {
    if (UICore.getSpriteLayers(ui).length >= UICore.MAX_SPRITE_LAYERS) {
      setStatus(t("messages.maxSpriteLayers", { max: UICore.MAX_SPRITE_LAYERS }), "err");
      return;
    }
    ui = UICore.addSpriteLayer(ui, {});
    const layers = UICore.getSpriteLayers(ui);
    const last = layers[layers.length - 1];
    if (last) selectedLayer = UICore.spriteLayerLayerId(last.id);
    markDirty({ immediate: true });
    renderLayerList();
    renderPropertyPanel();
    renderPreview();
    setStatus(t("messages.addedSpriteLayer", { name: last?.name || "" }));
  }

  function addSpriteSlotAt(logical) {
    if (UICore.getSpriteSlots(ui).length >= UICore.MAX_SPRITE_SLOTS) {
      setStatus(t("messages.maxSpriteSlots", { max: UICore.MAX_SPRITE_SLOTS }), "err");
      return;
    }
    ui = UICore.addSpriteSlot(ui, {
      position: {
        x: Math.round(logical.x),
        y: Math.round(logical.y),
      },
    });
    const slots = UICore.getSpriteSlots(ui);
    const last = slots[slots.length - 1];
    if (last) selectedLayer = UICore.spriteSlotLayerId(last.id);
    markDirty({ immediate: true });
    renderLayerList();
    renderPropertyPanel();
    renderPreview();
    setStatus(t("messages.addedSpriteSlot", { name: last?.name || "" }));
  }

  function addEntityAt(logical) {
    if (!UICore.screenSupportsEntities?.(currentScreenId)) {
      setStatus(t("messages.entityScreenOnly") || "自定义图层仅支持 overlay 界面。", "err");
      return;
    }
    if (UICore.getEntities(ui, currentScreenId).length >= UICore.MAX_ENTITIES_PER_SCREEN) {
      setStatus(t("messages.maxEntities", { max: UICore.MAX_ENTITIES_PER_SCREEN }), "err");
      return;
    }
    const x = Math.round((logical?.x ?? 960) - 80);
    const y = Math.round((logical?.y ?? 540) - 24);
    ui = UICore.addEntity(
      ui,
      {
        name: t("defaults.entityName") || "自定义图层",
        rect: { x, y, w: 160, h: 48 },
      },
      currentScreenId,
    );
    const list = UICore.getEntities(ui, currentScreenId);
    const last = list[list.length - 1];
    if (last) selectedLayer = UICore.entityLayerLayerId(last.id);
    selectedInternalLayerId = null;
    markDirty({ immediate: true });
    renderLayerList();
    renderPropertyPanel();
    renderPreview();
    setStatus(t("messages.addedEntity", { name: last?.name || "" }));
  }

  function bindLayerTools() {
    els.btnLayerNew?.addEventListener("click", (e) => {
      e.stopPropagation();
      if (els.layerNewMenu?.hidden) showLayerNewMenu(els.btnLayerNew);
      else hideLayerNewMenu();
    });

    els.layerNewMenu?.querySelector('[data-action="add-sprite-slot"]')?.addEventListener("click", (e) => {
      e.stopPropagation();
      hideLayerNewMenu();
      addSpriteSlotAt({ x: 960, y: 540 });
    });

    els.layerNewMenu?.querySelector('[data-action="add-sprite-layer"]')?.addEventListener("click", (e) => {
      e.stopPropagation();
      hideLayerNewMenu();
      addSpriteLayerAt();
    });

    els.layerNewMenu?.querySelector('[data-action="add-image-layer"]')?.addEventListener("click", (e) => {
      e.stopPropagation();
      hideLayerNewMenu();
      addImageLayerAt({ x: 960, y: 540 });
    });

    els.layerNewMenu?.querySelector('[data-action="add-video-layer"]')?.addEventListener("click", (e) => {
      e.stopPropagation();
      hideLayerNewMenu();
      addVideoLayerAt({ x: 960, y: 540 });
    });

    els.layerNewMenu?.querySelector('[data-action="add-entity"]')?.addEventListener("click", (e) => {
      e.stopPropagation();
      hideLayerNewMenu();
      addEntityAt({ x: 960, y: 540 });
    });

    els.btnLayerRename?.addEventListener("click", renameSelectedLayer);
    els.btnLayerDelete?.addEventListener("click", deleteSelectedLayer);

    document.addEventListener("keydown", (e) => {
      if (e.target.closest("input, textarea, select")) return;
      if (e.key === "Delete" || e.key === "Backspace") {
        if (UICore.isUserLayer(selectedLayer, currentScreenId)) {
          e.preventDefault();
          deleteSelectedLayer();
        }
      }
      if (e.key === "F2" && UICore.isUserLayer(selectedLayer, currentScreenId)) {
        e.preventDefault();
        renameSelectedLayer();
      }
    });
  }

  function bindContextMenu() {
    const onContextMenu = (e) => {
      if (e.target.closest(".ue-ctx-menu")) return;
      e.preventDefault();
      showContextMenu(e.clientX, e.clientY, clientToLogical(e.clientX, e.clientY));
    };

    els.previewViewport?.addEventListener("contextmenu", onContextMenu);
    els.canvasOverlay?.addEventListener("contextmenu", onContextMenu);

    els.ctxMenu?.querySelector('[data-action="add-sprite-slot"]')?.addEventListener("click", (e) => {
      e.stopPropagation();
      addSpriteSlotAt(ctxMenuPos);
      hideContextMenu();
    });

    els.ctxMenu?.querySelector('[data-action="add-sprite-layer"]')?.addEventListener("click", (e) => {
      e.stopPropagation();
      addSpriteLayerAt();
      hideContextMenu();
    });

    els.ctxMenu?.querySelector('[data-action="add-image-layer"]')?.addEventListener("click", (e) => {
      e.stopPropagation();
      addImageLayerAt(ctxMenuPos);
      hideContextMenu();
    });

    els.ctxMenu?.querySelector('[data-action="add-video-layer"]')?.addEventListener("click", (e) => {
      e.stopPropagation();
      addVideoLayerAt(ctxMenuPos);
      hideContextMenu();
    });

    els.ctxMenu?.querySelector('[data-action="add-entity"]')?.addEventListener("click", (e) => {
      e.stopPropagation();
      addEntityAt(ctxMenuPos);
      hideContextMenu();
    });

    document.addEventListener("click", (e) => {
      if (!els.ctxMenu?.hidden && !e.target.closest(".ue-ctx-menu")) hideContextMenu();
      if (!els.layerNewMenu?.hidden && !e.target.closest("#layer-new-menu") && !e.target.closest("#btn-layer-new")) {
        hideLayerNewMenu();
      }
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        hideContextMenu();
        hideLayerNewMenu();
      }
    });
    window.addEventListener("scroll", hideContextMenu, true);
  }

  function cursorForHandle(handle) {
    const map = {
      nw: "nwse-resize", n: "ns-resize", ne: "nesw-resize", e: "ew-resize",
      se: "nwse-resize", s: "ns-resize", sw: "nesw-resize", w: "ew-resize",
    };
    return map[handle] || "default";
  }

  function bindCanvasDrag() {
    if (!els.canvasOverlay) return;

    els.canvasOverlay.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;
      if (!selectedLayer) return;
      if (!isDraggableLayer(selectedLayer)) return;
      if (!isLayerVisibleInMode(selectedLayer) || !isLayerEditorVisible(selectedLayer)) return;
      if (!e.target.closest(".ue-layer-box, [data-handle]")) return;

      const handleEl = e.target.closest("[data-handle]");
      const handle = handleEl?.dataset.handle;
      const internalBox = e.target.closest(".ue-layer-box--internal");
      const box = internalBox || e.target.closest(".ue-layer-box");
      const logical = clientToLogical(e.clientX, e.clientY);

      e.preventDefault();
      e.stopPropagation();

      const layerId = selectedLayer;
      overlaySubTarget = box?.dataset?.subtarget || null;
      const rect = getEditableRect(layerId, overlaySubTarget);

      if (handle === "rotate") {
        const cx = rect.x + rect.w / 2;
        const cy = rect.y + rect.h / 2;
        canvasDrag = {
          type: "rotate",
          layerId,
          subTarget: overlaySubTarget,
          startAngle: pointerAngleDeg(cx, cy, logical.x, logical.y),
          origRotation: rect.rotation || 0,
          orig: { ...rect },
          moved: false,
        };
        document.body.classList.add("ue-is-rotating");
        document.body.style.cursor = "grabbing";
      } else if (handle) {
        if (isSpriteSlotLayer(layerId)) return;
        canvasDrag = {
          type: "resize",
          layerId,
          subTarget: overlaySubTarget,
          handle,
          startX: logical.x,
          startY: logical.y,
          orig: { ...rect },
          moved: false,
        };
        document.body.classList.add("ue-is-resizing");
        document.body.style.cursor = cursorForHandle(handle);
      } else {
        canvasDrag = {
          type: "move",
          layerId,
          subTarget: overlaySubTarget,
          startX: logical.x,
          startY: logical.y,
          origX: rect.x,
          origY: rect.y,
          origW: rect.w,
          origH: rect.h,
          origRotation: rect.rotation || 0,
          moved: false,
        };
        document.body.classList.add("ue-is-dragging");
      }

      renderOverlay();
      syncCoordInputs();
    });

    document.addEventListener("mousemove", (e) => {
      if (!canvasDrag) return;
      canvasDrag.moved = true;
      const logical = clientToLogical(e.clientX, e.clientY);
      const dx = logical.x - canvasDrag.startX;
      const dy = logical.y - canvasDrag.startY;

      if (canvasDrag.type === "move") {
        applyRectWithSnap(canvasDrag.layerId, canvasDrag.subTarget, {
          x: canvasDrag.origX + dx,
          y: canvasDrag.origY + dy,
          w: canvasDrag.origW,
          h: canvasDrag.origH,
          rotation: canvasDrag.origRotation,
        }, true);
      } else if (canvasDrag.type === "rotate") {
        const orig = canvasDrag.orig;
        const cx = orig.x + orig.w / 2;
        const cy = orig.y + orig.h / 2;
        const angle = pointerAngleDeg(cx, cy, logical.x, logical.y);
        const delta = angle - canvasDrag.startAngle;
        applyRectWithSnap(canvasDrag.layerId, canvasDrag.subTarget, {
          ...orig,
          rotation: UICore.normalizeRotation(canvasDrag.origRotation + delta),
        }, false);
      } else {
        const lockAspect = isSpriteLayer(canvasDrag.layerId) && !e.shiftKey;
        const next = resizeRectFromHandle(
          canvasDrag.orig,
          canvasDrag.handle,
          dx,
          dy,
          canvasDrag.layerId,
          lockAspect,
        );
        applyRectWithSnap(canvasDrag.layerId, canvasDrag.subTarget, next, true);
      }

      renderOverlay();
      syncCoordInputs();
    });

    document.addEventListener("mouseup", () => {
      if (!canvasDrag) return;
      const layerId = canvasDrag.layerId;
      const moved = canvasDrag.moved;
      canvasDrag = null;
      document.body.classList.remove("ue-is-dragging", "ue-is-resizing", "ue-is-rotating");
      document.body.style.cursor = "";
      activeSnapGuides = { vertical: [], horizontal: [] };
      if (moved) {
        markLayoutDirty(layerId, { immediate: true });
        renderLayerList();
      }
      applyPreviewUi();
      renderOverlay();
    });
  }

  function bindCoordInputs() {
    const onChange = () => applyCoordFromInputs();
    [els.coordX, els.coordY, els.coordW, els.coordH, els.coordR].forEach((input) => {
      input?.addEventListener("change", onChange);
      input?.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          applyCoordFromInputs();
        }
      });
    });
  }

  async function loadResources() {
    if (!game?.folder) {
      resources = ResourceCore?.defaultRegistry?.() || {
        version: 1,
        sprites: [],
        spineCharacters: [],
        images: [],
        audio: [],
      };
      return;
    }
    try {
      const data = await ProjectLoader.getResources(game.folder);
      const raw = data?.resources || ResourceCore?.defaultRegistry?.() || {};
      resources = typeof ResourceCore !== "undefined"
        ? ResourceCore.normalizeRegistry(raw)
        : raw;
    } catch {
      resources = ResourceCore?.defaultRegistry?.() || {
        version: 1,
        sprites: [],
        spineCharacters: [],
        images: [],
        audio: [],
      };
    }
  }

  async function loadManifest() {
    manifest = ExtensionCore.defaultManifest();
    if (!game?.folder) return manifest;
    try {
      const res = await fetch(`${GameStore.gameRoot(game)}/extensions/manifest.json`);
      if (res.ok) {
        manifest = ExtensionCore.normalizeManifest(await res.json());
      }
    } catch { /* ignore */ }
    return manifest;
  }

  async function loadUi() {
    let diskUi = UICore.defaultUi();

    if (game?.folder && (await ProjectLoader.isServerMode())) {
      const data = await ProjectLoader.getUi(game.folder);
      if (data?.ui) diskUi = UICore.normalizeUi(data.ui);
    } else if (game?.folder) {
      try {
        const res = await fetch(`${GameStore.gameRoot(game)}/ui.json`);
        if (res.ok) diskUi = UICore.normalizeUi(await res.json());
      } catch { /* ignore */ }
    }

    const draft = readUiDraftPayload();
    if (draft?.ui) {
      const draftUi = UICore.normalizeUi(draft.ui);
      if (stableUiJson(draftUi) !== stableUiJson(diskUi)) {
        ui = draftUi;
        if (draft.currentScreenId) {
          currentScreenId = UICore.screenUsesPlayRuntime(draft.currentScreenId)
            ? draft.currentScreenId
            : UICore.resolveScreenId(draft.currentScreenId);
        }
        if (draft.screenUiState) {
          for (const [id, state] of Object.entries(draft.screenUiState)) {
            if (state) screenUiState[id] = { ...screenUiState[id], ...state };
          }
        }
        applyScreenUiState(currentScreenId);
        if (draft.selectedLayer) selectedLayer = draft.selectedLayer;
        if (draft.selectedInternalLayerId) selectedInternalLayerId = draft.selectedInternalLayerId;
        draftRestored = true;
        return;
      }
    }

    ui = diskUi;
  }

  async function saveUi() {
    if (!(await ProjectLoader.isServerMode())) {
      alert(t("messages.needServerSave", { origin: location.origin }));
      return;
    }
    if (!game?.folder) {
      alert(t("messages.noFolder"));
      return;
    }
    els.btnSave.disabled = true;
    try {
      flushDraftSave();
      ui.version = UICore.UI_VERSION;
      await ProjectLoader.saveUi(game.folder, ui);
      saveUiDraft({ silent: true });
      dirty = false;
      clearDirtyLayers();
      renderLayerList();
      initHistory();
      setStatus(t("messages.savedOk"), "ok");
    } catch (e) {
      setStatus(t("messages.saveFailed", { error: e.message }), "err");
    } finally {
      els.btnSave.disabled = false;
    }
  }

  function resetUi() {
    if (!confirm(t("messages.confirmReset"))) return;
    ui = UICore.defaultUi();
    clearDirtyLayers();
    currentScreenId = UICore.DEFAULT_SCREEN_ID;
    screenUiState.game = { selectedLayer: "dialogue-box", selectedInternalLayerId: null, previewMode: "dialogue", previewHudAuto: false, previewHudSkip: "off" };
    screenUiState.title = { selectedLayer: "title-header", selectedInternalLayerId: null, previewMode: "dialogue" };
    screenUiState.save = { selectedLayer: "save-header", selectedInternalLayerId: null, previewMode: "save" };
    screenUiState.history = { selectedLayer: "history-header", selectedInternalLayerId: null, previewMode: "dialogue" };
    applyScreenUiState(currentScreenId);
    ensureValidSelectedLayer();
    updateScreenToolbar();
    initPreviewFrame();
    renderLayerList();
    renderPalette();
    renderPropertyPanel();
    renderPreview();
    markDirty({ immediate: true });
    setStatus(t("messages.resetDone"));
  }

  function applyPreset(presetId) {
    ui = UICore.applyPreset(ui, presetId);
    renderPalette();
    renderPropertyPanel();
    renderPreview();
    markDirty({ immediate: true });
    setStatus(t("messages.presetApplied", { preset: t(`presets.${presetId}`) }));
  }

  function bindSideResizers() {
    const main = els.ueMain;
    if (!main) return;

    const STORAGE_KEY = "vn.uiEditor.sideWidths";
    const LEFT_MIN = 160;
    const LEFT_MAX = 420;
    const RIGHT_MIN = 200;
    const RIGHT_MAX = 480;
    const RESIZER = 5;

    const clamp = (n, min, max) => Math.max(min, Math.min(max, n));

    const readStored = () => {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object") return null;
        return parsed;
      } catch {
        return null;
      }
    };

    const applyWidths = (left, right) => {
      const mainW = main.getBoundingClientRect().width || window.innerWidth;
      const maxLeft = Math.min(LEFT_MAX, Math.max(LEFT_MIN, mainW - RIGHT_MIN - RESIZER * 2 - 240));
      const maxRight = Math.min(RIGHT_MAX, Math.max(RIGHT_MIN, mainW - LEFT_MIN - RESIZER * 2 - 240));
      const l = clamp(Math.round(left), LEFT_MIN, maxLeft);
      const r = clamp(Math.round(right), RIGHT_MIN, maxRight);
      main.style.setProperty("--ue-left-w", `${l}px`);
      main.style.setProperty("--ue-right-w", `${r}px`);
      return { left: l, right: r };
    };

    const stored = readStored();
    applyWidths(Number(stored?.left) || 220, Number(stored?.right) || 280);

    const save = (left, right) => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ left, right }));
      } catch {
        /* ignore */
      }
    };

    const bindHandle = (handle, side) => {
      if (!handle) return;
      handle.addEventListener("pointerdown", (e) => {
        if (e.button != null && e.button !== 0) return;
        e.preventDefault();
        const startX = e.clientX;
        const styles = getComputedStyle(main);
        const startLeft = parseFloat(styles.getPropertyValue("--ue-left-w")) || 220;
        const startRight = parseFloat(styles.getPropertyValue("--ue-right-w")) || 280;
        handle.classList.add("is-active");
        document.body.classList.add("ue-is-col-resizing");
        handle.setPointerCapture?.(e.pointerId);

        const onMove = (ev) => {
          const dx = ev.clientX - startX;
          if (side === "left") {
            applyWidths(startLeft + dx, startRight);
          } else {
            applyWidths(startLeft, startRight - dx);
          }
          updatePreviewLayout();
          renderOverlay();
        };

        const onUp = (ev) => {
          handle.releasePointerCapture?.(ev.pointerId);
          handle.classList.remove("is-active");
          document.body.classList.remove("ue-is-col-resizing");
          document.removeEventListener("pointermove", onMove);
          document.removeEventListener("pointerup", onUp);
          document.removeEventListener("pointercancel", onUp);
          const cur = getComputedStyle(main);
          save(
            parseFloat(cur.getPropertyValue("--ue-left-w")) || startLeft,
            parseFloat(cur.getPropertyValue("--ue-right-w")) || startRight,
          );
          updatePreviewLayout();
          renderOverlay();
        };

        document.addEventListener("pointermove", onMove);
        document.addEventListener("pointerup", onUp);
        document.addEventListener("pointercancel", onUp);
      });
    };

    bindHandle(els.resizeLeft, "left");
    bindHandle(els.resizeRight, "right");

    window.addEventListener("resize", () => {
      const cur = getComputedStyle(main);
      applyWidths(
        parseFloat(cur.getPropertyValue("--ue-left-w")) || 220,
        parseFloat(cur.getPropertyValue("--ue-right-w")) || 280,
      );
    });
  }

  function bindUi() {
    els.btnBack.href = `game-hub.html?game=${encodeURIComponent(game.id)}`;
    if (typeof WritingReturn !== "undefined") {
      WritingReturn.bindModuleBackButton(els.btnBack, game.id);
    }
    

    els.btnBack?.addEventListener("click", () => {
      flushDraftSave();
    });

    window.addEventListener("pagehide", () => {
      flushDraftSave();
    });

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") flushDraftSave();
    });

    document.querySelectorAll("[data-preset]").forEach((btn) => {
      btn.addEventListener("click", () => applyPreset(btn.dataset.preset));
    });

    els.modeBtns?.addEventListener("click", (e) => {
      const btn = e.target.closest(".ue-mode-btn");
      if (!btn?.dataset.mode) return;
      selectLayer(btn.dataset.mode === "choice" ? "choice-box" : "dialogue-box");
    });

    els.saveModeBtns?.addEventListener("click", (e) => {
      const btn = e.target.closest(".ue-mode-btn");
      if (!btn?.dataset.saveMode) return;
      previewMode = btn.dataset.saveMode === "load" ? "load" : "save";
      saveScreenUiState();
      updatePreviewModeUi();
      applyPreviewUi();
      renderOverlay();
      markDirty();
    });

    els.selScreen?.addEventListener("change", () => {
      switchScreen(els.selScreen.value);
    });

    els.btnNewOverlayScreen?.addEventListener("click", () => {
      createOverlayScreen();
    });

    els.selZoom?.addEventListener("change", () => {
      previewZoom = Number(els.selZoom.value) || 1;
      updatePreviewLayout();
      renderOverlay();
    });

    bindContextMenu();
    bindLayerTools();
    bindLayerListReorder();
    bindCanvasDrag();
    bindPreviewZoom();
    bindCoordInputs();
    bindSideResizers();

    els.btnSave.addEventListener("click", saveUi);
    els.btnReset.addEventListener("click", resetUi);
    els.btnUndo?.addEventListener("click", undo);
    els.btnRedo?.addEventListener("click", redo);
    els.btnPreview.addEventListener("click", () => {
      const url = `${GameStore.gamePage(game, "index.html")}?preview=1&game=${encodeURIComponent(game.id)}`;
      window.open(url, "_blank");
    });

    window.addEventListener("resize", () => {
      updatePreviewLayout();
      renderOverlay();
    });

    document.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "s") {
        e.preventDefault();
        saveUi();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === "z" && !e.shiftKey) {
        e.preventDefault();
        undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === "y" || (e.key === "z" && e.shiftKey))) {
        e.preventDefault();
        redo();
      }
    });
  }

  async function init() {
    bindLocaleSync();

    game = GameStore.resolveGame(params.get("game"));
    if (!game) {
      applyUiEditorLabels();
      document.body.innerHTML =
        `<p style="padding:20px;color:#8a9aaa">${t("messages.gameNotFound")}</p>`;
      return;
    }
    GameStore.setNavGame(game);

    await loadManifest();
    await loadUi();
    ui = UICore.syncPlayScreens(ui, getPlayDefs());
    populateScreenSelect();
    const pendingScreenId = params.get("screen");
    if (
      pendingScreenId
      && (
        UICore.SCREEN_IDS.includes(UICore.resolveScreenId(pendingScreenId))
        || UICore.screenUsesPlayRuntime(pendingScreenId)
        || UICore.screenUsesOverlayRuntime(pendingScreenId)
      )
    ) {
      currentScreenId = UICore.resolveEditorScreenId(pendingScreenId);
      applyScreenUiState(currentScreenId);
    }
    ensureValidSelectedLayer();
    updatePreviewModeUi();
    initPreviewFrame();
    if (draftRestored) {
      dirty = true;
    } else {
      clearDirtyLayers();
      dirty = false;
    }
    await loadResources();
    bindUi();
    applyUiEditorLabels();
    updateScreenToolbar();
    renderLayerList();
    renderPalette();
    renderPropertyPanel();
    renderPreview();
    requestAnimationFrame(() => updatePreviewLayout());
    initHistory();
    if (draftRestored) {
      setStatus(t("messages.draftRestored"), "warn");
    } else {
      setStatus(t("messages.loaded"));
    }

    if (typeof StudioModuleTabs !== "undefined") {
      StudioModuleTabs.setUnsavedChecker(() => !!dirty);
    }
  }

  async function bootstrap() {
    const diskGames = await ProjectLoader.loadFromGameProject();
    if (diskGames.length) {
      GameStore.saveRegistry(ProjectLoader.mergeWithStored(diskGames, GameStore.loadRegistry()));
    }
    await init();
  }

  bootstrap();
})();
