/**
 * UI 图层动画 — 编辑器 WYSIWYG 预览
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.AnimationUiPreview = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function create(options) {
    const els = options.els || {};
    const getAnimation = options.getAnimation;
    const getCurrentTime = options.getCurrentTime;
    const getUi = options.getUi;
    const getTargetLayerId = options.getTargetLayerId;
    const getTargetScreenId = options.getTargetScreenId;
    const getImageResolver = options.getImageResolver;
    const getRegistry = options.getRegistry;
    const getAssetUrl = options.getAssetUrl;
    const onAfterRender = options.onAfterRender;
    const getPreviewZoom = options.getPreviewZoom;
    const onPreviewWheel = options.onPreviewWheel;

    let displayScale = 1;
    let mountedScreenId = null;
    let iframeWheelCleanup = null;

    function getIframe() {
      return els.previewFrame;
    }

    function getPreviewDoc() {
      const iframe = getIframe();
      return iframe?.contentDocument || null;
    }

    function bindIframeWheel(doc) {
      iframeWheelCleanup?.();
      iframeWheelCleanup = null;
      if (!doc || !onPreviewWheel) return;
      const handler = (e) => {
        e.preventDefault();
        e.stopPropagation();
        onPreviewWheel(e.deltaY);
      };
      doc.addEventListener("wheel", handler, { passive: false, capture: true });
      iframeWheelCleanup = () => {
        doc.removeEventListener("wheel", handler, { capture: true });
      };
    }

    function ensurePreviewFrame(screenId) {
      const sid = AnimationCore.resolveUiLayerScreenId(screenId);
      const iframe = getIframe();
      if (!iframe || typeof UiPreviewHost === "undefined") return null;

      const doc = iframe.contentDocument;
      if (mountedScreenId !== sid || !doc?.getElementById("game-container")) {
        UiPreviewHost.writePreviewFrame(iframe, sid);
        mountedScreenId = sid;
      }
      bindIframeWheel(iframe.contentDocument);
      return iframe.contentDocument;
    }

    function layoutPreview() {
      const vp = els.previewViewport;
      const scaler = els.previewScaler;
      const frame = els.previewFrame;
      if (!vp || !scaler || !frame) return;

      const vw = vp.clientWidth - 32;
      const vh = vp.clientHeight - 32;
      const fit = Math.min(vw / AnimationCore.CANVAS_W, vh / AnimationCore.CANVAS_H);
      const zoom = Math.max(0.1, getPreviewZoom?.() ?? 1);
      const scale = fit * zoom;
      displayScale = scale;
      scaler.style.width = `${AnimationCore.CANVAS_W * scale}px`;
      scaler.style.height = `${AnimationCore.CANVAS_H * scale}px`;
      frame.style.width = `${AnimationCore.CANVAS_W}px`;
      frame.style.height = `${AnimationCore.CANVAS_H}px`;
      frame.style.transform = `scale(${scale})`;
      frame.style.transformOrigin = "top left";
    }

    function render() {
      const animation = getAnimation();
      const ui = getUi?.();
      const targetLayerId = getTargetLayerId?.() || animation?.targetLayerId || "";
      const targetScreenId =
        getTargetScreenId?.() ||
        animation?.targetScreenId ||
        AnimationCore.DEFAULT_UI_LAYER_SCREEN_ID;
      const time = getCurrentTime();
      // 预览必须用绝对坐标写 DOM；关键帧本身存相对偏移
      const sampled = AnimationCore.sampleUiLayerAnimationAbsolute(
        animation,
        time,
        ui,
      );

      if (els.previewPlaceholder) {
        els.previewPlaceholder.hidden = true;
      }

      if (!ui || !targetLayerId || typeof UICore === "undefined" || typeof UiPreviewHost === "undefined") {
        return;
      }

      const doc = ensurePreviewFrame(targetScreenId);
      if (!doc) return;

      const visibleLayerIds = AnimationCore.listUiAnimatableLayerIdsForScreen(
        targetScreenId,
        ui,
      );
      UiPreviewHost.applyPreview(doc, {
        ui,
        screenId: targetScreenId,
        imageResolver: getImageResolver?.(),
        registry: getRegistry?.(),
        assetUrl: getAssetUrl,
        targetLayerId,
        visibleLayerIds,
      });

      const targetEl = UiPreviewHost.getLayerElement(doc, targetLayerId, targetScreenId, ui);
      if (targetEl) {
        UiPreviewHost.applyLayerMotion(targetEl, sampled);
      }

      onAfterRender?.();
    }

    function resetMountedScreen() {
      mountedScreenId = null;
      iframeWheelCleanup?.();
      iframeWheelCleanup = null;
    }

    return {
      layoutPreview,
      render,
      resetMountedScreen,
      getDisplayScale: () => displayScale,
    };
  }

  return { create };
});
