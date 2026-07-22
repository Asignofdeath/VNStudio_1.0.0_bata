/**
 * 关键帧动画 — 预览区渲染（Phase 4：按播放头静态显示）
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.AnimationPreview = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function create(options) {
    const els = options.els || {};
    const getAnimation = options.getAnimation;
    const getCurrentTime = options.getCurrentTime;
    const getSelectedClipId = options.getSelectedClipId;
    const getImageById = options.getImageById;
    const assetUrl = options.assetUrl;
    const onAfterRender = options.onAfterRender;
    const getPreviewZoom = options.getPreviewZoom;

    let displayScale = 1;

    function ensureLayerRoot() {
      if (!els.previewFrame) return null;
      let root = els.previewFrame.querySelector(".ae-preview-layers");
      if (!root) {
        root = document.createElement("div");
        root.className = "ae-preview-layers";
        els.previewFrame.appendChild(root);
      }
      return root;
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
      const displayW = AnimationCore.CANVAS_W * scale;
      const displayH = AnimationCore.CANVAS_H * scale;

      scaler.style.width = `${displayW}px`;
      scaler.style.height = `${displayH}px`;
      frame.style.width = `${AnimationCore.CANVAS_W}px`;
      frame.style.height = `${AnimationCore.CANVAS_H}px`;
      frame.style.transform = `scale(${scale})`;
      frame.style.transformOrigin = "top left";
    }

    function render() {
      const layerRoot = ensureLayerRoot();
      if (!layerRoot) return;

      const animation = getAnimation();
      const time = getCurrentTime();
      const visible = AnimationCore.collectVisibleClips(animation, time);
      const selectedClipId = getSelectedClipId();

      if (els.previewPlaceholder) {
        els.previewPlaceholder.hidden = visible.length > 0;
      }

      layerRoot.innerHTML = "";

      visible.forEach((item) => {
        const transform = AnimationCore.sampleClipStatic(item.clip, item.localTime);
        const image = getImageById(item.clip.assetId);

        const layer = document.createElement("div");
        layer.className = "ae-preview-layer";
        if (item.clip.id === selectedClipId) layer.classList.add("is-selected");
        layer.dataset.clipId = item.clip.id;
        layer.style.zIndex = String(item.trackIndex + 1);

        const width = transform.w;
        const height = transform.h;
        layer.style.left = `${transform.x}px`;
        layer.style.top = `${transform.y}px`;
        layer.style.width = `${width}px`;
        layer.style.height = `${height}px`;
        layer.style.transform = `rotate(${transform.rotation}deg)`;
        const cssOpacity =
          typeof AnimationCore !== "undefined" && AnimationCore.transparencyToCssOpacity
            ? AnimationCore.transparencyToCssOpacity(transform.opacity ?? 0)
            : 1 - (transform.opacity ?? 0);
        layer.style.opacity = String(cssOpacity);

        const img = document.createElement("img");
        img.className = "ae-preview-image";
        img.draggable = false;
        if (image?.file) {
          img.src = assetUrl(image.file);
          img.alt = image.name || "";
        }

        layer.appendChild(img);
        layerRoot.appendChild(layer);
      });

      onAfterRender?.();
    }

    return {
      layoutPreview,
      render,
      getDisplayScale: () => displayScale,
    };
  }

  return { create };
});
