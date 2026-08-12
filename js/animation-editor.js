(function () {
  "use strict";

  const params = new URLSearchParams(location.search);
  let game = null;
  let gameId = params.get("game") || "default";
  let serverMode = false;
  let dirty = false;
  let saveTimer = null;
  let saveErrorShown = false;

  let animIndex = AnimationCore.defaultIndex();
  let activeAnimId = null;
  let animation = AnimationCore.defaultAnimation();
  let resources = ResourceCore.defaultRegistry();
  let currentTime = 0;
  let selectedClipId = null;
  let selectedKeyframeTime = null;
  let pxPerSec = AnimationTimeline.DEFAULT_PX_PER_SEC;
  let previewZoom = 1;
  let previewDisplayW = 0;
  let previewDisplayH = 0;
  const PREVIEW_ZOOM_MIN = 0.25;
  const PREVIEW_ZOOM_MAX = 4;
  let timeline = null;
  let preview = null;
  let uiPreview = null;
  let sceneCameraPreview = null;
  let uiTimeline = null;
  let uiConfig = null;
  let previewInteract = null;
  let playback = null;
  let history = null;
  let activeToolsTab = "layer";
  let lastKnownDuration = AnimationCore.DEFAULT_DURATION;
  let curveModal = null;
  /** 预览区右键拖拽平移 */
  let previewPanDrag = null;
  /** 时间轴上只预览当前聚焦属性的段曲线 */
  let activeSegmentCurveProp = null;
  /** 本次变换框拖拽是否新建过关键帧（Blender 式提示用） */
  let transformDragCreatedKeyframe = false;
  /** 自动插帧（默认开，localStorage 记忆） */
  const AUTO_KEY_STORAGE_KEY = "vn-studio-ae-auto-key";
  let autoKeyEnabled = (() => {
    try {
      const raw = localStorage.getItem(AUTO_KEY_STORAGE_KEY);
      if (raw === "0" || raw === "false") return false;
    } catch (_) { /* ignore */ }
    return true;
  })();

  /** 段曲线编辑入口：按动画模式过滤 */
  const SEGMENT_CURVE_DEFS = [
    { prop: "x", fieldId: "prop-x", label: "X", modes: ["fullscreen", "ui"] },
    { prop: "y", fieldId: "prop-y", label: "Y", modes: ["fullscreen", "ui"] },
    { prop: "w", fieldId: "prop-w", label: "W", modes: ["fullscreen", "ui"] },
    { prop: "h", fieldId: "prop-h", label: "H", modes: ["fullscreen", "ui"] },
    { prop: "opacity", fieldId: "prop-opacity", labelKey: "props.opacity", modes: ["fullscreen", "ui"] },
    { prop: "panX", fieldId: "prop-x", labelKey: "propPanX", modes: ["sceneCamera"] },
    { prop: "panY", fieldId: "prop-y", labelKey: "propPanY", modes: ["sceneCamera"] },
    { prop: "zoom", fieldId: "prop-w", labelKey: "propZoom", modes: ["sceneCamera"] },
    { prop: "originX", fieldId: "prop-origin-x", labelKey: "propOriginX", modes: ["sceneCamera"] },
    { prop: "originY", fieldId: "prop-origin-y", labelKey: "propOriginY", modes: ["sceneCamera"] },
  ];

  function t(key, vars) {
    if (typeof StudioLocale === "undefined") return "";
    const pathKey = key.startsWith("animationEditor.") ? key : `animationEditor.${key}`;
    return StudioLocale.getText(pathKey, vars);
  }

  /** 时间轴子模块用：animationEditor.timelineLabels.* */
  function tl(key, vars) {
    return t(`timelineLabels.${key}`, vars);
  }

  function segmentCurveDefLabel(def) {
    if (def.labelKey) return t(def.labelKey);
    return def.label || def.prop;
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
    updatePageSubtitle();
    const tabLayer = document.getElementById("tab-tool-layer");
    if (tabLayer) tabLayer.textContent = t("tabToolLayer");
    if (els.btnCaptureLayerState) els.btnCaptureLayerState.textContent = t("captureLayerState");
    if (els.btnInsertKeyframe) {
      els.btnInsertKeyframe.title = t("insertKeyframeTitle");
    }
    syncAutoKeyButton();
    if (els.durationHandle) els.durationHandle.title = t("durationHandleTitle");
    if (els.previewZoomLabel) els.previewZoomLabel.title = t("previewZoomTitle");
    updatePreviewZoomLabel();
    updateZoomLabel();
    updateEditorMode();
    renderAnimationList();
    renderTimelineView();
  }

  const els = {
    btnBack: document.getElementById("btn-back"),
    pageTitle: document.getElementById("page-title"),
    pageSubtitle: document.getElementById("page-subtitle"),
    animationList: document.getElementById("animation-list"),
    animationListEmpty: document.getElementById("animation-list-empty"),
    sidebarActions: document.getElementById("sidebar-actions"),
    btnNewAnimation: document.getElementById("btn-new-animation"),
    btnRenameAnimation: document.getElementById("btn-rename-animation"),
    btnDeleteAnimation: document.getElementById("btn-delete-animation"),
    btnEmptyCreate: document.getElementById("btn-empty-create"),
    emptyState: document.getElementById("empty-state"),
    editorMain: document.getElementById("editor-main"),
    createAnimationModal: document.getElementById("create-animation-modal"),
    createAnimationBackdrop: document.getElementById("create-animation-backdrop"),
    createAnimationClose: document.getElementById("create-animation-close"),
    createAnimationForm: document.getElementById("create-animation-form"),
    createAnimationCancel: document.getElementById("create-animation-cancel"),
    inputAnimationName: document.getElementById("input-animation-name"),
    inputAnimationKind: document.getElementById("input-animation-kind"),
    fieldTargetScreen: document.getElementById("field-target-screen"),
    inputTargetScreen: document.getElementById("input-target-screen"),
    fieldTargetLayer: document.getElementById("field-target-layer"),
    inputTargetLayer: document.getElementById("input-target-layer"),
    btnCaptureLayerState: document.getElementById("btn-capture-layer-state"),
    timeCurrent: document.getElementById("time-current"),
    inputDuration: document.getElementById("input-duration"),
    statusLine: document.getElementById("status-line"),
    btnSave: document.getElementById("btn-save"),
    btnUndo: document.getElementById("btn-undo"),
    btnRedo: document.getElementById("btn-redo"),
    btnGoStart: document.getElementById("btn-go-start"),
    btnPlayPause: document.getElementById("btn-play-pause"),
    btnAddImageClip: document.getElementById("btn-add-image-clip"),
    btnInsertKeyframe: document.getElementById("btn-insert-keyframe"),
    btnAutoKey: document.getElementById("btn-auto-key"),
    btnZoomOut: document.getElementById("btn-zoom-out"),
    btnZoomIn: document.getElementById("btn-zoom-in"),
    btnZoomFit: document.getElementById("btn-zoom-fit"),
    btnZoomReset: document.getElementById("btn-zoom-reset"),
    zoomLevel: document.getElementById("zoom-level"),
    previewViewport: document.getElementById("preview-viewport"),
    previewScaler: document.getElementById("preview-scaler"),
    previewFrame: document.getElementById("preview-frame"),
    previewFrameUi: document.getElementById("preview-frame-ui"),
    previewPlaceholder: document.getElementById("preview-placeholder"),
    previewProps: document.getElementById("preview-props"),
    previewZoomLabel: document.getElementById("preview-zoom-label"),
    propX: document.getElementById("prop-x"),
    propY: document.getElementById("prop-y"),
    propW: document.getElementById("prop-w"),
    propH: document.getElementById("prop-h"),
    propOpacity: document.getElementById("prop-opacity"),
    btnOpacityPopover: document.getElementById("btn-opacity-popover"),
    opacityPopover: document.getElementById("opacity-popover"),
    propRotation: document.getElementById("prop-rotation"),
    btnRotationPopover: document.getElementById("btn-rotation-popover"),
    rotationPopover: document.getElementById("rotation-popover"),
    propOriginX: document.getElementById("prop-origin-x"),
    propOriginY: document.getElementById("prop-origin-y"),
    btnLayerFront: document.getElementById("btn-layer-front"),
    btnLayerUp: document.getElementById("btn-layer-up"),
    btnLayerDown: document.getElementById("btn-layer-down"),
    btnLayerBack: document.getElementById("btn-layer-back"),
    toolsTabs: document.querySelectorAll("[data-tool-tab]"),
    timelineMeta: document.getElementById("timeline-meta"),
    timelineScroll: document.getElementById("timeline-scroll"),
    timelineRuler: document.getElementById("timeline-ruler"),
    durationHandle: document.getElementById("duration-handle"),
    playhead: document.getElementById("playhead"),
    tracksRoot: document.getElementById("tracks-root"),
    tracksWrap: document.getElementById("tracks-wrap"),
    tracksEmpty: document.getElementById("tracks-empty"),
    imagePickerModal: document.getElementById("image-picker-modal"),
    imagePickerBackdrop: document.getElementById("image-picker-backdrop"),
    imagePickerClose: document.getElementById("image-picker-close"),
    imageUploadForm: document.getElementById("image-upload-form"),
    imageUploadName: document.getElementById("image-upload-name"),
    imageUploadFile: document.getElementById("image-upload-file"),
    imageGrid: document.getElementById("image-grid"),
    imageGridEmpty: document.getElementById("image-grid-empty"),
  };

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function projectFolder() {
    return GameStore.gameFolder(game);
  }

  function indexStorageKey() {
    return `vn_animation_index_${gameId}`;
  }

  function loadAnimIndexFromLocalStorage() {
    try {
      const raw = localStorage.getItem(indexStorageKey());
      if (!raw) return AnimationCore.defaultIndex();
      return AnimationCore.normalizeIndex(JSON.parse(raw));
    } catch {
      return AnimationCore.defaultIndex();
    }
  }

  function saveAnimIndexLocally() {
    localStorage.setItem(indexStorageKey(), JSON.stringify(animIndex));
  }

  function storageKeyFor(animId) {
    return `vn_animation_${gameId}_${animId}`;
  }

  function getActiveEntry() {
    return AnimationCore.findIndexEntry(animIndex, activeAnimId);
  }

  function isUiLayerMode() {
    const entry = getActiveEntry();
    if (entry?.kind === AnimationCore.ANIMATION_KIND_UI_LAYER) return true;
    return AnimationCore.getAnimationKind(animation) === AnimationCore.ANIMATION_KIND_UI_LAYER;
  }

  function isSceneCameraMode() {
    const entry = getActiveEntry();
    if (entry?.kind === AnimationCore.ANIMATION_KIND_SCENE_CAMERA) return true;
    return AnimationCore.getAnimationKind(animation) === AnimationCore.ANIMATION_KIND_SCENE_CAMERA;
  }

  /** UI 图层 / 场景镜头：单轨关键帧时间轴（非 fullscreen clip） */
  function isFlatKeyframeMode() {
    return isUiLayerMode() || isSceneCameraMode();
  }

  function getActiveTargetScreenId() {
    const entry = getActiveEntry();
    return (
      entry?.targetScreenId ||
      animation?.targetScreenId ||
      AnimationCore.DEFAULT_UI_LAYER_SCREEN_ID
    );
  }

  function getActiveTargetLayerId() {
    const entry = getActiveEntry();
    return entry?.targetLayerId || animation?.targetLayerId || "";
  }

  /** 当前目标图层在 ui.json 中的布局基值（相对关键帧合成用） */
  function getActiveUiLayoutBase() {
    return AnimationCore.getUiLayerLayoutBase(
      uiConfig || (typeof UICore !== "undefined" ? UICore.defaultUi() : null),
      getActiveTargetLayerId(),
      getActiveTargetScreenId(),
    );
  }

  /** 采样相对关键帧并合成绝对画布变换（面板 / 拖拽框显示用） */
  function sampleActiveUiLayerAbsolute(time = currentTime) {
    return AnimationCore.sampleUiLayerAnimationAbsolute(
      animation,
      time,
      uiConfig || (typeof UICore !== "undefined" ? UICore.defaultUi() : null),
    );
  }

  function isAutoKeyEnabled() {
    return autoKeyEnabled;
  }

  function syncAutoKeyButton() {
    const btn = els.btnAutoKey;
    if (!btn) return;
    btn.classList.toggle("is-active", autoKeyEnabled);
    btn.setAttribute("aria-pressed", autoKeyEnabled ? "true" : "false");
    btn.title = t("autoKeyTitle");
    btn.textContent = autoKeyEnabled ? t("autoKeyOn") : t("autoKeyOff");
  }

  function setAutoKeyEnabled(next) {
    autoKeyEnabled = !!next;
    try {
      localStorage.setItem(AUTO_KEY_STORAGE_KEY, autoKeyEnabled ? "1" : "0");
    } catch (_) { /* ignore */ }
    syncAutoKeyButton();
    setStatus(autoKeyEnabled ? t("autoKeyOn") : t("autoKeyOff"));
  }

  /** 面板/拖拽给出的绝对变换写入相对关键帧（缺省 opacity 时保留已有关键帧/当前采样）
   * @param {object} [options]
   * @param {boolean} [options.allowCreate] 是否允许新建关键帧；默认跟随自动插帧开关
   * @returns {null|boolean} null=未写入；true=新建；false=更新已有
   */
  function upsertUiLayerAbsoluteProps(absoluteProps, time = currentTime, options = {}) {
    // 严格跟播放头：1ms 量化后落帧，不改 currentTime（标尺不跳）
    const at = AnimationCore.snapKeyframeTime(
      Math.min(Math.max(0, Number(time) || 0), animation?.duration || 0),
    );
    const idxBefore = AnimationCore.findUiLayerKeyframeIndex(animation, at);
    const allowCreate = options.allowCreate != null ? !!options.allowCreate : isAutoKeyEnabled();
    if (idxBefore < 0 && !allowCreate) return null;
    const created = idxBefore < 0;
    const existing = idxBefore >= 0 ? animation.keyframes[idxBefore] : null;
    const sampledAbs = sampleActiveUiLayerAbsolute(at);
    const abs = {
      x: absoluteProps?.x,
      y: absoluteProps?.y,
      w: absoluteProps?.w,
      h: absoluteProps?.h,
      rotation: absoluteProps?.rotation,
      opacity:
        absoluteProps?.opacity != null && Number.isFinite(Number(absoluteProps.opacity))
          ? Number(absoluteProps.opacity)
          : existing != null && Number.isFinite(Number(existing.opacity))
            ? Number(existing.opacity)
            : sampledAbs.opacity,
    };
    const relative = AnimationCore.decomposeUiLayerRelative(abs, getActiveUiLayoutBase());
    const kf = AnimationCore.upsertUiLayerKeyframe(animation, at, relative);
    selectedKeyframeTime = kf?.time ?? at;
    return created;
  }

  /**
   * 全屏 clip 变换前：确保选中片段，并在播放头插帧（若尚无）。
   * 仅自动插帧开启时新建；UI 图层不走这里。
   */
  function ensureKeyframeAtPlayheadForTransform() {
    if (isSceneCameraMode() || isUiLayerMode()) return false;
    if (!isAutoKeyEnabled()) return false;

    if (!selectedClipId) {
      const visible = AnimationCore.collectVisibleClips(animation, currentTime);
      if (visible.length) {
        selectedClipId = visible[visible.length - 1].clip.id;
      }
    }
    if (!selectedClipId) return false;
    const found = AnimationCore.findClip(animation, selectedClipId);
    if (!found) return false;
    if (!AnimationCore.isGlobalTimeInsideClip(found.clip, currentTime)) return false;

    const localTime = AnimationCore.clipLocalTime(found.clip, currentTime);
    const snapped = AnimationCore.snapKeyframeTime(localTime);
    const idx = AnimationCore.findKeyframeIndex(found.clip, snapped);
    if (idx >= 0) {
      selectedKeyframeTime = snapped;
      return false;
    }
    const transform = AnimationCore.sampleClipStatic(found.clip, localTime);
    AnimationCore.upsertKeyframe(found.clip, localTime, transform);
    selectedKeyframeTime = snapped;
    return true;
  }

  function curveParamBoundsForProp(prop) {
    const kind = isUiLayerMode()
      ? AnimationCore.ANIMATION_KIND_UI_LAYER
      : isSceneCameraMode()
        ? AnimationCore.ANIMATION_KIND_SCENE_CAMERA
        : AnimationCore.ANIMATION_KIND_FULLSCREEN;
    return (
      AnimationCore.getCurveParamBounds?.(prop, kind) ||
      AnimationCore.ANIM_CURVE_PARAM_BOUNDS[prop]
    );
  }

  function getEditableUiSegment() {
    if (!isFlatKeyframeMode() || !animation?.keyframes?.length) return null;
    return AnimationCore.findEditableKeyframeSegment(animation.keyframes, currentTime);
  }

  /** 全屏 Image 片段：解析播放头所在 clip（优先选中片段） */
  function resolveClipForSegmentEdit() {
    if (isFlatKeyframeMode()) return null;
    if (selectedClipId) {
      const found = AnimationCore.findClip(animation, selectedClipId);
      if (found && AnimationCore.isGlobalTimeInsideClip(found.clip, currentTime)) {
        return found.clip;
      }
    }
    const visible = AnimationCore.collectVisibleClips(animation, currentTime);
    if (!visible.length) return null;
    if (selectedClipId) {
      const matched = visible.find((item) => item.clip.id === selectedClipId);
      if (matched) return matched.clip;
    }
    return visible[0].clip;
  }

  function getEditableClipSegment() {
    const clip = resolveClipForSegmentEdit();
    if (!clip?.keyframes?.length) return null;
    const localTime = AnimationCore.clipLocalTime(clip, currentTime);
    return AnimationCore.findEditableKeyframeSegment(clip.keyframes, localTime);
  }

  function getEditableSegment() {
    return isFlatKeyframeMode() ? getEditableUiSegment() : getEditableClipSegment();
  }

  function getSegmentCurveEditorMode() {
    if (isSceneCameraMode()) return "sceneCamera";
    if (isUiLayerMode()) return "ui";
    return "fullscreen";
  }

  function isSegmentCurveDefActive(def) {
    const mode = getSegmentCurveEditorMode();
    return def.modes?.includes(mode);
  }

  function setOpacitySlider(transparency) {
    const n = Number(transparency);
    const pct = Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n * 100))) : 0;
    if (els.propOpacity) els.propOpacity.value = String(pct);
    if (els.btnOpacityPopover) els.btnOpacityPopover.textContent = `${pct}%`;
  }

  function closeOpacityPopover() {
    if (els.opacityPopover) els.opacityPopover.hidden = true;
  }

  function setRotationSlider(degrees) {
    const n = Number(degrees);
    const rounded = Number.isFinite(n) ? Math.round(AnimationCore.normalizeRotation(n)) : 0;
    if (els.propRotation) els.propRotation.value = String(rounded);
    if (els.btnRotationPopover) els.btnRotationPopover.textContent = `${rounded}°`;
  }

  function readRotationSlider() {
    const deg = Number(els.propRotation?.value);
    return Number.isFinite(deg) ? AnimationCore.normalizeRotation(deg) : 0;
  }

  function closeRotationPopover() {
    if (els.rotationPopover) els.rotationPopover.hidden = true;
  }

  function closePropPopovers() {
    closeOpacityPopover();
    closeRotationPopover();
  }

  function bindPropPopover(btn, popover) {
    btn?.addEventListener("click", (e) => {
      e.stopPropagation();
      if (!popover || btn.hidden) return;
      const willOpen = popover.hidden;
      closePropPopovers();
      popover.hidden = !willOpen;
    });
  }

  function bindOpacityPopover() {
    bindPropPopover(els.btnOpacityPopover, els.opacityPopover);
  }

  function bindRotationPopover() {
    bindPropPopover(els.btnRotationPopover, els.rotationPopover);
  }

  function bindPropPopovers() {
    bindOpacityPopover();
    bindRotationPopover();
    document.addEventListener("click", (e) => {
      if (e.target.closest(".ae-prop-popover-anchor")) return;
      closePropPopovers();
    });
  }

  function readOpacitySlider() {
    const pct = Number(els.propOpacity?.value);
    return Number.isFinite(pct) ? pct / 100 : 0;
  }

  function getSegmentCurveStatusMessage() {
    if (isFlatKeyframeMode()) {
      if ((animation?.keyframes?.length || 0) < 2) {
        return t("segmentNeedTwoKeyframes");
      }
      return t("segmentNeedBetweenKeyframes");
    }
    if (!selectedClipId && !resolveClipForSegmentEdit()) return t("segmentNeedInClip");
    const clip = resolveClipForSegmentEdit();
    if (!clip) return t("segmentNeedInClip");
    if ((clip.keyframes?.length || 0) < 2) {
      return t("segmentClipNeedTwoKeyframes");
    }
    return t("segmentNeedBetweenKeyframes");
  }

  function setActiveSegmentCurveProp(prop) {
    activeSegmentCurveProp = prop || null;
    renderTimelineView();
  }

  /** 预览区属性标签字色与段曲线颜色一致 */
  function syncPropLabelColors() {
    if (typeof AnimationSegmentViz === "undefined") return;
    for (const def of SEGMENT_CURVE_DEFS) {
      const input = document.getElementById(def.fieldId);
      const label = input?.closest(".ae-preview-prop[data-curve-prop]");
      if (!label) continue;
      const accent = AnimationSegmentViz.getCurveColor(def.prop);
      label.style.setProperty("--ae-prop-accent", accent);
    }
  }

  function setupSegmentCurveControls() {
    if (typeof CurveEditor === "undefined") return;
    if (!curveModal) curveModal = CurveEditor.createModal();

    for (const def of SEGMENT_CURVE_DEFS) {
      const input = document.getElementById(def.fieldId);
      if (!input) continue;
      const row = input.closest(".ae-prop-row");
      if (!row || row.dataset.curveControlsReady) continue;
      row.dataset.curveControlsReady = "1";
      row.classList.add("ae-prop-row-with-curve", "se-field-row-with-curve");

      const thumbWrap = document.createElement("span");
      thumbWrap.className = "se-curve-thumb-wrap";
      thumbWrap.hidden = true;
      const thumbCanvas = document.createElement("canvas");
      thumbCanvas.className = "se-curve-thumb";
      thumbCanvas.width = 120;
      thumbCanvas.height = 32;
      thumbCanvas.title = t("curveThumbTitle");
      thumbCanvas.addEventListener("click", () => {
        setActiveSegmentCurveProp(def.prop);
        openSegmentCurveEditor(def);
      });
      thumbWrap.appendChild(thumbCanvas);

      const linearBtn = document.createElement("button");
      linearBtn.type = "button";
      linearBtn.className = "se-slider-mode-btn";
      linearBtn.title = t("curveSwitchLinearTitle");
      linearBtn.textContent = t("curveLinear");
      linearBtn.hidden = true;
      linearBtn.addEventListener("click", () => switchSegmentToLinear(def));

      const curveBtn = document.createElement("button");
      curveBtn.type = "button";
      curveBtn.className = "se-curve-btn";
      curveBtn.title = t("curveEditTitle");
      curveBtn.textContent = "∿";
      curveBtn.addEventListener("click", () => {
        setActiveSegmentCurveProp(def.prop);
        openSegmentCurveEditor(def);
      });

      row.appendChild(thumbWrap);
      row.appendChild(linearBtn);
      row.appendChild(curveBtn);
    }
    syncPropLabelColors();
    updateSegmentCurvePresentation();
  }

  function updateSegmentCurvePresentation() {
    const seg = getEditableSegment();
    const uiMode = isUiLayerMode();

    for (const def of SEGMENT_CURVE_DEFS) {
      if (!isSegmentCurveDefActive(def)) continue;
      const input = document.getElementById(def.fieldId);
      const row = input?.closest(".ae-prop-row");
      if (!row) continue;

      const thumbWrap = row.querySelector(".se-curve-thumb-wrap");
      const thumbCanvas = thumbWrap?.querySelector(".se-curve-thumb");
      const curveBtn = row.querySelector(".se-curve-btn");
      const linearBtn = row.querySelector(".se-slider-mode-btn");
      const canEdit = !!seg && seg.span > 0;
      const hasCurve = canEdit && AnimationCore.hasSegmentCurve(seg.prev, def.prop);

      if (hasCurve) {
        if (input) input.hidden = true;
        if (def.prop === "opacity") {
          closeOpacityPopover();
          if (els.btnOpacityPopover) els.btnOpacityPopover.hidden = true;
        }
        if (thumbWrap) thumbWrap.hidden = false;
        if (linearBtn) linearBtn.hidden = false;
        if (curveBtn) curveBtn.hidden = true;

        const bounds = curveParamBoundsForProp(def.prop);
        const curve = seg.prev.segmentCurves[def.prop];
        if (thumbCanvas && bounds && CurveEditor?.drawThumbnail) {
          CurveEditor.drawThumbnail(thumbCanvas, {
            curve,
            duration: seg.span,
            min: bounds.min,
            max: bounds.max,
          });
        }
      } else {
        if (input) input.hidden = false;
        if (def.prop === "opacity" && els.btnOpacityPopover) els.btnOpacityPopover.hidden = false;
        if (thumbWrap) thumbWrap.hidden = true;
        if (linearBtn) linearBtn.hidden = true;
        if (curveBtn) {
          curveBtn.hidden = false;
          curveBtn.disabled = !canEdit;
          curveBtn.title = canEdit
            ? t("curveEditSegmentTitle")
            : getSegmentCurveStatusMessage();
        }
      }

      // 高亮当前在时间轴上预览的属性
      const isActiveProp = activeSegmentCurveProp === def.prop;
      row.classList.toggle("is-curve-prop-active", isActiveProp);
      const accent = typeof AnimationSegmentViz !== "undefined"
        ? AnimationSegmentViz.getCurveColor(def.prop)
        : "";
      if (curveBtn && accent) {
        curveBtn.style.setProperty("--ae-curve-accent", accent);
      }
      if (linearBtn && accent) {
        linearBtn.style.setProperty("--ae-curve-accent", accent);
      }
    }
  }

  function openSegmentCurveEditor(def) {
    closePropPopovers();
    const seg = getEditableSegment();
    if (!seg || seg.span <= 0) {
      setStatus(getSegmentCurveStatusMessage());
      return;
    }
    const bounds = curveParamBoundsForProp(def.prop);
    if (!bounds) return;

    const { prev, next, span } = seg;
    const startVal = prev[def.prop];
    const endVal = next[def.prop];
    const existing = prev.segmentCurves?.[def.prop];
    const curveKind = isUiLayerMode()
      ? AnimationCore.ANIMATION_KIND_UI_LAYER
      : isSceneCameraMode()
        ? AnimationCore.ANIMATION_KIND_SCENE_CAMERA
        : AnimationCore.ANIMATION_KIND_FULLSCREEN;
    const curve = existing
      || AnimationCore.createDefaultSegmentCurve(def.prop, span, startVal, endVal, curveKind);

    curveModal.open({
      mode: "segment",
      lockTime: true,
      lockEndpoints: true,
      label: def.label,
      title: def.label,
      segmentHint: `${prev.time.toFixed(1)}s → ${next.time.toFixed(1)}s`,
      duration: span,
      min: bounds.min,
      max: bounds.max,
      startValue: startVal,
      endValue: endVal,
      curve,
      onApply: (result) => {
        setActiveSegmentCurveProp(def.prop);
        if (!prev.segmentCurves) prev.segmentCurves = {};
        if (!result) {
          delete prev.segmentCurves[def.prop];
          if (!Object.keys(prev.segmentCurves).length) delete prev.segmentCurves;
        } else {
          const normalized = AnimationCore.normalizeSegmentCurve(
            result,
            def.prop,
            span,
            startVal,
            endVal,
            curveKind,
          );
          if (normalized) prev.segmentCurves[def.prop] = normalized;
          else {
            delete prev.segmentCurves[def.prop];
            if (!Object.keys(prev.segmentCurves).length) delete prev.segmentCurves;
          }
        }
        updateSegmentCurvePresentation();
        renderPreview();
        renderTimelineView();
        markDirty();
        recordHistoryNow();
      },
    });
  }

  function switchSegmentToLinear(def) {
    setActiveSegmentCurveProp(def.prop);
    const seg = getEditableSegment();
    if (!seg?.prev?.segmentCurves?.[def.prop]) return;
    delete seg.prev.segmentCurves[def.prop];
    if (!Object.keys(seg.prev.segmentCurves).length) delete seg.prev.segmentCurves;
    updateSegmentCurvePresentation();
    renderPreview();
    markDirty();
    recordHistoryNow();
  }

  function renderTimelineView() {
    if (isFlatKeyframeMode()) uiTimeline?.render();
    else timeline?.render();
    updateSegmentCurvePresentation();
  }

  function renderPlayheadView() {
    if (isFlatKeyframeMode()) uiTimeline?.renderPlayhead();
    else timeline?.renderPlayhead();
  }

  function updateEditorMode() {
    const flatMode = isFlatKeyframeMode();
    const uiMode = isUiLayerMode();
    const sceneMode = isSceneCameraMode();
    document.querySelectorAll(".ae-toolbar-fullscreen").forEach((el) => {
      el.hidden = flatMode;
    });
    document.querySelectorAll(".ae-toolbar-ui").forEach((el) => {
      el.hidden = !uiMode;
    });
    document.querySelectorAll(".ae-prop-fullscreen").forEach((el) => {
      el.hidden = flatMode;
    });
    document.querySelectorAll(".ae-prop-ui").forEach((el) => {
      el.hidden = !uiMode;
    });
    const labelH = document.getElementById("label-prop-h");
    const labelOpacity = document.getElementById("label-prop-opacity");
    if (labelH) labelH.hidden = sceneMode;
    if (labelOpacity) labelOpacity.hidden = sceneMode;
    if (els.propH) els.propH.hidden = sceneMode;
    document.querySelectorAll(".ae-prop-scene-only").forEach((el) => {
      el.hidden = !sceneMode;
    });
    if (els.propW) {
      els.propW.step = sceneMode ? "0.01" : "1";
      els.propW.min = sceneMode ? "0.01" : "1";
    }
    const labelX = document.querySelector('label.ae-preview-prop[data-curve-prop="x"]');
    const labelY = document.querySelector('label.ae-preview-prop[data-curve-prop="y"]');
    const labelW = document.getElementById("label-prop-w");
    if (labelX) labelX.childNodes[0].textContent = sceneMode ? `${t("propPanX")} ` : "X ";
    if (labelY) labelY.childNodes[0].textContent = sceneMode ? `${t("propPanY")} ` : "Y ";
    if (labelW) labelW.childNodes[0].textContent = sceneMode ? `${t("propZoom")} ` : "W ";
    if (els.previewPlaceholder) {
      els.previewPlaceholder.innerHTML = sceneMode
        ? `<p>${escapeHtml(t("previewSceneTitle"))}</p><small>${escapeHtml(t("previewSceneHint"))}</small>`
        : uiMode
          ? `<p>${escapeHtml(t("previewUiTitle"))}</p><small>${escapeHtml(t("previewUiHint"))}</small>`
          : `<p>${escapeHtml(t("previewPlaceholder"))}</p><small>${escapeHtml(t("previewHint"))}</small>`;
    }
    if (els.previewFrame) els.previewFrame.hidden = flatMode;
    if (els.previewFrameUi) els.previewFrameUi.hidden = !flatMode;
    if (flatMode) {
      uiPreview?.resetMountedScreen?.();
      sceneCameraPreview?.resetMountedScreen?.();
    }
    if (els.tracksEmpty) {
      if (flatMode) {
        els.tracksEmpty.hidden = true;
      } else {
        els.tracksEmpty.textContent = t("noTracks");
        els.tracksEmpty.hidden = (animation?.tracks?.length || 0) > 0;
      }
    }
    updateLayerControls();
    syncTransformProps();
    syncPropLabelColors();
    updateSegmentCurvePresentation();
    previewInteract?.syncOverlay();
  }

  async function loadUiConfig() {
    const folder = projectFolder();
    if (folder && serverMode) {
      try {
        const data = await ProjectLoader.getUi(folder);
        uiConfig = UICore.normalizeUi(data?.ui);
        return;
      } catch (e) {
        console.warn("[animation] 读取 ui.json 失败:", e);
      }
    }
    if (folder) {
      try {
        const res = await fetch(`${GameStore.gameRoot(game)}/ui.json`);
        if (res.ok) {
          uiConfig = UICore.normalizeUi(await res.json());
          return;
        }
      } catch {
        /* ignore */
      }
    }
    uiConfig = UICore.defaultUi();
  }

  function populateTargetScreenOptions() {
    if (!els.inputTargetScreen) return;
    const screens = AnimationCore.listUiAnimatableScreens();
    els.inputTargetScreen.innerHTML = screens
      .map(
        (screen) =>
          `<option value="${escapeHtml(screen.id)}">${escapeHtml(screen.name)}</option>`,
      )
      .join("");
  }

  function populateTargetLayerOptions(screenId = els.inputTargetScreen?.value) {
    if (!els.inputTargetLayer) return;
    const sid = screenId || AnimationCore.DEFAULT_UI_LAYER_SCREEN_ID;
    const layers = AnimationCore.listUiAnimatableLayers(
      uiConfig || UICore.defaultUi(),
      sid,
    );
    els.inputTargetLayer.innerHTML = layers
      .map((layer) => `<option value="${escapeHtml(layer.id)}">${escapeHtml(layer.name)}</option>`)
      .join("");
  }

  function updatePageSubtitle() {
    const entry = getActiveEntry();
    if (els.pageSubtitle) {
      els.pageSubtitle.textContent = entry
        ? t("pageSubtitleEditing", { name: entry.name })
        : t("pageSubtitle");
    }
  }

  function updateUrlAnimId(animId) {
    const url = new URL(location.href);
    if (animId) url.searchParams.set("anim", animId);
    else url.searchParams.delete("anim");
    window.history.replaceState(null, "", url);
  }

  function setEditorEnabled(enabled) {
    const controls = [
      els.btnSave,
      els.btnUndo,
      els.btnRedo,
      els.btnGoStart,
      els.btnPlayPause,
      els.inputDuration,
      els.btnAddImageClip,
      els.btnInsertKeyframe,
      els.btnAutoKey,
      els.btnZoomOut,
      els.btnZoomIn,
      els.btnZoomFit,
      els.btnZoomReset,
      els.propX,
      els.propY,
      els.propW,
      els.propH,
      els.btnOpacityPopover,
      els.btnRotationPopover,
      els.btnLayerFront,
      els.btnLayerUp,
      els.btnLayerDown,
      els.btnLayerBack,
    ];
    for (const el of controls) {
      if (el) el.disabled = !enabled;
    }
    if (els.editorMain) els.editorMain.classList.toggle("is-disabled", !enabled);
    if (els.emptyState) els.emptyState.hidden = enabled;
    if (els.sidebarActions) els.sidebarActions.hidden = !enabled;
  }

  function renderAnimationList() {
    const items = animIndex.animations || [];
    if (els.animationListEmpty) {
      els.animationListEmpty.hidden = items.length > 0;
    }
    if (!els.animationList) return;
    els.animationList.innerHTML = items
      .map((item) => {
        const kindBadge =
          item.kind === AnimationCore.ANIMATION_KIND_UI_LAYER
            ? `<span class="ae-animation-item-kind">UI${item.targetScreenId && item.targetScreenId !== "game" ? `·${escapeHtml(UICore.SCREEN_LABELS?.[item.targetScreenId] || item.targetScreenId)}` : ""}</span>`
            : item.kind === AnimationCore.ANIMATION_KIND_SCENE_CAMERA
              ? `<span class="ae-animation-item-kind">${escapeHtml(t("kindCamera"))}</span>`
              : "";
        return `
        <li>
          <button type="button" class="ae-animation-item${item.id === activeAnimId ? " is-active" : ""}" data-anim-id="${escapeHtml(item.id)}">
            <span class="ae-animation-item-name">${kindBadge}${escapeHtml(item.name)}</span>
            <span class="ae-animation-item-meta">${escapeHtml(item.lastEdited || "")}</span>
          </button>
        </li>
      `;
      })
      .join("");
  }

  function loadAnimationFromLocalStorage(animId) {
    if (!animId) return AnimationCore.defaultAnimation();
    try {
      const raw = localStorage.getItem(storageKeyFor(animId));
      if (!raw) return AnimationCore.defaultAnimation();
      return sanitizeAnimation(JSON.parse(raw));
    } catch {
      return AnimationCore.defaultAnimation();
    }
  }

  function cacheAnimationLocally(animId, data) {
    if (!animId) return;
    localStorage.setItem(storageKeyFor(animId), JSON.stringify(data));
  }

  async function loadAnimationFile(animId) {
    if (!animId) return AnimationCore.defaultAnimation();
    const folder = projectFolder();

    if (folder && serverMode) {
      try {
        const result = await ProjectLoader.getAnimationOverview(folder, animId);
        if (result?.animation) {
          const data = sanitizeAnimation(result.animation);
          cacheAnimationLocally(animId, data);
          return data;
        }
      } catch (e) {
        console.warn("[animation] 读取动画失败，回退 localStorage:", e);
      }
    }

    return loadAnimationFromLocalStorage(animId);
  }

  async function loadProjectAnimations(requestedAnimId) {
    const folder = projectFolder();
    let resolvedAnimId = null;

    if (folder && serverMode) {
      try {
        const overview = await ProjectLoader.getAnimationOverview(folder, requestedAnimId || undefined);
        animIndex = AnimationCore.normalizeIndex(overview?.index);
        saveAnimIndexLocally();
        if (requestedAnimId && AnimationCore.findIndexEntry(animIndex, requestedAnimId)) {
          resolvedAnimId = requestedAnimId;
        } else if (
          animIndex.activeAnimationId
          && AnimationCore.findIndexEntry(animIndex, animIndex.activeAnimationId)
        ) {
          resolvedAnimId = animIndex.activeAnimationId;
        }
      } catch (e) {
        console.warn("[animation] 读取动画列表失败，回退 localStorage:", e);
        animIndex = loadAnimIndexFromLocalStorage();
      }
    } else {
      animIndex = loadAnimIndexFromLocalStorage();
      if (requestedAnimId && AnimationCore.findIndexEntry(animIndex, requestedAnimId)) {
        resolvedAnimId = requestedAnimId;
      } else if (
        animIndex.activeAnimationId
        && AnimationCore.findIndexEntry(animIndex, animIndex.activeAnimationId)
      ) {
        resolvedAnimId = animIndex.activeAnimationId;
      }
    }

    renderAnimationList();
    return resolvedAnimId;
  }

  async function selectAnimation(animId, options = {}) {
    if (!options.force && activeAnimId === animId) return;

    if (activeAnimId && dirty) {
      await persistAnimation({ silent: true });
    }

    playback?.pause();
    activeAnimId = animId || null;
    animIndex.activeAnimationId = activeAnimId;
    saveAnimIndexLocally();
    updateUrlAnimId(activeAnimId);
    renderAnimationList();
    updatePageSubtitle();

    if (!activeAnimId) {
      animation = AnimationCore.defaultAnimation();
      selectedClipId = null;
      selectedKeyframeTime = null;
      currentTime = 0;
      dirty = false;
      setEditorEnabled(false);
      els.inputDuration.value = String(animation.duration);
      history?.init();
      timeline?.render();
      renderTransport();
      renderPreview();
      updateLayerControls();
      updatePlaybackUi();
      updateUndoRedoButtons({ canUndo: false, canRedo: false });
      setStatus(t("status.selectOrCreateFirst"));
      return;
    }

    if (options.animation) {
      animation = sanitizeAnimation(options.animation);
      cacheAnimationLocally(activeAnimId, animation);
    } else {
      animation = await loadAnimationFile(activeAnimId);
    }
    currentTime = 0;
    selectedClipId = null;
    selectedKeyframeTime = null;
    lastKnownDuration = animation.duration;
    els.inputDuration.value = String(animation.duration);
    history?.init();
    setEditorEnabled(true);
    updateEditorMode();
    if (isFlatKeyframeMode()) uiPreview?.resetMountedScreen?.();
    if (isSceneCameraMode()) sceneCameraPreview?.resetMountedScreen?.();
    renderTimelineView();
    updateZoomLabel();
    renderTransport();
    layoutPreview();
    renderPreview();
    updatePlaybackUi();

    const folder = projectFolder();
    if (folder && serverMode && !options.skipIndexSave) {
      try {
        await ProjectLoader.saveAnimationIndex(folder, animIndex);
      } catch (e) {
        console.warn("[animation] 更新 activeAnimationId 失败:", e);
      }
    }

    if (!options.silent) {
      markClean(serverMode && folder ? t("statusReady") : t("status.cachedBrowser"));
    }
  }

  function openCreateAnimationModal() {
    els.createAnimationForm?.reset();
    if (els.inputAnimationKind) els.inputAnimationKind.value = "fullscreen";
    syncCreateModalFields();
    if (els.createAnimationModal) els.createAnimationModal.hidden = false;
    els.inputAnimationName?.focus();
  }

  function syncCreateModalFields() {
    const kind = els.inputAnimationKind?.value;
    const uiKind = kind === AnimationCore.ANIMATION_KIND_UI_LAYER;
    const sceneKind = kind === AnimationCore.ANIMATION_KIND_SCENE_CAMERA;
    for (const el of [els.fieldTargetScreen, els.fieldTargetLayer]) {
      if (el) el.hidden = !uiKind;
    }
    if (els.inputTargetLayer) els.inputTargetLayer.required = !!uiKind;
    if (els.inputTargetScreen) els.inputTargetScreen.required = !!uiKind;
    if (uiKind) {
      populateTargetScreenOptions();
      populateTargetLayerOptions();
    }
  }

  function closeCreateAnimationModal() {
    if (els.createAnimationModal) els.createAnimationModal.hidden = true;
  }

  async function handleCreateAnimation(e) {
    e?.preventDefault();
    const name = els.inputAnimationName?.value.trim();
    if (!name) {
      setStatus(t("status.fillAnimationName"));
      return;
    }

    setStatus(t("status.creating"));
    try {
      const folder = projectFolder();
      let entry = null;
      let animData = AnimationCore.defaultAnimation();

      if (folder && serverMode) {
        const result = await ProjectLoader.createAnimation(folder, {
          name,
          kind: els.inputAnimationKind?.value || AnimationCore.ANIMATION_KIND_FULLSCREEN,
          targetScreenId: els.inputTargetScreen?.value || AnimationCore.DEFAULT_UI_LAYER_SCREEN_ID,
          targetLayerId: els.inputTargetLayer?.value || "",
        });
        if (!result?.entry?.id) throw new Error(t("messages.createNoEntry"));
        entry = AnimationCore.normalizeIndexEntry(result.entry);
        animData = sanitizeAnimation(result.animation || animData);
        try {
          const overview = await ProjectLoader.getAnimationOverview(folder);
          if (overview?.index) {
            animIndex = AnimationCore.normalizeIndex(overview.index);
          }
        } catch (syncErr) {
          console.warn("[animation] 刷新动画列表失败，使用创建结果:", syncErr);
          if (!AnimationCore.findIndexEntry(animIndex, entry.id)) {
            animIndex.animations.push(entry);
          }
          animIndex.activeAnimationId = entry.id;
        }
      } else {
        entry = AnimationCore.defaultIndexEntry(name);
        const createKind = els.inputAnimationKind?.value || AnimationCore.ANIMATION_KIND_FULLSCREEN;
        if (createKind === AnimationCore.ANIMATION_KIND_UI_LAYER) {
          const targetScreenId =
            els.inputTargetScreen?.value || AnimationCore.DEFAULT_UI_LAYER_SCREEN_ID;
          const targetLayerId = els.inputTargetLayer?.value || "";
          entry.kind = AnimationCore.ANIMATION_KIND_UI_LAYER;
          entry.targetScreenId = targetScreenId;
          entry.targetLayerId = targetLayerId;
          animData = AnimationCore.defaultUiLayerAnimation(
            targetLayerId,
            AnimationCore.buildUiLayerInitialState(
              uiConfig || UICore.defaultUi(),
              targetLayerId,
              targetScreenId,
            ),
            targetScreenId,
          );
        } else if (createKind === AnimationCore.ANIMATION_KIND_SCENE_CAMERA) {
          entry.kind = AnimationCore.ANIMATION_KIND_SCENE_CAMERA;
          animData = AnimationCore.defaultSceneCameraAnimation();
        }
        if (!AnimationCore.findIndexEntry(animIndex, entry.id)) {
          animIndex.animations.push(entry);
        }
        animIndex.activeAnimationId = entry.id;
      }

      if (!AnimationCore.findIndexEntry(animIndex, entry.id)) {
        animIndex.animations.push(entry);
      }
      animIndex.activeAnimationId = entry.id;
      saveAnimIndexLocally();
      cacheAnimationLocally(entry.id, animData);
      closeCreateAnimationModal();

      await selectAnimation(entry.id, {
        force: true,
        skipIndexSave: !folder || !serverMode,
        silent: true,
        animation: animData,
      });

      const modeHint = folder && serverMode ? t("status.savedProject") : t("status.cachedBrowser");
      setStatus(t("status.created", { name: entry.name, hint: modeHint }));
    } catch (err) {
      console.error("[animation] 创建失败:", err);
      setStatus(err.message || t("status.createFailed"));
    }
  }

  async function renameActiveAnimation() {
    if (!activeAnimId) return;
    const entry = getActiveEntry();
    if (!entry) return;
    const nextName = window.prompt(t("prompts.renameAnimation"), entry.name);
    if (nextName == null) return;
    const trimmed = nextName.trim();
    if (!trimmed) {
      setStatus(t("status.nameRequired"));
      return;
    }
    const folder = projectFolder();
    try {
      if (folder && serverMode) {
        const result = await ProjectLoader.renameAnimation(folder, activeAnimId, trimmed);
        entry.name = result.entry.name;
        entry.lastEdited = result.entry.lastEdited;
      } else {
        entry.name = trimmed;
        entry.lastEdited = AnimationCore.todayStr();
        saveAnimIndexLocally();
      }
      renderAnimationList();
      updatePageSubtitle();
      setStatus(t("status.renamed"));
    } catch (err) {
      setStatus(err.message || t("status.renameFailed"));
    }
  }

  async function deleteActiveAnimation() {
    if (!activeAnimId) return;
    const entry = getActiveEntry();
    if (!entry) return;
    if (!window.confirm(t("prompts.deleteAnimation", { name: entry.name }))) return;

    const deletingId = activeAnimId;
    const folder = projectFolder();
    try {
      let nextAnimId = null;
      if (folder && serverMode) {
        const result = await ProjectLoader.deleteAnimation(folder, deletingId);
        const overview = await ProjectLoader.getAnimationOverview(folder);
        animIndex = AnimationCore.normalizeIndex(overview?.index || animIndex);
        nextAnimId = result.activeAnimationId || null;
      } else {
        animIndex.animations = animIndex.animations.filter((item) => item.id !== deletingId);
        nextAnimId = animIndex.animations[0]?.id || null;
        animIndex.activeAnimationId = nextAnimId;
        saveAnimIndexLocally();
      }
      localStorage.removeItem(storageKeyFor(deletingId));
      dirty = false;
      await selectAnimation(nextAnimId, { skipIndexSave: true, force: true, silent: true });
      setStatus(t("status.deleted"));
    } catch (err) {
      setStatus(err.message || t("status.deleteFailed"));
    }
  }

  function sanitizeAnimation(data) {
    return AnimationCore.normalizeAnimation(data);
  }

  function setStatus(text) {
    if (!els.statusLine) return;
    els.statusLine.textContent = text;
    // 极窄窗口仍可能截断时，悬停可看全文
    els.statusLine.title = text;
  }

  function markDirty(options = {}) {
    if (!activeAnimId) return;
    dirty = true;
    setStatus(t("status.unsaved"));
    scheduleSave();
    if (!options.skipHistory) {
      history?.schedulePush();
    }
  }

  function markClean(text) {
    dirty = false;
    setStatus(text || t("status.saved"));
  }

  function assetUrl(file) {
    const folder = projectFolder();
    if (!folder || !file) return "";
    return `${ProjectLoader.projectPath(folder)}/${file}`;
  }

  function getImageById(id) {
    return resources.images.find((img) => img.id === id) || null;
  }

  function getClipLabel(clip) {
    const image = getImageById(clip.assetId);
    return image?.name || clip.assetId || "";
  }

  async function loadResources() {
    const folder = projectFolder();
    if (folder && serverMode) {
      const data = await ProjectLoader.getResources(folder);
      resources = ResourceCore.normalizeRegistry(data?.resources);
      return;
    }
    if (folder) {
      try {
        const res = await fetch(`${GameStore.gameRoot(game)}/resources.json`);
        if (res.ok) {
          resources = ResourceCore.normalizeRegistry(await res.json());
          return;
        }
      } catch {
        /* ignore */
      }
    }
    resources = ResourceCore.defaultRegistry();
  }

  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      persistAnimation({ silent: true });
    }, 600);
  }

  async function persistAnimation(options = {}) {
    if (!activeAnimId) return;
    const data = sanitizeAnimation(animation);
    animation = data;
    if (selectedClipId && !AnimationCore.findClip(animation, selectedClipId)) {
      selectedClipId = null;
    }
    updateLayerControls();
    cacheAnimationLocally(activeAnimId, data);

    const folder = projectFolder();
    if (!folder || !serverMode) {
      if (!options.silent) markClean(t("status.cachedBrowser"));
      return;
    }

    try {
      await ProjectLoader.saveAnimationFile(folder, activeAnimId, data);
      saveErrorShown = false;
      markClean(options.silent ? t("status.autoSaved") : t("status.saved"));
    } catch (e) {
      console.warn("[animation] 写入动画失败:", e);
      if (!options.silent) setStatus(t("status.saveFailed"));
      else if (!saveErrorShown) {
        saveErrorShown = true;
        setStatus(t("status.autoSaveFailedCached"));
      }
    }
  }

  function clampTime(time) {
    return Math.min(Math.max(0, time), animation.duration);
  }

  function scrollPlayheadIntoView() {
    const scroll = els.timelineScroll;
    if (!scroll) return;
    const gutter = 120;
    const playheadLeft = currentTime * pxPerSec;
    const viewLeft = scroll.scrollLeft;
    const viewRight = viewLeft + scroll.clientWidth - gutter;
    const margin = 48;
    if (playheadLeft < viewLeft + margin) {
      scroll.scrollLeft = Math.max(0, playheadLeft - margin);
    } else if (playheadLeft > viewRight - margin) {
      scroll.scrollLeft = Math.max(0, playheadLeft - scroll.clientWidth + gutter + margin);
    }
  }

  function setCurrentTime(time, options = {}) {
    if (playback?.isPlaying() && !options.fromPlayback) {
      playback.pause();
    }
    currentTime = clampTime(time);
    renderTransport();
    renderPlayheadView();
    renderPreview();
    updateSegmentCurvePresentation();
    if (playback?.isPlaying() || options.fromPlayback) {
      scrollPlayheadIntoView();
    }
  }

  function updatePlaybackUi() {
    const playing = playback?.isPlaying() ?? false;
    if (els.btnPlayPause) {
      els.btnPlayPause.textContent = playing ? "⏸" : "▶";
      els.btnPlayPause.classList.toggle("is-playing", playing);
      els.btnPlayPause.setAttribute("aria-pressed", playing ? "true" : "false");
      els.btnPlayPause.title = playing ? t("pauseTitle") : t("playTitle");
    }
    syncTransformProps();
    previewInteract?.syncOverlay();
  }

  function updateUndoRedoButtons(state = {}) {
    if (els.btnUndo) els.btnUndo.disabled = state.canUndo === false;
    if (els.btnRedo) els.btnRedo.disabled = state.canRedo === false;
  }

  function applyHistorySnapshot(snap) {
    playback?.pause();
    animation = sanitizeAnimation(snap.animation);
    selectedClipId = snap.selectedClipId || null;
    selectedKeyframeTime = snap.selectedKeyframeTime ?? null;
    if (selectedClipId && !AnimationCore.findClip(animation, selectedClipId)) {
      selectedClipId = null;
      selectedKeyframeTime = null;
    }
    currentTime = clampTime(snap.currentTime ?? 0);
    els.inputDuration.value = String(animation.duration);
    updateEditorMode();
    renderTimelineView();
    updateLayerControls();
    renderTransport();
    renderPreview();
    updatePlaybackUi();
    markDirty({ skipHistory: true });
  }

  function recordHistoryNow() {
    history?.recordNow();
  }

  function setDuration(duration) {
    const prevDuration = animation.duration;
    if (isSceneCameraMode()) {
      animation.duration = duration;
      AnimationCore.syncSceneCameraDurationEndKeyframe(animation, prevDuration);
      animation = sanitizeAnimation(animation);
    } else if (isUiLayerMode()) {
      animation.duration = duration;
      AnimationCore.syncUiLayerDurationEndKeyframe(animation, prevDuration);
      animation = sanitizeAnimation(animation);
    } else {
      const next = AnimationCore.normalizeAnimation({
        ...animation,
        duration,
      });
      animation.duration = next.duration;
    }
    lastKnownDuration = animation.duration;
    if (currentTime > animation.duration) currentTime = animation.duration;
    els.inputDuration.value = String(animation.duration);
    renderTimelineView();
    if (!isFlatKeyframeMode()) timeline?.render();
    markDirty();
    recordHistoryNow();
  }

  function setSelectedClipId(clipId) {
    selectedClipId = clipId || null;
    selectedKeyframeTime = null;
    updateLayerControls();
    renderPreview();
    timeline?.render();
    updateSegmentCurvePresentation();
  }

  function setSelectedKeyframeTime(time) {
    selectedKeyframeTime = time == null ? null : time;
    renderTimelineView();
  }

  function getUiClipLabel() {
    const layerId = getActiveTargetLayerId();
    const screenId = getActiveTargetScreenId();
    if (!layerId || typeof UICore === "undefined") return t("kindUiLayer");
    const ui = uiConfig || UICore.defaultUi();
    return UICore.getLayerLabel(ui, layerId, screenId);
  }

  function getSelectedTrackId() {
    if (!selectedClipId) return null;
    return AnimationCore.findClip(animation, selectedClipId)?.track.id || null;
  }

  function getFlatKeyframeClipLabel() {
    if (isSceneCameraMode()) return t("kindSceneCamera");
    return getUiClipLabel();
  }

  function updateLayerControls() {
    if (isFlatKeyframeMode()) {
      for (const el of [els.btnLayerFront, els.btnLayerUp, els.btnLayerDown, els.btnLayerBack]) {
        if (el) el.disabled = true;
      }
      return;
    }
    const trackId = getSelectedTrackId();
    const index = trackId != null ? AnimationCore.findTrackIndex(animation, trackId) : -1;
    const count = animation.tracks.length;
    const hasSelection = index >= 0;

    const setDisabled = (el, disabled) => {
      if (el) el.disabled = disabled;
    };

    setDisabled(els.btnLayerFront, !hasSelection || index >= count - 1);
    setDisabled(els.btnLayerUp, !hasSelection || index >= count - 1);
    setDisabled(els.btnLayerDown, !hasSelection || index <= 0);
    setDisabled(els.btnLayerBack, !hasSelection || index <= 0);
  }

  function reorderSelectedTrack(action) {
    const trackId = getSelectedTrackId();
    if (!trackId) return;

    let ok = false;
    if (action === "front") ok = AnimationCore.moveTrackToFront(animation, trackId);
    else if (action === "back") ok = AnimationCore.moveTrackToBack(animation, trackId);
    else if (action === "up") ok = AnimationCore.moveTrackUp(animation, trackId);
    else if (action === "down") ok = AnimationCore.moveTrackDown(animation, trackId);

    if (!ok) return;
    timeline?.render();
    updateLayerControls();
    renderPreview();
    markDirty();
    recordHistoryNow();
  }

  function setToolsTab(tabId) {
    activeToolsTab = tabId;
    document.querySelectorAll(".ae-tools-tab").forEach((tab) => {
      const on = tab.dataset.toolTab === tabId;
      tab.classList.toggle("is-active", on);
      tab.setAttribute("aria-selected", on ? "true" : "false");
    });
    document.querySelectorAll(".ae-tools-pane").forEach((pane) => {
      pane.classList.toggle("is-active", pane.dataset.toolPane === tabId);
    });
  }

  function renderTransport() {
    if (els.timeCurrent) {
      els.timeCurrent.textContent = AnimationCore.formatTime(currentTime);
    }
  }

  function updateZoomLabel() {
    if (!els.zoomLevel) return;
    const pct = Math.round((pxPerSec / AnimationTimeline.DEFAULT_PX_PER_SEC) * 100);
    els.zoomLevel.textContent = `${pct}%`;
    els.zoomLevel.title = t("zoomLevelTitle", { pxPerSec: Math.round(pxPerSec) });
  }

  function timelineZoomAnchorX() {
    const scroll = els.timelineScroll;
    if (!scroll) return null;
    const rect = scroll.getBoundingClientRect();
    const gutter = 120;
    return rect.left + gutter + (scroll.clientWidth - gutter) * 0.5;
  }

  function layoutPreview() {
    preview?.layoutPreview();
    uiPreview?.layoutPreview();
    sceneCameraPreview?.layoutPreview();
    previewInteract?.syncOverlay();
    syncPreviewDisplaySize();
    updatePreviewViewportScroll();
    updatePreviewZoomLabel();
  }

  function syncPreviewDisplaySize() {
    const vp = els.previewViewport;
    if (!vp) return;
    const pad = 32;
    const availW = Math.max(100, vp.clientWidth - pad);
    const availH = Math.max(100, vp.clientHeight - pad);
    const fit = Math.min(
      availW / AnimationCore.CANVAS_W,
      availH / AnimationCore.CANVAS_H,
    );
    const scale = fit * previewZoom;
    previewDisplayW = AnimationCore.CANVAS_W * scale;
    previewDisplayH = AnimationCore.CANVAS_H * scale;
  }

  function updatePreviewZoomLabel() {
    if (!els.previewZoomLabel) return;
    const pct = Math.round(previewZoom * 100);
    els.previewZoomLabel.textContent = `1920 × 1080 · ${pct}%`;
    els.previewZoomLabel.title = t("previewZoomTitle");
  }

  /** 预览区：按住右键拖拽平移（依赖 is-scrollable 时的滚动条） */
  function bindPreviewPan() {
    const vp = els.previewViewport;
    if (!vp) return;

    vp.addEventListener("contextmenu", (e) => {
      e.preventDefault();
    });

    vp.addEventListener("pointerdown", (e) => {
      if (e.button !== 2) return;
      if (e.target.closest(".ae-transform-box, .ae-preview-overlay [data-handle]")) return;

      e.preventDefault();
      previewPanDrag = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        scrollLeft: vp.scrollLeft,
        scrollTop: vp.scrollTop,
      };
      vp.setPointerCapture(e.pointerId);
      vp.classList.add("is-panning");
    });

    const endPreviewPan = (e) => {
      if (!previewPanDrag) return;
      if (e.pointerId !== previewPanDrag.pointerId) return;
      try {
        vp.releasePointerCapture(previewPanDrag.pointerId);
      } catch (_) { /* 指针已释放 */ }
      previewPanDrag = null;
      vp.classList.remove("is-panning");
    };

    vp.addEventListener("pointermove", (e) => {
      if (!previewPanDrag || e.pointerId !== previewPanDrag.pointerId) return;
      const dx = e.clientX - previewPanDrag.startX;
      const dy = e.clientY - previewPanDrag.startY;
      vp.scrollLeft = previewPanDrag.scrollLeft - dx;
      vp.scrollTop = previewPanDrag.scrollTop - dy;
      e.preventDefault();
    });

    vp.addEventListener("pointerup", endPreviewPan);
    vp.addEventListener("pointercancel", endPreviewPan);
  }

  function updatePreviewViewportScroll() {
    const vp = els.previewViewport;
    if (!vp) return;
    const pad = 32;
    const availW = Math.max(100, vp.clientWidth - pad);
    const availH = Math.max(100, vp.clientHeight - pad);
    const needsScroll =
      previewDisplayW > availW + 2 || previewDisplayH > availH + 2;
    vp.classList.toggle("is-scrollable", needsScroll);
  }

  function handlePreviewWheel(e) {
    e.preventDefault();
    e.stopPropagation();
    zoomPreviewByWheel(e.deltaY);
  }

  function zoomPreviewByWheel(deltaY) {
    const factor = deltaY < 0 ? 1.1 : 1 / 1.1;
    const next = Math.min(PREVIEW_ZOOM_MAX, Math.max(PREVIEW_ZOOM_MIN, previewZoom * factor));
    if (Math.abs(next - previewZoom) < 1e-4) return;
    previewZoom = next;
    layoutPreview();
  }

  function syncTransformProps() {
    if (isSceneCameraMode()) {
      const showProps = !(playback?.isPlaying());
      if (els.previewProps) els.previewProps.hidden = !showProps;
      const sampled = AnimationCore.sampleSceneCameraAnimation(animation, currentTime);
      if (els.propX) els.propX.value = String(Math.round(sampled.panX));
      if (els.propY) els.propY.value = String(Math.round(sampled.panY));
      if (els.propW) els.propW.value = String(Number(sampled.zoom.toFixed(2)));
      if (els.propOriginX) els.propOriginX.value = String(Number((sampled.originX ?? 50).toFixed(1)));
      if (els.propOriginY) els.propOriginY.value = String(Number((sampled.originY ?? 50).toFixed(1)));
      if (els.propRotation) setRotationSlider(sampled.rotation);
      return;
    }

    if (isUiLayerMode()) {
      const showProps = !(playback?.isPlaying());
      if (els.previewProps) els.previewProps.hidden = !showProps;
      // 面板显示绝对坐标，底层存相对偏移
      const sampled = sampleActiveUiLayerAbsolute();
      if (els.propX) els.propX.value = String(Math.round(sampled.x));
      if (els.propY) els.propY.value = String(Math.round(sampled.y));
      if (els.propW) els.propW.value = String(Math.round(sampled.w));
      if (els.propH) els.propH.value = String(Math.round(sampled.h));
      if (els.propRotation) setRotationSlider(sampled.rotation);
      setOpacitySlider(sampled.opacity);
      return;
    }

    const found = selectedClipId ? AnimationCore.findClip(animation, selectedClipId) : null;
    const inside = found && AnimationCore.isGlobalTimeInsideClip(found.clip, currentTime);
    const showProps = inside && !(playback?.isPlaying());
    if (els.previewProps) els.previewProps.hidden = !showProps;
    if (!inside || !found) return;

    const localTime = AnimationCore.clipLocalTime(found.clip, currentTime);
    const transform = AnimationInterp.sampleClip(found.clip, localTime);
    if (els.propX) els.propX.value = String(Math.round(transform.x));
    if (els.propY) els.propY.value = String(Math.round(transform.y));
    if (els.propW) els.propW.value = String(Math.round(transform.w));
    if (els.propH) els.propH.value = String(Math.round(transform.h));
    setRotationSlider(transform.rotation);
    setOpacitySlider(transform.opacity ?? 0);
  }

  function renderPreview() {
    if (isSceneCameraMode()) sceneCameraPreview?.render();
    else if (isUiLayerMode()) uiPreview?.render();
    else preview?.render();
    syncTransformProps();
  }

  function applySceneCameraPropsFromPanel(options = {}) {
    const props = {
      panX: Number(els.propX?.value),
      panY: Number(els.propY?.value),
      zoom: Number(els.propW?.value),
      rotation: readRotationSlider(),
      originX: Number(els.propOriginX?.value),
      originY: Number(els.propOriginY?.value),
    };
    if (
      !Number.isFinite(props.panX) ||
      !Number.isFinite(props.panY) ||
      !Number.isFinite(props.zoom) ||
      !Number.isFinite(props.rotation) ||
      !Number.isFinite(props.originX) ||
      !Number.isFinite(props.originY)
    ) {
      return false;
    }
    const at = AnimationCore.snapKeyframeTime(currentTime);
    const idx = AnimationCore.findSceneCameraKeyframeIndex(animation, at);
    const allowCreate = options.allowCreate != null ? !!options.allowCreate : isAutoKeyEnabled();
    if (idx < 0 && !allowCreate) {
      if (!options.silent) setStatus(t("status.autoKeyDisabled"));
      return false;
    }
    const kf = AnimationCore.upsertSceneCameraKeyframe(animation, currentTime, props);
    selectedKeyframeTime = kf?.time ?? at;
    renderPreview();
    renderTimelineView();
    markDirty({ skipHistory: options.skipHistory });
    return true;
  }

  function applyUiLayerPropsFromPanel(options = {}) {
    const props = {
      x: Number(els.propX?.value),
      y: Number(els.propY?.value),
      w: Number(els.propW?.value),
      h: Number(els.propH?.value),
      rotation: readRotationSlider(),
      opacity: readOpacitySlider(),
    };
    if (
      !Number.isFinite(props.x) ||
      !Number.isFinite(props.y) ||
      !Number.isFinite(props.w) ||
      !Number.isFinite(props.h) ||
      !Number.isFinite(props.rotation) ||
      !Number.isFinite(props.opacity)
    ) {
      return false;
    }
    const allowCreate = options.allowCreate != null ? !!options.allowCreate : isAutoKeyEnabled();
    const result = upsertUiLayerAbsoluteProps(props, currentTime, { allowCreate });
    if (result === null) {
      if (!options.silent) setStatus(t("status.autoKeyDisabled"));
      return false;
    }
    renderPreview();
    renderTimelineView();
    markDirty({ skipHistory: options.skipHistory });
    return true;
  }

  function applyTransformToKeyframe(transform, options = {}) {
    if (!selectedClipId) return false;
    const found = AnimationCore.findClip(animation, selectedClipId);
    if (!found) return false;
    if (!AnimationCore.isGlobalTimeInsideClip(found.clip, currentTime)) {
      if (!options.silent) setStatus(t("status.playheadOutsideClip"));
      return false;
    }

    const localTime = AnimationCore.clipLocalTime(found.clip, currentTime);
    const snapped = AnimationCore.snapKeyframeTime(localTime);
    const idx = AnimationCore.findKeyframeIndex(found.clip, snapped);
    const allowCreate = options.allowCreate != null ? !!options.allowCreate : isAutoKeyEnabled();
    if (idx < 0 && !allowCreate) {
      if (!options.silent) setStatus(t("status.autoKeyDisabled"));
      return false;
    }
    const existing = idx >= 0 ? found.clip.keyframes[idx] : null;
    const sampled = AnimationCore.sampleClipStatic(found.clip, localTime);
    // 变换框不带 opacity 时保留已有关键帧/采样，避免被抹掉
    const merged = {
      ...sampled,
      ...transform,
      opacity:
        transform?.opacity != null && Number.isFinite(Number(transform.opacity))
          ? Number(transform.opacity)
          : existing != null && Number.isFinite(Number(existing.opacity))
            ? Number(existing.opacity)
            : sampled.opacity,
    };
    const kf = AnimationCore.upsertKeyframe(found.clip, localTime, merged);
    selectedKeyframeTime = kf?.time ?? snapped;
    preview?.render();
    timeline?.render();
    syncTransformProps();
    markDirty({ skipHistory: options.skipHistory });
    return true;
  }

  function applyTransformFromProps() {
    if (isSceneCameraMode()) {
      if (applySceneCameraPropsFromPanel({ skipHistory: true })) {
        recordHistoryNow();
      }
      return;
    }
    if (isUiLayerMode()) {
      if (applyUiLayerPropsFromPanel({ skipHistory: true })) {
        recordHistoryNow();
      }
      return;
    }

    const transform = {
      x: Number(els.propX?.value),
      y: Number(els.propY?.value),
      w: Number(els.propW?.value),
      h: Number(els.propH?.value),
      rotation: readRotationSlider(),
      opacity: readOpacitySlider(),
    };
    if (!Number.isFinite(transform.x) || !Number.isFinite(transform.y)
      || !Number.isFinite(transform.w) || !Number.isFinite(transform.h)
      || !Number.isFinite(transform.rotation)
      || !Number.isFinite(transform.opacity)) {
      return;
    }
    if (applyTransformToKeyframe(transform, { skipHistory: true })) {
      recordHistoryNow();
    }
  }

  function addImageClip(image) {
    if (!activeAnimId) {
      setStatus(t("status.selectOrCreateFirst"));
      return;
    }
    if (!image?.id) return;
    const clip = AnimationCore.createImageClip(animation, image.id, {
      start: currentTime,
    });
    AnimationCore.addTrack(animation, clip);
    selectedClipId = clip.id;
    timeline?.render();
    renderPreview();
    markDirty();
    recordHistoryNow();
  }

  function deleteSelectedClip() {
    if (!selectedClipId) return;
    AnimationCore.removeClip(animation, selectedClipId);
    selectedClipId = null;
    selectedKeyframeTime = null;
    timeline?.render();
    updateLayerControls();
    renderPreview();
    markDirty();
    recordHistoryNow();
  }

  function insertKeyframeAtPlayhead() {
    if (isSceneCameraMode()) {
      const sampled = AnimationCore.sampleSceneCameraAnimation(animation, currentTime);
      const kf = AnimationCore.upsertSceneCameraKeyframe(animation, currentTime, sampled);
      // 选中新帧，但不改播放头（标尺不跳）
      selectedKeyframeTime = kf?.time ?? AnimationCore.snapKeyframeTime(currentTime);
      renderTimelineView();
      renderPreview();
      markDirty();
      recordHistoryNow();
      setStatus(t("status.keyframeInserted"));
      return;
    }

    if (isUiLayerMode()) {
      const sampled = AnimationCore.sampleUiLayerAnimation(animation, currentTime);
      const kf = AnimationCore.upsertUiLayerKeyframe(animation, currentTime, sampled);
      selectedKeyframeTime = kf?.time ?? AnimationCore.snapKeyframeTime(currentTime);
      renderTimelineView();
      renderPreview();
      markDirty();
      recordHistoryNow();
      setStatus(t("status.keyframeInserted"));
      return;
    }

    if (!selectedClipId) {
      setStatus(t("status.selectClipFirst"));
      return;
    }
    const found = AnimationCore.findClip(animation, selectedClipId);
    if (!found) return;

    const localTime = AnimationCore.clipLocalTime(found.clip, currentTime);
    if (localTime < 0 || localTime > found.clip.duration) {
      setStatus(t("status.playheadOutsideClip"));
      return;
    }

    const transform = AnimationInterp.sampleClip(found.clip, localTime);
    const kf = AnimationCore.upsertKeyframe(found.clip, localTime, transform);
    selectedKeyframeTime = kf?.time ?? AnimationCore.snapKeyframeTime(localTime);
    timeline?.render();
    renderPreview();
    markDirty();
    recordHistoryNow();
    setStatus(t("status.keyframeInserted"));
  }

  function deleteSelectedKeyframe() {
    if (isSceneCameraMode()) {
      if (selectedKeyframeTime == null) return false;
      if (!AnimationCore.removeSceneCameraKeyframe(animation, selectedKeyframeTime)) {
        setStatus(t("status.keepOneKeyframe"));
        return false;
      }
      selectedKeyframeTime = null;
      renderTimelineView();
      renderPreview();
      markDirty();
      recordHistoryNow();
      return true;
    }

    if (isUiLayerMode()) {
      if (selectedKeyframeTime == null) return false;
      if (!AnimationCore.removeUiLayerKeyframe(animation, selectedKeyframeTime)) {
        return false;
      }
      selectedKeyframeTime = null;
      renderTimelineView();
      renderPreview();
      markDirty();
      recordHistoryNow();
      return true;
    }

    if (!selectedClipId || selectedKeyframeTime == null) return false;
    const found = AnimationCore.findClip(animation, selectedClipId);
    if (!found) return false;
    if (!AnimationCore.removeKeyframe(found.clip, selectedKeyframeTime)) {
      return false;
    }
    selectedKeyframeTime = null;
    timeline?.render();
    renderPreview();
    markDirty();
    recordHistoryNow();
    return true;
  }

  function renderImageGrid() {
    if (!els.imageGrid) return;
    const images = resources.images || [];
    if (els.imageGridEmpty) {
      els.imageGridEmpty.hidden = images.length > 0;
    }
    els.imageGrid.innerHTML = images
      .map((img) => {
        const url = assetUrl(img.file);
        return `
          <button type="button" class="ae-image-card" data-image-id="${escapeHtml(img.id)}">
            <span class="ae-image-card-preview">${url ? `<img src="${escapeHtml(url)}" alt="">` : ""}</span>
            <span class="ae-image-card-name">${escapeHtml(img.name)}</span>
          </button>
        `;
      })
      .join("");
  }

  function openImagePicker() {
    playback?.pause();
    renderImageGrid();
    els.imageUploadForm?.reset();
    if (els.imagePickerModal) els.imagePickerModal.hidden = false;
  }

  function closeImagePicker() {
    if (els.imagePickerModal) els.imagePickerModal.hidden = true;
  }

  function defaultNameFromFile(file) {
    const base = String(file?.name || "").replace(/\.[^.]+$/, "");
    return base.trim() || t("messages.defaultImageName");
  }

  function readFileAsBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const raw = String(reader.result || "");
        const comma = raw.indexOf(",");
        resolve(comma >= 0 ? raw.slice(comma + 1) : raw);
      };
      reader.onerror = () => reject(new Error(t("messages.readFileFailed")));
      reader.readAsDataURL(file);
    });
  }

  async function handleImageUpload(e) {
    e.preventDefault();
    const file = els.imageUploadFile?.files?.[0];
    const name = els.imageUploadName?.value.trim();
    if (!file || !name) {
      setStatus(t("status.fillImageFields"));
      return;
    }
    if (!serverMode) {
      alert(t("messages.uploadNeedsServer"));
      return;
    }
    if (!projectFolder()) {
      setStatus(t("status.invalidProjectFolder"));
      return;
    }

    setStatus(t("status.uploading"));
    try {
      const result = await ProjectLoader.uploadResource({
        folder: projectFolder(),
        kind: "image",
        name,
        fileName: file.name,
        base64: await readFileAsBase64(file),
      });
      resources = ResourceCore.normalizeRegistry(result?.resources);
      const image = resources.images.find((img) => img.name === name) || resources.images.at(-1);
      if (!image) throw new Error(t("messages.uploadImageMissing"));
      addImageClip(image);
      closeImagePicker();
      setStatus(t("status.imageAdded", { name: image.name }));
    } catch (err) {
      setStatus(err.message || t("status.uploadFailed"));
    }
  }

  function bindEvents() {
    els.btnBack.href = `game-hub.html?game=${encodeURIComponent(gameId)}`;

    els.inputDuration.addEventListener("change", () => {
      setDuration(Number(els.inputDuration.value));
    });

    els.previewViewport?.addEventListener("wheel", handlePreviewWheel, {
      passive: false,
      capture: true,
    });
    els.previewScaler?.addEventListener("wheel", handlePreviewWheel, {
      passive: false,
      capture: true,
    });
    bindPreviewPan();

    els.btnSave.addEventListener("click", () => {
      persistAnimation({ silent: false });
    });

    els.btnUndo?.addEventListener("click", () => {
      history?.undo();
    });
    els.btnRedo?.addEventListener("click", () => {
      history?.redo();
    });
    els.btnGoStart?.addEventListener("click", () => {
      playback?.stopAtStart();
    });
    els.btnPlayPause?.addEventListener("click", () => {
      playback?.toggle();
    });

    els.btnAddImageClip?.addEventListener("click", () => {
      if (!activeAnimId) {
        openCreateAnimationModal();
        return;
      }
      openImagePicker();
    });
    els.btnNewAnimation?.addEventListener("click", openCreateAnimationModal);
    els.btnEmptyCreate?.addEventListener("click", openCreateAnimationModal);
    els.createAnimationClose?.addEventListener("click", closeCreateAnimationModal);
    els.createAnimationBackdrop?.addEventListener("click", closeCreateAnimationModal);
    els.createAnimationCancel?.addEventListener("click", closeCreateAnimationModal);
    els.createAnimationForm?.addEventListener("submit", handleCreateAnimation);
    els.inputAnimationKind?.addEventListener("change", syncCreateModalFields);
    els.inputTargetScreen?.addEventListener("change", () => {
      populateTargetLayerOptions();
    });
    els.btnCaptureLayerState?.addEventListener("click", () => {
      const layerId = getActiveTargetLayerId();
      const screenId = getActiveTargetScreenId();
      if (!layerId) return;
      // 采样为相对零偏移 + 当前布局透明度
      const initial = AnimationCore.buildUiLayerInitialState(
        uiConfig || UICore.defaultUi(),
        layerId,
        screenId,
      );
      const kf = AnimationCore.upsertUiLayerKeyframe(animation, currentTime, initial);
      selectedKeyframeTime = kf?.time ?? AnimationCore.snapKeyframeTime(currentTime);
      renderTimelineView();
      renderPreview();
      syncTransformProps();
      markDirty();
      recordHistoryNow();
      setStatus(t("status.layerStateSampled"));
    });
    els.btnRenameAnimation?.addEventListener("click", renameActiveAnimation);
    els.btnDeleteAnimation?.addEventListener("click", deleteActiveAnimation);
    els.animationList?.addEventListener("click", (e) => {
      const btn = e.target.closest(".ae-animation-item");
      if (!btn) return;
      selectAnimation(btn.dataset.animId);
    });
    els.btnInsertKeyframe?.addEventListener("click", insertKeyframeAtPlayhead);
    els.btnAutoKey?.addEventListener("click", () => {
      setAutoKeyEnabled(!isAutoKeyEnabled());
    });
    els.btnZoomOut?.addEventListener("click", () => {
      timeline?.zoomOut(timelineZoomAnchorX());
    });
    els.btnZoomIn?.addEventListener("click", () => {
      timeline?.zoomIn(timelineZoomAnchorX());
    });
    els.btnZoomFit?.addEventListener("click", () => {
      timeline?.zoomToFit();
    });
    els.btnZoomReset?.addEventListener("click", () => {
      timeline?.zoomReset();
    });
    els.toolsTabs?.forEach((tab) => {
      tab.addEventListener("click", (e) => {
        e.stopPropagation();
        const tabId = tab.dataset.toolTab;
        if (tabId) setToolsTab(tabId);
      });
    });
    els.btnLayerFront?.addEventListener("click", (e) => {
      e.stopPropagation();
      reorderSelectedTrack("front");
    });
    els.btnLayerUp?.addEventListener("click", (e) => {
      e.stopPropagation();
      reorderSelectedTrack("up");
    });
    els.btnLayerDown?.addEventListener("click", (e) => {
      e.stopPropagation();
      reorderSelectedTrack("down");
    });
    els.btnLayerBack?.addEventListener("click", (e) => {
      e.stopPropagation();
      reorderSelectedTrack("back");
    });
    els.imagePickerClose?.addEventListener("click", closeImagePicker);
    els.imagePickerBackdrop?.addEventListener("click", closeImagePicker);
    els.imageUploadForm?.addEventListener("submit", handleImageUpload);

    els.imageUploadFile?.addEventListener("change", () => {
      const file = els.imageUploadFile.files?.[0];
      if (!file || els.imageUploadName.value.trim()) return;
      els.imageUploadName.value = defaultNameFromFile(file);
    });

    els.imageGrid?.addEventListener("click", (e) => {
      const card = e.target.closest(".ae-image-card");
      if (!card) return;
      const image = getImageById(card.dataset.imageId);
      if (!image) return;
      addImageClip(image);
      closeImagePicker();
      setStatus(t("status.imageAdded", { name: image.name }));
    });

    for (const input of [els.propX, els.propY, els.propW, els.propH, els.propOriginX, els.propOriginY]) {
      input?.addEventListener("change", applyTransformFromProps);
      input?.addEventListener("input", applyTransformFromProps);
    }
    els.propOpacity?.addEventListener("input", () => {
      if (els.btnOpacityPopover) {
        els.btnOpacityPopover.textContent = `${els.propOpacity.value}%`;
      }
      applyTransformFromProps();
    });
    els.propOpacity?.addEventListener("change", applyTransformFromProps);
    els.propRotation?.addEventListener("input", () => {
      if (els.btnRotationPopover) {
        els.btnRotationPopover.textContent = `${els.propRotation.value}°`;
      }
      applyTransformFromProps();
    });
    els.propRotation?.addEventListener("change", applyTransformFromProps);
    bindPropPopovers();

    window.addEventListener("resize", () => {
      layoutPreview();
      renderTimelineView();
    });

    window.AnimationLayoutResize?.init?.({
      onLayoutChange: layoutPreview,
      onLayoutEnd: renderTimelineView,
    });

    window.addEventListener("blur", () => {
      playback?.pause();
    });

    window.addEventListener("keydown", (e) => {
      if (e.target.closest("input, textarea, select")) return;
      if (e.key === "Escape") {
        if (els.createAnimationModal && !els.createAnimationModal.hidden) {
          closeCreateAnimationModal();
          return;
        }
        if (els.imagePickerModal && !els.imagePickerModal.hidden) {
          closeImagePicker();
          return;
        }
      }
      if (e.key === " " || e.code === "Space") {
        e.preventDefault();
        playback?.toggle();
        return;
      }
      if (e.key === "Home") {
        e.preventDefault();
        playback?.stopAtStart();
        return;
      }
      if (e.key === "-" || e.key === "_") {
        e.preventDefault();
        timeline?.zoomOut(timelineZoomAnchorX());
        return;
      }
      if (e.key === "=" || e.key === "+") {
        e.preventDefault();
        timeline?.zoomIn(timelineZoomAnchorX());
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !e.shiftKey) {
        e.preventDefault();
        history?.undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === "y" || (e.key.toLowerCase() === "z" && e.shiftKey))) {
        e.preventDefault();
        history?.redo();
        return;
      }
      if (e.key === "k" || e.key === "K") {
        e.preventDefault();
        insertKeyframeAtPlayhead();
        return;
      }
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        if (deleteSelectedKeyframe()) return;
        deleteSelectedClip();
      }
    });

    setToolsTab("layer");
  }

  function createTimeline() {
    return AnimationTimeline.create({
      els,
      getAnimation: () => animation,
      getCurrentTime: () => currentTime,
      setCurrentTime,
      getSelectedClipId: () => selectedClipId,
      setSelectedClipId,
      getSelectedKeyframeTime: () => selectedKeyframeTime,
      setSelectedKeyframeTime,
      getClipLabel,
      getPxPerSec: () => pxPerSec,
      getActiveSegmentCurveProp: () => activeSegmentCurveProp,
      setPxPerSec: (value) => {
        pxPerSec = value;
        updateZoomLabel();
      },
      onZoomChange: updateZoomLabel,
      onAnimationChange: () => {
        if (isSceneCameraMode()) {
          AnimationCore.syncSceneCameraDurationEndKeyframe(animation, lastKnownDuration);
          animation = sanitizeAnimation(animation);
        } else if (isUiLayerMode()) {
          AnimationCore.syncUiLayerDurationEndKeyframe(animation, lastKnownDuration);
          animation = sanitizeAnimation(animation);
        } else {
          animation = sanitizeAnimation(animation);
        }
        lastKnownDuration = animation.duration;
        els.inputDuration.value = String(animation.duration);
        renderTimelineView();
        renderPreview();
        updateLayerControls();
        markDirty({ skipHistory: true });
        recordHistoryNow();
      },
      shouldRenderFullscreenTracks: () => !isFlatKeyframeMode(),
      onUserInteraction: () => {
        playback?.pause();
      },
      t: tl,
    });
  }

  function createUiPreview() {
    return AnimationUiPreview.create({
      els: { ...els, previewFrame: els.previewFrameUi },
      getAnimation: () => animation,
      getCurrentTime: () => currentTime,
      getUi: () => uiConfig,
      getTargetLayerId: getActiveTargetLayerId,
      getTargetScreenId: getActiveTargetScreenId,
      getImageResolver: () => (name) => {
        const hit = ResourceCore.resolveImage(resources, name);
        return hit?.file ? assetUrl(hit.file) : "";
      },
      getRegistry: () => resources,
      getAssetUrl: (file) => assetUrl(file),
      getPreviewZoom: () => previewZoom,
      onPreviewWheel: (deltaY) => zoomPreviewByWheel(deltaY),
      onAfterRender: () => previewInteract?.syncOverlay(),
    });
  }

  function createUiTimeline() {
    return AnimationUiTimeline.create({
      els,
      getAnimation: () => animation,
      getCurrentTime: () => currentTime,
      setCurrentTime,
      getPxPerSec: () => pxPerSec,
      getActiveSegmentCurveProp: () => activeSegmentCurveProp,
      getSelectedKeyframeTime: () => selectedKeyframeTime,
      getClipLabel: getFlatKeyframeClipLabel,
      onSelectKeyframe: (time) => {
        selectedKeyframeTime = time;
        setCurrentTime(time);
        renderTimelineView();
        syncTransformProps();
      },
      t: tl,
    });
  }

  function createSceneCameraPreview() {
    return AnimationSceneCameraPreview.create({
      els: { ...els, previewFrame: els.previewFrameUi },
      getAnimation: () => animation,
      getCurrentTime: () => currentTime,
      getUi: () => uiConfig,
      getImageResolver: () => (name) => {
        const hit = ResourceCore.resolveImage(resources, name);
        return hit?.file ? assetUrl(hit.file) : "";
      },
      getRegistry: () => resources,
      getAssetUrl: (file) => assetUrl(file),
      getPreviewZoom: () => previewZoom,
      onPreviewWheel: (deltaY) => zoomPreviewByWheel(deltaY),
      onAfterRender: () => previewInteract?.syncOverlay(),
    });
  }

  function createPreview() {
    return AnimationPreview.create({
      els,
      getAnimation: () => animation,
      getCurrentTime: () => currentTime,
      getSelectedClipId: () => selectedClipId,
      getImageById,
      assetUrl,
      getPreviewZoom: () => previewZoom,
      onAfterRender: () => previewInteract?.syncOverlay(),
    });
  }

  function createPreviewInteract() {
    return AnimationPreviewInteract.create({
      els,
      getAnimation: () => animation,
      getCurrentTime: () => currentTime,
      getUi: () => uiConfig || (typeof UICore !== "undefined" ? UICore.defaultUi() : null),
      getMode: () => {
        if (isSceneCameraMode()) return "sceneCamera";
        if (isUiLayerMode()) return "uiLayer";
        return "clip";
      },
      getSelectedClipId: () => selectedClipId,
      setSelectedClipId,
      getDisplayScale: () => {
        if (isSceneCameraMode()) return sceneCameraPreview?.getDisplayScale() || 1;
        if (isUiLayerMode()) return uiPreview?.getDisplayScale() || 1;
        return preview?.getDisplayScale() || 1;
      },
      onTransformBegin: () => {
        transformDragCreatedKeyframe = false;
        // UI 图层：不在按下时预插帧；全屏仅在自动插帧开启时预插
        if (isUiLayerMode()) return;
        if (!isAutoKeyEnabled()) return;
        const inserted = ensureKeyframeAtPlayheadForTransform();
        if (inserted) {
          transformDragCreatedKeyframe = true;
          renderTimelineView();
          syncTransformProps();
          setStatus(t("status.keyframeInserted"));
          markDirty({ skipHistory: true });
        }
      },
      onTransformChange: (transform) => {
        if (isUiLayerMode()) {
          const created = upsertUiLayerAbsoluteProps(transform, currentTime, {
            allowCreate: isAutoKeyEnabled(),
          });
          if (created === null) {
            setStatus(t("status.autoKeyDisabled"));
            return;
          }
          if (created) transformDragCreatedKeyframe = true;
          uiPreview?.render();
          syncTransformProps();
          markDirty({ skipHistory: true });
          return;
        }
        applyTransformToKeyframe(transform, {
          silent: true,
          skipHistory: true,
          allowCreate: isAutoKeyEnabled(),
        });
      },
      onAfterDrag: () => {
        syncTransformProps();
        renderTimelineView();
        if (transformDragCreatedKeyframe) {
          setStatus(t("status.keyframeInserted"));
        }
        transformDragCreatedKeyframe = false;
        recordHistoryNow();
      },
      getIsPlaying: () => playback?.isPlaying() ?? false,
    });
  }

  function createPlayback() {
    return AnimationPlayback.create({
      getAnimation: () => animation,
      getCurrentTime: () => currentTime,
      setCurrentTime,
      onPlayingChange: () => updatePlaybackUi(),
    });
  }

  function createHistory() {
    return AnimationHistory.create({
      getAnimation: () => animation,
      getSelectedClipId: () => selectedClipId,
      getSelectedKeyframeTime: () => selectedKeyframeTime,
      getCurrentTime: () => currentTime,
      onApply: applyHistorySnapshot,
      onStackChange: updateUndoRedoButtons,
    });
  }

  async function init() {
    game = GameStore.resolveGame(gameId);
    if (!game) {
      setStatus(t("status.gameNotFound"));
      return;
    }

    gameId = game.id;
    applyEditorLabels();

    serverMode = await ProjectLoader.isServerMode();
    await loadResources();
    await loadUiConfig();
    populateTargetScreenOptions();
    syncCreateModalFields();

    const requestedAnimId = params.get("anim");
    const initialAnimId = await loadProjectAnimations(requestedAnimId);

    history = createHistory();
    playback = createPlayback();
    timeline = createTimeline();
    uiTimeline = createUiTimeline();
    preview = createPreview();
    uiPreview = createUiPreview();
    sceneCameraPreview = createSceneCameraPreview();
    previewInteract = createPreviewInteract();
    previewInteract.bind();
    timeline.bind();
    setupSegmentCurveControls();
    bindEvents();

    await selectAnimation(initialAnimId, { skipIndexSave: true, silent: true });
    if (!activeAnimId) {
      setEditorEnabled(false);
      const folder = projectFolder();
      markClean(folder && serverMode ? t("status.createNewHint") : t("status.createNewCachedHint"));
    }

    if (typeof StudioModuleTabs !== "undefined") {
      StudioModuleTabs.setUnsavedChecker(() => !!dirty);
    }
  }

  if (typeof StudioLocale !== "undefined") {
    StudioLocale.syncActiveLocale();
    applyEditorLabels();
  }
  init();
})();
