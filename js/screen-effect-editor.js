(function () {
  "use strict";

  const params = new URLSearchParams(location.search);
  let game = null;
  let gameId = params.get("game") || "default";
  let serverMode = false;
  let dirty = false;
  let saveTimer = null;
  let saveErrorShown = false;
  let previewZoom = 1;
  let comparing = false;
  let uiConfig = null;
  let resources = ResourceCore.defaultRegistry();
  let preview = null;
  let curveModal = null;
  let previewAnimRaf = null;
  let previewAnimStartedAt = 0;
  let particleInfoOpen = false;
  let particleInfoRaf = null;

  const MODULE_DURATION_INPUTS = {
    grade: "grade-duration",
    postfx: "postfx-duration",
    overlay: "overlay-duration",
    material: "material-duration",
    shake: "shake-duration",
  };

  const CURVE_BUTTON_DEFS = [
    { module: "grade", fieldId: "grade-brightness", path: "brightness", label: "亮度" },
    { module: "grade", fieldId: "grade-contrast", path: "contrast", label: "对比度" },
    { module: "grade", fieldId: "grade-saturate", path: "saturate", label: "饱和度" },
    { module: "grade", fieldId: "grade-hueRotate", path: "hueRotate", label: "色相" },
    { module: "grade", fieldId: "grade-sepia", path: "sepia", label: "复古" },
    { module: "grade", fieldId: "grade-grayscale", path: "grayscale", label: "灰度" },
    { module: "grade", fieldId: "grade-vignette", path: "overlay.vignette", label: "暗角" },
    { module: "grade", fieldId: "grade-tintOpacity", path: "overlay.tintOpacity", label: "色调强度" },
    { module: "postfx", fieldId: "postfx-mix", path: "mix", label: "强度" },
    { module: "postfx", fieldId: "postfx-layer-mix", path: "mix", label: "强度" },
    { module: "postfx", fieldId: "postfx-grain", path: "grain", label: "颗粒" },
    { module: "postfx", fieldId: "postfx-chromaticAberration", path: "chromaticAberration", label: "色差" },
    { module: "postfx", fieldId: "postfx-fisheyeAmount", path: "fisheyeAmount", label: "鱼眼强度" },
    { module: "postfx", fieldId: "postfx-hud-opacity", path: "hudOpacity", label: "HUD 不透明度" },
    { module: "shake", fieldId: "shake-amplitude", path: "amplitude", label: "振幅" },
    { module: "shake", fieldId: "shake-frequency", path: "frequency", label: "频率" },
    { module: "shake", fieldId: "shake-rotation", path: "rotation", label: "旋转" },
    { module: "overlay", fieldId: "overlay-peakOpacity", path: "peakOpacity", label: "峰值透明度" },
    { module: "material", fieldId: "material-opacity", path: "opacity", label: "不透明度" },
    { module: "material", fieldId: "material-scale", path: "scale", label: "缩放" },
  ];

  const CURVE_FIELD_LOOKUP = Object.fromEntries(
    CURVE_BUTTON_DEFS.map((item) => [item.fieldId, item]),
  );

  let effectIndex = ScreenEffectCore.defaultIndex();
  let activeEffectId = null;
  let effect = ScreenEffectCore.defaultEffect();

  // 转场编辑模式（与画面效果共用页面，独立列表与检查器）
  let editorMode = "effect";
  let transitionIndex = TransitionCore.defaultIndex();
  let activeTransitionId = null;
  let transition = TransitionCore.defaultTransition();
  let transitionDirty = false;
  let transitionSaveTimer = null;
  let transitionPreview = null;

  /** 读取画面效果编辑器 UI 文案（不含参数面板） */
  function t(key, vars) {
    if (typeof StudioLocale === "undefined") return "";
    const pathKey = key.startsWith("screenEffectEditor.") ? key : `screenEffectEditor.${key}`;
    return StudioLocale.getText(pathKey, vars);
  }

  /** status.* 子键快捷访问 */
  function ts(key, vars) {
    return t(`status.${key}`, vars);
  }

  function readyStatusText() {
    return serverMode && projectFolder() ? t("statusReady") : ts("cachedBrowser");
  }

  function savedHintText() {
    return serverMode && projectFolder() ? ts("savedProject") : ts("cachedBrowser");
  }

  const els = {
    btnBack: document.getElementById("btn-back"),
    pageTitle: document.getElementById("page-title"),
    pageSubtitle: document.getElementById("page-subtitle"),
    statusLine: document.getElementById("status-line"),
    btnSave: document.getElementById("btn-save"),
    appRoot: document.getElementById("se-app"),
    sidebarListTitle: document.getElementById("sidebar-list-title"),
    sidebarList: document.getElementById("sidebar-list"),
    sidebarListEmpty: document.getElementById("sidebar-list-empty"),
    sidebarActions: document.getElementById("sidebar-actions"),
    btnSidebarNew: document.getElementById("btn-sidebar-new"),
    btnSidebarRename: document.getElementById("btn-sidebar-rename"),
    btnSidebarDelete: document.getElementById("btn-sidebar-delete"),
    btnEmptyCreate: document.getElementById("btn-empty-create"),
    emptyState: document.getElementById("empty-state"),
    editorActiveRow: document.getElementById("editor-active-row"),
    effectInspector: document.getElementById("effect-inspector"),
    transitionInspector: document.getElementById("transition-inspector"),
    previewToolbarLabel: document.getElementById("preview-toolbar-label"),
    previewViewport: document.getElementById("preview-viewport"),
    previewScaler: document.getElementById("preview-scaler"),
    previewIframe: document.getElementById("preview-iframe"),
    previewZoomLabel: document.getElementById("preview-zoom-label"),
    btnPreviewPlay: document.getElementById("btn-preview-play"),
    btnPreviewStop: document.getElementById("btn-preview-stop"),
    btnPreviewCompare: document.getElementById("btn-preview-compare"),
    btnParticleInfo: document.getElementById("btn-particle-info"),
    particleInfoPanel: document.getElementById("particle-info-panel"),
    btnParticleInfoRestart: document.getElementById("btn-particle-info-restart"),
    particleInfoCount: document.getElementById("particle-info-count"),
    particleInfoTime: document.getElementById("particle-info-time"),
    particleInfoLifecycleFill: document.getElementById("particle-info-lifecycle-fill"),
    particleInfoCpu: document.getElementById("particle-info-cpu"),
    particleInfoFps: document.getElementById("particle-info-fps"),
    inspectorBody: document.getElementById("inspector-body"),
    createEffectModal: document.getElementById("create-effect-modal"),
    createEffectBackdrop: document.getElementById("create-effect-backdrop"),
    createEffectClose: document.getElementById("create-effect-close"),
    createEffectForm: document.getElementById("create-effect-form"),
    createEffectCancel: document.getElementById("create-effect-cancel"),
    inputEffectName: document.getElementById("input-effect-name"),
    inputEffectPreset: document.getElementById("input-effect-preset"),
    modeTabEffect: document.getElementById("mode-tab-effect"),
    modeTabTransition: document.getElementById("mode-tab-transition"),
    btnTransitionEmptyCreate: document.getElementById("btn-transition-empty-create"),
    transitionEmptyState: document.getElementById("transition-empty-state"),
    btnTransitionPreviewPlay: document.getElementById("btn-transition-preview-play"),
    btnTransitionPreviewReset: document.getElementById("btn-transition-preview-reset"),
    transitionBgPicks: document.getElementById("transition-bg-picks"),
    transitionPreviewFrom: document.getElementById("transition-preview-from"),
    transitionPreviewTo: document.getElementById("transition-preview-to"),
    transitionType: document.getElementById("transition-type"),
    transitionDuration: document.getElementById("transition-duration"),
    transitionColor: document.getElementById("transition-color"),
    transitionColorField: document.getElementById("transition-color-field"),
    transitionDirection: document.getElementById("transition-direction"),
    transitionDirectionField: document.getElementById("transition-direction-field"),
    transitionBlur: document.getElementById("transition-blur"),
    transitionBlurField: document.getElementById("transition-blur-field"),
    transitionFeather: document.getElementById("transition-feather"),
    transitionFeatherField: document.getElementById("transition-feather-field"),
    transitionCenterX: document.getElementById("transition-center-x"),
    transitionCenterY: document.getElementById("transition-center-y"),
    transitionCenterXField: document.getElementById("transition-center-x-field"),
    transitionCenterYField: document.getElementById("transition-center-y-field"),
    transitionTimingMode: document.getElementById("transition-timing-mode"),
    transitionTimingField: document.getElementById("transition-timing-field"),
    transitionCurveThumbWrap: document.getElementById("transition-curve-thumb-wrap"),
    transitionCurveThumb: document.getElementById("transition-curve-thumb"),
    btnTransitionCurve: document.getElementById("btn-transition-curve"),
    transitionCurveHint: document.getElementById("transition-curve-hint"),
    createTransitionModal: document.getElementById("create-transition-modal"),
    createTransitionBackdrop: document.getElementById("create-transition-backdrop"),
    createTransitionClose: document.getElementById("create-transition-close"),
    createTransitionForm: document.getElementById("create-transition-form"),
    createTransitionCancel: document.getElementById("create-transition-cancel"),
    inputTransitionName: document.getElementById("input-transition-name"),
    inputTransitionPreset: document.getElementById("input-transition-preset"),
  };

  const gradeFields = [
    ["grade-enabled", "enabled", "checkbox"],
    ["grade-brightness", "brightness", "range", "grade-brightness-val"],
    ["grade-contrast", "contrast", "range", "grade-contrast-val"],
    ["grade-saturate", "saturate", "range", "grade-saturate-val"],
    ["grade-hueRotate", "hueRotate", "range", "grade-hueRotate-val"],
    ["grade-sepia", "sepia", "range", "grade-sepia-val"],
    ["grade-grayscale", "grayscale", "range", "grade-grayscale-val"],
    ["grade-vignette", "vignette", "range", "grade-vignette-val", "overlay"],
    ["grade-tintColor", "tintColor", "color", "overlay"],
    ["grade-tintOpacity", "tintOpacity", "range", "grade-tintOpacity-val", "overlay"],
  ];

  const shakeFields = [
    ["shake-enabled", "enabled", "checkbox"],
    ["shake-amplitude", "amplitude", "range", "shake-amplitude-val"],
    ["shake-frequency", "frequency", "range", "shake-frequency-val"],
    ["shake-rotation", "rotation", "range", "shake-rotation-val"],
    ["shake-pattern", "pattern", "select"],
    ["shake-duration", "duration", "number"],
    ["shake-decay", "decay", "range", "shake-decay-val"],
  ];

  const postfxMetaFields = [
    ["postfx-enabled", "enabled", "checkbox"],
    ["postfx-preset", "preset", "select"],
  ];

  const postfxLayerFields = [
    ["postfx-layer-mix", "mix", "range", "postfx-layer-mix-val", "params"],
    ["postfx-layer-foregroundColor", "foregroundColor", "color", null, "params"],
    ["postfx-layer-backgroundColor", "backgroundColor", "color", null, "params"],
  ];

  const postfxWebglFields = [
    ["postfx-mix", "mix", "range", "postfx-mix-val", "params"],
    ["postfx-grain", "grain", "range", "postfx-grain-val", "params"],
    ["postfx-staticSparkle", "staticSparkle", "range", "postfx-staticSparkle-val", "params"],
    ["postfx-threshold", "threshold", "range", "postfx-threshold-val", "params"],
    ["postfx-pixelSize", "pixelSize", "range", "postfx-pixelSize-val", "params"],
    ["postfx-warpAmount", "warpAmount", "range", "postfx-warpAmount-val", "params"],
    ["postfx-warpStyle", "warpStyle", "range", "postfx-warpStyle-val", "params"],
    ["postfx-warpSpeed", "warpSpeed", "range", "postfx-warpSpeed-val", "params"],
    ["postfx-warpScale", "warpScale", "range", "postfx-warpScale-val", "params"],
    ["postfx-warpDirection", "warpDirection", "range", "postfx-warpDirection-val", "params"],
    ["postfx-fisheyeAmount", "fisheyeAmount", "range", "postfx-fisheyeAmount-val", "params"],
    ["postfx-lensRadius", "lensRadius", "range", "postfx-lensRadius-val", "params"],
    ["postfx-lensFeather", "lensFeather", "range", "postfx-lensFeather-val", "params"],
    ["postfx-chromaticAberration", "chromaticAberration", "range", "postfx-chromaticAberration-val", "params"],
    ["postfx-scanlineIntensity", "scanlineIntensity", "range", "postfx-scanlineIntensity-val", "params"],
    ["postfx-glitchIntensity", "glitchIntensity", "range", "postfx-glitchIntensity-val", "params"],
    ["postfx-halftoneScale", "halftoneScale", "range", "postfx-halftoneScale-val", "params"],
    ["postfx-warmLift", "warmLift", "range", "postfx-warmLift-val", "params"],
  ];

  const postfxHudFields = [
    ["postfx-hud-enabled", "hudEnabled", "checkbox", null, "params"],
    ["postfx-hud-color", "hudColor", "color", null, "params"],
    ["postfx-hud-opacity", "hudOpacity", "range", "postfx-hud-opacity-val", "params"],
    ["postfx-hud-showRec", "hudShowRec", "checkbox", null, "params"],
    ["postfx-hud-showFrame", "hudShowFrame", "checkbox", null, "params"],
  ];

  const postfxFields = [...postfxMetaFields, ...postfxLayerFields, ...postfxWebglFields, ...postfxHudFields];

  const overlayFields = [
    ["overlay-enabled", "enabled", "checkbox"],
    ["overlay-color", "color", "color"],
    ["overlay-peakOpacity", "peakOpacity", "range", "overlay-peakOpacity-val"],
    ["overlay-fadeIn", "fadeIn", "number"],
    ["overlay-hold", "hold", "number"],
    ["overlay-fadeOut", "fadeOut", "number"],
  ];

  const materialFields = [
    ["material-enabled", "enabled", "checkbox"],
    ["material-texture", "texture", "select"],
    ["material-blendMode", "blendMode", "select"],
    ["material-opacity", "opacity", "range", "material-opacity-val"],
    ["material-scale", "scale", "range", "material-scale-val"],
    ["material-fit", "fit", "select"],
  ];

  const START_COLOR_MODE_LABELS = {
    color: "Color",
    randomColor: "RandomColor",
    gradient: "Gradient",
    randomGradient: "RandomGradient",
  };

  const START_COLOR_SLOT_UI = {
    color: {
      color: "particle-startColor-color",
      alpha: "particle-startColor-alpha",
      alphaVal: "particle-startColor-alpha-val",
    },
    colorMin: {
      color: "particle-startColor-colorMin-color",
      alpha: "particle-startColor-colorMin-alpha",
      alphaVal: "particle-startColor-colorMin-alpha-val",
    },
    colorMax: {
      color: "particle-startColor-colorMax-color",
      alpha: "particle-startColor-colorMax-alpha",
      alphaVal: "particle-startColor-colorMax-alpha-val",
    },
  };

  const START_COLOR_GRADIENT_UI = {
    gradient: {
      thumb: "particle-startColor-gradient-thumb",
      btn: "btn-particle-startColor-gradient",
    },
    gradientMin: {
      thumb: "particle-startColor-gradientMin-thumb",
      btn: "btn-particle-startColor-gradientMin",
    },
    gradientMax: {
      thumb: "particle-startColor-gradientMax-thumb",
      btn: "btn-particle-startColor-gradientMax",
    },
  };

  let startColorGradientModal = null;
  let startColorGradientEditKey = null;
  let colorOverLifetimeModal = null;
  let sizeOverLifetimeModal = null;
  let rotationOverLifetimeModal = null;
  let materialLevelsModal = null;
  let materialLevelsSnapshot = null;
  let materialLevelsDraft = null;
  let materialLevelsHist = null;
  let materialLevelsImage = null;
  let materialLevelsDrag = null;
  let materialBlendIfModal = null;
  let materialBlendIfSnapshot = null;
  let materialBlendIfDraft = null;
  let materialBlendIfDrag = null;

  /** 主模块分布参数字段：startDelay / startLifetime / startSpeed / startRotation */
  const PARTICLE_DIST_FIELD_KEYS = ["startDelay", "startLifetime", "startSpeed", "startRotation"];
  /** startSize 内嵌分布字段（allInOne / separateAxes 的 X、Y） */
  const PARTICLE_SIZE_DIST_FIELD_KEYS = ["startSize", "startSizeX", "startSizeY"];
  const PARTICLE_FORCE_DIST_FIELD_KEYS = ["forceX", "forceY"];
  const PARTICLE_UV_DIST_FIELD_KEYS = ["frameOverTime", "startFrame"];
  const ALL_PARTICLE_DIST_FIELD_KEYS = [
    ...PARTICLE_DIST_FIELD_KEYS,
    ...PARTICLE_SIZE_DIST_FIELD_KEYS,
    ...PARTICLE_FORCE_DIST_FIELD_KEYS,
    ...PARTICLE_UV_DIST_FIELD_KEYS,
  ];

  const PARTICLE_DIST_CURVE_UI = {
    startDelay: {
      singleBtn: "btn-particle-delay-curve",
      minBtn: "btn-particle-delay-curve-min",
      maxBtn: "btn-particle-delay-curve-max",
      singleThumb: "particle-delay-curve-thumb",
      minThumb: "particle-delay-curve-min-thumb",
      maxThumb: "particle-delay-curve-max-thumb",
      curveLabel: "Delay (s)",
      curveTitle: "Start Delay",
    },
    startLifetime: {
      singleBtn: "btn-particle-lifetime-curve",
      minBtn: "btn-particle-lifetime-curve-min",
      maxBtn: "btn-particle-lifetime-curve-max",
      singleThumb: "particle-lifetime-curve-thumb",
      minThumb: "particle-lifetime-curve-min-thumb",
      maxThumb: "particle-lifetime-curve-max-thumb",
      curveLabel: "Lifetime (s)",
      curveTitle: "Start Lifetime",
    },
    startSpeed: {
      singleBtn: "btn-particle-speed-curve",
      minBtn: "btn-particle-speed-curve-min",
      maxBtn: "btn-particle-speed-curve-max",
      singleThumb: "particle-speed-curve-thumb",
      minThumb: "particle-speed-curve-min-thumb",
      maxThumb: "particle-speed-curve-max-thumb",
      curveLabel: "Speed",
      curveTitle: "Start Speed",
    },
    startSize: {
      singleBtn: "btn-particle-size-curve",
      minBtn: "btn-particle-size-curve-min",
      maxBtn: "btn-particle-size-curve-max",
      singleThumb: "particle-size-curve-thumb",
      minThumb: "particle-size-curve-min-thumb",
      maxThumb: "particle-size-curve-max-thumb",
      curveLabel: "Size",
      curveTitle: "Start Size",
    },
    startSizeX: {
      singleBtn: "btn-particle-sizeX-curve",
      minBtn: "btn-particle-sizeX-curve-min",
      maxBtn: "btn-particle-sizeX-curve-max",
      singleThumb: "particle-sizeX-curve-thumb",
      minThumb: "particle-sizeX-curve-min-thumb",
      maxThumb: "particle-sizeX-curve-max-thumb",
      curveLabel: "Size X",
      curveTitle: "Start Size X",
    },
    startSizeY: {
      singleBtn: "btn-particle-sizeY-curve",
      minBtn: "btn-particle-sizeY-curve-min",
      maxBtn: "btn-particle-sizeY-curve-max",
      singleThumb: "particle-sizeY-curve-thumb",
      minThumb: "particle-sizeY-curve-min-thumb",
      maxThumb: "particle-sizeY-curve-max-thumb",
      curveLabel: "Size Y",
      curveTitle: "Start Size Y",
    },
    startRotation: {
      singleBtn: "btn-particle-rotation-curve",
      minBtn: "btn-particle-rotation-curve-min",
      maxBtn: "btn-particle-rotation-curve-max",
      singleThumb: "particle-rotation-curve-thumb",
      minThumb: "particle-rotation-curve-min-thumb",
      maxThumb: "particle-rotation-curve-max-thumb",
      curveLabel: "Rotation (°)",
      curveTitle: "Start Rotation",
    },
    forceX: {
      singleBtn: "btn-particle-forceX-curve",
      minBtn: "btn-particle-forceX-curve-min",
      maxBtn: "btn-particle-forceX-curve-max",
      singleThumb: "particle-forceX-curve-thumb",
      minThumb: "particle-forceX-curve-min-thumb",
      maxThumb: "particle-forceX-curve-max-thumb",
      curveLabel: "Force X",
      curveTitle: "Force X",
    },
    forceY: {
      singleBtn: "btn-particle-forceY-curve",
      minBtn: "btn-particle-forceY-curve-min",
      maxBtn: "btn-particle-forceY-curve-max",
      singleThumb: "particle-forceY-curve-thumb",
      minThumb: "particle-forceY-curve-min-thumb",
      maxThumb: "particle-forceY-curve-max-thumb",
      curveLabel: "Force Y",
      curveTitle: "Force Y",
    },
    frameOverTime: {
      singleBtn: "btn-particle-frameOverTime-curve",
      minBtn: "btn-particle-frameOverTime-curve-min",
      maxBtn: "btn-particle-frameOverTime-curve-max",
      singleThumb: "particle-frameOverTime-curve-thumb",
      minThumb: "particle-frameOverTime-curve-min-thumb",
      maxThumb: "particle-frameOverTime-curve-max-thumb",
      curveLabel: "Frame",
      curveTitle: "Frame over Time",
    },
    startFrame: {
      singleBtn: "btn-particle-startFrame-curve",
      minBtn: "btn-particle-startFrame-curve-min",
      maxBtn: "btn-particle-startFrame-curve-max",
      singleThumb: "particle-startFrame-curve-thumb",
      minThumb: "particle-startFrame-curve-min-thumb",
      maxThumb: "particle-startFrame-curve-max-thumb",
      curveLabel: "Start frame",
      curveTitle: "Start Frame",
    },
  };

  function isUvDistFieldKey(fieldKey) {
    return PARTICLE_UV_DIST_FIELD_KEYS.includes(fieldKey);
  }

  function isForceDistFieldKey(fieldKey) {
    return PARTICLE_FORCE_DIST_FIELD_KEYS.includes(fieldKey);
  }

  function isParticleSizeDistFieldKey(fieldKey) {
    return PARTICLE_SIZE_DIST_FIELD_KEYS.includes(fieldKey);
  }

  function getParticleSizeDistRef(startSize, fieldKey) {
    const norm = ScreenEffectCore.normalizeParticleStartSize(startSize);
    if (fieldKey === "startSize") return norm.allInOne;
    if (fieldKey === "startSizeX") return norm.x;
    if (fieldKey === "startSizeY") return norm.y;
    return norm.allInOne;
  }

  function setParticleSizeDist(startSize, fieldKey, dist) {
    const norm = ScreenEffectCore.normalizeParticleStartSize(startSize);
    if (fieldKey === "startSize") return { ...norm, allInOne: dist };
    if (fieldKey === "startSizeX") return { ...norm, x: dist };
    if (fieldKey === "startSizeY") return { ...norm, y: dist };
    return norm;
  }

  function getParticleDistRef(emitter, fieldKey) {
    if (isUvDistFieldKey(fieldKey)) {
      const pm = ScreenEffectCore.normalizeParticleModule(effect.modules.particle);
      return fieldKey === "frameOverTime" ? pm.uvAnimation.frameOverTime : pm.uvAnimation.startFrame;
    }
    const norm = ScreenEffectCore.normalizeParticleEmitter(emitter, 1);
    if (isForceDistFieldKey(fieldKey)) {
      return fieldKey === "forceX" ? norm.forceOverLifetime.x : norm.forceOverLifetime.y;
    }
    if (isParticleSizeDistFieldKey(fieldKey)) {
      return getParticleSizeDistRef(norm.main.startSize, fieldKey);
    }
    return norm.main[fieldKey];
  }

  function applyParticleDistUpdate(emitter, fieldKey, dist) {
    if (isUvDistFieldKey(fieldKey)) {
      const pm = ScreenEffectCore.normalizeParticleModule(effect.modules.particle);
      const normDist = ScreenEffectCore.normalizeParticleDistribution(dist, fieldKey);
      return {
        ...pm,
        uvAnimation: {
          ...pm.uvAnimation,
          [fieldKey]: normDist,
        },
      };
    }
    const norm = ScreenEffectCore.normalizeParticleEmitter(emitter, 1);
    if (isForceDistFieldKey(fieldKey)) {
      const axisKey = fieldKey === "forceX" ? "x" : "y";
      return {
        ...norm,
        forceOverLifetime: {
          ...norm.forceOverLifetime,
          [axisKey]: ScreenEffectCore.normalizeParticleDistribution(dist, fieldKey),
        },
      };
    }
    if (isParticleSizeDistFieldKey(fieldKey)) {
      return {
        ...norm,
        main: {
          ...norm.main,
          startSize: ScreenEffectCore.normalizeParticleStartSize(
            setParticleSizeDist(norm.main.startSize, fieldKey, dist),
          ),
        },
      };
    }
    return {
      ...norm,
      main: {
        ...norm.main,
        [fieldKey]: ScreenEffectCore.normalizeParticleDistribution(dist, fieldKey),
      },
    };
  }

  function getEmitterDistRef(emitterMain, fieldKey) {
    if (isParticleSizeDistFieldKey(fieldKey)) {
      return getParticleSizeDistRef(emitterMain.startSize, fieldKey);
    }
    return emitterMain[fieldKey];
  }

  function applyEmitterDistUpdate(emitterMain, fieldKey, dist) {
    if (isParticleSizeDistFieldKey(fieldKey)) {
      return {
        ...emitterMain,
        startSize: ScreenEffectCore.normalizeParticleStartSize(
          setParticleSizeDist(emitterMain.startSize, fieldKey, dist),
        ),
      };
    }
    return {
      ...emitterMain,
      [fieldKey]: ScreenEffectCore.normalizeParticleDistribution(dist, fieldKey),
    };
  }

  function transitionIndexStorageKey() {
    return `vn_transition_index_${gameId}`;
  }

  function transitionStorageKey(transitionId) {
    return `vn_transition_${gameId}_${transitionId}`;
  }

  function loadTransitionIndexFromLocalStorage() {
    try {
      const raw = localStorage.getItem(transitionIndexStorageKey());
      if (!raw) return TransitionCore.defaultIndex();
      return TransitionCore.normalizeIndex(JSON.parse(raw));
    } catch {
      return TransitionCore.defaultIndex();
    }
  }

  function saveTransitionIndexLocally() {
    localStorage.setItem(transitionIndexStorageKey(), JSON.stringify(transitionIndex));
  }

  function cacheTransitionLocally(transitionId, data) {
    localStorage.setItem(transitionStorageKey(transitionId), JSON.stringify(data));
  }

  function loadTransitionFromLocalStorage(transitionId) {
    try {
      const raw = localStorage.getItem(transitionStorageKey(transitionId));
      if (!raw) return TransitionCore.defaultTransition();
      return TransitionCore.normalizeTransition(JSON.parse(raw));
    } catch {
      return TransitionCore.defaultTransition();
    }
  }

  function applyEditorLabels() {
    if (typeof StudioLocale === "undefined") return;
    StudioLocale.applyDomLabels();
    if (game?.name) {
      document.title = t("documentTitle", { name: game.name });
      if (els.pageTitle) {
        els.pageTitle.textContent = t("documentTitle", { name: game.name });
      }
    }
    updateSidebarChrome();
    updatePageSubtitle();
    updateTransitionSubtitle();
    updatePreviewToolbar();
  }

  function populateTransitionPresetOptions() {
    if (!els.inputTransitionPreset) return;
    const current = els.inputTransitionPreset.value;
    els.inputTransitionPreset.innerHTML = `<option value="">${escapeHtml(t("createTransitionModalPresetDefault"))}</option>`;
    for (const preset of TransitionCore.builtInPresets()) {
      const opt = document.createElement("option");
      opt.value = preset.id;
      opt.textContent = preset.name;
      els.inputTransitionPreset.appendChild(opt);
    }
    if (current) els.inputTransitionPreset.value = current;
  }

  function updateSidebarChrome() {
    if (editorMode === "transition") {
      if (els.sidebarListTitle) els.sidebarListTitle.textContent = t("transitionList");
      if (els.sidebarListEmpty) els.sidebarListEmpty.textContent = t("noTransitions");
    } else {
      if (els.sidebarListTitle) els.sidebarListTitle.textContent = t("effectList");
      if (els.sidebarListEmpty) els.sidebarListEmpty.textContent = t("noEffects");
    }
  }

  function renderSidebarList() {
    updateSidebarChrome();
    if (!els.sidebarList) return;

    if (editorMode === "transition") {
      const builtins = TransitionCore.builtInPresets();
      const projectItems = transitionIndex.transitions || [];
      const totalCount = builtins.length + projectItems.length;
      if (els.sidebarListEmpty) els.sidebarListEmpty.hidden = totalCount > 0;

      const builtinHtml = builtins.map((preset) => {
        const active = preset.id === activeTransitionId ? " is-active" : "";
        return `<li><button type="button" class="se-effect-item se-effect-item--builtin${active}" data-builtin-transition-id="${escapeHtml(preset.id)}">
          <span class="se-effect-name">${escapeHtml(preset.name)}</span>
          <span class="se-effect-kinds">${escapeHtml(t("kindBuiltin"))}</span>
        </button></li>`;
      }).join("");

      const projectHtml = projectItems.map((item) => {
        const typeLabel = TransitionCore.TYPE_LABELS[item.type] || item.type;
        const active = item.id === activeTransitionId ? " is-active" : "";
        return `<li><button type="button" class="se-effect-item${active}" data-transition-id="${escapeHtml(item.id)}">
          <span class="se-effect-name">${escapeHtml(item.name)}</span>
          <span class="se-effect-kinds">${escapeHtml(typeLabel)}</span>
        </button></li>`;
      }).join("");

      els.sidebarList.innerHTML = builtinHtml + projectHtml;
      return;
    }

    const items = effectIndex.effects || [];
    if (els.sidebarListEmpty) els.sidebarListEmpty.hidden = items.length > 0;
    els.sidebarList.innerHTML = items.map((item) => {
      const kinds = ScreenEffectCore.listModuleKindLabels(item.kinds).join(" · ") || t("kindUnconfigured");
      const active = item.id === activeEffectId ? " is-active" : "";
      return `<li><button type="button" class="se-effect-item${active}" data-effect-id="${escapeHtml(item.id)}">
        <span class="se-effect-name">${escapeHtml(item.name)}</span>
        <span class="se-effect-kinds">${escapeHtml(kinds)}</span>
      </button></li>`;
    }).join("");
  }

  function updateTransitionSubtitle() {
    if (!els.pageSubtitle || editorMode !== "transition") return;
    if (TransitionCore.isBuiltinTransitionId(activeTransitionId)) {
      const preset = TransitionCore.builtInPresets().find((item) => item.id === activeTransitionId);
      els.pageSubtitle.textContent = preset
        ? t("transitionBuiltinSubtitle", { name: preset.name })
        : t("transitionPageSubtitleDefault");
      return;
    }
    const entry = TransitionCore.findIndexEntry(transitionIndex, activeTransitionId);
    els.pageSubtitle.textContent = entry
      ? t("transitionEditingSubtitle", { name: entry.name })
      : t("transitionPageSubtitleDefault");
  }

  function isEditingBuiltinTransition() {
    return TransitionCore.isBuiltinTransitionId(activeTransitionId);
  }

  function updatePreviewToolbar() {
    const isTransition = editorMode === "transition";
    if (els.appRoot) {
      els.appRoot.dataset.editorMode = isTransition ? "transition" : "effect";
    }
    if (els.previewToolbarLabel) {
      els.previewToolbarLabel.textContent = isTransition ? t("transitionPreview") : t("preview");
    }
    if (els.btnPreviewPlay) els.btnPreviewPlay.hidden = isTransition;
    if (els.btnPreviewCompare) els.btnPreviewCompare.hidden = isTransition;
    if (els.btnTransitionPreviewPlay) els.btnTransitionPreviewPlay.hidden = !isTransition;
    if (els.btnTransitionPreviewReset) els.btnTransitionPreviewReset.hidden = !isTransition;
    if (els.transitionBgPicks) els.transitionBgPicks.hidden = !isTransition;
    if (isTransition && els.btnPreviewStop) els.btnPreviewStop.hidden = true;
    if (isTransition) syncTransitionBgSelectsFromUi();
    updateParticleInfoFabVisibility();
  }

  function updateParticleInfoFabVisibility() {
    const show = editorMode === "effect"
      && !!activeEffectId
      && !!effect?.modules?.particle?.enabled;
    if (els.btnParticleInfo) {
      els.btnParticleInfo.hidden = !show;
      if (!show) closeParticleInfoPanel();
    }
  }

  function updateParticleInfoPanel() {
    const info = preview?.getParticleInfo?.();
    if (!info) return;
    if (els.particleInfoCount) els.particleInfoCount.textContent = String(info.activeCount ?? 0);
    if (els.particleInfoTime) {
      const elapsed = Number(info.elapsed) || 0;
      els.particleInfoTime.textContent = `${elapsed.toFixed(2)} (s)`;
    }
    if (els.particleInfoLifecycleFill) {
      const pct = Math.min(100, Math.max(0, (Number(info.lifecycle) || 0) * 100));
      els.particleInfoLifecycleFill.style.width = `${pct}%`;
    }
    if (els.particleInfoCpu) {
      const cpu = Math.max(0, Math.round(Number(info.lastFrameCpuUs) || 0));
      els.particleInfoCpu.textContent = `${cpu} us`;
    }
    if (els.particleInfoFps) {
      const fps = Math.max(0, Math.round(Number(info.fps) || 0));
      els.particleInfoFps.textContent = fps > 0 ? `${fps} FPS` : "—";
    }
  }

  function stopParticleInfoPolling() {
    if (particleInfoRaf != null) {
      cancelAnimationFrame(particleInfoRaf);
      particleInfoRaf = null;
    }
  }

  function startParticleInfoPolling() {
    if (particleInfoRaf != null) return;
    const tick = () => {
      updateParticleInfoPanel();
      if (!particleInfoOpen) {
        particleInfoRaf = null;
        return;
      }
      particleInfoRaf = requestAnimationFrame(tick);
    };
    updateParticleInfoPanel();
    particleInfoRaf = requestAnimationFrame(tick);
  }

  function openParticleInfoPanel() {
    particleInfoOpen = true;
    if (els.particleInfoPanel) els.particleInfoPanel.hidden = false;
    if (els.btnParticleInfo) {
      els.btnParticleInfo.setAttribute("aria-expanded", "true");
      els.btnParticleInfo.classList.add("is-active");
    }
    startParticleInfoPolling();
  }

  function closeParticleInfoPanel() {
    particleInfoOpen = false;
    stopParticleInfoPolling();
    if (els.particleInfoPanel) els.particleInfoPanel.hidden = true;
    if (els.btnParticleInfo) {
      els.btnParticleInfo.setAttribute("aria-expanded", "false");
      els.btnParticleInfo.classList.remove("is-active");
    }
  }

  function toggleParticleInfoPanel() {
    if (particleInfoOpen) closeParticleInfoPanel();
    else openParticleInfoPanel();
  }

  /** 从 ui.json 填充转场预览的第一张/第二张背景下拉 */
  function populateTransitionBgOptions() {
    if (!els.transitionPreviewFrom || !els.transitionPreviewTo || typeof UICore === "undefined") return;
    const names = UICore.listUiBackgroundNames(uiConfig);
    const preview = UICore.getEditorPreview(uiConfig);

    const fillSelect = (sel, selected) => {
      sel.innerHTML = "";
      if (!names.length) {
        const opt = document.createElement("option");
        opt.value = "";
        opt.textContent = t("transitionBgMissing");
        sel.appendChild(opt);
        return;
      }
      for (const name of names) {
        const opt = document.createElement("option");
        opt.value = name;
        opt.textContent = name;
        sel.appendChild(opt);
      }
      const cur = String(selected || "").trim();
      sel.value = names.includes(cur) ? cur : (names[0] || "");
    };

    fillSelect(els.transitionPreviewFrom, preview.transitionFrom || preview.background || names[0]);
    fillSelect(
      els.transitionPreviewTo,
      preview.transitionTo || names[1] || preview.transitionFrom || preview.background || names[0],
    );
  }

  function syncTransitionBgSelectsFromUi() {
    populateTransitionBgOptions();
  }

  async function persistUiConfig() {
    const folder = projectFolder();
    if (!folder || !serverMode || !uiConfig) return;
    try {
      await ProjectLoader.saveUi(folder, uiConfig);
    } catch (e) {
      console.warn("[screen-effect] 保存 ui.json 失败:", e);
      setStatus(ts("uiSaveFailed"));
    }
  }

  async function onTransitionBgPickChange() {
    if (!uiConfig || typeof UICore === "undefined") return;
    uiConfig = UICore.setEditorPreview(uiConfig, {
      transitionFrom: els.transitionPreviewFrom?.value || "",
      transitionTo: els.transitionPreviewTo?.value || "",
    });
    await persistUiConfig();
    transitionPreview?.render?.({ refreshScene: true });
  }

  function setTransitionEditorEnabled(enabled) {
    if (els.transitionEmptyState) els.transitionEmptyState.hidden = enabled;
    if (els.editorActiveRow) els.editorActiveRow.hidden = !enabled;
    if (els.effectInspector) els.effectInspector.hidden = true;
    if (els.transitionInspector) els.transitionInspector.hidden = !enabled;
    if (editorMode === "transition" && els.sidebarActions) els.sidebarActions.hidden = !enabled;
    updatePreviewToolbar();
  }

  function syncTransitionInspectorFromData() {
    const tr = TransitionCore.normalizeTransition(transition);
    if (els.transitionType) els.transitionType.value = tr.type;
    if (els.transitionDuration) els.transitionDuration.value = String(tr.duration);
    if (els.transitionColor) els.transitionColor.value = tr.color;
    updateTransitionDirectionOptions(tr);
    if (els.transitionBlur) els.transitionBlur.value = String(tr.blur);
    if (els.transitionFeather) els.transitionFeather.value = String(tr.feather);
    if (els.transitionCenterX) els.transitionCenterX.value = String(tr.center[0]);
    if (els.transitionCenterY) els.transitionCenterY.value = String(tr.center[1]);
    if (els.transitionTimingMode) {
      els.transitionTimingMode.value = TransitionCore.getTimingMode(tr);
    }

    const isDip = tr.type === TransitionCore.TYPE_DIP;
    const isFlash = tr.type === TransitionCore.TYPE_FLASH;
    const isWipe = tr.type === TransitionCore.TYPE_WIPE;
    const isPush = tr.type === TransitionCore.TYPE_PUSH;
    const isSlide = tr.type === TransitionCore.TYPE_SLIDE;
    const isCover = tr.type === TransitionCore.TYPE_COVER;
    const isBlinds = tr.type === TransitionCore.TYPE_BLINDS;
    const isSplit = tr.type === TransitionCore.TYPE_SPLIT;
    const isWhip = tr.type === TransitionCore.TYPE_WHIP;
    const isBlur = tr.type === TransitionCore.TYPE_BLUR_CROSSFADE;
    const isIris = tr.type === TransitionCore.TYPE_IRIS;
    const isBoxIris = tr.type === TransitionCore.TYPE_BOX_IRIS;
    if (els.transitionColorField) els.transitionColorField.hidden = !(isDip || isFlash);
    if (els.transitionDirectionField) {
      els.transitionDirectionField.hidden = !(isWipe || isPush || isSlide || isCover || isBlinds || isSplit || isWhip);
    }
    if (els.transitionBlurField) els.transitionBlurField.hidden = !(isBlur || isWhip);
    if (els.transitionFeatherField) els.transitionFeatherField.hidden = !(isWipe || isIris);
    if (els.transitionCenterXField) els.transitionCenterXField.hidden = !(isIris || isBoxIris);
    if (els.transitionCenterYField) els.transitionCenterYField.hidden = !(isIris || isBoxIris);

    const isCut = tr.type === TransitionCore.TYPE_CUT;
    if (els.transitionTimingField) els.transitionTimingField.hidden = isCut;
    updateTransitionCurvePresentation();
  }

  /** 划像含对角方向；推入/滑动/覆盖仅四向 */
  function updateTransitionDirectionOptions(tr) {
    const sel = els.transitionDirection;
    if (!sel) return;
    const dirs = tr.type === TransitionCore.TYPE_WIPE
      ? TransitionCore.WIPE_DIRECTIONS
      : TransitionCore.CARDINAL_DIRECTIONS;
    const labels = {
      left: "从左",
      right: "从右",
      up: "从上",
      down: "从下",
      diagonal: "↘ 对角",
      diagonalReverse: "↖ 反对角",
    };
    const current = tr.direction;
    sel.innerHTML = "";
    for (const dir of dirs) {
      const opt = document.createElement("option");
      opt.value = dir;
      opt.textContent = labels[dir] || dir;
      sel.appendChild(opt);
    }
    sel.value = dirs.includes(current) ? current : dirs[0];
  }

  function updateTransitionCurvePresentation() {
    const tr = TransitionCore.normalizeTransition(transition);
    const duration = tr.duration;
    const timingMode = TransitionCore.getTimingMode(tr);
    const isCustom = timingMode === TransitionCore.TIMING_CUSTOM;
    const isCut = tr.type === TransitionCore.TYPE_CUT;

    if (els.transitionTimingMode) {
      els.transitionTimingMode.value = timingMode;
    }
    if (els.btnTransitionCurve) {
      els.btnTransitionCurve.hidden = !isCustom || isCut || duration <= 0;
      els.btnTransitionCurve.disabled = !isCustom || isCut || duration <= 0;
    }
    if (els.transitionCurveThumbWrap) {
      els.transitionCurveThumbWrap.hidden = !isCustom || isCut || duration <= 0;
    }
    if (
      isCustom
      && tr.progressCurve
      && els.transitionCurveThumb
      && typeof CurveEditor !== "undefined"
      && CurveEditor.drawThumbnail
    ) {
      CurveEditor.drawThumbnail(els.transitionCurveThumb, {
        curve: tr.progressCurve,
        duration,
        min: 0,
        max: 1,
      });
    }
    if (els.transitionCurveHint) {
      els.transitionCurveHint.textContent = isCustom
        ? "自定义节奏曲线；改选缓入缓出或线性将丢弃曲线。"
        : "露出进度 0→1；缓入缓出、线性、曲线三选一。";
    }
  }

  function openTransitionCurveEditor() {
    syncTransitionFromInspector();
    const tr = TransitionCore.normalizeTransition(transition);
    if (tr.type === TransitionCore.TYPE_CUT || tr.duration <= 0) {
      setStatus("直切或时长为 0 时无节奏参数");
      return;
    }
    if (TransitionCore.getTimingMode(tr) !== TransitionCore.TIMING_CUSTOM) {
      setStatus("请先将节奏设为「曲线」");
      return;
    }
    if (typeof CurveEditor === "undefined") return;
    if (!curveModal) curveModal = CurveEditor.createModal();

    const duration = tr.duration;
    const existing = tr.progressCurve;
    const curve = typeof CurveEval !== "undefined"
      ? CurveEval.normalizeParamCurve(
        existing || TransitionCore.defaultProgressCurve(duration),
        { min: 0, max: 1, duration, startValue: 0, endValue: 1 },
      )
      : (existing || TransitionCore.defaultProgressCurve(duration));

    curveModal.open({
      label: "露出进度",
      title: "转场节奏曲线",
      duration,
      min: 0,
      max: 1,
      startValue: 0,
      endValue: 1,
      curve,
      onApply: (result) => {
        if (!result) {
          transition = TransitionCore.applyTimingMode(transition, TransitionCore.TIMING_EASE_IN_OUT);
        } else {
          transition = TransitionCore.normalizeTransition({
            ...transition,
            progressCurve: typeof CurveEval !== "undefined"
              ? CurveEval.normalizeParamCurve(result, { min: 0, max: 1, duration, startValue: 0, endValue: 1 })
              : TransitionCore.normalizeProgressCurve(result, duration),
          });
        }
        syncTransitionInspectorFromData();
        markTransitionDirty();
        renderTransitionPreview();
      },
    });
  }

  function onTransitionTimingModeChange() {
    const mode = els.transitionTimingMode?.value || TransitionCore.TIMING_EASE_IN_OUT;
    syncTransitionFromInspector();
    transition = TransitionCore.applyTimingMode(transition, mode);
    syncTransitionInspectorFromData();
    markTransitionDirty();
    renderTransitionPreview();
  }

  function onTransitionDurationChange() {
    const prev = transition.duration;
    const next = Number(els.transitionDuration?.value);
    if (!Number.isFinite(next) || Math.abs(next - prev) < 1e-6) return;
    if (TransitionCore.hasProgressCurve(transition)) {
      transition = TransitionCore.normalizeTransition({
        ...transition,
        duration: next,
        progressCurve: TransitionCore.scaleProgressCurve(transition.progressCurve, next, prev),
      });
    } else {
      transition = TransitionCore.normalizeTransition({
        ...transition,
        duration: next,
      });
    }
    updateTransitionCurvePresentation();
  }

  function syncTransitionFromInspector() {
    const prevDuration = transition.duration;
    const nextDuration = Number(els.transitionDuration?.value);
    let progressCurve = transition.progressCurve;
    if (
      Number.isFinite(nextDuration)
      && Math.abs(nextDuration - prevDuration) >= 1e-6
      && TransitionCore.hasProgressCurve({ progressCurve })
    ) {
      progressCurve = TransitionCore.scaleProgressCurve(progressCurve, nextDuration, prevDuration);
    }

    transition = TransitionCore.normalizeTransition({
      ...transition,
      type: els.transitionType?.value,
      duration: nextDuration,
      color: els.transitionColor?.value,
      direction: els.transitionDirection?.value,
      blur: Number(els.transitionBlur?.value),
      feather: Number(els.transitionFeather?.value),
      center: [
        Number(els.transitionCenterX?.value),
        Number(els.transitionCenterY?.value),
      ],
      easing: transition.easing,
      progressCurve,
    });
    const entry = TransitionCore.findIndexEntry(transitionIndex, activeTransitionId);
    if (entry) entry.type = transition.type;
  }

  async function loadProjectTransitions(requestedTransitionId) {
    const folder = projectFolder();
    let resolvedId = null;

    if (folder && serverMode) {
      try {
        const overview = await ProjectLoader.getTransitionOverview(folder, requestedTransitionId || undefined);
        transitionIndex = TransitionCore.normalizeIndex(overview?.index);
        resolvedId = overview?.activeTransitionId || null;
      } catch (e) {
        console.warn("[transition] 读取列表失败，回退 localStorage:", e);
        transitionIndex = loadTransitionIndexFromLocalStorage();
      }
    } else {
      transitionIndex = loadTransitionIndexFromLocalStorage();
      if (requestedTransitionId && TransitionCore.findIndexEntry(transitionIndex, requestedTransitionId)) {
        resolvedId = requestedTransitionId;
      } else if (
        transitionIndex.activeTransitionId
        && TransitionCore.findIndexEntry(transitionIndex, transitionIndex.activeTransitionId)
      ) {
        resolvedId = transitionIndex.activeTransitionId;
      }
    }

    renderSidebarList();
    return resolvedId;
  }

  async function loadTransitionFile(transitionId) {
    const folder = projectFolder();
    if (folder && serverMode) {
      try {
        const result = await ProjectLoader.getTransitionOverview(folder, transitionId);
        if (result?.transition) return TransitionCore.normalizeTransition(result.transition);
      } catch (e) {
        console.warn("[transition] 读取转场失败，回退 localStorage:", e);
      }
    }
    return loadTransitionFromLocalStorage(transitionId);
  }

  async function selectTransition(transitionId, options = {}) {
    if (!options.force && activeTransitionId === transitionId) return;

    if (activeTransitionId && transitionDirty) {
      await persistTransition({ silent: true });
    }

    activeTransitionId = transitionId || null;
    if (!TransitionCore.isBuiltinTransitionId(activeTransitionId)) {
      transitionIndex.activeTransitionId = activeTransitionId;
      saveTransitionIndexLocally();
    }
    renderSidebarList();
    updateTransitionSubtitle();

    if (!activeTransitionId) {
      transition = TransitionCore.defaultTransition();
      transitionDirty = false;
      setTransitionEditorEnabled(false);
      setStatus(ts("selectTransitionFirst"));
      return;
    }

    if (options.transition) {
      transition = TransitionCore.normalizeTransition(options.transition);
      if (!TransitionCore.isBuiltinTransitionId(activeTransitionId)) {
        cacheTransitionLocally(activeTransitionId, transition);
      }
    } else if (TransitionCore.isBuiltinTransitionId(activeTransitionId)) {
      transition = TransitionCore.transitionFromPreset(activeTransitionId);
    } else {
      transition = await loadTransitionFile(activeTransitionId);
    }

    setTransitionEditorEnabled(true);
    syncTransitionInspectorFromData();
    transitionPreview?.render?.({ refreshScene: true });
    layoutPreview();

    const folder = projectFolder();
    if (folder && serverMode && !options.skipIndexSave) {
      try {
        await ProjectLoader.saveTransitionIndex(folder, transitionIndex);
      } catch (e) {
        console.warn("[transition] 更新 activeTransitionId 失败:", e);
      }
    }

    if (!options.silent) {
      transitionDirty = false;
      setStatus(readyStatusText());
    }
  }

  function scheduleTransitionSave() {
    clearTimeout(transitionSaveTimer);
    transitionSaveTimer = setTimeout(() => {
      persistTransition({ silent: true });
    }, 600);
  }

  function markTransitionDirty() {
    transitionDirty = true;
    if (isEditingBuiltinTransition()) {
      setStatus(ts("builtinTransitionPreviewOnly"));
      return;
    }
    setStatus(ts("unsaved"));
    scheduleTransitionSave();
  }

  async function persistTransition(options = {}) {
    if (!activeTransitionId) return;
    syncTransitionFromInspector();
    transition = TransitionCore.normalizeTransition(transition);

    if (TransitionCore.isBuiltinTransitionId(activeTransitionId)) {
      if (!options.silent) {
        setStatus(ts("builtinTransitionCannotSave"));
      }
      transitionDirty = false;
      return;
    }

    cacheTransitionLocally(activeTransitionId, transition);

    const entry = TransitionCore.findIndexEntry(transitionIndex, activeTransitionId);
    if (entry) {
      entry.type = transition.type;
      entry.lastEdited = TransitionCore.todayStr();
      saveTransitionIndexLocally();
      renderSidebarList();
    }

    const folder = projectFolder();
    if (!folder || !serverMode) {
      if (!options.silent) {
        transitionDirty = false;
        setStatus(ts("cachedBrowser"));
      }
      return;
    }

    try {
      await ProjectLoader.saveTransitionFile(folder, activeTransitionId, transition);
      if (!options.silent) {
        transitionDirty = false;
        setStatus(ts("saved"));
      }
    } catch (e) {
      console.error("[transition] 保存失败:", e);
      if (!options.silent) setStatus(e.message || ts("saveFailed"));
    }
  }

  async function setEditorMode(mode) {
    const next = mode === "transition" ? "transition" : "effect";
    if (editorMode === next) return;

    if (editorMode === "effect" && dirty) {
      await persistEffect({ silent: true });
    }
    if (editorMode === "transition" && transitionDirty) {
      await persistTransition({ silent: true });
    }

    editorMode = next;
    els.modeTabEffect?.classList.toggle("is-active", editorMode === "effect");
    els.modeTabTransition?.classList.toggle("is-active", editorMode === "transition");
    els.modeTabEffect?.setAttribute("aria-selected", editorMode === "effect" ? "true" : "false");
    els.modeTabTransition?.setAttribute("aria-selected", editorMode === "transition" ? "true" : "false");
    renderSidebarList();

    if (editorMode === "effect") {
      transitionPreview?.resetMounted?.();
      if (els.transitionEmptyState) els.transitionEmptyState.hidden = true;
      setEditorEnabled(Boolean(activeEffectId));
      updatePageSubtitle();
      if (activeEffectId) {
        preview?.resetMounted?.();
        renderPreview();
        layoutPreview();
      }
      if (!activeEffectId) setStatus(ts("selectEffectFirst"));
      else if (!dirty) setStatus(readyStatusText());
    } else {
      preview?.resetMounted?.();
      if (els.emptyState) els.emptyState.hidden = true;
      setTransitionEditorEnabled(Boolean(activeTransitionId));
      updateTransitionSubtitle();
      if (activeTransitionId) {
        transitionPreview?.render?.({ refreshScene: true });
        layoutPreview();
      }
      if (!activeTransitionId) setStatus(ts("selectTransitionFirst"));
      else if (!transitionDirty) setStatus(readyStatusText());
    }
    updateParticleInfoFabVisibility();
  }

  function openCreateTransitionModal() {
    els.createTransitionForm?.reset();
    populateTransitionPresetOptions();
    if (els.createTransitionModal) els.createTransitionModal.hidden = false;
    els.inputTransitionName?.focus();
  }

  function closeCreateTransitionModal() {
    if (els.createTransitionModal) els.createTransitionModal.hidden = true;
  }

  async function handleCreateTransition(e) {
    e?.preventDefault();
    const name = els.inputTransitionName?.value.trim();
    if (!name) {
      setStatus(ts("fillTransitionName"));
      return;
    }
    const presetId = els.inputTransitionPreset?.value || "";

    setStatus(ts("creating"));
    try {
      const folder = projectFolder();
      let entry = null;
      let transitionData = presetId
        ? TransitionCore.transitionFromPreset(presetId)
        : TransitionCore.defaultTransition();

      if (folder && serverMode) {
        const result = await ProjectLoader.createTransition(folder, { name, presetId });
        if (!result?.entry?.id) throw new Error("创建失败");
        entry = TransitionCore.normalizeIndexEntry(result.entry);
        transitionData = TransitionCore.normalizeTransition(result.transition || transitionData);
        try {
          const overview = await ProjectLoader.getTransitionOverview(folder);
          if (overview?.index) transitionIndex = TransitionCore.normalizeIndex(overview.index);
        } catch {
          if (!TransitionCore.findIndexEntry(transitionIndex, entry.id)) {
            transitionIndex.transitions.push(entry);
          }
          transitionIndex.activeTransitionId = entry.id;
        }
      } else {
        entry = TransitionCore.defaultIndexEntry(name, transitionData);
        if (!TransitionCore.findIndexEntry(transitionIndex, entry.id)) {
          transitionIndex.transitions.push(entry);
        }
        transitionIndex.activeTransitionId = entry.id;
      }

      if (!TransitionCore.findIndexEntry(transitionIndex, entry.id)) {
        transitionIndex.transitions.push(entry);
      }
      transitionIndex.activeTransitionId = entry.id;
      saveTransitionIndexLocally();
      cacheTransitionLocally(entry.id, transitionData);
      closeCreateTransitionModal();

      await setEditorMode("transition");
      await selectTransition(entry.id, {
        force: true,
        skipIndexSave: !folder || !serverMode,
        silent: true,
        transition: transitionData,
      });

      const hint = savedHintText();
      setStatus(ts("created", { name: entry.name, hint }));
    } catch (err) {
      console.error("[transition] 创建失败:", err);
      setStatus(err.message || ts("createFailed"));
    }
  }

  async function handleRenameTransition() {
    const entry = TransitionCore.findIndexEntry(transitionIndex, activeTransitionId);
    if (!entry) return;
    const next = window.prompt(t("prompts.renameTransition"), entry.name);
    if (next == null) return;
    const trimmed = next.trim();
    if (!trimmed) {
      setStatus(ts("nameRequired"));
      return;
    }
    const folder = projectFolder();
    if (folder && serverMode) {
      await ProjectLoader.renameTransition(folder, entry.id, trimmed);
      const overview = await ProjectLoader.getTransitionOverview(folder);
      transitionIndex = TransitionCore.normalizeIndex(overview.index);
    } else {
      entry.name = trimmed;
      entry.lastEdited = TransitionCore.todayStr();
    }
    saveTransitionIndexLocally();
    renderSidebarList();
    updateTransitionSubtitle();
    setStatus(ts("renamed"));
  }

  async function handleDeleteTransition() {
    const entry = TransitionCore.findIndexEntry(transitionIndex, activeTransitionId);
    if (!entry) return;
    if (!window.confirm(t("prompts.deleteTransition", { name: entry.name }))) return;

    const deletingId = entry.id;
    const folder = projectFolder();
    if (folder && serverMode) {
      const result = await ProjectLoader.deleteTransition(folder, deletingId);
      const overview = await ProjectLoader.getTransitionOverview(folder, result.activeTransitionId || undefined);
      transitionIndex = TransitionCore.normalizeIndex(overview.index);
    } else {
      transitionIndex.transitions = transitionIndex.transitions.filter((item) => item.id !== deletingId);
      transitionIndex.activeTransitionId = transitionIndex.transitions[0]?.id || null;
    }
    localStorage.removeItem(transitionStorageKey(deletingId));
    saveTransitionIndexLocally();

    const nextId = transitionIndex.activeTransitionId;
    await selectTransition(nextId, { force: true, skipIndexSave: true, silent: true });
    setStatus(ts("deleted"));
  }

  async function playTransitionPreview() {
    syncTransitionFromInspector();
    try {
      await transitionPreview?.playPreview?.();
    } catch (e) {
      console.warn("[transition] 预览失败:", e);
    }
  }

  function resetTransitionPreviewToFirst() {
    transitionPreview?.returnToFirstImage?.();
  }

  function bindTransitionFieldListeners() {
    for (const el of [
      els.transitionType,
      els.transitionColor,
      els.transitionDirection,
      els.transitionBlur,
      els.transitionFeather,
      els.transitionCenterX,
      els.transitionCenterY,
    ]) {
      if (!el) continue;
      el.addEventListener("input", () => {
        syncTransitionFromInspector();
        syncTransitionInspectorFromData();
        markTransitionDirty();
      });
      el.addEventListener("change", () => {
        syncTransitionFromInspector();
        syncTransitionInspectorFromData();
        markTransitionDirty();
      });
    }

    if (els.transitionTimingMode) {
      els.transitionTimingMode.addEventListener("change", onTransitionTimingModeChange);
    }

    if (els.transitionDuration) {
      const handler = () => {
        onTransitionDurationChange();
        syncTransitionFromInspector();
        syncTransitionInspectorFromData();
        markTransitionDirty();
        renderTransitionPreview();
      };
      els.transitionDuration.addEventListener("change", handler);
      els.transitionDuration.addEventListener("input", handler);
    }

    els.btnTransitionCurve?.addEventListener("click", openTransitionCurveEditor);
  }

  function projectFolder() {
    return GameStore.gameFolder(game);
  }

  function indexStorageKey() {
    return `vn_screen_effect_index_${gameId}`;
  }

  function effectStorageKey(effectId) {
    return `vn_screen_effect_${gameId}_${effectId}`;
  }

  function loadIndexFromLocalStorage() {
    try {
      const raw = localStorage.getItem(indexStorageKey());
      if (!raw) return ScreenEffectCore.defaultIndex();
      return ScreenEffectCore.normalizeIndex(JSON.parse(raw));
    } catch {
      return ScreenEffectCore.defaultIndex();
    }
  }

  function saveIndexLocally() {
    localStorage.setItem(indexStorageKey(), JSON.stringify(effectIndex));
  }

  function cacheEffectLocally(effectId, data) {
    localStorage.setItem(effectStorageKey(effectId), JSON.stringify(data));
  }

  function loadEffectFromLocalStorage(effectId) {
    try {
      const raw = localStorage.getItem(effectStorageKey(effectId));
      if (!raw) return ScreenEffectCore.defaultEffect();
      return ScreenEffectCore.normalizeEffect(JSON.parse(raw));
    } catch {
      return ScreenEffectCore.defaultEffect();
    }
  }

  function setStatus(text) {
    if (els.statusLine) els.statusLine.textContent = text;
  }

  function markDirty() {
    dirty = true;
    setStatus(ts("unsaved"));
    scheduleSave();
    renderPreview();
  }

  function markClean(text) {
    dirty = false;
    setStatus(text || t("statusReady"));
  }

  function setEditorEnabled(enabled) {
    if (els.emptyState) els.emptyState.hidden = enabled;
    if (els.editorActiveRow) els.editorActiveRow.hidden = !enabled;
    if (els.effectInspector) els.effectInspector.hidden = !enabled;
    if (els.transitionInspector) els.transitionInspector.hidden = true;
    if (editorMode === "effect" && els.sidebarActions) els.sidebarActions.hidden = !enabled;
    updatePreviewToolbar();
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function populatePostfxPresetOptions(selected = "") {
    const sel = document.getElementById("postfx-preset");
    if (!sel) return;
    const current = selected || sel.value || "";
    sel.innerHTML = "";
    for (const item of ScreenEffectCore.postfxPresetLabels()) {
      const opt = document.createElement("option");
      opt.value = item.id;
      opt.textContent = item.name;
      sel.appendChild(opt);
    }
    sel.value = current || ScreenEffectCore.POSTFX_PRESET_NONE;
  }

  function populatePresetOptions() {
    if (!els.inputEffectPreset) return;
    const current = els.inputEffectPreset.value;
    els.inputEffectPreset.innerHTML = `<option value="">${escapeHtml(t("createModalPresetEmpty"))}</option>`;
    for (const preset of ScreenEffectCore.builtInPresets()) {
      if (preset.id === "neutral") continue;
      const opt = document.createElement("option");
      opt.value = preset.id;
      opt.textContent = preset.name;
      els.inputEffectPreset.appendChild(opt);
    }
    if (current) els.inputEffectPreset.value = current;
  }

  function renderEffectList() {
    if (editorMode === "effect") renderSidebarList();
  }

  function renderTransitionList() {
    if (editorMode === "transition") renderSidebarList();
  }

  function updatePageSubtitle() {
    if (!els.pageSubtitle || editorMode !== "effect") return;
    const entry = ScreenEffectCore.findIndexEntry(effectIndex, activeEffectId);
    els.pageSubtitle.textContent = entry
      ? t("pageSubtitleEditing", { name: entry.name })
      : t("pageSubtitle");
  }

  function populateParticleTextureOptions(selected = "") {
    const sel = document.getElementById("particle-texture");
    if (!sel) return;
    const current = selected || sel.value || "";
    sel.innerHTML = '<option value="">(none · dot)</option>';
    for (const name of ResourceCore.listImageNames(resources)) {
      const opt = document.createElement("option");
      opt.value = name;
      opt.textContent = name;
      sel.appendChild(opt);
    }
    sel.value = current;
  }

  function populateMaterialTextureOptions(selected = "") {
    const sel = document.getElementById("material-texture");
    if (!sel) return;
    const current = selected || sel.value || "";
    sel.innerHTML = '<option value="">(未选择)</option>';
    for (const name of ResourceCore.listImageNames(resources)) {
      const opt = document.createElement("option");
      opt.value = name;
      opt.textContent = name;
      sel.appendChild(opt);
    }
    sel.value = current;
  }

  function populateTextureSelectOptions() {
    populateParticleTextureOptions();
    populateMaterialTextureOptions();
  }

  /** 根据运行环境启用/禁用并行开关，并在 label 上写清行为说明 */
  function updateParticleBloomUi(renderer) {
    const norm = ScreenEffectCore.normalizeParticleRenderer(renderer);
    const enabled = norm.bloomEffect;
    const colorWrap = document.getElementById("particle-bloomEffectColor-color-wrap");
    const alphaWrap = document.getElementById("particle-bloomEffectColor-alpha-wrap");
    const colorEl = document.getElementById("particle-bloomEffectColor-color");
    const alphaEl = document.getElementById("particle-bloomEffectColor-alpha");
    const alphaVal = document.getElementById("particle-bloomEffectColor-alpha-val");
    if (colorEl) colorEl.disabled = !enabled;
    if (alphaEl) alphaEl.disabled = !enabled;
    if (colorWrap) colorWrap.style.opacity = enabled ? "1" : "0.45";
    if (alphaWrap) alphaWrap.style.opacity = enabled ? "1" : "0.45";
    if (alphaVal) {
      alphaVal.textContent = Number(norm.bloomEffectColor.alpha).toFixed(2);
    }
  }

  function updateParticleParallelCapabilityUi() {
    const canUpdate = ScreenEffectCore.canUseParticleParallelUpdate();
    const canRender = ScreenEffectCore.canUseParticleParallelRendering();
    const updateEl = document.getElementById("particle-parallelUpdate");
    const renderEl = document.getElementById("particle-parallelRendering");
    const updateWrap = document.getElementById("particle-parallelUpdate-wrap");
    const renderWrap = document.getElementById("particle-parallelRendering-wrap");

    if (updateEl) {
      updateEl.disabled = !canUpdate;
      if (!canUpdate) updateEl.checked = false;
    }
    if (renderEl) {
      renderEl.disabled = !canRender;
      if (!canRender) renderEl.checked = false;
    }
    if (updateWrap) {
      updateWrap.title = canUpdate
        ? "启用 SoA 批量积分；活跃粒子 ≥48 时在 Worker 中异步积分（约 1 帧延迟）"
        : "当前环境不支持 Web Worker";
    }
    if (renderWrap) {
      renderWrap.title = canRender
        ? "离屏画布批量绘制后一次性合成，减少主画布 save/restore"
        : "当前环境不支持离屏 Canvas";
    }
  }

  async function loadResources() {
    const folder = projectFolder();
    try {
      if (folder && serverMode && typeof ProjectLoader !== "undefined") {
        const data = await ProjectLoader.getResources(folder);
        if (data?.resources) {
          resources = ResourceCore.normalizeRegistry(data.resources);
          populateTextureSelectOptions();
          return;
        }
      }
      if (folder) {
        const res = await fetch(`${GameStore.gameRoot(game)}/resources.json`);
        if (res.ok) {
          resources = ResourceCore.normalizeRegistry(await res.json());
          populateTextureSelectOptions();
          return;
        }
      }
    } catch {
      /* ignore */
    }
    resources = ResourceCore.defaultRegistry();
    populateTextureSelectOptions();
  }

  async function loadUiConfig() {
    const folder = projectFolder();
    try {
      if (folder && serverMode && typeof ProjectLoader !== "undefined") {
        const data = await ProjectLoader.getUi(folder);
        if (data?.ui) {
          uiConfig = UICore.normalizeUi(data.ui);
          return;
        }
      }
      if (folder) {
        const res = await fetch(`${GameStore.gameRoot(game)}/ui.json`);
        if (res.ok) {
          uiConfig = UICore.normalizeUi(await res.json());
          return;
        }
      }
    } catch {
      /* ignore */
    }
    uiConfig = typeof UICore !== "undefined" ? UICore.defaultUi() : null;
  }

  function assetUrl(file) {
    const folder = projectFolder();
    if (!folder || !file) return "";
    return `${ProjectLoader.projectPath(folder)}/${file}`;
  }

  async function loadProjectEffects(requestedEffectId) {
    const folder = projectFolder();
    let resolvedId = null;

    if (folder && serverMode) {
      try {
        const overview = await ProjectLoader.getScreenEffectOverview(folder, requestedEffectId || undefined);
        effectIndex = ScreenEffectCore.normalizeIndex(overview?.index);
        saveIndexLocally();
        if (requestedEffectId && ScreenEffectCore.findIndexEntry(effectIndex, requestedEffectId)) {
          resolvedId = requestedEffectId;
        } else if (
          effectIndex.activeEffectId
          && ScreenEffectCore.findIndexEntry(effectIndex, effectIndex.activeEffectId)
        ) {
          resolvedId = effectIndex.activeEffectId;
        }
      } catch (e) {
        console.warn("[screen-effect] 读取列表失败，回退 localStorage:", e);
        effectIndex = loadIndexFromLocalStorage();
      }
    } else {
      effectIndex = loadIndexFromLocalStorage();
      if (requestedEffectId && ScreenEffectCore.findIndexEntry(effectIndex, requestedEffectId)) {
        resolvedId = requestedEffectId;
      } else if (
        effectIndex.activeEffectId
        && ScreenEffectCore.findIndexEntry(effectIndex, effectIndex.activeEffectId)
      ) {
        resolvedId = effectIndex.activeEffectId;
      }
    }

    renderEffectList();
    return resolvedId;
  }

  async function loadEffectFile(effectId) {
    const folder = projectFolder();
    if (folder && serverMode) {
      try {
        const result = await ProjectLoader.getScreenEffectOverview(folder, effectId);
        if (result?.effect) return ScreenEffectCore.normalizeEffect(result.effect);
      } catch (e) {
        console.warn("[screen-effect] 读取效果失败，回退 localStorage:", e);
      }
    }
    return loadEffectFromLocalStorage(effectId);
  }

  async function selectEffect(effectId, options = {}) {
    if (!options.force && activeEffectId === effectId) return;

    if (activeEffectId && dirty) {
      await persistEffect({ silent: true });
    }

    activeEffectId = effectId || null;
    effectIndex.activeEffectId = activeEffectId;
    saveIndexLocally();
    renderEffectList();
    updatePageSubtitle();

    if (!activeEffectId) {
      effect = ScreenEffectCore.defaultEffect();
      dirty = false;
      setEditorEnabled(false);
      preview?.stopPreview?.();
      updateParticleInfoFabVisibility();
      setStatus(ts("selectEffectFirst"));
      return;
    }

    if (options.effect) {
      effect = ScreenEffectCore.normalizeEffect(options.effect);
      cacheEffectLocally(activeEffectId, effect);
    } else {
      effect = await loadEffectFile(activeEffectId);
    }

    setEditorEnabled(true);
    syncInspectorFromEffect();
    layoutPreview();
    renderPreview();
    updateParticleInfoFabVisibility();

    const folder = projectFolder();
    if (folder && serverMode && !options.skipIndexSave) {
      try {
        await ProjectLoader.saveScreenEffectIndex(folder, effectIndex);
      } catch (e) {
        console.warn("[screen-effect] 更新 activeEffectId 失败:", e);
      }
    }

    if (!options.silent) {
      markClean(readyStatusText());
    }
  }

  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      persistEffect({ silent: true });
    }, 600);
  }

  async function persistEffect(options = {}) {
    if (!activeEffectId) return;
    effect = ScreenEffectCore.normalizeEffect(effect);
    cacheEffectLocally(activeEffectId, effect);

    const entry = ScreenEffectCore.findIndexEntry(effectIndex, activeEffectId);
    if (entry) {
      ScreenEffectCore.syncIndexEntryKinds(entry, effect);
      entry.lastEdited = ScreenEffectCore.todayStr();
      saveIndexLocally();
      renderEffectList();
    }

    const folder = projectFolder();
    if (!folder || !serverMode) {
      if (!options.silent) markClean(ts("cachedBrowser"));
      return;
    }

    try {
      await ProjectLoader.saveScreenEffectFile(folder, activeEffectId, effect);
      saveErrorShown = false;
      markClean(options.silent ? ts("autoSaved") : ts("saved"));
    } catch (e) {
      console.warn("[screen-effect] 写入失败:", e);
      if (!options.silent) setStatus(ts("saveFailed"));
      else if (!saveErrorShown) {
        saveErrorShown = true;
        setStatus(ts("autoSaveFailedCached"));
      }
    }
  }

  function syncInspectorFromEffect() {
    const modules = effect.modules;
    populatePostfxPresetOptions(modules.postfx.preset);
    applyFieldsToUi(gradeFields, modules.grade, modules.grade.overlay, modules.grade.params);
    applyFieldsToUi(shakeFields, modules.shake);
    syncPostfxToUi(modules.postfx);
    applyFieldsToUi(overlayFields, modules.overlay);
    populateMaterialTextureOptions(modules.material?.texture);
    applyFieldsToUi(materialFields, modules.material || ScreenEffectCore.defaultMaterialModule());
    syncParticleToUi(modules.particle);
    setInputValue("grade-duration", modules.grade.duration);
    setInputValue("postfx-duration", modules.postfx.duration);
    setInputValue("overlay-duration", modules.overlay.duration);
    setInputValue("material-duration", modules.material?.duration ?? 0);
    setInputValue("shake-duration", modules.shake.duration);
    updateCurveFieldPresentation();
    updateParticleInfoFabVisibility();
    updateMaterialLevelsHint();
    updateMaterialBlendIfHint();
  }

  function setInputValue(id, value) {
    const el = document.getElementById(id);
    if (el) el.value = String(value ?? "");
  }

  function hasParamCurve(def) {
    const curve = effect.modules[def.module]?.paramCurves?.[def.path];
    return typeof CurveEval !== "undefined" && CurveEval.hasActiveCurve(curve);
  }

  function getFieldValueKey(def) {
    const dot = def.path.lastIndexOf(".");
    return dot >= 0 ? def.path.slice(dot + 1) : def.path;
  }

  function setParamStaticValue(def, value) {
    const mod = effect.modules[def.module];
    const num = Number(value);
    ScreenEffectCore.setStaticValueByPath(mod, def.path, num);
    const input = document.getElementById(def.fieldId);
    if (input) input.value = String(num);
    const valEl = document.getElementById(`${def.fieldId}-val`);
    if (valEl) valEl.textContent = formatFieldValue(getFieldValueKey(def), num);
  }

  function switchParamToSliderMode(def) {
    const mod = effect.modules[def.module];
    const curve = mod?.paramCurves?.[def.path];
    if (!hasParamCurve(def) || !curve) return;
    const endValue = typeof CurveEval !== "undefined"
      ? CurveEval.evaluateParamCurveAtDuration(curve)
      : Number(document.getElementById(def.fieldId)?.value);
    delete mod.paramCurves[def.path];
    setParamStaticValue(def, endValue);
    effect = ScreenEffectCore.normalizeEffect(effect);
    updateCurveFieldPresentation();
    markDirty();
    renderPreview();
  }

  function setupCurveControls() {
    if (typeof CurveEditor === "undefined") return;
    if (!curveModal) curveModal = CurveEditor.createModal();

    for (const def of CURVE_BUTTON_DEFS) {
      const input = document.getElementById(def.fieldId);
      if (!input) continue;
      const row = input.closest(".se-field-row");
      if (!row || row.dataset.curveControlsReady) continue;
      row.dataset.curveControlsReady = "1";
      row.classList.add("se-field-row-with-curve");

      const thumbWrap = document.createElement("span");
      thumbWrap.className = "se-curve-thumb-wrap";
      thumbWrap.hidden = true;
      const thumbCanvas = document.createElement("canvas");
      thumbCanvas.className = "se-curve-thumb";
      thumbCanvas.width = 160;
      thumbCanvas.height = 40;
      thumbCanvas.title = "点击编辑曲线";
      thumbCanvas.addEventListener("click", () => openCurveEditor(def));
      thumbWrap.appendChild(thumbCanvas);

      const sliderBtn = document.createElement("button");
      sliderBtn.type = "button";
      sliderBtn.className = "se-slider-mode-btn";
      sliderBtn.title = "切换为滑块";
      sliderBtn.textContent = "滑块";
      sliderBtn.hidden = true;
      sliderBtn.addEventListener("click", () => switchParamToSliderMode(def));

      const curveBtn = document.createElement("button");
      curveBtn.type = "button";
      curveBtn.className = "se-curve-btn";
      curveBtn.title = "编辑曲线";
      curveBtn.textContent = "∿";
      curveBtn.addEventListener("click", () => openCurveEditor(def));

      row.appendChild(thumbWrap);
      row.appendChild(sliderBtn);
      row.appendChild(curveBtn);
    }
    updateCurveFieldPresentation();
  }

  function getModuleDuration(moduleKind) {
    return ScreenEffectCore.getModuleAnimationDuration(effect.modules[moduleKind], moduleKind);
  }

  function updateCurveFieldPresentation() {
    for (const def of CURVE_BUTTON_DEFS) {
      const input = document.getElementById(def.fieldId);
      const row = input?.closest(".se-field-row");
      if (!row) continue;

      const valEl = document.getElementById(`${def.fieldId}-val`);
      const thumbWrap = row.querySelector(".se-curve-thumb-wrap");
      const thumbCanvas = thumbWrap?.querySelector(".se-curve-thumb");
      const curveBtn = row.querySelector(".se-curve-btn");
      const sliderBtn = row.querySelector(".se-slider-mode-btn");
      const duration = getModuleDuration(def.module);
      const hasCurve = hasParamCurve(def);

      if (hasCurve) {
        if (input) input.hidden = true;
        if (valEl) valEl.hidden = true;
        if (thumbWrap) thumbWrap.hidden = false;
        if (sliderBtn) sliderBtn.hidden = false;
        if (curveBtn) curveBtn.hidden = true;

        const curve = effect.modules[def.module].paramCurves[def.path];
        const bounds = getCurveBounds(def);
        if (thumbCanvas && bounds && CurveEditor?.drawThumbnail) {
          CurveEditor.drawThumbnail(thumbCanvas, {
            curve,
            duration,
            min: bounds.min,
            max: bounds.max,
          });
        }
      } else {
        if (input) input.hidden = false;
        if (valEl) valEl.hidden = false;
        if (thumbWrap) thumbWrap.hidden = true;
        if (sliderBtn) sliderBtn.hidden = true;
        if (curveBtn) {
          curveBtn.hidden = false;
          curveBtn.disabled = duration <= 0;
          curveBtn.title = duration > 0 ? "编辑曲线" : "请先设置模块持续时间（大于 0）";
        }
      }
    }
  }

  function updateCurveButtonStates() {
    updateCurveFieldPresentation();
  }

  function getCurveBounds(def) {
    const fallback = ScreenEffectCore.CURVE_PARAM_BOUNDS[def.module]?.[def.path];
    const el = document.getElementById(def.fieldId);
    if (!el || el.type !== "range") return fallback;
    const min = Number(el.min);
    const max = Number(el.max);
    if (!Number.isFinite(min) || !Number.isFinite(max)) return fallback;
    return {
      min: Math.min(min, max),
      max: Math.max(min, max),
      neutral: fallback?.neutral ?? Math.min(min, max),
    };
  }

  function normalizeCurveToBounds(curve, bounds, duration, endValue) {
    if (!curve || !bounds || typeof CurveEval === "undefined") return curve;
    const normalized = CurveEval.normalizeParamCurve(curve, {
      min: bounds.min,
      max: bounds.max,
      duration,
      startValue: bounds.neutral,
      endValue,
    });
    normalized.min = bounds.min;
    normalized.max = bounds.max;
    normalized.keys = normalized.keys.map((key) => ({
      ...key,
      value: Math.min(bounds.max, Math.max(bounds.min, key.value)),
    }));
    return normalized;
  }

  function handleCurveCapableInput(def, rawValue) {
    if (!def) return;
    const mod = effect.modules[def.module];
    const curve = mod?.paramCurves?.[def.path];
    const duration = getModuleDuration(def.module);
    if (!curve || duration <= 0) return;
    const bounds = getCurveBounds(def);
    if (!bounds) return;
    mod.paramCurves[def.path] = ScreenEffectCore.updateParamCurveEndValue(
      curve,
      duration,
      Number(rawValue),
      bounds,
    );
  }

  function openCurveEditor(def) {
    syncEffectFromInspector();
    const moduleKind = def.module;
    const mod = effect.modules[moduleKind];
    const duration = getModuleDuration(moduleKind);
    if (duration <= 0) {
      setStatus("请先设置模块持续时间（大于 0）");
      return;
    }
    const bounds = getCurveBounds(def);
    if (!bounds) return;
    const staticVal = Number(document.getElementById(def.fieldId)?.value);
    const existing = mod.paramCurves?.[def.path];
    const curve = normalizeCurveToBounds(
      existing || ScreenEffectCore.createDefaultParamCurve(
        moduleKind,
        def.path,
        duration,
        staticVal,
      ),
      bounds,
      duration,
      staticVal,
    );

    curveModal.open({
      label: def.label,
      title: def.label,
      duration,
      min: bounds.min,
      max: bounds.max,
      startValue: bounds.neutral,
      endValue: staticVal,
      curve,
      onApply: (result) => {
        if (!effect.modules[moduleKind].paramCurves) {
          effect.modules[moduleKind].paramCurves = {};
        }
        if (!result) {
          delete effect.modules[moduleKind].paramCurves[def.path];
          const endVal = typeof CurveEval !== "undefined"
            ? CurveEval.evaluateParamCurveAtDuration(curve)
            : staticVal;
          setParamStaticValue(def, endVal);
        } else {
          effect.modules[moduleKind].paramCurves[def.path] = normalizeCurveToBounds(
            result,
            bounds,
            duration,
            staticVal,
          );
        }
        effect = ScreenEffectCore.normalizeEffect(effect);
        updateCurveFieldPresentation();
        markDirty();
        renderPreview();
      },
    });
  }

  function onModuleDurationInput(moduleKind) {
    const inputId = MODULE_DURATION_INPUTS[moduleKind];
    const el = document.getElementById(inputId);
    if (!el) return;
    const prev = effect.modules[moduleKind]?.duration || 0;
    const next = Number(el.value);
    if (!Number.isFinite(next) || Math.abs(next - prev) < 1e-6) return;
    effect.modules[moduleKind].paramCurves = ScreenEffectCore.scaleModuleParamCurves(
      effect.modules[moduleKind],
      moduleKind,
      next,
      prev,
    );
    effect.modules[moduleKind].duration = next;
    updateCurveFieldPresentation();
  }

  function stopPreviewAnimation() {
    if (previewAnimRaf != null) {
      cancelAnimationFrame(previewAnimRaf);
      previewAnimRaf = null;
    }
  }

  function startPreviewAnimation() {
    stopPreviewAnimation();
    const duration = ScreenEffectCore.getEffectAnimationDuration(effect);
    if (duration <= 0) return;
    previewAnimStartedAt = performance.now();
    const tick = (now) => {
      const elapsed = ((now - previewAnimStartedAt) / 1000) % duration;
      renderPreview({ elapsed });
      previewAnimRaf = requestAnimationFrame(tick);
    };
    previewAnimRaf = requestAnimationFrame(tick);
  }

  function syncPostfxToUi(postfx) {
    const cfg = ScreenEffectCore.normalizePostfxModule(postfx);
    applyFieldsToUi(postfxMetaFields, cfg);
    if (ScreenEffectCore.isLayerPostfxPreset(cfg.preset)) {
      applyFieldsToUi(postfxLayerFields, null, null, cfg.params);
    } else {
      applyFieldsToUi(postfxWebglFields, null, null, cfg.params);
    }
    if (ScreenEffectCore.usesPostfxHud(cfg.preset)) {
      applyFieldsToUi(postfxHudFields, null, null, cfg.params);
    }
    updatePostfxParamPanels(cfg.preset);
  }

  function renderParticleEmitterList(module) {
    const list = document.getElementById("particle-emitter-list");
    if (!list) return;
    const p = ScreenEffectCore.normalizeParticleModule(module);
    const currentId = p.activeEmitterId;
    list.innerHTML = "";

    // 列表从上到下：前景 → 背景（与 emitters 数组顺序相反）
    const displayEmitters = [...p.emitters].reverse();
    for (const emitter of displayEmitters) {
      const idx = p.emitters.findIndex((item) => item.id === emitter.id);
      const li = document.createElement("li");
      li.className = "se-particle-emitter-item";
      li.dataset.emitterId = emitter.id;
      if (emitter.id === currentId) li.classList.add("is-active");
      if (!emitter.enabled) li.classList.add("is-disabled");

      const order = document.createElement("div");
      order.className = "se-particle-emitter-order";

      const btnUp = document.createElement("button");
      btnUp.type = "button";
      btnUp.className = "se-particle-emitter-order-btn";
      btnUp.dataset.action = "layer-up";
      btnUp.title = "Move forward";
      btnUp.textContent = "▲";
      btnUp.disabled = idx >= p.emitters.length - 1;

      const btnDown = document.createElement("button");
      btnDown.type = "button";
      btnDown.className = "se-particle-emitter-order-btn";
      btnDown.dataset.action = "layer-down";
      btnDown.title = "Move backward";
      btnDown.textContent = "▼";
      btnDown.disabled = idx <= 0;

      order.append(btnUp, btnDown);

      const selectBtn = document.createElement("button");
      selectBtn.type = "button";
      selectBtn.className = "se-particle-emitter-select-btn";
      selectBtn.dataset.action = "select";
      selectBtn.textContent = emitter.name || emitter.id;

      const removeBtn = document.createElement("button");
      removeBtn.type = "button";
      removeBtn.className = "se-particle-emitter-remove-btn";
      removeBtn.dataset.action = "remove";
      removeBtn.title = "Remove emitter";
      removeBtn.textContent = "×";
      removeBtn.disabled = p.emitters.length <= 1;

      li.append(order, selectBtn, removeBtn);
      list.appendChild(li);
    }
  }

  function selectParticleEmitter(emitterId) {
    if (!emitterId) return;
    syncEffectFromInspector();
    effect.modules.particle.activeEmitterId = emitterId;
    syncParticleToUi(effect.modules.particle);
    markDirty();
    renderPreview();
  }

  function moveParticleEmitterLayer(emitterId, delta) {
    syncEffectFromInspector();
    const p = ScreenEffectCore.normalizeParticleModule(effect.modules.particle);
    const idx = p.emitters.findIndex((item) => item.id === emitterId);
    if (idx < 0) return;
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= p.emitters.length) return;
    const emitters = [...p.emitters];
    [emitters[idx], emitters[nextIdx]] = [emitters[nextIdx], emitters[idx]];
    effect.modules.particle = ScreenEffectCore.normalizeParticleModule({
      ...p,
      emitters,
    });
    syncParticleToUi(effect.modules.particle);
    markDirty();
    renderPreview();
  }

  function removeParticleEmitterById(emitterId) {
    syncEffectFromInspector();
    const p = ScreenEffectCore.normalizeParticleModule(effect.modules.particle);
    if (p.emitters.length <= 1) return;
    const nextEmitters = p.emitters.filter((item) => item.id !== emitterId);
    if (nextEmitters.length === p.emitters.length) return;
    const nextActiveId = p.activeEmitterId === emitterId
      ? nextEmitters[Math.max(0, nextEmitters.length - 1)].id
      : p.activeEmitterId;
    effect.modules.particle = ScreenEffectCore.normalizeParticleModule({
      ...p,
      emitters: nextEmitters,
      activeEmitterId: nextActiveId,
    });
    syncParticleToUi(effect.modules.particle);
    markDirty();
    renderPreview();
  }

  function bindParticleEmitterList() {
    const list = document.getElementById("particle-emitter-list");
    if (!list || list.dataset.bound === "1") return;
    list.dataset.bound = "1";
    list.addEventListener("click", (e) => {
      const item = e.target.closest(".se-particle-emitter-item");
      if (!item) return;
      const emitterId = item.dataset.emitterId;
      const actionEl = e.target.closest("[data-action]");
      const action = actionEl?.dataset.action;
      if (!action || !emitterId) return;
      e.preventDefault();
      if (action === "select") selectParticleEmitter(emitterId);
      else if (action === "layer-up") moveParticleEmitterLayer(emitterId, 1);
      else if (action === "layer-down") moveParticleEmitterLayer(emitterId, -1);
      else if (action === "remove") removeParticleEmitterById(emitterId);
    });
  }

  function readActiveEmitterFromUi(prevEmitter) {
    const prev = ScreenEffectCore.normalizeParticleEmitter(prevEmitter, 1);
    return ScreenEffectCore.normalizeParticleEmitter({
      ...prev,
      enabled: document.getElementById("particle-emitter-enabled")?.checked ?? true,
      transform: {
        position: {
          x: Number(document.getElementById("particle-transform-x")?.value),
          y: Number(document.getElementById("particle-transform-y")?.value),
        },
        rotation: Number(document.getElementById("particle-transform-rotation")?.value),
        scale: {
          x: Number(document.getElementById("particle-transform-scale-x")?.value),
          y: Number(document.getElementById("particle-transform-scale-y")?.value),
        },
      },
      main: {
        duration: Number(document.getElementById("particle-duration")?.value),
        looping: document.getElementById("particle-looping")?.checked ?? true,
        startDelay: readParticleDistFromUi("startDelay", prev.main.startDelay),
        startLifetime: readParticleDistFromUi("startLifetime", prev.main.startLifetime),
        startSpeed: readParticleDistFromUi("startSpeed", prev.main.startSpeed),
        startSize: readParticleStartSizeFromUi(prev.main.startSize),
        startRotation: readParticleDistFromUi("startRotation", prev.main.startRotation),
        startColor: readParticleStartColorFromUi(prev.main.startColor),
        maxParticles: Number(document.getElementById("particle-maxParticles")?.value),
        gravity: {
          x: Number(document.getElementById("particle-gravity-x")?.value),
          y: Number(document.getElementById("particle-gravity-y")?.value),
        },
      },
      emission: {
        emissionRate: Number(document.getElementById("particle-emissionRate")?.value),
        emissionMode: document.getElementById("particle-emissionMode")?.value,
        bursts: readParticleBurstsFromUi(),
      },
      shape: {
        type: document.getElementById("particle-shape-type")?.value,
        position: {
          x: Number(document.getElementById("particle-shape-x")?.value),
          y: Number(document.getElementById("particle-shape-y")?.value),
        },
        size: {
          w: Number(document.getElementById("particle-shape-w")?.value),
          h: Number(document.getElementById("particle-shape-h")?.value),
        },
        radius: Number(document.getElementById("particle-shape-radius")?.value),
        angle: Number(document.getElementById("particle-shape-angle")?.value),
        arc: Number(document.getElementById("particle-shape-arc")?.value),
      },
      velocityOverLifetime: {
        enabled: document.getElementById("particle-velocity-enabled")?.checked ?? false,
        linear: {
          x: Number(document.getElementById("particle-velocity-x")?.value),
          y: Number(document.getElementById("particle-velocity-y")?.value),
        },
      },
      forceOverLifetime: {
        enabled: document.getElementById("particle-force-enabled")?.checked ?? false,
        x: readParticleDistFromUi("forceX", prev.forceOverLifetime.x),
        y: readParticleDistFromUi("forceY", prev.forceOverLifetime.y),
      },
      noise: {
        enabled: document.getElementById("particle-noise-enabled")?.checked ?? false,
        strength: Number(document.getElementById("particle-noise-strength")?.value),
        frequency: Number(document.getElementById("particle-noise-frequency")?.value),
        scrollSpeed: Number(document.getElementById("particle-noise-scrollSpeed")?.value),
      },
    }, 1);
  }

  function replaceActiveEmitterInParticle(nextEmitter) {
    const p = ScreenEffectCore.normalizeParticleModule(effect.modules.particle);
    effect.modules.particle = ScreenEffectCore.normalizeParticleModule({
      ...p,
      emitters: p.emitters.map((item) => (item.id === nextEmitter.id ? nextEmitter : item)),
    });
  }

  function replaceParticleModule(nextParticleModule) {
    effect.modules.particle = ScreenEffectCore.normalizeParticleModule(nextParticleModule);
  }

  function addParticleEmitter() {
    syncEffectFromInspector();
    const p = ScreenEffectCore.normalizeParticleModule(effect.modules.particle);
    const next = ScreenEffectCore.defaultParticleEmitter({ index: p.emitters.length + 1 });
    effect.modules.particle = ScreenEffectCore.normalizeParticleModule({
      ...p,
      emitters: [...p.emitters, next],
      activeEmitterId: next.id,
    });
    syncParticleToUi(effect.modules.particle);
    markDirty();
    renderPreview();
  }

  function duplicateParticleEmitter() {
    syncEffectFromInspector();
    const p = ScreenEffectCore.normalizeParticleModule(effect.modules.particle);
    const active = ScreenEffectCore.getActiveParticleEmitter(p);
    if (!active) return;
    const clone = ScreenEffectCore.normalizeParticleEmitter({
      ...JSON.parse(JSON.stringify(active)),
      id: ScreenEffectCore.newId(),
      name: `${active.name} Copy`,
    }, p.emitters.length + 1);
    effect.modules.particle = ScreenEffectCore.normalizeParticleModule({
      ...p,
      emitters: [...p.emitters, clone],
      activeEmitterId: clone.id,
    });
    syncParticleToUi(effect.modules.particle);
    markDirty();
    renderPreview();
  }

  function syncParticleToUi(module) {
    const p = ScreenEffectCore.normalizeParticleModule(module);
    const emitter = ScreenEffectCore.getActiveParticleEmitter(p);
    if (!emitter) return;
    const setCheck = (id, value) => {
      const el = document.getElementById(id);
      if (el) el.checked = !!value;
    };
    const setVal = (id, value) => {
      const el = document.getElementById(id);
      if (el) el.value = String(value ?? "");
    };

    renderParticleEmitterList(p);
    setCheck("particle-enabled", p.enabled);
    setCheck("particle-emitter-enabled", emitter.enabled);
    setCheck("particle-looping", emitter.main.looping);
    setVal("particle-duration", emitter.main.duration);
    setVal("particle-maxParticles", emitter.main.maxParticles);
    for (const fieldKey of PARTICLE_DIST_FIELD_KEYS) {
      syncParticleDistToUi(fieldKey, emitter.main[fieldKey]);
    }
    syncParticleStartSizeToUi(emitter.main.startSize);
    syncParticleStartColorToUi(emitter.main.startColor);
    setVal("particle-transform-x", emitter.transform.position.x);
    setVal("particle-transform-y", emitter.transform.position.y);
    setVal("particle-transform-rotation", emitter.transform.rotation);
    setVal("particle-transform-scale-x", emitter.transform.scale.x);
    setVal("particle-transform-scale-y", emitter.transform.scale.y);
    setVal("particle-gravity-x", emitter.main.gravity.x);
    setVal("particle-gravity-y", emitter.main.gravity.y);
    setVal("particle-emissionRate", emitter.emission.emissionRate);
    setVal("particle-emissionMode", emitter.emission.emissionMode);
    updateParticleEmissionModeUi(emitter.emission);
    renderParticleBurstList(emitter.emission.bursts);
    setVal("particle-shape-type", emitter.shape.type);
    setVal("particle-shape-x", emitter.shape.position.x);
    setVal("particle-shape-y", emitter.shape.position.y);
    setVal("particle-shape-w", emitter.shape.size.w);
    setVal("particle-shape-h", emitter.shape.size.h);
    setVal("particle-shape-radius", emitter.shape.radius);
    setVal("particle-shape-angle", emitter.shape.angle);
    setVal("particle-shape-arc", emitter.shape.arc);
    setCheck("particle-velocity-enabled", emitter.velocityOverLifetime.enabled);
    setVal("particle-velocity-x", emitter.velocityOverLifetime.linear.x);
    setVal("particle-velocity-y", emitter.velocityOverLifetime.linear.y);
    setCheck("particle-force-enabled", emitter.forceOverLifetime.enabled);
    for (const fieldKey of PARTICLE_FORCE_DIST_FIELD_KEYS) {
      const dist = fieldKey === "forceX" ? emitter.forceOverLifetime.x : emitter.forceOverLifetime.y;
      syncParticleDistToUi(fieldKey, dist);
      updateParticleDistModeUi(fieldKey, dist);
    }
    updateParticleForceUi(emitter.forceOverLifetime);
    setCheck("particle-noise-enabled", emitter.noise.enabled);
    setVal("particle-noise-strength", emitter.noise.strength);
    setVal("particle-noise-frequency", emitter.noise.frequency);
    setVal("particle-noise-scrollSpeed", emitter.noise.scrollSpeed);
    updateParticleNoiseUi(emitter.noise);
    syncColorOverLifetimeToUi(p.colorOverLifetime);
    syncSizeOverLifetimeToUi(p.sizeOverLifetime);
    syncRotationOverLifetimeToUi(p.rotationOverLifetime);
    syncUvAnimationToUi(p.uvAnimation);
    syncTrailsToUi(p.trails);
    populateParticleTextureOptions(p.renderer.texture);
    setVal("particle-blendMode", p.renderer.blendMode);
    setCheck("particle-parallelUpdate", p.renderer.parallelUpdate);
    setCheck("particle-parallelRendering", p.renderer.parallelRendering);
    setCheck("particle-bloomEffect", p.renderer.bloomEffect);
    setVal("particle-bloomEffectColor-color", p.renderer.bloomEffectColor.color);
    setVal("particle-bloomEffectColor-alpha", p.renderer.bloomEffectColor.alpha);
    updateParticleBloomUi(p.renderer);
    updateParticleParallelCapabilityUi();
    updateParticleValueLabels(p, emitter);
    for (const fieldKey of PARTICLE_DIST_FIELD_KEYS) {
      updateParticleDistModeUi(fieldKey, emitter.main[fieldKey]);
    }
    for (const fieldKey of PARTICLE_SIZE_DIST_FIELD_KEYS) {
      updateParticleDistModeUi(fieldKey, getParticleSizeDistRef(emitter.main.startSize, fieldKey));
    }
  }

  function readParticleStartSizeFromUi(prevStartSize) {
    const prev = ScreenEffectCore.normalizeParticleStartSize(prevStartSize);
    return ScreenEffectCore.normalizeParticleStartSize({
      axisMode: document.getElementById("particle-startSize-axis-mode")?.value || prev.axisMode,
      allInOne: readParticleDistFromUi("startSize", prev.allInOne),
      x: readParticleDistFromUi("startSizeX", prev.x),
      y: readParticleDistFromUi("startSizeY", prev.y),
    });
  }

  function syncParticleStartSizeToUi(startSize) {
    const norm = ScreenEffectCore.normalizeParticleStartSize(startSize);
    const axisSelect = document.getElementById("particle-startSize-axis-mode");
    if (axisSelect) axisSelect.value = norm.axisMode;
    syncParticleStartSizeAxisMenu(norm);
    updateParticleStartSizeAxisUi(norm);
    syncParticleDistToUi("startSize", norm.allInOne);
    syncParticleDistToUi("startSizeX", norm.x);
    syncParticleDistToUi("startSizeY", norm.y);
  }

  function closeParticleStartSizeAxisMenu() {
    const panel = document.getElementById("particle-startSize-axis-panel");
    const trigger = document.getElementById("btn-particle-startSize-axis");
    if (panel) panel.hidden = true;
    if (trigger) trigger.setAttribute("aria-expanded", "false");
  }

  function toggleParticleStartSizeAxisMenu(forceOpen) {
    const panel = document.getElementById("particle-startSize-axis-panel");
    const trigger = document.getElementById("btn-particle-startSize-axis");
    if (!panel || !trigger) return;
    const willOpen = typeof forceOpen === "boolean" ? forceOpen : panel.hidden;
    panel.hidden = !willOpen;
    trigger.setAttribute("aria-expanded", willOpen ? "true" : "false");
  }

  function syncParticleStartSizeAxisMenu(startSize) {
    const norm = ScreenEffectCore.normalizeParticleStartSize(startSize);
    const select = document.getElementById("particle-startSize-axis-mode");
    if (select) select.value = norm.axisMode;
    const label = document.getElementById("particle-startSize-axis-label");
    if (label) {
      label.textContent = norm.axisMode === ScreenEffectCore.START_SIZE_AXIS_SEPARATE
        ? "Separate Axes"
        : "All in One";
    }
    document.querySelectorAll("#particle-startSize-axis-panel .se-mini-menu-item").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.axisMode === norm.axisMode);
      btn.setAttribute("aria-checked", btn.dataset.axisMode === norm.axisMode ? "true" : "false");
    });
  }

  function updateParticleStartSizeAxisUi(startSize) {
    const norm = ScreenEffectCore.normalizeParticleStartSize(startSize);
    const isSeparate = norm.axisMode === ScreenEffectCore.START_SIZE_AXIS_SEPARATE;
    const allWrap = document.getElementById("particle-startSize-allInOne-wrap");
    const sepWrap = document.getElementById("particle-startSize-separateAxes-wrap");
    if (allWrap) allWrap.hidden = isSeparate;
    if (sepWrap) sepWrap.hidden = !isSeparate;
  }

  function bindParticleStartSizeAxisMenu() {
    const trigger = document.getElementById("btn-particle-startSize-axis");
    const panel = document.getElementById("particle-startSize-axis-panel");
    if (!trigger || !panel) return;

    trigger.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleParticleStartSizeAxisMenu();
    });

    panel.querySelectorAll(".se-mini-menu-item").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const select = document.getElementById("particle-startSize-axis-mode");
        if (!select || !btn.dataset.axisMode) return;
        select.value = btn.dataset.axisMode;
        closeParticleStartSizeAxisMenu();
        onParticleStartSizeAxisModeChange();
      });
    });

    document.addEventListener("click", (e) => {
      if (e.target.closest("#particle-startSize-axis-menu-root")) return;
      closeParticleStartSizeAxisMenu();
    });
  }

  function onParticleStartSizeAxisModeChange() {
    syncEffectFromInspector();
    const p = ScreenEffectCore.normalizeParticleModule(effect.modules.particle);
    const active = ScreenEffectCore.getActiveParticleEmitter(p);
    if (!active) return;
    const nextStartSize = readParticleStartSizeFromUi(active.main.startSize);
    replaceActiveEmitterInParticle(ScreenEffectCore.normalizeParticleEmitter({
      ...active,
      main: {
        ...active.main,
        startSize: nextStartSize,
      },
    }, 1));
    syncParticleToUi(effect.modules.particle);
    markDirty();
  }

  function syncParticleColorSlotToUi(slotKey, slot) {
    const ui = START_COLOR_SLOT_UI[slotKey];
    if (!ui) return;
    const norm = ScreenEffectCore.normalizeParticleColorSlot(slot);
    const colorEl = document.getElementById(ui.color);
    const alphaEl = document.getElementById(ui.alpha);
    const alphaValEl = document.getElementById(ui.alphaVal);
    if (colorEl) colorEl.value = norm.color;
    if (alphaEl) alphaEl.value = String(norm.alpha);
    if (alphaValEl) alphaValEl.textContent = norm.alpha.toFixed(2);
  }

  function readParticleColorSlotFromUi(slotKey, prevSlot) {
    const ui = START_COLOR_SLOT_UI[slotKey];
    const prev = ScreenEffectCore.normalizeParticleColorSlot(prevSlot);
    if (!ui) return prev;
    return ScreenEffectCore.normalizeParticleColorSlot({
      color: document.getElementById(ui.color)?.value || prev.color,
      alpha: Number(document.getElementById(ui.alpha)?.value),
    });
  }

  function syncColorOverLifetimeToUi(colorOverLifetime) {
    const stops = ScreenEffectCore.normalizeColorStops(colorOverLifetime?.stops);
    const enabled = colorOverLifetime?.enabled !== false;
    const enabledEl = document.getElementById("particle-colorOverLifetime-enabled");
    if (enabledEl) enabledEl.checked = enabled;
    drawStartColorGradientThumb("particle-colorOverLifetime-gradient-thumb", stops);
    updateColorOverLifetimeUi({ enabled, stops });
  }

  function readColorOverLifetimeFromUi(prevColorOverLifetime) {
    const prevStops = ScreenEffectCore.normalizeColorStops(prevColorOverLifetime?.stops);
    return {
      enabled: document.getElementById("particle-colorOverLifetime-enabled")?.checked
        ?? !!prevColorOverLifetime?.enabled,
      stops: prevStops,
    };
  }

  function updateColorOverLifetimeUi(colorOverLifetime) {
    const enabled = colorOverLifetime?.enabled !== false;
    const wrap = document.getElementById("particle-colorOverLifetime-gradient-wrap");
    const editBtn = document.getElementById("btn-particle-colorOverLifetime-gradient");
    if (wrap) wrap.style.opacity = enabled ? "1" : "0.45";
    if (editBtn) editBtn.disabled = !enabled;
  }

  function ensureColorOverLifetimeModal() {
    if (colorOverLifetimeModal) return colorOverLifetimeModal;

    const modal = document.createElement("div");
    modal.className = "se-modal";
    modal.id = "particle-colorOverLifetime-gradient-modal";
    modal.hidden = true;
    modal.innerHTML = `
      <div class="se-modal-backdrop" data-action="close"></div>
      <div class="se-modal-panel" role="dialog" style="max-width: 520px;">
        <div class="se-modal-header">
          <h2 class="se-modal-title">Color over lifetime</h2>
          <button type="button" class="se-modal-close" data-action="close" title="关闭">×</button>
        </div>
        <div class="se-modal-body se-particle-gradient-editor-body">
          <ul class="se-particle-gradient-stop-list" id="particle-colorOverLifetime-gradient-stop-list"></ul>
          <button type="button" class="se-btn se-btn-sm" id="btn-particle-colorOverLifetime-gradient-add-stop">+ Add stop</button>
        </div>
        <div class="se-modal-footer" style="display:flex;gap:8px;justify-content:flex-end;padding:12px;">
          <button type="button" class="se-btn" data-action="close">Cancel</button>
          <button type="button" class="se-btn se-btn-primary" id="btn-particle-colorOverLifetime-gradient-apply">Apply</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    const close = () => {
      modal.hidden = true;
    };
    modal.querySelectorAll("[data-action='close']").forEach((el) => {
      el.addEventListener("click", close);
    });

    colorOverLifetimeModal = {
      modal,
      listEl: modal.querySelector("#particle-colorOverLifetime-gradient-stop-list"),
      close,
    };
    return colorOverLifetimeModal;
  }

  function renderColorOverLifetimeStopRows(stops) {
    const ui = ensureColorOverLifetimeModal();
    if (!ui.listEl) return;
    const list = ScreenEffectCore.normalizeColorStops(stops);
    ui.listEl.innerHTML = list.map((stop, index) => `
      <li class="se-particle-gradient-stop-item" data-index="${index}">
        <label class="se-field">t<input type="number" class="se-gradient-stop-t" min="0" max="1" step="0.01" value="${stop.t}"></label>
        <label class="se-field">Color<input type="color" class="se-gradient-stop-color" value="${stop.color}"></label>
        <label class="se-field">Alpha<input type="number" class="se-gradient-stop-alpha" min="0" max="1" step="0.01" value="${stop.alpha}"></label>
        <button type="button" class="se-btn se-btn-sm se-gradient-stop-remove" title="Remove">−</button>
      </li>
    `).join("");

    ui.listEl.querySelectorAll(".se-gradient-stop-remove").forEach((btn) => {
      btn.addEventListener("click", () => {
        const item = btn.closest(".se-particle-gradient-stop-item");
        const idx = Number(item?.dataset.index);
        if (!Number.isFinite(idx)) return;
        const next = list.filter((_, i) => i !== idx);
        renderColorOverLifetimeStopRows(
          next.length ? next : ScreenEffectCore.defaultStartColorGradientStops(),
        );
      });
    });
  }

  function readColorOverLifetimeStopRows() {
    const ui = ensureColorOverLifetimeModal();
    if (!ui.listEl) return ScreenEffectCore.defaultStartColorGradientStops();
    const stops = [];
    ui.listEl.querySelectorAll(".se-particle-gradient-stop-item").forEach((item) => {
      stops.push({
        t: Number(item.querySelector(".se-gradient-stop-t")?.value),
        color: item.querySelector(".se-gradient-stop-color")?.value,
        alpha: Number(item.querySelector(".se-gradient-stop-alpha")?.value),
      });
    });
    return ScreenEffectCore.normalizeColorStops(stops);
  }

  function openColorOverLifetimeEditor() {
    const p = ScreenEffectCore.normalizeParticleModule(effect.modules.particle);
    const ui = ensureColorOverLifetimeModal();
    renderColorOverLifetimeStopRows(p.colorOverLifetime.stops);
    ui.modal.hidden = false;
  }

  function applyColorOverLifetimeEditor() {
    syncEffectFromInspector();
    const prev = ScreenEffectCore.normalizeParticleModule(effect.modules.particle);
    effect.modules.particle = ScreenEffectCore.normalizeParticleModule({
      ...prev,
      colorOverLifetime: {
        ...readColorOverLifetimeFromUi(prev.colorOverLifetime),
        stops: readColorOverLifetimeStopRows(),
      },
    });
    ensureColorOverLifetimeModal().close();
    syncParticleToUi(effect.modules.particle);
    markDirty();
    renderPreview();
  }

  function bindColorOverLifetimeFields() {
    document.getElementById("btn-particle-colorOverLifetime-gradient")
      ?.addEventListener("click", openColorOverLifetimeEditor);
    ensureColorOverLifetimeModal();
    document.getElementById("btn-particle-colorOverLifetime-gradient-add-stop")
      ?.addEventListener("click", () => {
        const current = readColorOverLifetimeStopRows();
        current.push({ t: 1, color: "#ffffff", alpha: 1 });
        renderColorOverLifetimeStopRows(current);
      });
    document.getElementById("btn-particle-colorOverLifetime-gradient-apply")
      ?.addEventListener("click", applyColorOverLifetimeEditor);
  }

  function drawSizeOverLifetimeThumb(canvasId, curve) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    const list = ScreenEffectCore.normalizeSizeCurve(curve);
    for (let x = 0; x < w; x++) {
      const t = w <= 1 ? 0 : x / (w - 1);
      const scale = ScreenEffectCore.evaluateSizeCurve(list, t);
      const gray = Math.round(Math.min(1, scale / 10) * 255);
      ctx.fillStyle = `rgb(${gray}, ${gray}, ${gray})`;
      ctx.fillRect(x, 0, 1, h);
    }
  }

  function syncSizeOverLifetimeToUi(sizeOverLifetime) {
    const curve = ScreenEffectCore.normalizeSizeCurve(sizeOverLifetime?.curve);
    const enabled = !!sizeOverLifetime?.enabled;
    const enabledEl = document.getElementById("particle-sizeOverLifetime-enabled");
    if (enabledEl) enabledEl.checked = enabled;
    drawSizeOverLifetimeThumb("particle-sizeOverLifetime-curve-thumb", curve);
    updateSizeOverLifetimeUi({ enabled, curve });
  }

  function readSizeOverLifetimeFromUi(prevSizeOverLifetime) {
    const prevCurve = ScreenEffectCore.normalizeSizeCurve(prevSizeOverLifetime?.curve);
    return {
      enabled: document.getElementById("particle-sizeOverLifetime-enabled")?.checked
        ?? !!prevSizeOverLifetime?.enabled,
      curve: prevCurve,
    };
  }

  function updateSizeOverLifetimeUi(sizeOverLifetime) {
    const enabled = !!sizeOverLifetime?.enabled;
    const wrap = document.getElementById("particle-sizeOverLifetime-curve-wrap");
    const editBtn = document.getElementById("btn-particle-sizeOverLifetime-curve");
    if (wrap) wrap.style.opacity = enabled ? "1" : "0.45";
    if (editBtn) editBtn.disabled = !enabled;
  }

  function ensureSizeOverLifetimeModal() {
    if (sizeOverLifetimeModal) return sizeOverLifetimeModal;

    const modal = document.createElement("div");
    modal.className = "se-modal";
    modal.id = "particle-sizeOverLifetime-curve-modal";
    modal.hidden = true;
    modal.innerHTML = `
      <div class="se-modal-backdrop" data-action="close"></div>
      <div class="se-modal-panel" role="dialog" style="max-width: 520px;">
        <div class="se-modal-header">
          <h2 class="se-modal-title">Size over lifetime</h2>
          <button type="button" class="se-modal-close" data-action="close" title="关闭">×</button>
        </div>
        <div class="se-modal-body se-particle-gradient-editor-body">
          <ul class="se-particle-gradient-stop-list" id="particle-sizeOverLifetime-curve-point-list"></ul>
          <button type="button" class="se-btn se-btn-sm" id="btn-particle-sizeOverLifetime-curve-add-point">+ Add point</button>
        </div>
        <div class="se-modal-footer" style="display:flex;gap:8px;justify-content:flex-end;padding:12px;">
          <button type="button" class="se-btn" data-action="close">Cancel</button>
          <button type="button" class="se-btn se-btn-primary" id="btn-particle-sizeOverLifetime-curve-apply">Apply</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    const close = () => {
      modal.hidden = true;
    };
    modal.querySelectorAll("[data-action='close']").forEach((el) => {
      el.addEventListener("click", close);
    });

    sizeOverLifetimeModal = {
      modal,
      listEl: modal.querySelector("#particle-sizeOverLifetime-curve-point-list"),
      close,
    };
    return sizeOverLifetimeModal;
  }

  function renderSizeOverLifetimePointRows(curve) {
    const ui = ensureSizeOverLifetimeModal();
    if (!ui.listEl) return;
    const list = ScreenEffectCore.normalizeSizeCurve(curve);
    ui.listEl.innerHTML = list.map((point, index) => `
      <li class="se-particle-gradient-stop-item" data-index="${index}">
        <label class="se-field">t<input type="number" class="se-size-curve-t" min="0" max="1" step="0.01" value="${point.t}"></label>
        <label class="se-field">Scale<input type="number" class="se-size-curve-v" min="0" max="10" step="0.01" value="${point.v}"></label>
        <span></span>
        <button type="button" class="se-btn se-btn-sm se-size-curve-remove" title="Remove">−</button>
      </li>
    `).join("");

    ui.listEl.querySelectorAll(".se-size-curve-remove").forEach((btn) => {
      btn.addEventListener("click", () => {
        const item = btn.closest(".se-particle-gradient-stop-item");
        const idx = Number(item?.dataset.index);
        if (!Number.isFinite(idx)) return;
        const next = list.filter((_, i) => i !== idx);
        renderSizeOverLifetimePointRows(
          next.length ? next : ScreenEffectCore.normalizeSizeCurve([]),
        );
      });
    });
  }

  function readSizeOverLifetimePointRows() {
    const ui = ensureSizeOverLifetimeModal();
    if (!ui.listEl) return ScreenEffectCore.normalizeSizeCurve([]);
    const points = [];
    ui.listEl.querySelectorAll(".se-particle-gradient-stop-item").forEach((item) => {
      points.push({
        t: Number(item.querySelector(".se-size-curve-t")?.value),
        v: Number(item.querySelector(".se-size-curve-v")?.value),
      });
    });
    return ScreenEffectCore.normalizeSizeCurve(points);
  }

  function openSizeOverLifetimeEditor() {
    const p = ScreenEffectCore.normalizeParticleModule(effect.modules.particle);
    const ui = ensureSizeOverLifetimeModal();
    renderSizeOverLifetimePointRows(p.sizeOverLifetime.curve);
    ui.modal.hidden = false;
  }

  function applySizeOverLifetimeEditor() {
    syncEffectFromInspector();
    const prev = ScreenEffectCore.normalizeParticleModule(effect.modules.particle);
    effect.modules.particle = ScreenEffectCore.normalizeParticleModule({
      ...prev,
      sizeOverLifetime: {
        ...readSizeOverLifetimeFromUi(prev.sizeOverLifetime),
        curve: readSizeOverLifetimePointRows(),
      },
    });
    ensureSizeOverLifetimeModal().close();
    syncParticleToUi(effect.modules.particle);
    markDirty();
    renderPreview();
  }

  function bindSizeOverLifetimeFields() {
    document.getElementById("btn-particle-sizeOverLifetime-curve")
      ?.addEventListener("click", openSizeOverLifetimeEditor);
    ensureSizeOverLifetimeModal();
    document.getElementById("btn-particle-sizeOverLifetime-curve-add-point")
      ?.addEventListener("click", () => {
        const current = readSizeOverLifetimePointRows();
        current.push({ t: 1, v: 1 });
        renderSizeOverLifetimePointRows(current);
      });
    document.getElementById("btn-particle-sizeOverLifetime-curve-apply")
      ?.addEventListener("click", applySizeOverLifetimeEditor);
  }

  function drawRotationOverLifetimeThumb(canvasId, curve) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    const list = ScreenEffectCore.normalizeRotationCurve(curve);
    for (let x = 0; x < w; x++) {
      const t = w <= 1 ? 0 : x / (w - 1);
      const deg = ScreenEffectCore.evaluateRotationCurve(list, t);
      // -360°..360° 映射到灰度，128 表示 0°
      const gray = Math.round(((deg + 360) / 720) * 255);
      ctx.fillStyle = `rgb(${gray}, ${gray}, ${gray})`;
      ctx.fillRect(x, 0, 1, h);
    }
  }

  function syncRotationOverLifetimeToUi(rotationOverLifetime) {
    const curve = ScreenEffectCore.normalizeRotationCurve(rotationOverLifetime?.curve);
    const enabled = !!rotationOverLifetime?.enabled;
    const enabledEl = document.getElementById("particle-rotationOverLifetime-enabled");
    if (enabledEl) enabledEl.checked = enabled;
    drawRotationOverLifetimeThumb("particle-rotationOverLifetime-curve-thumb", curve);
    updateRotationOverLifetimeUi({ enabled, curve });
  }

  function readRotationOverLifetimeFromUi(prevRotationOverLifetime) {
    const prevCurve = ScreenEffectCore.normalizeRotationCurve(prevRotationOverLifetime?.curve);
    return {
      enabled: document.getElementById("particle-rotationOverLifetime-enabled")?.checked
        ?? !!prevRotationOverLifetime?.enabled,
      curve: prevCurve,
    };
  }

  function updateRotationOverLifetimeUi(rotationOverLifetime) {
    const enabled = !!rotationOverLifetime?.enabled;
    const wrap = document.getElementById("particle-rotationOverLifetime-curve-wrap");
    const editBtn = document.getElementById("btn-particle-rotationOverLifetime-curve");
    if (wrap) wrap.style.opacity = enabled ? "1" : "0.45";
    if (editBtn) editBtn.disabled = !enabled;
  }

  function ensureRotationOverLifetimeModal() {
    if (rotationOverLifetimeModal) return rotationOverLifetimeModal;

    const modal = document.createElement("div");
    modal.className = "se-modal";
    modal.id = "particle-rotationOverLifetime-curve-modal";
    modal.hidden = true;
    modal.innerHTML = `
      <div class="se-modal-backdrop" data-action="close"></div>
      <div class="se-modal-panel" role="dialog" style="max-width: 520px;">
        <div class="se-modal-header">
          <h2 class="se-modal-title">Rotation over lifetime</h2>
          <button type="button" class="se-modal-close" data-action="close" title="关闭">×</button>
        </div>
        <div class="se-modal-body se-particle-gradient-editor-body">
          <ul class="se-particle-gradient-stop-list" id="particle-rotationOverLifetime-curve-point-list"></ul>
          <button type="button" class="se-btn se-btn-sm" id="btn-particle-rotationOverLifetime-curve-add-point">+ Add point</button>
        </div>
        <div class="se-modal-footer" style="display:flex;gap:8px;justify-content:flex-end;padding:12px;">
          <button type="button" class="se-btn" data-action="close">Cancel</button>
          <button type="button" class="se-btn se-btn-primary" id="btn-particle-rotationOverLifetime-curve-apply">Apply</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    const close = () => {
      modal.hidden = true;
    };
    modal.querySelectorAll("[data-action='close']").forEach((el) => {
      el.addEventListener("click", close);
    });

    rotationOverLifetimeModal = {
      modal,
      listEl: modal.querySelector("#particle-rotationOverLifetime-curve-point-list"),
      close,
    };
    return rotationOverLifetimeModal;
  }

  function renderRotationOverLifetimePointRows(curve) {
    const ui = ensureRotationOverLifetimeModal();
    if (!ui.listEl) return;
    const list = ScreenEffectCore.normalizeRotationCurve(curve);
    ui.listEl.innerHTML = list.map((point, index) => `
      <li class="se-particle-gradient-stop-item" data-index="${index}">
        <label class="se-field">t<input type="number" class="se-rotation-curve-t" min="0" max="1" step="0.01" value="${point.t}"></label>
        <label class="se-field">Degrees<input type="number" class="se-rotation-curve-v" min="-360" max="360" step="1" value="${point.v}"></label>
        <span></span>
        <button type="button" class="se-btn se-btn-sm se-rotation-curve-remove" title="Remove">−</button>
      </li>
    `).join("");

    ui.listEl.querySelectorAll(".se-rotation-curve-remove").forEach((btn) => {
      btn.addEventListener("click", () => {
        const item = btn.closest(".se-particle-gradient-stop-item");
        const idx = Number(item?.dataset.index);
        if (!Number.isFinite(idx)) return;
        const next = list.filter((_, i) => i !== idx);
        renderRotationOverLifetimePointRows(
          next.length ? next : ScreenEffectCore.normalizeRotationCurve([]),
        );
      });
    });
  }

  function readRotationOverLifetimePointRows() {
    const ui = ensureRotationOverLifetimeModal();
    if (!ui.listEl) return ScreenEffectCore.normalizeRotationCurve([]);
    const points = [];
    ui.listEl.querySelectorAll(".se-particle-gradient-stop-item").forEach((item) => {
      points.push({
        t: Number(item.querySelector(".se-rotation-curve-t")?.value),
        v: Number(item.querySelector(".se-rotation-curve-v")?.value),
      });
    });
    return ScreenEffectCore.normalizeRotationCurve(points);
  }

  function openRotationOverLifetimeEditor() {
    const p = ScreenEffectCore.normalizeParticleModule(effect.modules.particle);
    const ui = ensureRotationOverLifetimeModal();
    renderRotationOverLifetimePointRows(p.rotationOverLifetime.curve);
    ui.modal.hidden = false;
  }

  function applyRotationOverLifetimeEditor() {
    syncEffectFromInspector();
    const prev = ScreenEffectCore.normalizeParticleModule(effect.modules.particle);
    effect.modules.particle = ScreenEffectCore.normalizeParticleModule({
      ...prev,
      rotationOverLifetime: {
        ...readRotationOverLifetimeFromUi(prev.rotationOverLifetime),
        curve: readRotationOverLifetimePointRows(),
      },
    });
    ensureRotationOverLifetimeModal().close();
    syncParticleToUi(effect.modules.particle);
    markDirty();
    renderPreview();
  }

  function bindRotationOverLifetimeFields() {
    document.getElementById("btn-particle-rotationOverLifetime-curve")
      ?.addEventListener("click", openRotationOverLifetimeEditor);
    ensureRotationOverLifetimeModal();
    document.getElementById("btn-particle-rotationOverLifetime-curve-add-point")
      ?.addEventListener("click", () => {
        const current = readRotationOverLifetimePointRows();
        current.push({ t: 1, v: 0 });
        renderRotationOverLifetimePointRows(current);
      });
    document.getElementById("btn-particle-rotationOverLifetime-curve-apply")
      ?.addEventListener("click", applyRotationOverLifetimeEditor);
  }

  function syncUvAnimationToUi(uvAnimation) {
    const uv = ScreenEffectCore.normalizeUvAnimation(uvAnimation);
    const setVal = (id, value) => {
      const el = document.getElementById(id);
      if (el) el.value = String(value ?? "");
    };
    const setCheck = (id, checked) => {
      const el = document.getElementById(id);
      if (el) el.checked = !!checked;
    };
    setCheck("particle-uvAnimation-enabled", uv.enabled);
    setVal("particle-uvAnimation-tilesX", uv.tilesX);
    setVal("particle-uvAnimation-tilesY", uv.tilesY);
    setVal("particle-uvAnimation-animation", uv.animation);
    setVal("particle-uvAnimation-cycle", uv.cycle);
    syncParticleDistToUi("frameOverTime", uv.frameOverTime);
    syncParticleDistToUi("startFrame", uv.startFrame);
    updateParticleDistModeUi("frameOverTime", uv.frameOverTime);
    updateParticleDistModeUi("startFrame", uv.startFrame);
    updateUvAnimationUi(uv);
  }

  function readUvAnimationFromUi(prevUvAnimation) {
    const prev = ScreenEffectCore.normalizeUvAnimation(prevUvAnimation);
    return ScreenEffectCore.normalizeUvAnimation({
      enabled: document.getElementById("particle-uvAnimation-enabled")?.checked ?? prev.enabled,
      tilesX: Number(document.getElementById("particle-uvAnimation-tilesX")?.value),
      tilesY: Number(document.getElementById("particle-uvAnimation-tilesY")?.value),
      animation: document.getElementById("particle-uvAnimation-animation")?.value || prev.animation,
      frameOverTime: readParticleDistFromUi("frameOverTime", prev.frameOverTime),
      startFrame: readParticleDistFromUi("startFrame", prev.startFrame),
      cycle: Number(document.getElementById("particle-uvAnimation-cycle")?.value),
    });
  }

  function updateUvAnimationUi(uvAnimation) {
    const enabled = !!uvAnimation?.enabled;
    const wrap = document.getElementById("particle-uvAnimation-fields");
    if (wrap) wrap.style.opacity = enabled ? "1" : "0.45";
    for (const fieldKey of PARTICLE_UV_DIST_FIELD_KEYS) {
      const prefix = `particle-${fieldKey}`;
      const constantInput = document.getElementById(prefix);
      const modeTrigger = document.getElementById(`btn-${prefix}-mode`);
      ["-min", "-max"].forEach((suffix) => {
        const el = document.getElementById(`${prefix}${suffix}`);
        if (el) el.disabled = !enabled;
      });
      if (constantInput) constantInput.disabled = !enabled;
      if (modeTrigger) modeTrigger.disabled = !enabled;
      const curveBtns = [
        PARTICLE_DIST_CURVE_UI[fieldKey]?.singleBtn,
        PARTICLE_DIST_CURVE_UI[fieldKey]?.minBtn,
        PARTICLE_DIST_CURVE_UI[fieldKey]?.maxBtn,
      ];
      for (const btnId of curveBtns) {
        const btn = btnId ? document.getElementById(btnId) : null;
        if (btn) btn.disabled = !enabled;
      }
    }
    const tilesX = document.getElementById("particle-uvAnimation-tilesX");
    const tilesY = document.getElementById("particle-uvAnimation-tilesY");
    const animation = document.getElementById("particle-uvAnimation-animation");
    const cycle = document.getElementById("particle-uvAnimation-cycle");
    if (tilesX) tilesX.disabled = !enabled;
    if (tilesY) tilesY.disabled = !enabled;
    if (animation) animation.disabled = !enabled;
    if (cycle) cycle.disabled = !enabled;
  }

  function syncTrailsToUi(trails) {
    const t = ScreenEffectCore.normalizeTrails(trails);
    const setVal = (id, value) => {
      const el = document.getElementById(id);
      if (el) el.value = String(value ?? "");
    };
    const setCheck = (id, checked) => {
      const el = document.getElementById(id);
      if (el) el.checked = !!checked;
    };
    setCheck("particle-trails-enabled", t.enabled);
    setVal("particle-trails-lifetime", t.lifetime);
    setVal("particle-trails-minVertexDistance", t.minVertexDistance);
    setVal("particle-trails-widthRatio", t.widthRatio);
    setCheck("particle-trails-inheritParticleColor", t.inheritParticleColor);
    setVal("particle-trails-color-color", t.color.color);
    setVal("particle-trails-color-alpha", t.color.alpha);
    const alphaVal = document.getElementById("particle-trails-color-alpha-val");
    if (alphaVal) alphaVal.textContent = String(t.color.alpha);
    updateTrailsUi(t);
  }

  function readTrailsFromUi(prevTrails) {
    const prev = ScreenEffectCore.normalizeTrails(prevTrails);
    return ScreenEffectCore.normalizeTrails({
      enabled: document.getElementById("particle-trails-enabled")?.checked ?? prev.enabled,
      lifetime: Number(document.getElementById("particle-trails-lifetime")?.value),
      minVertexDistance: Number(document.getElementById("particle-trails-minVertexDistance")?.value),
      widthRatio: Number(document.getElementById("particle-trails-widthRatio")?.value),
      inheritParticleColor: document.getElementById("particle-trails-inheritParticleColor")?.checked
        ?? prev.inheritParticleColor,
      color: {
        color: document.getElementById("particle-trails-color-color")?.value || prev.color.color,
        alpha: Number(document.getElementById("particle-trails-color-alpha")?.value),
      },
    });
  }

  function updateTrailsUi(trails) {
    const t = ScreenEffectCore.normalizeTrails(trails);
    const enabled = t.enabled;
    const wrap = document.getElementById("particle-trails-fields");
    if (wrap) wrap.style.opacity = enabled ? "1" : "0.45";
    for (const id of [
      "particle-trails-lifetime",
      "particle-trails-minVertexDistance",
      "particle-trails-widthRatio",
      "particle-trails-inheritParticleColor",
      "particle-trails-color-color",
      "particle-trails-color-alpha",
    ]) {
      const el = document.getElementById(id);
      if (el) el.disabled = !enabled;
    }
    const inherit = t.inheritParticleColor;
    const colorWrap = document.getElementById("particle-trails-color-wrap");
    if (colorWrap) {
      colorWrap.hidden = inherit;
      colorWrap.style.opacity = enabled ? "1" : "0.45";
    }
    const inheritEl = document.getElementById("particle-trails-inheritParticleColor");
    if (inheritEl) inheritEl.disabled = !enabled;
  }

  function drawStartColorGradientThumb(canvasId, stops) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    const list = ScreenEffectCore.normalizeColorStops(stops);
    for (let x = 0; x < w; x++) {
      const t = w <= 1 ? 0 : x / (w - 1);
      const sample = ScreenEffectCore.evaluateColorStops(list, t);
      const rgb = ScreenEffectCore.hexToRgb(sample.color);
      ctx.fillStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${sample.alpha})`;
      ctx.fillRect(x, 0, 1, h);
    }
  }

  function syncParticleStartColorToUi(startColor) {
    const norm = ScreenEffectCore.normalizeParticleStartColor(startColor);
    const modeSelect = document.getElementById("particle-startColor-mode");
    if (modeSelect) modeSelect.value = norm.mode;
    syncParticleStartColorModeMenu(norm);
    updateParticleStartColorModeUi(norm);
    syncParticleColorSlotToUi("color", norm.color);
    syncParticleColorSlotToUi("colorMin", norm.colorMin);
    syncParticleColorSlotToUi("colorMax", norm.colorMax);
    drawStartColorGradientThumb(START_COLOR_GRADIENT_UI.gradient.thumb, norm.gradient);
    drawStartColorGradientThumb(START_COLOR_GRADIENT_UI.gradientMin.thumb, norm.gradientMin);
    drawStartColorGradientThumb(START_COLOR_GRADIENT_UI.gradientMax.thumb, norm.gradientMax);
  }

  function readParticleStartColorFromUi(prevStartColor) {
    const prev = ScreenEffectCore.normalizeParticleStartColor(prevStartColor);
    return ScreenEffectCore.normalizeParticleStartColor({
      mode: document.getElementById("particle-startColor-mode")?.value || prev.mode,
      color: readParticleColorSlotFromUi("color", prev.color),
      colorMin: readParticleColorSlotFromUi("colorMin", prev.colorMin),
      colorMax: readParticleColorSlotFromUi("colorMax", prev.colorMax),
      gradient: prev.gradient,
      gradientMin: prev.gradientMin,
      gradientMax: prev.gradientMax,
    });
  }

  function closeParticleStartColorModeMenu() {
    const panel = document.getElementById("particle-startColor-mode-panel");
    const trigger = document.getElementById("btn-particle-startColor-mode");
    if (panel) panel.hidden = true;
    if (trigger) trigger.setAttribute("aria-expanded", "false");
  }

  function toggleParticleStartColorModeMenu(forceOpen) {
    const panel = document.getElementById("particle-startColor-mode-panel");
    const trigger = document.getElementById("btn-particle-startColor-mode");
    if (!panel || !trigger) return;
    const willOpen = typeof forceOpen === "boolean" ? forceOpen : panel.hidden;
    panel.hidden = !willOpen;
    trigger.setAttribute("aria-expanded", willOpen ? "true" : "false");
  }

  function syncParticleStartColorModeMenu(startColor) {
    const norm = ScreenEffectCore.normalizeParticleStartColor(startColor);
    const label = document.getElementById("particle-startColor-mode-label");
    if (label) label.textContent = START_COLOR_MODE_LABELS[norm.mode] || "Color";
    document.querySelectorAll("#particle-startColor-mode-panel .se-mini-menu-item").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.colorMode === norm.mode);
      btn.setAttribute("aria-checked", btn.dataset.colorMode === norm.mode ? "true" : "false");
    });
  }

  function updateParticleStartColorModeUi(startColor) {
    const norm = ScreenEffectCore.normalizeParticleStartColor(startColor);
    const isColor = norm.mode === ScreenEffectCore.START_COLOR_MODE_COLOR;
    const isRandom = norm.mode === ScreenEffectCore.START_COLOR_MODE_RANDOM_COLOR;
    const isGradient = norm.mode === ScreenEffectCore.START_COLOR_MODE_GRADIENT;
    const isRandomGradient = norm.mode === ScreenEffectCore.START_COLOR_MODE_RANDOM_GRADIENT;
    const colorWrap = document.getElementById("particle-startColor-color-wrap");
    const randomWrap = document.getElementById("particle-startColor-randomColor-wrap");
    const gradientWrap = document.getElementById("particle-startColor-gradient-wrap");
    const randomGradientWrap = document.getElementById("particle-startColor-randomGradient-wrap");
    if (colorWrap) colorWrap.hidden = !isColor;
    if (randomWrap) randomWrap.hidden = !isRandom;
    if (gradientWrap) gradientWrap.hidden = !isGradient;
    if (randomGradientWrap) randomGradientWrap.hidden = !isRandomGradient;
  }

  function bindParticleStartColorModeMenu() {
    const trigger = document.getElementById("btn-particle-startColor-mode");
    const panel = document.getElementById("particle-startColor-mode-panel");
    if (!trigger || !panel) return;

    trigger.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleParticleStartColorModeMenu();
    });

    panel.querySelectorAll(".se-mini-menu-item").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const select = document.getElementById("particle-startColor-mode");
        if (!select || !btn.dataset.colorMode) return;
        select.value = btn.dataset.colorMode;
        closeParticleStartColorModeMenu();
        onParticleStartColorModeChange();
      });
    });

    document.addEventListener("click", (e) => {
      if (e.target.closest("#particle-startColor-mode-menu-root")) return;
      closeParticleStartColorModeMenu();
    });
  }

  function onParticleStartColorModeChange() {
    syncEffectFromInspector();
    const p = ScreenEffectCore.normalizeParticleModule(effect.modules.particle);
    const active = ScreenEffectCore.getActiveParticleEmitter(p);
    if (!active) return;
    const nextStartColor = readParticleStartColorFromUi(active.main.startColor);
    replaceActiveEmitterInParticle(ScreenEffectCore.normalizeParticleEmitter({
      ...active,
      main: {
        ...active.main,
        startColor: nextStartColor,
      },
    }, 1));
    syncParticleToUi(effect.modules.particle);
    markDirty();
  }

  function ensureStartColorGradientModal() {
    if (startColorGradientModal) return startColorGradientModal;

    const modal = document.createElement("div");
    modal.className = "se-modal";
    modal.id = "particle-startColor-gradient-modal";
    modal.hidden = true;
    modal.innerHTML = `
      <div class="se-modal-backdrop" data-action="close"></div>
      <div class="se-modal-panel" role="dialog" style="max-width: 520px;">
        <div class="se-modal-header">
          <h2 class="se-modal-title" id="particle-startColor-gradient-modal-title">Edit Gradient</h2>
          <button type="button" class="se-modal-close" data-action="close" title="关闭">×</button>
        </div>
        <div class="se-modal-body se-particle-gradient-editor-body">
          <ul class="se-particle-gradient-stop-list" id="particle-startColor-gradient-stop-list"></ul>
          <button type="button" class="se-btn se-btn-sm" id="btn-particle-startColor-gradient-add-stop">+ Add stop</button>
        </div>
        <div class="se-modal-footer" style="display:flex;gap:8px;justify-content:flex-end;padding:12px;">
          <button type="button" class="se-btn" data-action="close">Cancel</button>
          <button type="button" class="se-btn se-btn-primary" id="btn-particle-startColor-gradient-apply">Apply</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    const close = () => {
      modal.hidden = true;
      startColorGradientEditKey = null;
    };
    modal.querySelectorAll("[data-action='close']").forEach((el) => {
      el.addEventListener("click", close);
    });

    startColorGradientModal = {
      modal,
      listEl: modal.querySelector("#particle-startColor-gradient-stop-list"),
      titleEl: modal.querySelector("#particle-startColor-gradient-modal-title"),
      close,
    };
    return startColorGradientModal;
  }

  function renderStartColorGradientStopRows(stops) {
    const ui = ensureStartColorGradientModal();
    if (!ui.listEl) return;
    const list = ScreenEffectCore.normalizeColorStops(stops);
    ui.listEl.innerHTML = list.map((stop, index) => `
      <li class="se-particle-gradient-stop-item" data-index="${index}">
        <label class="se-field">t<input type="number" class="se-gradient-stop-t" min="0" max="1" step="0.01" value="${stop.t}"></label>
        <label class="se-field">Color<input type="color" class="se-gradient-stop-color" value="${stop.color}"></label>
        <label class="se-field">Alpha<input type="number" class="se-gradient-stop-alpha" min="0" max="1" step="0.01" value="${stop.alpha}"></label>
        <button type="button" class="se-btn se-btn-sm se-gradient-stop-remove" title="Remove">−</button>
      </li>
    `).join("");

    ui.listEl.querySelectorAll(".se-gradient-stop-remove").forEach((btn) => {
      btn.addEventListener("click", () => {
        const item = btn.closest(".se-particle-gradient-stop-item");
        const idx = Number(item?.dataset.index);
        if (!Number.isFinite(idx)) return;
        const next = list.filter((_, i) => i !== idx);
        renderStartColorGradientStopRows(next.length ? next : ScreenEffectCore.defaultStartColorGradientStops());
      });
    });
  }

  function readStartColorGradientStopRows() {
    const ui = ensureStartColorGradientModal();
    if (!ui.listEl) return ScreenEffectCore.defaultStartColorGradientStops();
    const stops = [];
    ui.listEl.querySelectorAll(".se-particle-gradient-stop-item").forEach((item) => {
      stops.push({
        t: Number(item.querySelector(".se-gradient-stop-t")?.value),
        color: item.querySelector(".se-gradient-stop-color")?.value,
        alpha: Number(item.querySelector(".se-gradient-stop-alpha")?.value),
      });
    });
    return ScreenEffectCore.normalizeColorStops(stops);
  }

  function openStartColorGradientEditor(gradientKey) {
    const active = ScreenEffectCore.getActiveParticleEmitter(effect.modules.particle);
    if (!active) return;
    const norm = ScreenEffectCore.normalizeParticleStartColor(active.main.startColor);
    const ui = ensureStartColorGradientModal();
    startColorGradientEditKey = gradientKey;
    const titles = {
      gradient: "Start Color Gradient",
      gradientMin: "Start Color Min Gradient",
      gradientMax: "Start Color Max Gradient",
    };
    if (ui.titleEl) ui.titleEl.textContent = titles[gradientKey] || "Edit Gradient";
    renderStartColorGradientStopRows(norm[gradientKey]);
    ui.modal.hidden = false;
  }

  function applyStartColorGradientEditor() {
    if (!startColorGradientEditKey) return;
    const p = ScreenEffectCore.normalizeParticleModule(effect.modules.particle);
    const active = ScreenEffectCore.getActiveParticleEmitter(p);
    if (!active) return;
    const nextStops = readStartColorGradientStopRows();
    const nextStartColor = ScreenEffectCore.normalizeParticleStartColor({
      ...readParticleStartColorFromUi(active.main.startColor),
      [startColorGradientEditKey]: nextStops,
    });
    replaceActiveEmitterInParticle(ScreenEffectCore.normalizeParticleEmitter({
      ...active,
      main: {
        ...active.main,
        startColor: nextStartColor,
      },
    }, 1));
    ensureStartColorGradientModal().close();
    syncParticleToUi(effect.modules.particle);
    markDirty();
    renderPreview();
  }

  function bindParticleStartColorFields() {
    bindParticleStartColorModeMenu();
    const modeSelect = document.getElementById("particle-startColor-mode");
    if (modeSelect) modeSelect.addEventListener("change", onParticleStartColorModeChange);

    const slotHandler = () => {
      syncEffectFromInspector();
      markDirty();
    };
    for (const ui of Object.values(START_COLOR_SLOT_UI)) {
      document.getElementById(ui.color)?.addEventListener("input", slotHandler);
      document.getElementById(ui.alpha)?.addEventListener("input", () => {
        const valEl = document.getElementById(ui.alphaVal);
        const alphaEl = document.getElementById(ui.alpha);
        if (valEl && alphaEl) valEl.textContent = Number(alphaEl.value).toFixed(2);
        slotHandler();
      });
    }

    for (const [key, ui] of Object.entries(START_COLOR_GRADIENT_UI)) {
      document.getElementById(ui.btn)?.addEventListener("click", () => openStartColorGradientEditor(key));
    }

    const gradientModal = ensureStartColorGradientModal();
    document.getElementById("btn-particle-startColor-gradient-add-stop")
      ?.addEventListener("click", () => {
        const current = readStartColorGradientStopRows();
        current.push({ t: 1, color: "#ffffff", alpha: 1 });
        renderStartColorGradientStopRows(current);
      });
    document.getElementById("btn-particle-startColor-gradient-apply")
      ?.addEventListener("click", applyStartColorGradientEditor);
  }

  function syncParticleDistToUi(fieldKey, dist) {
    const norm = ScreenEffectCore.normalizeParticleDistribution(dist, fieldKey);
    const prefix = `particle-${fieldKey}`;
    const setVal = (id, value) => {
      const el = document.getElementById(id);
      if (el) el.value = String(value ?? "");
    };
    setVal(prefix, norm.constant);
    setVal(`${prefix}-mode`, norm.mode);
    setVal(`${prefix}-min`, norm.min);
    setVal(`${prefix}-max`, norm.max);
  }

  function readParticleDistFromUi(fieldKey, prevDist) {
    const prefix = `particle-${fieldKey}`;
    const prev = ScreenEffectCore.normalizeParticleDistribution(prevDist, fieldKey);
    return ScreenEffectCore.normalizeParticleDistribution({
      mode: document.getElementById(`${prefix}-mode`)?.value || prev.mode,
      constant: Number(document.getElementById(prefix)?.value),
      min: Number(document.getElementById(`${prefix}-min`)?.value),
      max: Number(document.getElementById(`${prefix}-max`)?.value),
      curve: prev.curve,
      curveMax: prev.curveMax,
    }, fieldKey);
  }

  function updateParticleDistModeUi(fieldKey, dist) {
    const norm = ScreenEffectCore.normalizeParticleDistribution(dist, fieldKey);
    const isConstant = norm.mode === ScreenEffectCore.DISTRIBUTION_MODE_CONSTANT;
    const isRandom = norm.mode === ScreenEffectCore.DISTRIBUTION_MODE_RANDOM_CONSTANT;
    const isCurve = norm.mode === ScreenEffectCore.DISTRIBUTION_MODE_CURVE;
    const isRandomCurve = norm.mode === ScreenEffectCore.DISTRIBUTION_MODE_RANDOM_CURVE;
    const prefix = `particle-${fieldKey}`;

    const constantInput = document.getElementById(prefix);
    const randomWrap = document.getElementById(`${prefix}-random-wrap`);
    const curveWrap = document.getElementById(`${prefix}-curve-wrap`);
    const randomCurveWrap = document.getElementById(`${prefix}-randomCurve-wrap`);
    if (constantInput) constantInput.hidden = !isConstant;
    if (randomWrap) randomWrap.hidden = !isRandom;
    if (curveWrap) curveWrap.hidden = !isCurve;
    if (randomCurveWrap) randomCurveWrap.hidden = !isRandomCurve;

    updateParticleDistCurveThumb(fieldKey, norm);
    syncParticleDistModeMenu(fieldKey, norm);
  }

  function closeParticleDistModeMenu(fieldKey) {
    const panel = document.getElementById(`particle-${fieldKey}-mode-panel`);
    const trigger = document.getElementById(`btn-particle-${fieldKey}-mode`);
    if (panel) panel.hidden = true;
    if (trigger) trigger.setAttribute("aria-expanded", "false");
  }

  function toggleParticleDistModeMenu(fieldKey, forceOpen) {
    const panel = document.getElementById(`particle-${fieldKey}-mode-panel`);
    const trigger = document.getElementById(`btn-particle-${fieldKey}-mode`);
    if (!panel || !trigger) return;
    const willOpen = typeof forceOpen === "boolean" ? forceOpen : panel.hidden;
    panel.hidden = !willOpen;
    trigger.setAttribute("aria-expanded", willOpen ? "true" : "false");
  }

  function syncParticleDistModeMenu(fieldKey, dist) {
    const norm = ScreenEffectCore.normalizeParticleDistribution(dist, fieldKey);
    const select = document.getElementById(`particle-${fieldKey}-mode`);
    if (select) select.value = norm.mode;
    document.querySelectorAll(`#particle-${fieldKey}-mode-panel .se-mini-menu-item`).forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.mode === norm.mode);
      btn.setAttribute("aria-checked", btn.dataset.mode === norm.mode ? "true" : "false");
    });
  }

  function bindParticleDistMenus() {
    for (const fieldKey of ALL_PARTICLE_DIST_FIELD_KEYS) {
      const trigger = document.getElementById(`btn-particle-${fieldKey}-mode`);
      const panel = document.getElementById(`particle-${fieldKey}-mode-panel`);
      if (!trigger || !panel) continue;

      trigger.addEventListener("click", (e) => {
        e.stopPropagation();
        toggleParticleDistModeMenu(fieldKey);
      });

      panel.querySelectorAll(".se-mini-menu-item").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          const select = document.getElementById(`particle-${fieldKey}-mode`);
          if (!select || !btn.dataset.mode) return;
          select.value = btn.dataset.mode;
          closeParticleDistModeMenu(fieldKey);
          onParticleDistModeChange(fieldKey);
        });
      });
    }

    document.addEventListener("click", (e) => {
      for (const fieldKey of ALL_PARTICLE_DIST_FIELD_KEYS) {
        if (e.target.closest(`#particle-${fieldKey}-mode-menu-root`)) return;
        closeParticleDistModeMenu(fieldKey);
      }
    });
  }

  function updateParticleDistCurveThumb(fieldKey, dist) {
    const norm = ScreenEffectCore.normalizeParticleDistribution(dist, fieldKey);
    const spec = ScreenEffectCore.PARTICLE_DIST_SPECS[fieldKey];
    const ui = PARTICLE_DIST_CURVE_UI[fieldKey];
    const drawThumb = (canvasId, curve) => {
      const canvas = document.getElementById(canvasId);
      if (!canvas || typeof CurveEditor === "undefined" || !CurveEditor.drawThumbnail) return;
      CurveEditor.drawThumbnail(canvas, {
        curve,
        duration: ScreenEffectCore.DISTRIBUTION_CURVE_DURATION,
        min: spec.min,
        max: spec.max,
      });
    };

    if (norm.mode === ScreenEffectCore.DISTRIBUTION_MODE_CURVE) {
      drawThumb(ui.singleThumb, norm.curve);
      return;
    }
    if (norm.mode === ScreenEffectCore.DISTRIBUTION_MODE_RANDOM_CURVE) {
      drawThumb(ui.minThumb, norm.curve);
      drawThumb(ui.maxThumb, norm.curveMax);
    }
  }

  function onParticleDistModeChange(fieldKey) {
    const p = ScreenEffectCore.normalizeParticleModule(effect.modules.particle);
    if (isUvDistFieldKey(fieldKey)) {
      const prevDist = getParticleDistRef(null, fieldKey);
      const prev = ScreenEffectCore.normalizeParticleDistribution(prevDist, fieldKey);
      const mode = document.getElementById(`particle-${fieldKey}-mode`)?.value
        || ScreenEffectCore.DISTRIBUTION_MODE_CONSTANT;
      let next = readParticleDistFromUi(fieldKey, prevDist);
      next.mode = mode;

      if (mode === ScreenEffectCore.DISTRIBUTION_MODE_CURVE && prev.mode !== ScreenEffectCore.DISTRIBUTION_MODE_CURVE) {
        next.curve = ScreenEffectCore.defaultParticleDistributionCurve(fieldKey, next.min, next.max);
      }
      if (mode === ScreenEffectCore.DISTRIBUTION_MODE_RANDOM_CURVE && prev.mode !== ScreenEffectCore.DISTRIBUTION_MODE_RANDOM_CURVE) {
        const mid = (next.min + next.max) / 2;
        next.curve = ScreenEffectCore.defaultParticleDistributionCurve(fieldKey, next.min, mid);
        next.curveMax = ScreenEffectCore.defaultParticleDistributionCurve(fieldKey, mid, next.max);
      }
      if (mode === ScreenEffectCore.DISTRIBUTION_MODE_CONSTANT) {
        const constant = Number(document.getElementById(`particle-${fieldKey}`)?.value);
        if (Number.isFinite(constant)) {
          next.constant = constant;
          next.min = constant;
          next.max = constant;
        }
      }

      const nextDist = ScreenEffectCore.normalizeParticleDistribution(next, fieldKey);
      replaceParticleModule(applyParticleDistUpdate(null, fieldKey, nextDist));
      syncParticleToUi(effect.modules.particle);
      markDirty();
      return;
    }

    const active = ScreenEffectCore.getActiveParticleEmitter(p);
    if (!active) return;
    const prevDist = getParticleDistRef(active, fieldKey);
    const prev = ScreenEffectCore.normalizeParticleDistribution(prevDist, fieldKey);
    const mode = document.getElementById(`particle-${fieldKey}-mode`)?.value
      || ScreenEffectCore.DISTRIBUTION_MODE_CONSTANT;
    let next = readParticleDistFromUi(fieldKey, prevDist);
    next.mode = mode;

    if (mode === ScreenEffectCore.DISTRIBUTION_MODE_CURVE && prev.mode !== ScreenEffectCore.DISTRIBUTION_MODE_CURVE) {
      next.curve = ScreenEffectCore.defaultParticleDistributionCurve(fieldKey, next.min, next.max);
    }
    if (mode === ScreenEffectCore.DISTRIBUTION_MODE_RANDOM_CURVE && prev.mode !== ScreenEffectCore.DISTRIBUTION_MODE_RANDOM_CURVE) {
      const mid = (next.min + next.max) / 2;
      next.curve = ScreenEffectCore.defaultParticleDistributionCurve(fieldKey, next.min, mid);
      next.curveMax = ScreenEffectCore.defaultParticleDistributionCurve(fieldKey, mid, next.max);
    }
    if (mode === ScreenEffectCore.DISTRIBUTION_MODE_CONSTANT) {
      const constant = Number(document.getElementById(`particle-${fieldKey}`)?.value);
      if (Number.isFinite(constant)) {
        next.constant = constant;
        next.min = constant;
        next.max = constant;
      }
    }

    const nextDist = ScreenEffectCore.normalizeParticleDistribution(next, fieldKey);
    replaceActiveEmitterInParticle(ScreenEffectCore.normalizeParticleEmitter(
      applyParticleDistUpdate(active, fieldKey, nextDist),
      1,
    ));
    syncParticleToUi(effect.modules.particle);
    markDirty();
  }

  function openParticleDistCurveEditor(fieldKey, which = "single") {
    syncEffectFromInspector();
    const p = ScreenEffectCore.normalizeParticleModule(effect.modules.particle);
    const active = ScreenEffectCore.getActiveParticleEmitter(p);
    if (!isUvDistFieldKey(fieldKey) && !active) return;
    const dist = ScreenEffectCore.normalizeParticleDistribution(
      getParticleDistRef(active, fieldKey),
      fieldKey,
    );
    const isCurve = dist.mode === ScreenEffectCore.DISTRIBUTION_MODE_CURVE;
    const isRandomCurve = dist.mode === ScreenEffectCore.DISTRIBUTION_MODE_RANDOM_CURVE;
    if (which === "single" && !isCurve) {
      setStatus(`Set ${fieldKey} to Curve first`);
      return;
    }
    if ((which === "min" || which === "max") && !isRandomCurve) {
      setStatus(`Set ${fieldKey} to RandomCurve first`);
      return;
    }
    if (typeof CurveEditor === "undefined") return;
    if (!curveModal) curveModal = CurveEditor.createModal();

    const spec = ScreenEffectCore.PARTICLE_DIST_SPECS[fieldKey];
    const ui = PARTICLE_DIST_CURVE_UI[fieldKey];
    const duration = ScreenEffectCore.DISTRIBUTION_CURVE_DURATION;
    const existing = which === "max" ? dist.curveMax : dist.curve;
    const startValue = which === "max" ? (dist.min + dist.max) / 2 : dist.min;
    const endValue = which === "min" ? (dist.min + dist.max) / 2 : dist.max;
    const curve = typeof CurveEval !== "undefined"
      ? CurveEval.normalizeParamCurve(
        existing || ScreenEffectCore.defaultParticleDistributionCurve(fieldKey, startValue, endValue),
        { min: spec.min, max: spec.max, duration, startValue, endValue },
      )
      : (existing || ScreenEffectCore.defaultParticleDistributionCurve(fieldKey, startValue, endValue));

    curveModal.open({
      label: ui.curveLabel,
      title: which === "max"
        ? `${ui.curveTitle} Max Curve`
        : (which === "min" ? `${ui.curveTitle} Min Curve` : `${ui.curveTitle} Curve`),
      duration,
      min: spec.min,
      max: spec.max,
      startValue,
      endValue,
      curve,
      onApply: (result) => {
        const nextCurve = result
          ? (typeof CurveEval !== "undefined"
            ? CurveEval.normalizeParamCurve(result, { min: spec.min, max: spec.max, duration, startValue, endValue })
            : result)
          : ScreenEffectCore.defaultParticleDistributionCurve(fieldKey, startValue, endValue);
        const nextDist = { ...getParticleDistRef(active, fieldKey) };
        if (which === "max") nextDist.curveMax = nextCurve;
        else nextDist.curve = nextCurve;

        if (isUvDistFieldKey(fieldKey)) {
          replaceParticleModule(applyParticleDistUpdate(null, fieldKey,
            ScreenEffectCore.normalizeParticleDistribution(nextDist, fieldKey)));
        } else {
          replaceActiveEmitterInParticle(ScreenEffectCore.normalizeParticleEmitter(
            applyParticleDistUpdate(
              active,
              fieldKey,
              ScreenEffectCore.normalizeParticleDistribution(nextDist, fieldKey),
            ),
            1,
          ));
        }
        syncParticleToUi(effect.modules.particle);
        markDirty();
        renderPreview();
      },
    });
  }

  function updateParticleForceUi(forceOverLifetime) {
    const norm = ScreenEffectCore.normalizeForceOverLifetime(forceOverLifetime);
    const enabled = norm.enabled;
    const foldBody = document.getElementById("particle-force-fields");
    if (foldBody) foldBody.style.opacity = enabled ? "1" : "0.45";
    for (const fieldKey of PARTICLE_FORCE_DIST_FIELD_KEYS) {
      const prefix = `particle-${fieldKey}`;
      const constantInput = document.getElementById(prefix);
      const modeTrigger = document.getElementById(`btn-${prefix}-mode`);
      ["-min", "-max"].forEach((suffix) => {
        const el = document.getElementById(`${prefix}${suffix}`);
        if (el) el.disabled = !enabled;
      });
      if (constantInput) constantInput.disabled = !enabled;
      if (modeTrigger) modeTrigger.disabled = !enabled;
      const curveBtns = [
        PARTICLE_DIST_CURVE_UI[fieldKey]?.singleBtn,
        PARTICLE_DIST_CURVE_UI[fieldKey]?.minBtn,
        PARTICLE_DIST_CURVE_UI[fieldKey]?.maxBtn,
      ];
      for (const btnId of curveBtns) {
        const btn = btnId ? document.getElementById(btnId) : null;
        if (btn) btn.disabled = !enabled;
      }
    }
  }

  function updateParticleNoiseUi(noise) {
    const norm = ScreenEffectCore.normalizeParticleNoise(noise);
    const enabled = norm.enabled;
    const foldBody = document.getElementById("particle-noise-fields");
    if (foldBody) foldBody.style.opacity = enabled ? "1" : "0.45";
    for (const id of [
      "particle-noise-strength",
      "particle-noise-frequency",
      "particle-noise-scrollSpeed",
    ]) {
      const el = document.getElementById(id);
      if (el) el.disabled = !enabled;
    }
  }

  function updateParticleEmissionModeUi(emission) {
    const norm = ScreenEffectCore.normalizeParticleEmission(emission);
    const wrap = document.getElementById("particle-emissionMode-wrap");
    const modeEl = document.getElementById("particle-emissionMode");
    const rate = norm.emissionRate;
    const isFractional = Number.isFinite(rate) && rate > 0 && !Number.isInteger(rate);
    if (modeEl) modeEl.disabled = !isFractional;
    if (wrap) {
      wrap.title = isFractional
        ? "小数发射速率：Exacting 按固定间隔发射，Random 随机分配"
        : "整数发射速率时两种模式效果相同";
    }
  }

  /** 将爆发列表渲染到 Emission 面板 */
  function renderParticleBurstList(bursts) {
    const listEl = document.getElementById("particle-burst-list");
    if (!listEl) return;
    const items = ScreenEffectCore.normalizeParticleBursts(bursts);
    listEl.innerHTML = items.map((burst, index) => `
      <li class="se-particle-burst-item" data-index="${index}">
        <label class="se-field">Time
          <input type="number" class="se-particle-burst-field" data-key="time" min="0" max="600" step="0.01" value="${burst.time}">
        </label>
        <label class="se-field">Count
          <input type="number" class="se-particle-burst-field" data-key="count" min="1" max="10000" step="1" value="${burst.count}">
        </label>
        <label class="se-field">Cycles
          <input type="number" class="se-particle-burst-field" data-key="cycles" min="1" max="100" step="1" value="${burst.cycles}">
        </label>
        <label class="se-field">Interval
          <input type="number" class="se-particle-burst-field" data-key="interval" min="0" max="600" step="0.01" value="${burst.interval}">
        </label>
        <button type="button" class="se-btn se-btn-sm se-particle-burst-remove" title="Remove burst">−</button>
      </li>
    `).join("");

    listEl.querySelectorAll(".se-particle-burst-field").forEach((input) => {
      input.addEventListener("input", () => {
        syncEffectFromInspector();
        markDirty();
      });
    });
    listEl.querySelectorAll(".se-particle-burst-remove").forEach((btn) => {
      btn.addEventListener("click", () => {
        const item = btn.closest(".se-particle-burst-item");
        const index = Number(item?.dataset.index);
        if (!Number.isFinite(index)) return;
        removeParticleBurst(index);
      });
    });
  }

  function readParticleBurstsFromUi() {
    const listEl = document.getElementById("particle-burst-list");
    if (!listEl) return [];
    const bursts = [];
    listEl.querySelectorAll(".se-particle-burst-item").forEach((item) => {
      const readKey = (key) => Number(item.querySelector(`.se-particle-burst-field[data-key="${key}"]`)?.value);
      bursts.push({
        time: readKey("time"),
        count: readKey("count"),
        cycles: readKey("cycles"),
        interval: readKey("interval"),
      });
    });
    return ScreenEffectCore.normalizeParticleBursts(bursts);
  }

  function addParticleBurst() {
    syncEffectFromInspector();
    const prev = ScreenEffectCore.getActiveParticleEmitter(effect.modules.particle);
    if (!prev) return;
    const nextBursts = ScreenEffectCore.normalizeParticleBursts([
      ...prev.emission.bursts,
      { time: 0, count: 10, cycles: 1, interval: 0 },
    ]);
    replaceActiveEmitterInParticle(ScreenEffectCore.normalizeParticleEmitter({
      ...prev,
      emission: {
        ...ScreenEffectCore.normalizeParticleEmission(prev.emission),
        bursts: nextBursts,
      },
    }, 1));
    renderParticleBurstList(nextBursts);
    markDirty();
    renderPreview();
  }

  function removeParticleBurst(index) {
    syncEffectFromInspector();
    const bursts = readParticleBurstsFromUi().filter((_, i) => i !== index);
    const prev = ScreenEffectCore.getActiveParticleEmitter(effect.modules.particle);
    if (!prev) return;
    replaceActiveEmitterInParticle(ScreenEffectCore.normalizeParticleEmitter({
      ...prev,
      emission: {
        ...ScreenEffectCore.normalizeParticleEmission(prev.emission),
        bursts,
      },
    }, 1));
    renderParticleBurstList(bursts);
    markDirty();
    renderPreview();
  }

  function bindParticleBurstList() {
    document.getElementById("btn-particle-burst-add")
      ?.addEventListener("click", addParticleBurst);
  }

  function updateParticleValueLabels(_module, _emitterOverride) {
    // 预留：粒子滑块类字段的实时标签更新
  }

  function formatParticleNumber(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return "0";
    return Number.isInteger(n) ? String(n) : n.toFixed(1);
  }

  function applyFieldsToUi(fields, module, overlay, params) {
    for (const field of fields) {
      const [id, key, type, valId, source] = field;
      const el = document.getElementById(id);
      if (!el) continue;
      let value;
      if (source === "overlay") value = overlay?.[key];
      else if (params && Object.prototype.hasOwnProperty.call(params, key)) value = params[key];
      else value = module?.[key];
      if (type === "checkbox") el.checked = !!value;
      else el.value = String(value ?? "");
      if (valId) {
        const valEl = document.getElementById(valId);
        if (valEl) valEl.textContent = formatFieldValue(key, value);
      }
    }
  }

  function updateValueLabels() {
    const updateGroup = (fields, module, overlay) => {
      for (const field of fields) {
        const [, key, , valId, source] = field;
        if (!valId) continue;
        const valEl = document.getElementById(valId);
        if (!valEl) continue;
        const value = source === "overlay" ? overlay?.[key] : module?.[key];
        valEl.textContent = formatFieldValue(key, value);
      }
    };
    updateGroup(gradeFields, { ...effect.modules.grade.params, enabled: effect.modules.grade.enabled }, effect.modules.grade.overlay);
    updateGroup(shakeFields, effect.modules.shake);
    updatePostfxValueLabels();
    updateGroup(overlayFields, effect.modules.overlay);
    updateGroup(materialFields, effect.modules.material);
    updateParticleValueLabels(effect.modules.particle);
  }

  function updatePostfxValueLabels() {
    const preset = effect.modules.postfx.preset;
    const params = effect.modules.postfx.params;
    const fields = ScreenEffectCore.isLayerPostfxPreset(preset) ? postfxLayerFields : postfxWebglFields;
    for (const field of fields) {
      const [, key, , valId, source] = field;
      if (!valId) continue;
      const valEl = document.getElementById(valId);
      if (!valEl) continue;
      const value = source === "overlay" ? undefined : params?.[key];
      valEl.textContent = formatFieldValue(key, value);
    }
    if (ScreenEffectCore.usesPostfxHud(preset)) {
      for (const field of postfxHudFields) {
        const [, key, , valId, source] = field;
        if (!valId) continue;
        const valEl = document.getElementById(valId);
        if (!valEl) continue;
        const value = source === "overlay" ? undefined : params?.[key];
        valEl.textContent = formatFieldValue(key, value);
      }
    }
  }

  function updatePostfxParamPanels(presetId) {
    const preset = ScreenEffectCore.normalizePostfxPreset(presetId);
    const layerPanel = document.getElementById("postfx-layer-params");
    const webglPanel = document.getElementById("postfx-webgl-params");
    const hudPanel = document.getElementById("postfx-hud-params");
    const isLayer = ScreenEffectCore.isLayerPostfxPreset(preset);
    const isWebgl = preset !== ScreenEffectCore.POSTFX_PRESET_NONE && !isLayer;
    const isHud = ScreenEffectCore.usesPostfxHud(preset);
    if (layerPanel) layerPanel.hidden = !isLayer;
    if (hudPanel) hudPanel.hidden = !isHud;
    if (webglPanel) {
      webglPanel.hidden = !isWebgl;
      if (isWebgl) {
        webglPanel.querySelectorAll(".se-field").forEach((el) => {
          el.hidden = false;
        });
        const sparkleField = document.getElementById("postfx-staticSparkle-field");
        if (sparkleField) {
          sparkleField.hidden = preset !== ScreenEffectCore.POSTFX_PRESET_TV_STATIC;
        }
        const thresholdField = document.getElementById("postfx-threshold-field");
        if (thresholdField) {
          thresholdField.hidden = preset !== ScreenEffectCore.POSTFX_PRESET_BW_THRESHOLD;
        }
        const pixelSizeField = document.getElementById("postfx-pixelSize-field");
        if (pixelSizeField) {
          pixelSizeField.hidden = preset !== ScreenEffectCore.POSTFX_PRESET_PIXELATE;
        }
        const isWarp = preset === ScreenEffectCore.POSTFX_PRESET_WARP;
        const isRecorder = preset === ScreenEffectCore.POSTFX_PRESET_RECORDER;
        for (const id of ["postfx-warpAmount-field", "postfx-warpStyle-field", "postfx-warpSpeed-field", "postfx-warpScale-field", "postfx-warpDirection-field"]) {
          const field = document.getElementById(id);
          if (field) field.hidden = !isWarp;
        }
        for (const id of ["postfx-fisheyeAmount-field", "postfx-lensRadius-field", "postfx-lensFeather-field"]) {
          const field = document.getElementById(id);
          if (field) field.hidden = !isRecorder;
        }
      }
    }
  }

  function formatFieldValue(key, value) {
    if (key === "hueRotate" || key === "warpDirection") return `${Math.round(Number(value) || 0)}°`;
    if (["brightness", "contrast", "saturate", "decay", "peakOpacity", "opacity", "scale"].includes(key)) {
      return Number(value).toFixed(2);
    }
    if (["sepia", "grayscale", "vignette", "tintOpacity", "mix", "grain", "scanlineIntensity", "glitchIntensity", "staticSparkle", "threshold", "warpAmount", "warpStyle", "warmLift", "hudOpacity", "fisheyeAmount", "lensRadius", "lensFeather"].includes(key)) {
      return Number(value).toFixed(2);
    }
    if (["chromaticAberration"].includes(key)) {
      return Number(value).toFixed(4);
    }
    if (["halftoneScale", "pixelSize", "warpScale"].includes(key)) {
      return Number(value).toFixed(1);
    }
    if (["warpSpeed"].includes(key)) {
      return Number(value).toFixed(2);
    }
    return String(value ?? "");
  }

  function syncEffectFromInspector() {
    effect.modules.grade = readGradeFromUi();
    effect.modules.shake = readShakeFromUi();
    effect.modules.postfx = readPostfxFromUi();
    effect.modules.overlay = readOverlayFromUi();
    effect.modules.material = readMaterialFromUi();
    effect.modules.particle = readParticleFromUi();
    effect = ScreenEffectCore.normalizeEffect(effect);
  }

  function readGradeFromUi() {
    const prev = effect.modules.grade;
    return ScreenEffectCore.normalizeGradeModule({
      enabled: document.getElementById("grade-enabled")?.checked ?? false,
      duration: Number(document.getElementById("grade-duration")?.value),
      paramCurves: prev.paramCurves,
      params: {
        brightness: Number(document.getElementById("grade-brightness")?.value),
        contrast: Number(document.getElementById("grade-contrast")?.value),
        saturate: Number(document.getElementById("grade-saturate")?.value),
        hueRotate: Number(document.getElementById("grade-hueRotate")?.value),
        sepia: Number(document.getElementById("grade-sepia")?.value),
        grayscale: Number(document.getElementById("grade-grayscale")?.value),
        invert: prev.params.invert,
      },
      overlay: {
        vignette: Number(document.getElementById("grade-vignette")?.value),
        tintColor: document.getElementById("grade-tintColor")?.value,
        tintOpacity: Number(document.getElementById("grade-tintOpacity")?.value),
      },
    });
  }

  function readShakeFromUi() {
    const prev = effect.modules.shake;
    return ScreenEffectCore.normalizeShakeModule({
      enabled: document.getElementById("shake-enabled")?.checked ?? false,
      amplitude: Number(document.getElementById("shake-amplitude")?.value),
      frequency: Number(document.getElementById("shake-frequency")?.value),
      rotation: Number(document.getElementById("shake-rotation")?.value),
      pattern: document.getElementById("shake-pattern")?.value,
      duration: Number(document.getElementById("shake-duration")?.value),
      decay: Number(document.getElementById("shake-decay")?.value),
      paramCurves: prev.paramCurves,
    });
  }

  function readPostfxFromUi() {
    const preset = document.getElementById("postfx-preset")?.value;
    const isLayer = ScreenEffectCore.isLayerPostfxPreset(preset);
    const params = isLayer
      ? {
          mix: Number(document.getElementById("postfx-layer-mix")?.value),
          foregroundColor: document.getElementById("postfx-layer-foregroundColor")?.value,
          backgroundColor: document.getElementById("postfx-layer-backgroundColor")?.value,
        }
      : {
          mix: Number(document.getElementById("postfx-mix")?.value),
          grain: Number(document.getElementById("postfx-grain")?.value),
          chromaticAberration: Number(document.getElementById("postfx-chromaticAberration")?.value),
          scanlineIntensity: Number(document.getElementById("postfx-scanlineIntensity")?.value),
          glitchIntensity: Number(document.getElementById("postfx-glitchIntensity")?.value),
          staticSparkle: Number(document.getElementById("postfx-staticSparkle")?.value),
          threshold: Number(document.getElementById("postfx-threshold")?.value),
          pixelSize: Number(document.getElementById("postfx-pixelSize")?.value),
          warpAmount: Number(document.getElementById("postfx-warpAmount")?.value),
          warpStyle: Number(document.getElementById("postfx-warpStyle")?.value),
          warpSpeed: Number(document.getElementById("postfx-warpSpeed")?.value),
          warpScale: Number(document.getElementById("postfx-warpScale")?.value),
          warpDirection: Number(document.getElementById("postfx-warpDirection")?.value),
          fisheyeAmount: Number(document.getElementById("postfx-fisheyeAmount")?.value),
          lensRadius: Number(document.getElementById("postfx-lensRadius")?.value),
          lensFeather: Number(document.getElementById("postfx-lensFeather")?.value),
          halftoneScale: Number(document.getElementById("postfx-halftoneScale")?.value),
          warmLift: Number(document.getElementById("postfx-warmLift")?.value),
          hudEnabled: document.getElementById("postfx-hud-enabled")?.checked ?? false,
          hudColor: document.getElementById("postfx-hud-color")?.value,
          hudOpacity: Number(document.getElementById("postfx-hud-opacity")?.value),
          hudShowRec: document.getElementById("postfx-hud-showRec")?.checked ?? true,
          hudShowFrame: document.getElementById("postfx-hud-showFrame")?.checked ?? true,
        };
    return ScreenEffectCore.normalizePostfxModule({
      enabled: document.getElementById("postfx-enabled")?.checked ?? false,
      duration: Number(document.getElementById("postfx-duration")?.value),
      preset,
      params,
      paramCurves: effect.modules.postfx.paramCurves,
    });
  }

  function readOverlayFromUi() {
    const prev = effect.modules.overlay;
    return ScreenEffectCore.normalizeOverlayModule({
      enabled: document.getElementById("overlay-enabled")?.checked ?? false,
      duration: Number(document.getElementById("overlay-duration")?.value),
      color: document.getElementById("overlay-color")?.value,
      peakOpacity: Number(document.getElementById("overlay-peakOpacity")?.value),
      fadeIn: Number(document.getElementById("overlay-fadeIn")?.value),
      hold: Number(document.getElementById("overlay-hold")?.value),
      fadeOut: Number(document.getElementById("overlay-fadeOut")?.value),
      paramCurves: prev.paramCurves,
    });
  }

  function readMaterialFromUi() {
    const prev = effect.modules.material;
    return ScreenEffectCore.normalizeMaterialModule({
      enabled: document.getElementById("material-enabled")?.checked ?? false,
      duration: Number(document.getElementById("material-duration")?.value),
      texture: document.getElementById("material-texture")?.value || "",
      blendMode: document.getElementById("material-blendMode")?.value,
      opacity: Number(document.getElementById("material-opacity")?.value),
      scale: Number(document.getElementById("material-scale")?.value),
      fit: document.getElementById("material-fit")?.value,
      levels: prev?.levels,
      blendIf: prev?.blendIf,
      paramCurves: prev?.paramCurves,
    });
  }

  function updateMaterialLevelsHint() {
    const hint = document.getElementById("material-levels-hint");
    if (!hint) return;
    const levels = ScreenEffectCore.normalizeMaterialLevels(effect.modules.material?.levels);
    hint.textContent = ScreenEffectCore.isNeutralMaterialLevels(levels) ? "" : "已调整";
  }

  function updateMaterialBlendIfHint() {
    const hint = document.getElementById("material-blendIf-hint");
    if (!hint) return;
    const bif = ScreenEffectCore.normalizeMaterialBlendIf(effect.modules.material?.blendIf);
    hint.textContent = ScreenEffectCore.isNeutralMaterialBlendIf(bif) ? "" : "已调整";
  }

  function ensureMaterialLevelsModal() {
    if (materialLevelsModal) return materialLevelsModal;

    const modal = document.createElement("div");
    modal.className = "se-modal";
    modal.id = "material-levels-modal";
    modal.hidden = true;
    modal.innerHTML = `
      <div class="se-modal-backdrop" data-action="cancel"></div>
      <div class="se-modal-panel se-levels-panel" role="dialog" aria-labelledby="material-levels-title">
        <div class="se-modal-header">
          <h2 class="se-modal-title" id="material-levels-title">色阶</h2>
          <button type="button" class="se-modal-close" data-action="cancel" title="关闭">×</button>
        </div>
        <div class="se-modal-body se-levels-body">
          <div id="material-levels-empty" class="se-levels-empty" hidden>请先选择一张贴图</div>
          <div id="material-levels-editor">
            <div class="se-levels-section">
              <div class="se-levels-section-title">输入色阶</div>
              <div class="se-levels-hist-wrap">
                <canvas class="se-levels-hist" id="material-levels-hist" width="320" height="88"></canvas>
              </div>
              <div class="se-levels-track se-levels-track-input" id="material-levels-track-input">
                <div class="se-levels-thumb se-levels-thumb-black" data-thumb="inBlack"></div>
                <div class="se-levels-thumb se-levels-thumb-gray" data-thumb="inGamma"></div>
                <div class="se-levels-thumb se-levels-thumb-white" data-thumb="inWhite"></div>
              </div>
              <div class="se-levels-nums">
                <input type="number" id="levels-inBlack" min="0" max="254" step="1" title="黑场">
                <input type="number" id="levels-inGamma" min="0.1" max="9.99" step="0.01" title="中间调">
                <input type="number" id="levels-inWhite" min="1" max="255" step="1" title="白场">
              </div>
            </div>
            <div class="se-levels-divider"></div>
            <div class="se-levels-section">
              <div class="se-levels-section-title">输出色阶</div>
              <div class="se-levels-track se-levels-track-output" id="material-levels-track-output">
                <div class="se-levels-thumb se-levels-thumb-black" data-thumb="outBlack"></div>
                <div class="se-levels-thumb se-levels-thumb-white" data-thumb="outWhite"></div>
              </div>
              <div class="se-levels-nums se-levels-nums-2">
                <input type="number" id="levels-outBlack" min="0" max="255" step="1" title="输出黑">
                <input type="number" id="levels-outWhite" min="0" max="255" step="1" title="输出白">
              </div>
            </div>
          </div>
        </div>
        <div class="se-levels-footer">
          <button type="button" class="se-btn" id="btn-material-levels-reset">重置</button>
          <div class="se-levels-footer-right">
            <button type="button" class="se-btn" data-action="cancel">取消</button>
            <button type="button" class="se-btn se-btn-primary" data-action="apply">确定</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    const cancel = () => closeMaterialLevelsModal(false);
    const apply = () => closeMaterialLevelsModal(true);
    modal.querySelectorAll("[data-action='cancel']").forEach((el) => {
      el.addEventListener("click", cancel);
    });
    modal.querySelector("[data-action='apply']")?.addEventListener("click", apply);
    modal.querySelector("#btn-material-levels-reset")?.addEventListener("click", () => {
      materialLevelsDraft = ScreenEffectCore.defaultMaterialLevels();
      syncMaterialLevelsUiFromDraft();
      pushMaterialLevelsLivePreview();
    });

    for (const id of ["levels-inBlack", "levels-inGamma", "levels-inWhite", "levels-outBlack", "levels-outWhite"]) {
      const el = modal.querySelector(`#${id}`);
      if (!el) continue;
      el.addEventListener("change", () => {
        readMaterialLevelsDraftFromInputs();
        syncMaterialLevelsUiFromDraft();
        pushMaterialLevelsLivePreview();
      });
      el.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          el.blur();
        }
      });
    }

    bindMaterialLevelsTrack(modal.querySelector("#material-levels-track-input"), "input");
    bindMaterialLevelsTrack(modal.querySelector("#material-levels-track-output"), "output");

    materialLevelsModal = { modal };
    return materialLevelsModal;
  }

  function bindMaterialLevelsTrack(track, kind) {
    if (!track) return;
    const onPointerDown = (e) => {
      const thumb = e.target.closest?.("[data-thumb]");
      if (!thumb || !track.contains(thumb)) return;
      e.preventDefault();
      const key = thumb.getAttribute("data-thumb");
      materialLevelsDrag = { track, kind, key };
      thumb.setPointerCapture?.(e.pointerId);
      updateMaterialLevelsFromPointer(e.clientX);
    };
    track.addEventListener("pointerdown", onPointerDown);
    track.addEventListener("pointermove", (e) => {
      if (!materialLevelsDrag || materialLevelsDrag.track !== track) return;
      updateMaterialLevelsFromPointer(e.clientX);
    });
    const end = () => {
      if (materialLevelsDrag?.track === track) materialLevelsDrag = null;
    };
    track.addEventListener("pointerup", end);
    track.addEventListener("pointercancel", end);
  }

  function updateMaterialLevelsFromPointer(clientX) {
    if (!materialLevelsDrag || !materialLevelsDraft) return;
    const { track, kind, key } = materialLevelsDrag;
    const rect = track.getBoundingClientRect();
    if (rect.width <= 0) return;
    const t = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));

    if (kind === "input") {
      if (key === "inBlack") {
        materialLevelsDraft.inBlack = Math.round(t * 255);
        if (materialLevelsDraft.inBlack >= materialLevelsDraft.inWhite) {
          materialLevelsDraft.inBlack = Math.max(0, materialLevelsDraft.inWhite - 1);
        }
      } else if (key === "inWhite") {
        materialLevelsDraft.inWhite = Math.round(t * 255);
        if (materialLevelsDraft.inWhite <= materialLevelsDraft.inBlack) {
          materialLevelsDraft.inWhite = Math.min(255, materialLevelsDraft.inBlack + 1);
        }
      } else if (key === "inGamma") {
        const blackT = materialLevelsDraft.inBlack / 255;
        const whiteT = materialLevelsDraft.inWhite / 255;
        const span = Math.max(1e-6, whiteT - blackT);
        const local = Math.min(0.99, Math.max(0.01, (t - blackT) / span));
        materialLevelsDraft.inGamma = ScreenEffectCore.materialInputPosToGamma(local);
      }
    } else if (kind === "output") {
      if (key === "outBlack") materialLevelsDraft.outBlack = Math.round(t * 255);
      else if (key === "outWhite") materialLevelsDraft.outWhite = Math.round(t * 255);
    }

    materialLevelsDraft = ScreenEffectCore.normalizeMaterialLevels(materialLevelsDraft);
    syncMaterialLevelsUiFromDraft();
    pushMaterialLevelsLivePreview();
  }

  function readMaterialLevelsDraftFromInputs() {
    materialLevelsDraft = ScreenEffectCore.normalizeMaterialLevels({
      inBlack: Number(document.getElementById("levels-inBlack")?.value),
      inGamma: Number(document.getElementById("levels-inGamma")?.value),
      inWhite: Number(document.getElementById("levels-inWhite")?.value),
      outBlack: Number(document.getElementById("levels-outBlack")?.value),
      outWhite: Number(document.getElementById("levels-outWhite")?.value),
    });
  }

  function syncMaterialLevelsUiFromDraft() {
    const d = ScreenEffectCore.normalizeMaterialLevels(materialLevelsDraft);
    materialLevelsDraft = d;
    const setVal = (id, v) => {
      const el = document.getElementById(id);
      if (!el) return;
      if (id === "levels-inGamma") el.value = Number(v).toFixed(2);
      else el.value = String(Math.round(v));
    };
    setVal("levels-inBlack", d.inBlack);
    setVal("levels-inGamma", d.inGamma);
    setVal("levels-inWhite", d.inWhite);
    setVal("levels-outBlack", d.outBlack);
    setVal("levels-outWhite", d.outWhite);
    positionMaterialLevelsThumbs(d);
    drawMaterialLevelsHistogram();
  }

  function positionMaterialLevelsThumbs(levels) {
    const d = ScreenEffectCore.normalizeMaterialLevels(levels);
    const setLeft = (selector, pct) => {
      const el = document.querySelector(selector);
      if (el) el.style.left = `${Math.min(100, Math.max(0, pct))}%`;
    };
    setLeft('#material-levels-track-input [data-thumb="inBlack"]', (d.inBlack / 255) * 100);
    setLeft('#material-levels-track-input [data-thumb="inWhite"]', (d.inWhite / 255) * 100);
    const gammaLocal = ScreenEffectCore.materialGammaToInputPos(d.inGamma);
    const gammaPct = ((d.inBlack + (d.inWhite - d.inBlack) * gammaLocal) / 255) * 100;
    setLeft('#material-levels-track-input [data-thumb="inGamma"]', gammaPct);
    setLeft('#material-levels-track-output [data-thumb="outBlack"]', (d.outBlack / 255) * 100);
    setLeft('#material-levels-track-output [data-thumb="outWhite"]', (d.outWhite / 255) * 100);
  }

  function drawMaterialLevelsHistogram() {
    const canvas = document.getElementById("material-levels-hist");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#252525";
    ctx.fillRect(0, 0, w, h);

    const hist = materialLevelsHist;
    if (!hist) return;
    let max = 1;
    for (let i = 0; i < 256; i++) if (hist[i] > max) max = hist[i];

    ctx.fillStyle = "#b0b0b0";
    for (let i = 0; i < 256; i++) {
      const barH = (hist[i] / max) * (h - 4);
      const x = (i / 255) * w;
      const bw = Math.max(1, w / 256);
      ctx.fillRect(x, h - barH, bw, barH);
    }

    // 输入色阶参考线
    const d = ScreenEffectCore.normalizeMaterialLevels(materialLevelsDraft);
    ctx.strokeStyle = "rgba(76,139,245,0.55)";
    ctx.lineWidth = 1;
    const xBlack = (d.inBlack / 255) * w;
    const xWhite = (d.inWhite / 255) * w;
    const gammaLocal = ScreenEffectCore.materialGammaToInputPos(d.inGamma);
    const xGamma = ((d.inBlack + (d.inWhite - d.inBlack) * gammaLocal) / 255) * w;
    ctx.beginPath();
    ctx.moveTo(xBlack + 0.5, 0);
    ctx.lineTo(xBlack + 0.5, h);
    ctx.moveTo(xWhite + 0.5, 0);
    ctx.lineTo(xWhite + 0.5, h);
    ctx.moveTo(xGamma + 0.5, 0);
    ctx.lineTo(xGamma + 0.5, h);
    ctx.stroke();
  }

  function pushMaterialLevelsLivePreview() {
    if (!effect.modules.material) return;
    effect.modules.material.levels = ScreenEffectCore.normalizeMaterialLevels(materialLevelsDraft);
    effect = ScreenEffectCore.normalizeEffect(effect);
    renderPreview();
  }

  function closeMaterialLevelsModal(apply) {
    const ui = materialLevelsModal;
    if (!ui) return;
    if (apply) {
      effect.modules.material.levels = ScreenEffectCore.normalizeMaterialLevels(materialLevelsDraft);
      effect = ScreenEffectCore.normalizeEffect(effect);
      updateMaterialLevelsHint();
      markDirty();
      renderPreview();
    } else if (materialLevelsSnapshot) {
      effect.modules.material.levels = ScreenEffectCore.normalizeMaterialLevels(materialLevelsSnapshot);
      effect = ScreenEffectCore.normalizeEffect(effect);
      renderPreview();
    }
    materialLevelsSnapshot = null;
    materialLevelsDraft = null;
    materialLevelsHist = null;
    materialLevelsImage = null;
    materialLevelsDrag = null;
    ui.modal.hidden = true;
  }

  async function openMaterialLevelsModal() {
    syncEffectFromInspector();
    const ui = ensureMaterialLevelsModal();
    const mat = ScreenEffectCore.normalizeMaterialModule(effect.modules.material);
    materialLevelsSnapshot = { ...mat.levels };
    materialLevelsDraft = { ...mat.levels };

    const emptyEl = document.getElementById("material-levels-empty");
    const editorEl = document.getElementById("material-levels-editor");
    const hasTexture = !!mat.texture;
    if (emptyEl) emptyEl.hidden = hasTexture;
    if (editorEl) editorEl.hidden = !hasTexture;

    ui.modal.hidden = false;
    syncMaterialLevelsUiFromDraft();

    if (!hasTexture) return;

    const hit = ResourceCore.resolveImage(resources, mat.texture);
    const url = hit?.file ? assetUrl(hit.file) : "";
    if (!url) {
      materialLevelsHist = null;
      drawMaterialLevelsHistogram();
      return;
    }

    try {
      const image = await loadImageElement(url);
      materialLevelsImage = image;
      materialLevelsHist = ScreenEffectCore.computeGrayscaleHistogram(image);
      drawMaterialLevelsHistogram();
    } catch (_) {
      materialLevelsHist = null;
      drawMaterialLevelsHistogram();
    }
  }

  function loadImageElement(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("image load failed"));
      img.src = url;
    });
  }

  function ensureMaterialBlendIfModal() {
    if (materialBlendIfModal) return materialBlendIfModal;

    const modal = document.createElement("div");
    modal.className = "se-modal";
    modal.id = "material-blendIf-modal";
    modal.hidden = true;
    modal.innerHTML = `
      <div class="se-modal-backdrop" data-action="cancel"></div>
      <div class="se-modal-panel se-levels-panel" role="dialog" aria-labelledby="material-blendIf-title">
        <div class="se-modal-header">
          <h2 class="se-modal-title" id="material-blendIf-title">混合颜色带 · 本图层</h2>
          <button type="button" class="se-modal-close" data-action="cancel" title="关闭">×</button>
        </div>
        <div class="se-modal-body se-levels-body">
          <p class="se-blendif-hint">按贴图自身明暗决定参与混合的像素。左右三角可拆开形成羽化过渡。</p>
          <canvas class="se-blendif-curve" id="material-blendIf-curve" width="320" height="48"></canvas>
          <div class="se-levels-track se-levels-track-output" id="material-blendIf-track">
            <div class="se-levels-thumb se-levels-thumb-black" data-thumb="thisBlackMin" title="阴影外"></div>
            <div class="se-levels-thumb se-levels-thumb-black" data-thumb="thisBlackMax" title="阴影内" style="opacity:0.75"></div>
            <div class="se-levels-thumb se-levels-thumb-white" data-thumb="thisWhiteMin" title="高光内" style="opacity:0.75"></div>
            <div class="se-levels-thumb se-levels-thumb-white" data-thumb="thisWhiteMax" title="高光外"></div>
          </div>
          <div class="se-blendif-nums">
            <label>黑场外<input type="number" id="blendIf-thisBlackMin" min="0" max="255" step="1"></label>
            <label>黑场内<input type="number" id="blendIf-thisBlackMax" min="0" max="255" step="1"></label>
            <label>白场内<input type="number" id="blendIf-thisWhiteMin" min="0" max="255" step="1"></label>
            <label>白场外<input type="number" id="blendIf-thisWhiteMax" min="0" max="255" step="1"></label>
          </div>
        </div>
        <div class="se-levels-footer">
          <button type="button" class="se-btn" id="btn-material-blendIf-reset">重置</button>
          <div class="se-levels-footer-right">
            <button type="button" class="se-btn" data-action="cancel">取消</button>
            <button type="button" class="se-btn se-btn-primary" data-action="apply">确定</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    const cancel = () => closeMaterialBlendIfModal(false);
    const apply = () => closeMaterialBlendIfModal(true);
    modal.querySelectorAll("[data-action='cancel']").forEach((el) => {
      el.addEventListener("click", cancel);
    });
    modal.querySelector("[data-action='apply']")?.addEventListener("click", apply);
    modal.querySelector("#btn-material-blendIf-reset")?.addEventListener("click", () => {
      materialBlendIfDraft = ScreenEffectCore.defaultMaterialBlendIf();
      syncMaterialBlendIfUiFromDraft();
      pushMaterialBlendIfLivePreview();
    });

    for (const id of [
      "blendIf-thisBlackMin",
      "blendIf-thisBlackMax",
      "blendIf-thisWhiteMin",
      "blendIf-thisWhiteMax",
    ]) {
      const el = modal.querySelector(`#${id}`);
      if (!el) continue;
      el.addEventListener("change", () => {
        readMaterialBlendIfDraftFromInputs();
        syncMaterialBlendIfUiFromDraft();
        pushMaterialBlendIfLivePreview();
      });
    }

    const track = modal.querySelector("#material-blendIf-track");
    if (track) {
      track.addEventListener("pointerdown", (e) => {
        const thumb = e.target.closest?.("[data-thumb]");
        if (!thumb || !track.contains(thumb)) return;
        e.preventDefault();
        materialBlendIfDrag = thumb.getAttribute("data-thumb");
        thumb.setPointerCapture?.(e.pointerId);
        updateMaterialBlendIfFromPointer(e.clientX, track);
      });
      track.addEventListener("pointermove", (e) => {
        if (!materialBlendIfDrag) return;
        updateMaterialBlendIfFromPointer(e.clientX, track);
      });
      const end = () => {
        materialBlendIfDrag = null;
      };
      track.addEventListener("pointerup", end);
      track.addEventListener("pointercancel", end);
    }

    materialBlendIfModal = { modal };
    return materialBlendIfModal;
  }

  function updateMaterialBlendIfFromPointer(clientX, track) {
    if (!materialBlendIfDrag || !materialBlendIfDraft) return;
    const rect = track.getBoundingClientRect();
    if (rect.width <= 0) return;
    const v = Math.round(Math.min(1, Math.max(0, (clientX - rect.left) / rect.width)) * 255);
    materialBlendIfDraft = {
      ...materialBlendIfDraft,
      [materialBlendIfDrag]: v,
    };
    materialBlendIfDraft = ScreenEffectCore.normalizeMaterialBlendIf(materialBlendIfDraft);
    syncMaterialBlendIfUiFromDraft();
    pushMaterialBlendIfLivePreview();
  }

  function readMaterialBlendIfDraftFromInputs() {
    materialBlendIfDraft = ScreenEffectCore.normalizeMaterialBlendIf({
      thisBlackMin: Number(document.getElementById("blendIf-thisBlackMin")?.value),
      thisBlackMax: Number(document.getElementById("blendIf-thisBlackMax")?.value),
      thisWhiteMin: Number(document.getElementById("blendIf-thisWhiteMin")?.value),
      thisWhiteMax: Number(document.getElementById("blendIf-thisWhiteMax")?.value),
    });
  }

  function syncMaterialBlendIfUiFromDraft() {
    const d = ScreenEffectCore.normalizeMaterialBlendIf(materialBlendIfDraft);
    materialBlendIfDraft = d;
    const setVal = (id, v) => {
      const el = document.getElementById(id);
      if (el) el.value = String(Math.round(v));
    };
    setVal("blendIf-thisBlackMin", d.thisBlackMin);
    setVal("blendIf-thisBlackMax", d.thisBlackMax);
    setVal("blendIf-thisWhiteMin", d.thisWhiteMin);
    setVal("blendIf-thisWhiteMax", d.thisWhiteMax);
    const setLeft = (key, pct) => {
      const el = document.querySelector(`#material-blendIf-track [data-thumb="${key}"]`);
      if (el) el.style.left = `${Math.min(100, Math.max(0, pct))}%`;
    };
    setLeft("thisBlackMin", (d.thisBlackMin / 255) * 100);
    setLeft("thisBlackMax", (d.thisBlackMax / 255) * 100);
    setLeft("thisWhiteMin", (d.thisWhiteMin / 255) * 100);
    setLeft("thisWhiteMax", (d.thisWhiteMax / 255) * 100);
    drawMaterialBlendIfCurve(d);
  }

  function drawMaterialBlendIfCurve(blendIf) {
    const canvas = document.getElementById("material-blendIf-curve");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#1e1e1e";
    ctx.fillRect(0, 0, w, h);

    // 底色渐变
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, "#000");
    grad.addColorStop(1, "#fff");
    ctx.fillStyle = grad;
    ctx.globalAlpha = 0.35;
    ctx.fillRect(0, h - 10, w, 10);
    ctx.globalAlpha = 1;

    ctx.beginPath();
    ctx.strokeStyle = "#4c8bf5";
    ctx.lineWidth = 2;
    for (let x = 0; x < w; x++) {
      const luma = (x / (w - 1)) * 255;
      const f = ScreenEffectCore.materialBlendIfFactor(luma, blendIf);
      const y = h - 4 - f * (h - 12);
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  function pushMaterialBlendIfLivePreview() {
    if (!effect.modules.material) return;
    effect.modules.material.blendIf = ScreenEffectCore.normalizeMaterialBlendIf(materialBlendIfDraft);
    effect = ScreenEffectCore.normalizeEffect(effect);
    renderPreview();
  }

  function closeMaterialBlendIfModal(apply) {
    const ui = materialBlendIfModal;
    if (!ui) return;
    if (apply) {
      effect.modules.material.blendIf = ScreenEffectCore.normalizeMaterialBlendIf(materialBlendIfDraft);
      effect = ScreenEffectCore.normalizeEffect(effect);
      updateMaterialBlendIfHint();
      markDirty();
      renderPreview();
    } else if (materialBlendIfSnapshot) {
      effect.modules.material.blendIf = ScreenEffectCore.normalizeMaterialBlendIf(materialBlendIfSnapshot);
      effect = ScreenEffectCore.normalizeEffect(effect);
      renderPreview();
    }
    materialBlendIfSnapshot = null;
    materialBlendIfDraft = null;
    materialBlendIfDrag = null;
    ui.modal.hidden = true;
  }

  function openMaterialBlendIfModal() {
    syncEffectFromInspector();
    const ui = ensureMaterialBlendIfModal();
    const mat = ScreenEffectCore.normalizeMaterialModule(effect.modules.material);
    materialBlendIfSnapshot = { ...mat.blendIf };
    materialBlendIfDraft = { ...mat.blendIf };
    ui.modal.hidden = false;
    syncMaterialBlendIfUiFromDraft();
  }

  function readParticleFromUi() {
    const prev = ScreenEffectCore.normalizeParticleModule(effect.modules.particle);
    const active = ScreenEffectCore.getActiveParticleEmitter(prev);
    const nextActive = readActiveEmitterFromUi(active);
    return ScreenEffectCore.normalizeParticleModule({
      enabled: document.getElementById("particle-enabled")?.checked ?? false,
      activeEmitterId: prev.activeEmitterId,
      emitters: prev.emitters.map((item) => (item.id === nextActive.id ? nextActive : item)),
      colorOverLifetime: readColorOverLifetimeFromUi(prev.colorOverLifetime),
      sizeOverLifetime: readSizeOverLifetimeFromUi(prev.sizeOverLifetime),
      rotationOverLifetime: readRotationOverLifetimeFromUi(prev.rotationOverLifetime),
      uvAnimation: readUvAnimationFromUi(prev.uvAnimation),
      trails: readTrailsFromUi(prev.trails),
      renderer: {
        texture: document.getElementById("particle-texture")?.value || "",
        blendMode: document.getElementById("particle-blendMode")?.value,
        parallelUpdate: document.getElementById("particle-parallelUpdate")?.checked ?? false,
        parallelRendering: document.getElementById("particle-parallelRendering")?.checked ?? false,
        bloomEffect: document.getElementById("particle-bloomEffect")?.checked ?? false,
        bloomEffectColor: {
          color: document.getElementById("particle-bloomEffectColor-color")?.value || "#ffffff",
          alpha: Number(document.getElementById("particle-bloomEffectColor-alpha")?.value),
        },
      },
    });
  }

  function bindFoldEnableGuards() {
    document.querySelectorAll(".se-module-fold-enable").forEach((label) => {
      label.addEventListener("click", (e) => e.stopPropagation());
    });
  }

  function updatePreviewZoomLabel() {
    if (!els.previewZoomLabel) return;
    const pct = Math.round(previewZoom * 100);
    els.previewZoomLabel.textContent = `1920 × 1080 · ${pct}%`;
  }

  function zoomPreviewByWheel(deltaY) {
    const factor = deltaY < 0 ? 1.1 : 1 / 1.1;
    previewZoom = Math.min(4, Math.max(0.25, previewZoom * factor));
    layoutPreview();
    updatePreviewZoomLabel();
  }

  function layoutPreview() {
    if (editorMode === "transition") {
      transitionPreview?.layoutPreview?.();
    } else {
      preview?.layoutPreview?.();
    }
    updatePreviewZoomLabel();
  }

  function renderTransitionPreview() {
    transitionPreview?.render?.({ refreshScene: false });
  }

  function renderPreview(options = {}) {
    // preview.render 通过 getEffect 取数据，只传 options（含 elapsed 供曲线采样）
    preview?.render?.({
      intensity: 1,
      compare: comparing,
      elapsed: options.elapsed ?? 0,
    });
  }

  function createTransitionPreview() {
    return TransitionPreview.create({
      iframe: els.previewIframe,
      viewport: els.previewViewport,
      scaler: els.previewScaler,
      getUi: () => uiConfig,
      getTransition: () => transition,
      getImageResolver: (name) => {
        const hit = ResourceCore.resolveImage(resources, name);
        return hit?.file ? assetUrl(hit.file) : "";
      },
      getRegistry: () => resources,
      getAssetUrl: (file) => assetUrl(file),
      getPreviewZoom: () => previewZoom,
    });
  }

  function createPreview() {
    return ScreenEffectPreview.create({
      iframe: els.previewIframe,
      viewport: els.previewViewport,
      scaler: els.previewScaler,
      getUi: () => uiConfig,
      getEffect: () => effect,
      getImageResolver: (name) => {
        const hit = ResourceCore.resolveImage(resources, name);
        return hit?.file ? assetUrl(hit.file) : "";
      },
      getRegistry: () => resources,
      getAssetUrl: (file) => assetUrl(file),
      getPreviewZoom: () => previewZoom,
    });
  }

  function openCreateModal() {
    els.createEffectForm?.reset();
    populatePresetOptions();
    if (els.createEffectModal) els.createEffectModal.hidden = false;
    els.inputEffectName?.focus();
  }

  function closeCreateModal() {
    if (els.createEffectModal) els.createEffectModal.hidden = true;
  }

  async function handleCreateEffect(e) {
    e?.preventDefault();
    const name = els.inputEffectName?.value.trim();
    if (!name) {
      setStatus(ts("fillEffectName"));
      return;
    }
    const presetId = els.inputEffectPreset?.value || "";

    setStatus(ts("creating"));
    try {
      const folder = projectFolder();
      let entry = null;
      let effectData = presetId
        ? ScreenEffectCore.effectFromPreset(presetId)
        : ScreenEffectCore.defaultEffect();

      if (folder && serverMode) {
        const result = await ProjectLoader.createScreenEffect(folder, { name, presetId });
        if (!result?.entry?.id) throw new Error("创建失败");
        entry = ScreenEffectCore.normalizeIndexEntry(result.entry, result.effect);
        effectData = ScreenEffectCore.normalizeEffect(result.effect || effectData);
        try {
          const overview = await ProjectLoader.getScreenEffectOverview(folder);
          if (overview?.index) effectIndex = ScreenEffectCore.normalizeIndex(overview.index);
        } catch {
          if (!ScreenEffectCore.findIndexEntry(effectIndex, entry.id)) {
            effectIndex.effects.push(entry);
          }
          effectIndex.activeEffectId = entry.id;
        }
      } else {
        entry = ScreenEffectCore.defaultIndexEntry(name, effectData);
        if (!ScreenEffectCore.findIndexEntry(effectIndex, entry.id)) {
          effectIndex.effects.push(entry);
        }
        effectIndex.activeEffectId = entry.id;
      }

      if (!ScreenEffectCore.findIndexEntry(effectIndex, entry.id)) {
        effectIndex.effects.push(entry);
      }
      effectIndex.activeEffectId = entry.id;
      saveIndexLocally();
      cacheEffectLocally(entry.id, effectData);
      closeCreateModal();

      await selectEffect(entry.id, {
        force: true,
        skipIndexSave: !folder || !serverMode,
        silent: true,
        effect: effectData,
      });

      const hint = savedHintText();
      setStatus(ts("created", { name: entry.name, hint }));
    } catch (err) {
      console.error("[screen-effect] 创建失败:", err);
      setStatus(err.message || ts("createFailed"));
    }
  }

  async function handleRenameEffect() {
    const entry = ScreenEffectCore.findIndexEntry(effectIndex, activeEffectId);
    if (!entry) return;
    const next = window.prompt(t("prompts.renameEffect"), entry.name);
    if (next == null) return;
    const trimmed = next.trim();
    if (!trimmed) {
      setStatus(ts("nameRequired"));
      return;
    }
    const folder = projectFolder();
    if (folder && serverMode) {
      await ProjectLoader.renameScreenEffect(folder, entry.id, trimmed);
      const overview = await ProjectLoader.getScreenEffectOverview(folder);
      effectIndex = ScreenEffectCore.normalizeIndex(overview.index);
    } else {
      entry.name = trimmed;
      entry.lastEdited = ScreenEffectCore.todayStr();
    }
    saveIndexLocally();
    renderEffectList();
    updatePageSubtitle();
    setStatus(ts("renamed"));
  }

  async function handleDeleteEffect() {
    const entry = ScreenEffectCore.findIndexEntry(effectIndex, activeEffectId);
    if (!entry) return;
    if (!window.confirm(t("prompts.deleteEffect", { name: entry.name }))) return;

    const deletingId = entry.id;
    const folder = projectFolder();
    if (folder && serverMode) {
      const result = await ProjectLoader.deleteScreenEffect(folder, deletingId);
      const overview = await ProjectLoader.getScreenEffectOverview(folder, result.activeEffectId || undefined);
      effectIndex = ScreenEffectCore.normalizeIndex(overview.index);
    } else {
      effectIndex.effects = effectIndex.effects.filter((item) => item.id !== deletingId);
      effectIndex.activeEffectId = effectIndex.effects[0]?.id || null;
    }
    localStorage.removeItem(effectStorageKey(deletingId));
    saveIndexLocally();

    const nextId = effectIndex.activeEffectId;
    await selectEffect(nextId, { force: true, skipIndexSave: true, silent: true });
    setStatus(ts("deleted"));
  }

  function bindFieldListeners() {
    const allFields = [...gradeFields, ...shakeFields, ...postfxFields, ...overlayFields, ...materialFields];
    for (const field of allFields) {
      const [id, , type] = field;
      const el = document.getElementById(id);
      if (!el) continue;
      const handler = () => {
        const curveDef = CURVE_FIELD_LOOKUP[id];
        if (curveDef) {
          handleCurveCapableInput(curveDef, type === "checkbox" ? el.checked : el.value);
        }
        syncEffectFromInspector();
        updateValueLabels();
        updateCurveFieldPresentation();
        markDirty();
        renderPreview();
      };
      const useChange = type === "checkbox" || type === "select" || el.tagName === "SELECT";
      el.addEventListener(useChange ? "change" : "input", handler);
    }

    for (const [moduleKind, inputId] of Object.entries(MODULE_DURATION_INPUTS)) {
      const el = document.getElementById(inputId);
      if (!el) continue;
      el.addEventListener("change", () => {
        onModuleDurationInput(moduleKind);
        syncEffectFromInspector();
        updateValueLabels();
        updateCurveFieldPresentation();
        markDirty();
        renderPreview();
      });
    }

    const particleIds = [
      "particle-enabled", "particle-emitter-enabled", "particle-looping",
      "particle-transform-x", "particle-transform-y", "particle-transform-rotation",
      "particle-transform-scale-x", "particle-transform-scale-y",
      "particle-duration", "particle-maxParticles",
      "particle-startDelay", "particle-startDelay-min", "particle-startDelay-max",
      "particle-startLifetime", "particle-startLifetime-min", "particle-startLifetime-max",
      "particle-startSpeed", "particle-startSpeed-min", "particle-startSpeed-max",
      "particle-startSize", "particle-startSize-min", "particle-startSize-max",
      "particle-startSizeX", "particle-startSizeX-min", "particle-startSizeX-max",
      "particle-startSizeY", "particle-startSizeY-min", "particle-startSizeY-max",
      "particle-startRotation", "particle-startRotation-min", "particle-startRotation-max",
      "particle-startColor-color", "particle-startColor-alpha",
      "particle-startColor-colorMin-color", "particle-startColor-colorMin-alpha",
      "particle-startColor-colorMax-color", "particle-startColor-colorMax-alpha",
      "particle-gravity-x", "particle-gravity-y",
      "particle-emissionRate", "particle-emissionMode",
      "particle-shape-type", "particle-shape-x", "particle-shape-y",
      "particle-shape-w", "particle-shape-h", "particle-shape-radius",
      "particle-shape-angle", "particle-shape-arc",
      "particle-velocity-enabled", "particle-velocity-x", "particle-velocity-y",
      "particle-force-enabled",
      "particle-forceX", "particle-forceX-min", "particle-forceX-max",
      "particle-forceY", "particle-forceY-min", "particle-forceY-max",
      "particle-noise-enabled",
      "particle-noise-strength", "particle-noise-frequency", "particle-noise-scrollSpeed",
      "particle-colorOverLifetime-enabled",
      "particle-sizeOverLifetime-enabled",
      "particle-rotationOverLifetime-enabled",
      "particle-uvAnimation-enabled",
      "particle-uvAnimation-tilesX", "particle-uvAnimation-tilesY",
      "particle-uvAnimation-animation", "particle-uvAnimation-cycle",
      "particle-frameOverTime", "particle-frameOverTime-min", "particle-frameOverTime-max",
      "particle-startFrame", "particle-startFrame-min", "particle-startFrame-max",
      "particle-trails-enabled",
      "particle-trails-lifetime", "particle-trails-minVertexDistance", "particle-trails-widthRatio",
      "particle-trails-inheritParticleColor",
      "particle-trails-color-color", "particle-trails-color-alpha",
      "particle-texture", "particle-blendMode",
      "particle-parallelUpdate", "particle-parallelRendering",
      "particle-bloomEffect",
      "particle-bloomEffectColor-color", "particle-bloomEffectColor-alpha",
    ];
    for (const id of particleIds) {
      const el = document.getElementById(id);
      if (!el) continue;
      const handler = () => {
        syncEffectFromInspector();
        updateValueLabels();
        if (id === "particle-enabled") updateParticleInfoFabVisibility();
        if (id === "particle-emissionRate") {
          const emitter = ScreenEffectCore.getActiveParticleEmitter(effect.modules.particle);
          if (emitter) updateParticleEmissionModeUi(emitter.emission);
        }
        if (id === "particle-bloomEffect" || id === "particle-bloomEffectColor-alpha"
            || id === "particle-bloomEffectColor-color") {
          const pm = ScreenEffectCore.normalizeParticleModule(effect.modules.particle);
          updateParticleBloomUi(pm.renderer);
        }
        if (id === "particle-force-enabled") {
          const emitter = ScreenEffectCore.getActiveParticleEmitter(effect.modules.particle);
          if (emitter) updateParticleForceUi(emitter.forceOverLifetime);
        }
        if (id === "particle-noise-enabled") {
          const emitter = ScreenEffectCore.getActiveParticleEmitter(effect.modules.particle);
          if (emitter) updateParticleNoiseUi(emitter.noise);
        }
        if (id === "particle-colorOverLifetime-enabled") {
          const pm = ScreenEffectCore.normalizeParticleModule(effect.modules.particle);
          updateColorOverLifetimeUi(pm.colorOverLifetime);
        }
        if (id === "particle-sizeOverLifetime-enabled") {
          const pm = ScreenEffectCore.normalizeParticleModule(effect.modules.particle);
          updateSizeOverLifetimeUi(pm.sizeOverLifetime);
        }
        if (id === "particle-rotationOverLifetime-enabled") {
          const pm = ScreenEffectCore.normalizeParticleModule(effect.modules.particle);
          updateRotationOverLifetimeUi(pm.rotationOverLifetime);
        }
        if (id === "particle-uvAnimation-enabled") {
          const pm = ScreenEffectCore.normalizeParticleModule(effect.modules.particle);
          updateUvAnimationUi(pm.uvAnimation);
        }
        if (id === "particle-trails-enabled" || id === "particle-trails-inheritParticleColor") {
          const pm = ScreenEffectCore.normalizeParticleModule(effect.modules.particle);
          updateTrailsUi(pm.trails);
        }
        markDirty();
      };
      const eventName = el.type === "checkbox" || el.tagName === "SELECT" ? "change" : "input";
      el.addEventListener(eventName, handler);
    }

    for (const fieldKey of ALL_PARTICLE_DIST_FIELD_KEYS) {
      const modeSelect = document.getElementById(`particle-${fieldKey}-mode`);
      if (modeSelect) {
        modeSelect.addEventListener("change", () => onParticleDistModeChange(fieldKey));
      }
      const ui = PARTICLE_DIST_CURVE_UI[fieldKey];
      document.getElementById(ui.singleBtn)
        ?.addEventListener("click", () => openParticleDistCurveEditor(fieldKey, "single"));
      document.getElementById(ui.minBtn)
        ?.addEventListener("click", () => openParticleDistCurveEditor(fieldKey, "min"));
      document.getElementById(ui.maxBtn)
        ?.addEventListener("click", () => openParticleDistCurveEditor(fieldKey, "max"));
    }
    bindParticleDistMenus();
    bindParticleStartSizeAxisMenu();
    const particleStartSizeAxisMode = document.getElementById("particle-startSize-axis-mode");
    if (particleStartSizeAxisMode) {
      particleStartSizeAxisMode.addEventListener("change", onParticleStartSizeAxisModeChange);
    }
    bindParticleStartColorFields();
    bindColorOverLifetimeFields();
    bindSizeOverLifetimeFields();
    bindRotationOverLifetimeFields();

    bindParticleEmitterList();
    bindParticleBurstList();
    updateParticleParallelCapabilityUi();
    document.getElementById("btn-particle-emitter-add")
      ?.addEventListener("click", addParticleEmitter);
    document.getElementById("btn-particle-emitter-duplicate")
      ?.addEventListener("click", duplicateParticleEmitter);

    const postfxPreset = document.getElementById("postfx-preset");
    if (postfxPreset) {
      postfxPreset.addEventListener("change", () => {
        const presetId = postfxPreset.value;
        const defaults = ScreenEffectCore.postfxParamsForPreset(presetId);
        if (ScreenEffectCore.isLayerPostfxPreset(presetId)) {
          applyFieldsToUi(postfxLayerFields, null, null, defaults);
        } else {
          applyFieldsToUi(postfxWebglFields, null, null, defaults);
        }
        if (ScreenEffectCore.usesPostfxHud(presetId)) {
          applyFieldsToUi(postfxHudFields, null, null, defaults);
        }
        updatePostfxParamPanels(presetId);
        syncEffectFromInspector();
        updateValueLabels();
        updateCurveFieldPresentation();
        markDirty();
      });
    }
  }

  function bindEvents() {
    els.btnBack.href = `game-hub.html?game=${encodeURIComponent(gameId)}`;
    els.btnSave.addEventListener("click", () => {
      if (editorMode === "transition") {
        persistTransition({ silent: false });
      } else {
        persistEffect({ silent: false });
      }
    });
    els.modeTabEffect?.addEventListener("click", () => setEditorMode("effect"));
    els.modeTabTransition?.addEventListener("click", () => setEditorMode("transition"));
    els.btnSidebarNew?.addEventListener("click", () => {
      if (editorMode === "transition") openCreateTransitionModal();
      else openCreateModal();
    });
    els.btnEmptyCreate?.addEventListener("click", openCreateModal);
    els.createEffectClose?.addEventListener("click", closeCreateModal);
    els.createEffectBackdrop?.addEventListener("click", closeCreateModal);
    els.createEffectCancel?.addEventListener("click", closeCreateModal);
    els.createEffectForm?.addEventListener("submit", handleCreateEffect);
    els.btnSidebarRename?.addEventListener("click", () => {
      if (editorMode === "transition") handleRenameTransition();
      else handleRenameEffect();
    });
    els.btnSidebarDelete?.addEventListener("click", () => {
      if (editorMode === "transition") handleDeleteTransition();
      else handleDeleteEffect();
    });

    els.btnTransitionEmptyCreate?.addEventListener("click", openCreateTransitionModal);
    els.createTransitionClose?.addEventListener("click", closeCreateTransitionModal);
    els.createTransitionBackdrop?.addEventListener("click", closeCreateTransitionModal);
    els.createTransitionCancel?.addEventListener("click", closeCreateTransitionModal);
    els.createTransitionForm?.addEventListener("submit", handleCreateTransition);
    els.btnTransitionPreviewPlay?.addEventListener("click", playTransitionPreview);
    els.btnTransitionPreviewReset?.addEventListener("click", resetTransitionPreviewToFirst);
    document.getElementById("btn-material-levels")?.addEventListener("click", () => {
      openMaterialLevelsModal();
    });
    document.getElementById("btn-material-blendIf")?.addEventListener("click", () => {
      openMaterialBlendIfModal();
    });
    els.transitionPreviewFrom?.addEventListener("change", onTransitionBgPickChange);
    els.transitionPreviewTo?.addEventListener("change", onTransitionBgPickChange);

    els.sidebarList?.addEventListener("click", (e) => {
      const builtinBtn = e.target.closest("[data-builtin-transition-id]");
      if (builtinBtn) {
        if (editorMode !== "transition") setEditorMode("transition");
        selectTransition(builtinBtn.dataset.builtinTransitionId);
        return;
      }
      const transitionBtn = e.target.closest("[data-transition-id]");
      if (transitionBtn) {
        if (editorMode !== "transition") setEditorMode("transition");
        selectTransition(transitionBtn.dataset.transitionId);
        return;
      }
      const effectBtn = e.target.closest("[data-effect-id]");
      if (!effectBtn) return;
      if (editorMode !== "effect") setEditorMode("effect");
      selectEffect(effectBtn.dataset.effectId);
    });

    els.btnPreviewPlay?.addEventListener("click", async () => {
      syncEffectFromInspector();
      els.btnPreviewPlay.hidden = true;
      if (els.btnPreviewStop) els.btnPreviewStop.hidden = false;
      const animDuration = ScreenEffectCore.getEffectAnimationDuration(effect);
      if (animDuration > 0) {
        renderPreview({ elapsed: 0 });
        startPreviewAnimation();
        return;
      }
      try {
        await preview?.playPreview?.();
      } finally {
        els.btnPreviewPlay.hidden = false;
        if (els.btnPreviewStop) els.btnPreviewStop.hidden = true;
        renderPreview();
      }
    });

    els.btnPreviewStop?.addEventListener("click", () => {
      stopPreviewAnimation();
      preview?.stopPreview?.();
      els.btnPreviewPlay.hidden = false;
      if (els.btnPreviewStop) els.btnPreviewStop.hidden = true;
      renderPreview();
    });

    const compareBtn = els.btnPreviewCompare;
    if (compareBtn) {
      const startCompare = (e) => {
        e.preventDefault();
        comparing = true;
        renderPreview();
      };
      const endCompare = () => {
        comparing = false;
        renderPreview();
      };
      compareBtn.addEventListener("mousedown", startCompare);
      compareBtn.addEventListener("mouseup", endCompare);
      compareBtn.addEventListener("mouseleave", endCompare);
    }

    els.btnParticleInfo?.addEventListener("click", toggleParticleInfoPanel);
    els.btnParticleInfoRestart?.addEventListener("click", () => {
      preview?.restartParticles?.();
      updateParticleInfoPanel();
    });

    els.previewViewport?.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        zoomPreviewByWheel(e.deltaY);
      },
      { passive: false, capture: true },
    );

    window.addEventListener("resize", layoutPreview);
  }

  async function bootstrap() {
    game = await GameStore.resolveGame(gameId);
    if (!game) {
      setStatus(ts("gameNotFound"));
      return;
    }
    gameId = game.id;
    applyEditorLabels();

    serverMode = await ProjectLoader.isServerMode();
    populatePresetOptions();
    populatePostfxPresetOptions();
    updatePostfxParamPanels(ScreenEffectCore.POSTFX_PRESET_NONE);
    await loadResources();
    await loadUiConfig();
    preview = createPreview();
    transitionPreview = createTransitionPreview();
    updatePreviewToolbar();

    const requestedId = params.get("effect");
    const requestedTransitionId = params.get("transition");
    const initialEffectId = await loadProjectEffects(requestedId);
    const initialTransitionId = await loadProjectTransitions(requestedTransitionId);
    bindFieldListeners();
    bindTransitionFieldListeners();
    bindFoldEnableGuards();
    bindEvents();
    setupCurveControls();

    if (requestedTransitionId) {
      await setEditorMode("transition");
      await selectTransition(initialTransitionId, { skipIndexSave: true, silent: true });
      if (!activeTransitionId) setTransitionEditorEnabled(false);
    } else {
      await selectEffect(initialEffectId, { skipIndexSave: true, silent: true });
      if (!activeEffectId) setEditorEnabled(false);
    }

    if (typeof StudioModuleTabs !== "undefined") {
      StudioModuleTabs.setUnsavedChecker(() => !!dirty);
    }
  }

  if (typeof StudioLocale !== "undefined") {
    StudioLocale.syncActiveLocale();
    applyEditorLabels();
  }
  bootstrap();
})();
