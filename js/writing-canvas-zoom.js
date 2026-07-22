/**
 * 自由写作：画布缩放（滚轮）
 */
(function (global) {
  "use strict";

  const MIN_ZOOM = 0.25;
  const MAX_ZOOM = 3;
  const WHEEL_ZOOM_INTENSITY = 0.0012;

  let previewEl = null;
  let canvasEl = null;
  let scale = 1;

  function clampScale(value) {
    return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value));
  }

  function applyScale() {
    if (!canvasEl) return;
    canvasEl.style.zoom = String(scale);
    canvasEl.dataset.weZoom = String(scale);
  }

  function getScale() {
    return scale;
  }

  function clientToCanvasPoint(clientX, clientY) {
    if (!canvasEl) return { x: 0, y: 0 };
    const rect = canvasEl.getBoundingClientRect();
    const s = scale || 1;
    return {
      x: Math.max(0, Math.round((clientX - rect.left) / s)),
      y: Math.max(0, Math.round((clientY - rect.top) / s)),
    };
  }

  function setScale(next, clientX, clientY) {
    const oldScale = scale;
    const nextScale = clampScale(next);
    if (nextScale === oldScale) return;

    if (previewEl && canvasEl && clientX != null && clientY != null) {
      const previewRect = previewEl.getBoundingClientRect();
      const viewX = clientX - previewRect.left;
      const viewY = clientY - previewRect.top;
      const contentX = (previewEl.scrollLeft + viewX) / oldScale;
      const contentY = (previewEl.scrollTop + viewY) / oldScale;

      scale = nextScale;
      applyScale();

      previewEl.scrollLeft = Math.max(0, contentX * nextScale - viewX);
      previewEl.scrollTop = Math.max(0, contentY * nextScale - viewY);
      return;
    }

    scale = nextScale;
    applyScale();
  }

  function resetScale() {
    scale = 1;
    applyScale();
  }

  function shouldIgnoreWheelTarget(target) {
    if (!target?.closest) return true;
    if (target.closest(".we-text-block.is-editing, .we-mm-node.is-editing")) return true;
    if (target.closest(".we-table-cell[contenteditable='true']")) return true;
    return false;
  }

  function onWheel(e) {
    if (!previewEl?.contains(e.target)) return;
    if (!e.target.closest(".we-canvas")) return;
    if (shouldIgnoreWheelTarget(e.target)) return;

    e.preventDefault();
    const factor = Math.exp(-e.deltaY * WHEEL_ZOOM_INTENSITY);
    setScale(scale * factor, e.clientX, e.clientY);
  }

  function bind(preview, canvas) {
    previewEl = preview;
    canvasEl = canvas;
    applyScale();
    if (preview && !preview._weZoomWheelBound) {
      preview._weZoomWheelBound = true;
      preview.addEventListener("wheel", onWheel, { passive: false });
    }
  }

  global.WritingCanvasZoom = {
    bind,
    getScale,
    setScale,
    resetScale,
    clientToCanvasPoint,
    clampScale,
    MIN_ZOOM,
    MAX_ZOOM,
  };
})(window);
