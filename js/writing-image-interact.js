/**
 * 自由写作：图片 / 音频拖拽与缩放
 */
(function (global) {
  "use strict";

  const HANDLES = ["nw", "ne", "sw", "se"];
  const MEDIA_SELECTOR = ".we-embed-image, .we-embed-audio, .we-embed-shape";

  let previewEl = null;
  let onChange = () => {};
  let dragState = null;

  function num(v, fallback) {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }

  function minSize(embed) {
    if (embed.classList.contains("we-embed-shape")) {
      return { w: 32, h: 32 };
    }
    if (embed.classList.contains("we-embed-audio")) {
      return { w: 120, h: 48 };
    }
    return { w: 48, h: 48 };
  }

  function defaultLayout(embed) {
    if (embed.classList.contains("we-embed-shape")) {
      return { w: 120, h: 120 };
    }
    if (embed.classList.contains("we-embed-audio")) {
      return { w: 320, h: 72 };
    }
    return { w: 360, h: 240 };
  }

  function readLayout(embed) {
    const defaults = defaultLayout(embed);
    const rotate =
      typeof WritingEmbed !== "undefined" && WritingEmbed.normalizeRotation
        ? WritingEmbed.normalizeRotation(embed.dataset.rotate || 0)
        : Number(embed.dataset.rotate) || 0;
    return {
      x: num(embed.dataset.x, 0),
      y: num(embed.dataset.y, 0),
      w: num(embed.dataset.w, defaults.w),
      h: num(embed.dataset.h, defaults.h),
      rotate,
    };
  }

  function isRotatable(embed) {
    return embed?.classList?.contains("we-embed-image") || embed?.classList?.contains("we-embed-shape");
  }

  function normalizeRotation(deg) {
    if (typeof WritingEmbed !== "undefined" && WritingEmbed.normalizeRotation) {
      return WritingEmbed.normalizeRotation(deg);
    }
    let r = Number(deg) || 0;
    r = ((r % 360) + 360) % 360;
    return Math.round(r * 10) / 10;
  }

  function getBodyCenterClient(embed) {
    const body = embed?.querySelector(".we-img-body");
    if (!body) return { cx: 0, cy: 0 };
    const rect = body.getBoundingClientRect();
    return {
      cx: rect.left + rect.width / 2,
      cy: rect.top + rect.height / 2,
    };
  }

  function pointerAngleDeg(cx, cy, px, py) {
    return (Math.atan2(py - cy, px - cx) * 180) / Math.PI;
  }

  function writeLayout(embed, layout) {
    embed.dataset.x = String(Math.round(layout.x));
    embed.dataset.y = String(Math.round(layout.y));
    embed.dataset.w = String(Math.round(layout.w));
    embed.dataset.h = String(Math.round(layout.h));
    if (embed.classList.contains("we-embed-shape")) {
      WritingEmbed.applyShapeLayout(embed, layout);
    } else {
      WritingEmbed.applyImageLayout(embed, layout);
    }
    if (isRotatable(embed) && layout.rotate != null) {
      WritingEmbed.applyMediaRotation(embed, layout.rotate);
    }
  }

  function selectMedia(embed, e) {
    if (!previewEl) return;
    if (typeof WritingCanvasActions !== "undefined") {
      if (embed) {
        WritingCanvasActions.selectItemUnlessMultiKeep(previewEl, embed, e);
      } else {
        WritingCanvasActions.clearSelections(previewEl);
      }
      return;
    }
    previewEl.querySelectorAll(`${MEDIA_SELECTOR}.is-selected`).forEach((el) => {
      el.classList.remove("is-selected");
    });
    if (embed) embed.classList.add("is-selected");
  }

  function beginDrag(state) {
    dragState = state;
    document.body.classList.add("we-img-dragging");
    if (previewEl) {
      previewEl.classList.add("we-img-dragging");
      dragState.lockScrollTop = previewEl.scrollTop;
      dragState.lockScrollLeft = previewEl.scrollLeft;
    }
  }

  function endDrag() {
    if (!dragState) return;
    dragState = null;
    document.body.classList.remove("we-img-dragging", "we-img-rotating");
    if (previewEl) previewEl.classList.remove("we-img-dragging");
    onChange();
  }

  function setupMedia(embed) {
    if (embed.dataset.mediaBound === "1") return;
    embed.dataset.mediaBound = "1";

    const body = embed.querySelector(".we-img-body");
    if (!body) return;

    body.addEventListener("mousedown", (e) => {
      if (e.target.classList.contains("we-img-handle")) return;
      if (embed.classList.contains("we-embed-audio")) {
        if (e.target.closest("audio")) return;
        if (!e.target.closest(".we-audio-drag-bar") && e.target !== body) return;
      }
      if (embed.classList.contains("we-embed-shape") && !e.target.closest(".we-img-body") && e.target !== body) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      selectMedia(embed, e);
      if (typeof WritingCanvasActions !== "undefined" && WritingCanvasActions.isAdditiveSelectEvent(e)) {
        return;
      }
      if (typeof WritingCanvasDrag !== "undefined") {
        WritingCanvasDrag.beginMove(previewEl, embed, e);
        return;
      }
      const layout = readLayout(embed);
      beginDrag({
        mode: "move",
        embed,
        startX: e.clientX,
        startY: e.clientY,
        origin: { ...layout },
      });
      if (body.setPointerCapture && e.pointerId != null) {
        try {
          body.setPointerCapture(e.pointerId);
        } catch (_) {
          /* ignore */
        }
      }
    });

    embed.querySelectorAll(".we-img-handle").forEach((handle) => {
      handle.addEventListener("mousedown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        selectMedia(embed, e);
        const layout = readLayout(embed);
        if (handle.dataset.handle === "rotate" && isRotatable(embed)) {
          const { cx, cy } = getBodyCenterClient(embed);
          beginDrag({
            mode: "rotate",
            embed,
            startX: e.clientX,
            startY: e.clientY,
            startAngle: pointerAngleDeg(cx, cy, e.clientX, e.clientY),
            originRotate: layout.rotate || 0,
          });
          document.body.classList.add("we-img-rotating");
          return;
        }
        beginDrag({
          mode: "resize",
          handle: handle.dataset.handle,
          embed,
          startX: e.clientX,
          startY: e.clientY,
          origin: { ...layout },
        });
      });
    });

    embed.addEventListener("mousedown", (e) => {
      e.stopPropagation();
      selectMedia(embed, e);
    });
  }

  function resizeWithHandle(origin, handle, dx, dy, embed) {
    const { w: minW, h: minH } = minSize(embed);
    let { x, y, w, h } = { ...origin };
    if (handle === "se") {
      w = origin.w + dx;
      h = origin.h + dy;
    } else if (handle === "sw") {
      w = origin.w - dx;
      h = origin.h + dy;
      x = origin.x + dx;
    } else if (handle === "ne") {
      w = origin.w + dx;
      h = origin.h - dy;
      y = origin.y + dy;
    } else if (handle === "nw") {
      w = origin.w - dx;
      h = origin.h - dy;
      x = origin.x + dx;
      y = origin.y + dy;
    }
    if (w < minW) {
      if (handle === "nw" || handle === "sw") x -= minW - w;
      w = minW;
    }
    if (h < minH) {
      if (handle === "nw" || handle === "ne") y -= minH - h;
      h = minH;
    }
    x = Math.max(0, x);
    y = Math.max(0, y);
    return { x, y, w, h };
  }

  function onMouseMove(e) {
    if (!dragState) return;
    e.preventDefault();
    if (previewEl && dragState.lockScrollTop != null) {
      previewEl.scrollTop = dragState.lockScrollTop;
      previewEl.scrollLeft = dragState.lockScrollLeft ?? previewEl.scrollLeft;
    }
    if (dragState.mode === "rotate") {
      const { cx, cy } = getBodyCenterClient(dragState.embed);
      const angle = pointerAngleDeg(cx, cy, e.clientX, e.clientY);
      const delta = angle - dragState.startAngle;
      let next = normalizeRotation(dragState.originRotate + delta);
      if (e.shiftKey) next = Math.round(next / 15) * 15;
      writeLayout(dragState.embed, { ...readLayout(dragState.embed), rotate: next });
      return;
    }
    if (dragState.mode !== "resize") return;
    const dx = e.clientX - dragState.startX;
    const dy = e.clientY - dragState.startY;
    const layout = {
      ...resizeWithHandle(dragState.origin, dragState.handle, dx, dy, dragState.embed),
      rotate: dragState.origin.rotate || 0,
    };
    writeLayout(dragState.embed, layout);
  }

  function onMouseUp() {
    endDrag();
  }

  function onPreviewClick(e) {
    if (typeof WritingCanvas !== "undefined" && WritingCanvas.consumeClickSuppress()) return;
  }

  function rotateMedia(embed, deltaDeg) {
    if (!embed || !isRotatable(embed)) return false;
    const layout = readLayout(embed);
    writeLayout(embed, { ...layout, rotate: normalizeRotation((layout.rotate || 0) + deltaDeg) });
    onChange();
    return true;
  }

  function bind(preview, changeCb) {
    previewEl = preview;
    onChange = changeCb || (() => {});
    if (typeof WritingCanvasDrag !== "undefined") {
      WritingCanvasDrag.bind(preview, onChange);
    }
    if (!preview._weImgClickBound) {
      preview._weImgClickBound = true;
      preview.addEventListener("click", onPreviewClick);
    }
    preview.querySelectorAll(MEDIA_SELECTOR).forEach(setupMedia);
  }

  if (!global._weImageInteractDocBound) {
    document.addEventListener("mousemove", onMouseMove);
    document.addEventListener("mouseup", onMouseUp);
    global._weImageInteractDocBound = true;
  }

  global.WritingImageInteract = {
    bind,
    selectImage: selectMedia,
    selectMedia,
    rotateMedia,
    isRotatable,
  };
})(window);
