/**
 * 自由写作：无限画布交互（点击创建文本、拖动文本块、画布尺寸）
 */
(function (global) {
  "use strict";

  const CANVAS_MIN_W = 6000;
  const CANVAS_MIN_H = 6000;
  const TEXT_DEFAULT_W = 360;

  let previewEl = null;
  let canvasEl = null;
  let onChange = () => {};
  let onCreateText = () => {};
  let dragState = null;
  let pendingClick = null;
  let suppressCanvasClick = false;
  let emptySweepTimer = null;

  const MARQUEE_THRESHOLD = 6;
  const EMPTY_TEXT_SWEEP_MS = 1000;
  const CONTENT_CHAR_RE = /[a-zA-Z\u3040-\u309f\u30a0-\u30ff\u4e00-\u9fff]/;

  function textBlockIsEmpty(block) {
    const inner = block?.querySelector(".we-text-inner");
    if (!inner) return true;
    const text = (inner.textContent || "").replace(/[\u00a0\u200B]/g, "");
    return !CONTENT_CHAR_RE.test(text);
  }

  function finalizeTextBlock(block) {
    if (!block?.classList?.contains("we-text-block")) return;
    block.classList.remove("is-editing");
    delete block.dataset.drafting;
    const inner = block.querySelector(".we-text-inner");
    if (inner) inner.contentEditable = "false";
    onChange();
  }

  function purgeEmptyTextBlocks(scope) {
    const root = scope || canvasEl;
    if (!root) return;
    let removed = false;
    root.querySelectorAll(".we-text-block:not(.is-editing)").forEach((block) => {
      if (block.dataset.drafting === "1") return;
      if (!textBlockIsEmpty(block)) return;
      block.remove();
      removed = true;
    });
    if (removed) {
      fitCanvasSize();
      onChange();
    }
  }

  function startEmptyTextSweep() {
    if (emptySweepTimer) return;
    emptySweepTimer = setInterval(() => purgeEmptyTextBlocks(), EMPTY_TEXT_SWEEP_MS);
  }

  function fitCanvasSize() {
    if (!canvasEl) return;
    let maxX = CANVAS_MIN_W;
    let maxY = CANVAS_MIN_H;
    canvasEl.querySelectorAll(".we-canvas-item").forEach((el) => {
      const x = Number(el.dataset.x) || 0;
      const y = Number(el.dataset.y) || 0;
      const w = el.offsetWidth || Number(el.dataset.w) || 240;
      const h = el.offsetHeight || Number(el.dataset.h) || 48;
      maxX = Math.max(maxX, x + w + 480);
      maxY = Math.max(maxY, y + h + 480);
    });
    canvasEl.style.width = `${maxX}px`;
    canvasEl.style.height = `${maxY}px`;
    canvasEl.classList.toggle("we-canvas-empty", canvasEl.querySelectorAll(".we-canvas-item").length === 0);
  }

  function canvasPointFromEvent(e) {
    if (typeof WritingCanvasZoom !== "undefined") {
      return WritingCanvasZoom.clientToCanvasPoint(e.clientX, e.clientY);
    }
    const rect = canvasEl.getBoundingClientRect();
    return {
      x: Math.max(0, Math.round(e.clientX - rect.left)),
      y: Math.max(0, Math.round(e.clientY - rect.top)),
    };
  }

  function selectTextBlock(block, options = {}) {
    if (!canvasEl) return;
    if (typeof WritingCanvasActions !== "undefined") {
      WritingCanvasActions.selectItem(previewEl, block, {
        additive: !!options.additive,
        toggle: !!options.toggle,
      });
    } else {
      canvasEl.querySelectorAll(".we-text-block.is-selected").forEach((el) => {
        el.classList.remove("is-selected");
      });
      if (block) block.classList.add("is-selected");
    }
  }

  function enterTextEdit(block, options = {}) {
    const inner = block?.querySelector(".we-text-inner");
    if (!inner) return;
    selectTextBlock(block);
    block.classList.add("is-editing");
    if (options.draft) block.dataset.drafting = "1";
    inner.contentEditable = "true";
    inner.focus();
    const range = document.createRange();
    range.selectNodeContents(inner);
    range.collapse(false);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  }

  function removeTextBlock(block) {
    if (!block) return;
    block.remove();
    fitCanvasSize();
    onChange();
  }

  function exitTextEdit(scope) {
    const root = scope || canvasEl;
    if (!root) return;
    [...root.querySelectorAll(".we-text-block.is-editing")].forEach((block) => {
      delete block.dataset.drafting;
      const inner = block.querySelector(".we-text-inner");
      if (inner && document.activeElement === inner) inner.blur();
      else finalizeTextBlock(block);
    });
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
    document.body.classList.remove("we-img-dragging");
    if (previewEl) previewEl.classList.remove("we-img-dragging");
    fitCanvasSize();
    onChange();
  }

  function writeTextLayout(block, layout) {
    block.dataset.x = String(Math.round(layout.x));
    block.dataset.y = String(Math.round(layout.y));
    block.style.left = `${Math.round(layout.x)}px`;
    block.style.top = `${Math.round(layout.y)}px`;
  }

  function startTextDrag(block, e) {
    e.preventDefault();
    if (typeof WritingCanvasDrag !== "undefined") {
      WritingCanvasDrag.beginMove(previewEl, block, e);
      return;
    }
    beginDrag({
      mode: "move-text",
      block,
      startX: e.clientX,
      startY: e.clientY,
      origin: {
        x: Number(block.dataset.x) || 0,
        y: Number(block.dataset.y) || 0,
      },
    });
  }

  function setupTextBlock(block) {
    if (block.dataset.canvasBound === "1") return;
    block.dataset.canvasBound = "1";

    block.addEventListener("mousedown", (e) => {
      e.stopPropagation();
      if (block.classList.contains("is-editing") && e.target.closest(".we-text-inner")) {
        selectTextBlock(block);
        return;
      }
      if (typeof WritingCanvasActions !== "undefined" && WritingCanvasActions.isAdditiveSelectEvent(e)) {
        exitTextEdit(canvasEl);
        selectTextBlock(block, { additive: true, toggle: true });
        return;
      }
      const wasSelected = block.classList.contains("is-selected");
      exitTextEdit(canvasEl);
      if (!wasSelected) {
        selectTextBlock(block);
        return;
      }
      startTextDrag(block, e);
    });

    block.addEventListener("dblclick", (e) => {
      e.preventDefault();
      e.stopPropagation();
      exitTextEdit(canvasEl);
      enterTextEdit(block);
    });

    const inner = block.querySelector(".we-text-inner");
    if (inner) {
      inner.addEventListener("input", () => {
        delete block.dataset.drafting;
        onChange();
      });
      inner.addEventListener("blur", () => {
        if (block.dataset.drafting === "1") return;
        finalizeTextBlock(block);
      });
    }
  }

  function updateMarquee(e) {
    if (!pendingClick || dragState) return;
    const dx = e.clientX - pendingClick.startX;
    const dy = e.clientY - pendingClick.startY;
    if (!pendingClick.active && Math.hypot(dx, dy) < MARQUEE_THRESHOLD) return;

    if (!pendingClick.active) {
      pendingClick.active = true;
      const box = document.createElement("div");
      box.className = "we-marquee";
      canvasEl.appendChild(box);
      pendingClick.marqueeEl = box;
    }

    const cur = canvasPointFromEvent(e);
    const x = Math.min(pendingClick.canvasStart.x, cur.x);
    const y = Math.min(pendingClick.canvasStart.y, cur.y);
    const w = Math.abs(cur.x - pendingClick.canvasStart.x);
    const h = Math.abs(cur.y - pendingClick.canvasStart.y);
    pendingClick.marqueeEl.style.left = `${x}px`;
    pendingClick.marqueeEl.style.top = `${y}px`;
    pendingClick.marqueeEl.style.width = `${w}px`;
    pendingClick.marqueeEl.style.height = `${h}px`;

    if (typeof WritingCanvasActions !== "undefined") {
      WritingCanvasActions.selectItemsInRect(previewEl, { x, y, w, h }, {
        additive: !!pendingClick.additiveSelect,
      });
    }
  }

  function finishPendingClick() {
    if (!pendingClick) return;
    if (pendingClick.active) {
      suppressCanvasClick = true;
    } else {
      onCreateText(pendingClick.canvasStart.x, pendingClick.canvasStart.y);
    }
    pendingClick.marqueeEl?.remove();
    pendingClick = null;
  }

  function onMouseMove(e) {
    if (pendingClick) updateMarquee(e);
    if (!dragState) return;
    e.preventDefault();
    if (previewEl) {
      if (dragState.lockScrollTop != null) previewEl.scrollTop = dragState.lockScrollTop;
      if (dragState.lockScrollLeft != null) previewEl.scrollLeft = dragState.lockScrollLeft;
    }
    const dx = e.clientX - dragState.startX;
    const dy = e.clientY - dragState.startY;
    if (dragState.mode === "move-text") {
      writeTextLayout(dragState.block, {
        x: Math.max(0, dragState.origin.x + dx),
        y: Math.max(0, dragState.origin.y + dy),
      });
    }
  }

  function onMouseUp() {
    finishPendingClick();
    endDrag();
  }

  function onCanvasMouseDown(e) {
    if (e.button !== 0) return;
    if (!e.target.closest(".we-canvas")) return;
    if (e.target.closest(".we-canvas-item, .we-mm-node, .we-img-handle, .we-table-handle")) return;
    exitTextEdit(canvasEl);
    if (typeof WritingCanvasActions !== "undefined") {
      WritingCanvasActions.clearSelections(previewEl);
    } else {
      selectTextBlock(null);
    }
    pendingClick = {
      startX: e.clientX,
      startY: e.clientY,
      canvasStart: canvasPointFromEvent(e),
      marqueeEl: null,
      active: false,
      additiveSelect:
        typeof WritingCanvasActions !== "undefined" && WritingCanvasActions.isAdditiveSelectEvent(e),
    };
  }

  function focusTextBlock(id) {
    if (!canvasEl || !id) return;
    const attempt = () => {
      const block = canvasEl.querySelector(`.we-text-block[data-text-id="${CSS.escape(id)}"]`);
      if (!block) return;
      enterTextEdit(block, { draft: true });
    };
    requestAnimationFrame(() => requestAnimationFrame(attempt));
  }

  function bind(preview, canvas, callbacks) {
    previewEl = preview;
    canvasEl = canvas;
    onChange = callbacks?.onChange || (() => {});
    onCreateText = callbacks?.onCreateText || (() => {});
    if (typeof WritingCanvasDrag !== "undefined") {
      WritingCanvasDrag.bind(preview, onChange);
    }
    if (!canvasEl) return;
    if (!previewEl.dataset.canvasMouseBound) {
      previewEl.dataset.canvasMouseBound = "1";
      previewEl.addEventListener("mousedown", onCanvasMouseDown);
    }
    canvasEl.querySelectorAll(".we-text-block").forEach(setupTextBlock);
    fitCanvasSize();
    startEmptyTextSweep();
  }

  if (!global._weCanvasDocBound) {
    document.addEventListener("mousemove", onMouseMove);
    document.addEventListener("mouseup", onMouseUp);
    global._weCanvasDocBound = true;
  }

  global.WritingCanvas = {
    bind,
    fitCanvasSize,
    focusTextBlock,
    removeTextBlock,
    purgeEmptyTextBlocks,
    consumeClickSuppress() {
      const v = suppressCanvasClick;
      suppressCanvasClick = false;
      return v;
    },
    CANVAS_MIN_W,
    CANVAS_MIN_H,
    TEXT_DEFAULT_W,
  };
})(window);
