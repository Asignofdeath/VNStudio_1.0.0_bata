/**
 * 关键帧动画 — 预览区自由变换框（全屏 clip + UI 图层动画）
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.AnimationPreviewInteract = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
  const CORNER_ROTATE = ["nw", "ne", "se", "sw"];
  const MIN_DIM = 1;

  function create(options) {
    const els = options.els || {};
    const getAnimation = options.getAnimation;
    const getCurrentTime = options.getCurrentTime;
    const getMode = options.getMode;
    const getSelectedClipId = options.getSelectedClipId;
    const setSelectedClipId = options.setSelectedClipId;
    const getDisplayScale = options.getDisplayScale;
    const getIsPlaying = options.getIsPlaying;
    const onTransformChange = options.onTransformChange;
    const onTransformBegin = options.onTransformBegin;
    const onAfterDrag = options.onAfterDrag;

    let drag = null;

    function resolveMode() {
      const mode = getMode?.();
      if (mode === "uiLayer" || mode === "sceneCamera") return mode;
      return "clip";
    }

    function clientToLogical(clientX, clientY) {
      const scaler = els.previewScaler;
      const scale = getDisplayScale?.() || 1;
      if (!scaler) return { x: 0, y: 0 };
      const rect = scaler.getBoundingClientRect();
      return {
        x: (clientX - rect.left) / scale,
        y: (clientY - rect.top) / scale,
      };
    }

    function pointerAngleDeg(cx, cy, x, y) {
      return Math.atan2(y - cy, x - cx) * (180 / Math.PI);
    }

    /** 全屏 Image 片段：叠在 preview-frame 内 */
    function ensureClipOverlayRoot() {
      if (!els.previewFrame) return null;
      let root = els.previewFrame.querySelector(".ae-preview-overlay");
      if (!root) {
        root = document.createElement("div");
        root.className = "ae-preview-overlay";
        els.previewFrame.appendChild(root);
      }
      return root;
    }

    /** UI 图层动画：叠在 iframe 上方，与 1920×1080 画布对齐并同步 scale */
    function ensureUiOverlayRoot() {
      const scaler = els.previewScaler;
      if (!scaler) return null;
      let root = scaler.querySelector(".ae-preview-overlay-ui");
      if (!root) {
        root = document.createElement("div");
        root.className = "ae-preview-overlay-ui ae-preview-overlay";
        scaler.appendChild(root);
      }
      const scale = getDisplayScale?.() || 1;
      root.style.width = `${AnimationCore.CANVAS_W}px`;
      root.style.height = `${AnimationCore.CANVAS_H}px`;
      root.style.transform = `scale(${scale})`;
      root.style.transformOrigin = "top left";
      return root;
    }

    function getClipTransformInfo() {
      const clipId = getSelectedClipId?.();
      if (!clipId) return null;
      const found = AnimationCore.findClip(getAnimation(), clipId);
      if (!found) return null;
      const time = getCurrentTime();
      if (!AnimationCore.isGlobalTimeInsideClip(found.clip, time)) return null;
      const localTime = AnimationCore.clipLocalTime(found.clip, time);
      const transform = AnimationCore.sampleClipStatic(found.clip, localTime);
      return {
        transform,
        rect: AnimationCore.transformToRect(transform),
      };
    }

    function getUiLayerTransformInfo() {
      const anim = getAnimation();
      if (!anim?.targetLayerId) return null;
      const getUi = options.getUi;
      const ui = typeof getUi === "function" ? getUi() : null;
      const sampled = AnimationCore.sampleUiLayerAnimationAbsolute(
        anim,
        getCurrentTime(),
        ui,
      );
      return {
        transform: sampled,
        rect: {
          x: sampled.x,
          y: sampled.y,
          w: sampled.w,
          h: sampled.h,
          rotation: sampled.rotation ?? 0,
        },
      };
    }

    function getActiveTransformInfo() {
      return resolveMode() === "uiLayer"
        ? getUiLayerTransformInfo()
        : getClipTransformInfo();
    }

    function appendResizeHandles(box) {
      for (const h of HANDLES) {
        const handle = document.createElement("div");
        handle.className = `ae-handle ae-handle-${h}`;
        handle.dataset.handle = h;
        handle.title = h.length === 2 ? "等比缩放" : h === "e" || h === "w" ? "调整宽度" : "调整高度";
        box.appendChild(handle);
      }
    }

    function appendCornerRotateZones(box) {
      for (const c of CORNER_ROTATE) {
        const zone = document.createElement("div");
        zone.className = `ae-rotate-zone ae-rotate-zone-${c}`;
        zone.dataset.handle = "rotate";
        zone.title = "旋转（角外侧）";
        box.appendChild(zone);
      }
    }

    function applyBoxRotationStyle(box, rotation) {
      const rot = AnimationCore.normalizeRotation(rotation);
      if (rot) {
        box.style.transform = `rotate(${rot}deg)`;
        box.style.transformOrigin = "center center";
      } else {
        box.style.transform = "";
        box.style.transformOrigin = "";
      }
    }

    function renderTransformBox(overlay, rect) {
      const box = document.createElement("div");
      box.className = "ae-transform-box is-selected";
      box.style.left = `${rect.x}px`;
      box.style.top = `${rect.y}px`;
      box.style.width = `${rect.w}px`;
      box.style.height = `${rect.h}px`;
      applyBoxRotationStyle(box, rect.rotation);
      appendCornerRotateZones(box);
      appendResizeHandles(box);
      overlay.appendChild(box);
    }

    function syncOverlay() {
      const clipOverlay = els.previewFrame?.querySelector(".ae-preview-overlay");
      if (clipOverlay) clipOverlay.innerHTML = "";
      const uiOverlay = els.previewScaler?.querySelector(".ae-preview-overlay-ui");
      if (uiOverlay) uiOverlay.innerHTML = "";

      if (getIsPlaying?.()) return;
      if (resolveMode() === "sceneCamera") return;

      const overlay = resolveMode() === "uiLayer"
        ? ensureUiOverlayRoot()
        : ensureClipOverlayRoot();
      if (!overlay) return;

      const info = getActiveTransformInfo();
      if (!info) return;
      renderTransformBox(overlay, info.rect);
    }

    /** 边中点：单轴拉伸 */
    function resizeRectEdge(orig, handle, dx, dy) {
      let x = orig.x;
      let y = orig.y;
      let w = orig.w;
      let h = orig.h;

      if (handle === "e") w = Math.max(MIN_DIM, orig.w + dx);
      if (handle === "w") {
        w = Math.max(MIN_DIM, orig.w - dx);
        x = orig.x + orig.w - w;
      }
      if (handle === "s") h = Math.max(MIN_DIM, orig.h + dy);
      if (handle === "n") {
        h = Math.max(MIN_DIM, orig.h - dy);
        y = orig.y + orig.h - h;
      }

      return {
        x: Math.round(x),
        y: Math.round(y),
        w: Math.round(w),
        h: Math.round(h),
        rotation: orig.rotation,
      };
    }

    /** 四角：等比缩放 */
    function resizeRectUniformCorner(orig, handle, dx, dy) {
      let trialW = orig.w;
      let trialH = orig.h;

      if (handle.includes("e")) trialW = orig.w + dx;
      if (handle.includes("w")) trialW = orig.w - dx;
      if (handle.includes("s")) trialH = orig.h + dy;
      if (handle.includes("n")) trialH = orig.h - dy;

      const scaleW = trialW / orig.w;
      const scaleH = trialH / orig.h;
      const scale = Math.max(scaleW, scaleH, MIN_DIM / orig.w, MIN_DIM / orig.h);

      let w = Math.max(MIN_DIM, orig.w * scale);
      let h = Math.max(MIN_DIM, orig.h * scale);
      let x = orig.x;
      let y = orig.y;

      if (handle.includes("w")) x = orig.x + orig.w - w;
      if (handle.includes("n")) y = orig.y + orig.h - h;

      return {
        x: Math.round(x),
        y: Math.round(y),
        w: Math.round(w),
        h: Math.round(h),
        rotation: orig.rotation,
      };
    }

    function resizeRect(orig, handle, dx, dy) {
      if (handle.length === 2) {
        return resizeRectUniformCorner(orig, handle, dx, dy);
      }
      return resizeRectEdge(orig, handle, dx, dy);
    }

    function cursorForHandle(handle) {
      const map = {
        nw: "nwse-resize",
        n: "ns-resize",
        ne: "nesw-resize",
        e: "ew-resize",
        se: "nwse-resize",
        s: "ns-resize",
        sw: "nesw-resize",
        w: "ew-resize",
      };
      return map[handle] || "default";
    }

    function applyRect(rect) {
      if (resolveMode() === "uiLayer") {
        onTransformChange?.({
          x: rect.x,
          y: rect.y,
          w: rect.w,
          h: rect.h,
          rotation: AnimationCore.normalizeRotation(rect.rotation ?? 0),
        });
        return;
      }
      onTransformChange?.(AnimationCore.rectToTransform(rect));
    }

    function hitTestVisibleClip(logicalX, logicalY) {
      const animation = getAnimation();
      const time = getCurrentTime();
      const visible = AnimationCore.collectVisibleClips(animation, time);
      for (let i = visible.length - 1; i >= 0; i--) {
        const item = visible[i];
        const transform = AnimationCore.sampleClipStatic(item.clip, item.localTime);
        const rect = AnimationCore.transformToRect(transform);
        if (
          logicalX >= rect.x
          && logicalX <= rect.x + rect.w
          && logicalY >= rect.y
          && logicalY <= rect.y + rect.h
        ) {
          return item;
        }
      }
      return null;
    }

    function onPointerMove(e) {
      if (!drag) return;
      drag.moved = true;
      const logical = clientToLogical(e.clientX, e.clientY);

      if (drag.type === "move") {
        applyRect({
          x: drag.orig.x + (logical.x - drag.startX),
          y: drag.orig.y + (logical.y - drag.startY),
          w: drag.orig.w,
          h: drag.orig.h,
          rotation: drag.orig.rotation,
        });
      } else if (drag.type === "rotate") {
        const orig = drag.orig;
        const cx = orig.x + orig.w / 2;
        const cy = orig.y + orig.h / 2;
        const angle = pointerAngleDeg(cx, cy, logical.x, logical.y);
        const delta = angle - drag.startAngle;
        applyRect({
          ...orig,
          rotation: AnimationCore.normalizeRotation(drag.origRotation + delta),
        });
      } else if (drag.type === "resize") {
        const dx = logical.x - drag.startX;
        const dy = logical.y - drag.startY;
        applyRect(resizeRect(drag.orig, drag.handle, dx, dy));
      }
    }

    function endDrag() {
      if (!drag) return;
      const moved = drag.moved;
      drag = null;
      document.body.classList.remove("ae-is-dragging", "ae-is-resizing", "ae-is-rotating");
      document.body.style.cursor = "";
      document.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerup", onPointerUp);
      document.removeEventListener("pointercancel", onPointerUp);
      if (moved) onAfterDrag?.();
    }

    function onPointerUp() {
      endDrag();
    }

    function beginDrag(state) {
      if (drag) endDrag();
      // 拖拽开始时先确保播放头有关键帧（自动插帧）
      onTransformBegin?.();
      drag = state;
      document.addEventListener("pointermove", onPointerMove);
      document.addEventListener("pointerup", onPointerUp);
      document.addEventListener("pointercancel", onPointerUp);
    }

    function onOverlayPointerDown(e) {
      if (e.button !== 0) return;
      if (getIsPlaying?.()) return;
      const handleEl = e.target.closest("[data-handle]");
      const handle = handleEl?.dataset.handle;
      const info = getActiveTransformInfo();
      if (!info) return;

      e.preventDefault();
      e.stopPropagation();

      const logical = clientToLogical(e.clientX, e.clientY);
      const rect = { ...info.rect };

      if (handle === "rotate") {
        const cx = rect.x + rect.w / 2;
        const cy = rect.y + rect.h / 2;
        beginDrag({
          type: "rotate",
          startAngle: pointerAngleDeg(cx, cy, logical.x, logical.y),
          origRotation: rect.rotation || 0,
          orig: rect,
          moved: false,
        });
        document.body.classList.add("ae-is-rotating");
        document.body.style.cursor = "grabbing";
      } else if (handle) {
        beginDrag({
          type: "resize",
          handle,
          startX: logical.x,
          startY: logical.y,
          orig: rect,
          moved: false,
        });
        document.body.classList.add("ae-is-resizing");
        document.body.style.cursor = cursorForHandle(handle);
      } else if (e.target.closest(".ae-transform-box")) {
        beginDrag({
          type: "move",
          startX: logical.x,
          startY: logical.y,
          orig: rect,
          moved: false,
        });
        document.body.classList.add("ae-is-dragging");
      }
    }

    function onViewportPointerDown(e) {
      if (e.button !== 0) return;
      if (getIsPlaying?.()) return;
      if (resolveMode() === "uiLayer") return;
      if (e.target.closest(".ae-preview-overlay [data-handle], .ae-transform-box")) return;
      if (!setSelectedClipId) return;

      const logical = clientToLogical(e.clientX, e.clientY);
      const hit = hitTestVisibleClip(logical.x, logical.y);
      if (hit) {
        setSelectedClipId(hit.clip.id);
      }
    }

    function bind() {
      ensureClipOverlayRoot()?.addEventListener("pointerdown", onOverlayPointerDown);
      ensureUiOverlayRoot()?.addEventListener("pointerdown", onOverlayPointerDown);
      els.previewViewport?.addEventListener("pointerdown", onViewportPointerDown);
    }

    return {
      bind,
      syncOverlay,
      clientToLogical,
    };
  }

  return { create };
});
