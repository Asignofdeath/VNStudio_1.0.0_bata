/**
 * 自由写作：画布拖动（含多选）、吸附、对齐、微调
 */
(function (global) {
  "use strict";

  const SNAP_THRESHOLD = 6;
  const GRID_SIZE = 24;

  let previewEl = null;
  let onChange = () => {};
  let moveState = null;
  let guidesEl = null;

  function num(v, fallback) {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }

  function getCanvas(preview) {
    return preview?.querySelector(".we-canvas") || preview;
  }

  function readLayout(el) {
    const x = num(el.dataset.x, 0);
    const y = num(el.dataset.y, 0);
    if (el.classList.contains("we-embed-image")) {
      return { x, y, w: num(el.dataset.w, 360), h: num(el.dataset.h, 240) };
    }
    if (el.classList.contains("we-embed-audio")) {
      return { x, y, w: num(el.dataset.w, 320), h: num(el.dataset.h, 72) };
    }
    if (el.classList.contains("we-embed-shape")) {
      return { x, y, w: num(el.dataset.w, 120), h: num(el.dataset.h, 120) };
    }
    const w = el.offsetWidth || num(el.dataset.w, 48);
    const h = el.offsetHeight || num(el.dataset.h, 48);
    return { x, y, w, h };
  }

  function writeXY(el, x, y) {
    const nx = Math.max(0, Math.round(x));
    const ny = Math.max(0, Math.round(y));
    if (el.classList.contains("we-embed-image") || el.classList.contains("we-embed-audio")) {
      el.dataset.x = String(nx);
      el.dataset.y = String(ny);
      el.style.left = `${nx}px`;
      el.style.top = `${ny}px`;
      return;
    }
    if (el.classList.contains("we-embed-shape")) {
      if (typeof WritingEmbed !== "undefined") {
        const layout = readLayout(el);
        WritingEmbed.applyShapeLayout(el, { x: nx, y: ny, w: layout.w, h: layout.h });
      }
      return;
    }
    if (el.classList.contains("we-embed-table")) {
      el.dataset.x = String(nx);
      el.dataset.y = String(ny);
      el.style.left = `${nx}px`;
      el.style.top = `${ny}px`;
      return;
    }
    el.dataset.x = String(nx);
    el.dataset.y = String(ny);
    el.style.left = `${nx}px`;
    el.style.top = `${ny}px`;
  }

  function getMoveGroup(preview, primaryEl) {
    if (!preview || !primaryEl || typeof WritingCanvasActions === "undefined") {
      return [primaryEl];
    }
    const selected = WritingCanvasActions.getSelectedCanvasItems(preview);
    if (selected.length > 1 && selected.includes(primaryEl)) return selected;
    return [primaryEl];
  }

  function ensureGuides(canvas) {
    if (!canvas) return null;
    if (!guidesEl || !canvas.contains(guidesEl)) {
      guidesEl = document.createElement("div");
      guidesEl.className = "we-snap-guides";
      canvas.appendChild(guidesEl);
    }
    return guidesEl;
  }

  function clearGuides() {
    if (guidesEl) guidesEl.innerHTML = "";
  }

  function renderGuides(canvas, vertical, horizontal) {
    const root = ensureGuides(canvas);
    if (!root) return;
    root.innerHTML = "";
    const uniqV = [...new Set(vertical)];
    const uniqH = [...new Set(horizontal)];
    for (const x of uniqV) {
      const line = document.createElement("div");
      line.className = "we-snap-guide we-snap-guide-v";
      line.style.left = `${x}px`;
      root.appendChild(line);
    }
    for (const y of uniqH) {
      const line = document.createElement("div");
      line.className = "we-snap-guide we-snap-guide-h";
      line.style.top = `${y}px`;
      root.appendChild(line);
    }
  }

  function collectSnapTargets(preview, movingSet) {
    const canvas = getCanvas(preview);
    if (!canvas) return { vertical: [], horizontal: [] };
    const vertical = [];
    const horizontal = [];
    const children = canvas.children;
    for (const child of children) {
      if (child.classList.contains("we-canvas-hint") || child.classList.contains("we-marquee")) continue;
      if (child.classList.contains("we-snap-guides")) continue;
      if (!child.matches?.(WritingCanvasActions?.CANVAS_ITEM_SELECTOR || ".we-canvas-item")) continue;
      if (movingSet.has(child)) continue;
      const r = readLayout(child);
      vertical.push(r.x, r.x + r.w / 2, r.x + r.w);
      horizontal.push(r.y, r.y + r.h / 2, r.y + r.h);
    }
    return { vertical, horizontal };
  }

  function snapScalar(value, edges, threshold) {
    let best = null;
    for (const edge of edges) {
      const dist = Math.abs(value - edge);
      if (dist <= threshold && (best == null || dist < best.dist)) {
        best = { dist, value: edge };
      }
    }
    return best;
  }

  function snapMoveDelta(preview, primaryEl, origins, dx, dy) {
    const primaryOrigin = origins.get(primaryEl);
    if (!primaryOrigin) return { dx, dy, vertical: [], horizontal: [] };

    const layout = readLayout(primaryEl);
    const proposed = {
      x: Math.max(0, primaryOrigin.x + dx),
      y: Math.max(0, primaryOrigin.y + dy),
      w: layout.w,
      h: layout.h,
    };

    const movingSet = new Set(origins.keys());
    const guides = collectSnapTargets(preview, movingSet);
    const gridV = [
      Math.round(proposed.x / GRID_SIZE) * GRID_SIZE,
      Math.round((proposed.x + proposed.w / 2) / GRID_SIZE) * GRID_SIZE,
      Math.round((proposed.x + proposed.w) / GRID_SIZE) * GRID_SIZE,
    ];
    const gridH = [
      Math.round(proposed.y / GRID_SIZE) * GRID_SIZE,
      Math.round((proposed.y + proposed.h / 2) / GRID_SIZE) * GRID_SIZE,
      Math.round((proposed.y + proposed.h) / GRID_SIZE) * GRID_SIZE,
    ];
    const vertical = [...guides.vertical, ...gridV];
    const horizontal = [...guides.horizontal, ...gridH];

    const leftSnap = snapScalar(proposed.x, vertical, SNAP_THRESHOLD);
    const centerXSnap = snapScalar(proposed.x + proposed.w / 2, vertical, SNAP_THRESHOLD);
    const rightSnap = snapScalar(proposed.x + proposed.w, vertical, SNAP_THRESHOLD);
    const topSnap = snapScalar(proposed.y, horizontal, SNAP_THRESHOLD);
    const centerYSnap = snapScalar(proposed.y + proposed.h / 2, horizontal, SNAP_THRESHOLD);
    const bottomSnap = snapScalar(proposed.y + proposed.h, horizontal, SNAP_THRESHOLD);

    let nx = proposed.x;
    let ny = proposed.y;
    const activeV = [];
    const activeH = [];

    const xSnaps = [leftSnap, centerXSnap, rightSnap].filter(Boolean).sort((a, b) => a.dist - b.dist);
    if (xSnaps[0]) {
      const best = xSnaps[0];
      if (best === leftSnap) nx = best.value;
      else if (best === centerXSnap) nx = best.value - proposed.w / 2;
      else nx = best.value - proposed.w;
      activeV.push(best.value);
    }

    const ySnaps = [topSnap, centerYSnap, bottomSnap].filter(Boolean).sort((a, b) => a.dist - b.dist);
    if (ySnaps[0]) {
      const best = ySnaps[0];
      if (best === topSnap) ny = best.value;
      else if (best === centerYSnap) ny = best.value - proposed.h / 2;
      else ny = best.value - proposed.h;
      activeH.push(best.value);
    }

    return {
      dx: nx - primaryOrigin.x,
      dy: ny - primaryOrigin.y,
      vertical: activeV,
      horizontal: activeH,
    };
  }

  function applyMoveDelta(state, dx, dy) {
    for (const el of state.items) {
      const origin = state.origins.get(el);
      if (!origin) continue;
      writeXY(el, origin.x + dx, origin.y + dy);
    }
  }

  function beginMove(preview, primaryEl, e, options = {}) {
    if (!preview || !primaryEl) return false;
    previewEl = preview;
    const items = getMoveGroup(preview, primaryEl);
    const origins = new Map();
    for (const el of items) origins.set(el, readLayout(el));

    moveState = {
      preview,
      primaryEl,
      items,
      origins,
      startX: e.clientX,
      startY: e.clientY,
      snap: options.snap !== false,
    };

    document.body.classList.add("we-img-dragging");
    preview.classList.add("we-img-dragging");
    moveState.lockScrollTop = preview.scrollTop;
    moveState.lockScrollLeft = preview.scrollLeft;
    return true;
  }

  function isMoving() {
    return !!moveState;
  }

  function onMouseMove(e) {
    if (!moveState) return;
    e.preventDefault();
    if (previewEl) {
      if (moveState.lockScrollTop != null) previewEl.scrollTop = moveState.lockScrollTop;
      if (moveState.lockScrollLeft != null) previewEl.scrollLeft = moveState.lockScrollLeft;
    }
    let dx = e.clientX - moveState.startX;
    let dy = e.clientY - moveState.startY;
    let vertical = [];
    let horizontal = [];
    if (moveState.snap) {
      const snapped = snapMoveDelta(moveState.preview, moveState.primaryEl, moveState.origins, dx, dy);
      dx = snapped.dx;
      dy = snapped.dy;
      vertical = snapped.vertical;
      horizontal = snapped.horizontal;
    }
    applyMoveDelta(moveState, dx, dy);
    if (moveState.snap) {
      renderGuides(getCanvas(moveState.preview), vertical, horizontal);
    }
  }

  function endMove() {
    if (!moveState) return;
    moveState = null;
    clearGuides();
    document.body.classList.remove("we-img-dragging");
    if (previewEl) previewEl.classList.remove("we-img-dragging");
    if (typeof WritingCanvas !== "undefined") WritingCanvas.fitCanvasSize(getCanvas(previewEl));
    onChange();
  }

  function onMouseUp() {
    endMove();
  }

  function nudgeSelection(preview, dx, dy, callbacks) {
    if (!preview || typeof WritingCanvasActions === "undefined") return false;
    if (WritingCanvasActions.isEditingText(preview)) return false;
    const target = WritingCanvasActions.getSelectionTarget(preview);
    if (!target || target.kind === "mindmap-node") return false;
    const items = target.kind === "multi" ? target.items : [target.el];
    if (!items.length) return false;
    for (const el of items) {
      const layout = readLayout(el);
      writeXY(el, layout.x + dx, layout.y + dy);
    }
    if (typeof WritingCanvas !== "undefined") WritingCanvas.fitCanvasSize(getCanvas(preview));
    callbacks?.onChange?.();
    return true;
  }

  function alignSelection(preview, mode, callbacks) {
    if (!preview || typeof WritingCanvasActions === "undefined") return false;
    const items = WritingCanvasActions.getSelectedCanvasItems(preview);
    if (items.length < 2) return false;

    const rects = items.map((el) => ({ el, ...readLayout(el) }));
    const minX = Math.min(...rects.map((r) => r.x));
    const maxX = Math.max(...rects.map((r) => r.x + r.w));
    const minY = Math.min(...rects.map((r) => r.y));
    const maxY = Math.max(...rects.map((r) => r.y + r.h));
    const midX = (minX + maxX) / 2;
    const midY = (minY + maxY) / 2;

    for (const r of rects) {
      let nx = r.x;
      let ny = r.y;
      if (mode === "left") nx = minX;
      else if (mode === "right") nx = maxX - r.w;
      else if (mode === "center-h") nx = midX - r.w / 2;
      else if (mode === "top") ny = minY;
      else if (mode === "bottom") ny = maxY - r.h;
      else if (mode === "center-v") ny = midY - r.h / 2;
      writeXY(r.el, nx, ny);
    }

    if (typeof WritingCanvas !== "undefined") WritingCanvas.fitCanvasSize(getCanvas(preview));
    callbacks?.onChange?.();
    return true;
  }

  function distributeSelection(preview, axis, callbacks) {
    if (!preview || typeof WritingCanvasActions === "undefined") return false;
    const items = WritingCanvasActions.getSelectedCanvasItems(preview);
    if (items.length < 3) return false;

    const rects = items
      .map((el) => ({ el, ...readLayout(el) }))
      .sort((a, b) => (axis === "h" ? a.x - b.x : a.y - b.y));

    if (axis === "h") {
      const first = rects[0];
      const last = rects[rects.length - 1];
      const span = last.x + last.w - first.x;
      const totalW = rects.reduce((sum, r) => sum + r.w, 0);
      const gap = (span - totalW) / (rects.length - 1);
      let cursor = first.x;
      for (const r of rects) {
        writeXY(r.el, cursor, r.y);
        cursor += r.w + gap;
      }
    } else {
      const first = rects[0];
      const last = rects[rects.length - 1];
      const span = last.y + last.h - first.y;
      const totalH = rects.reduce((sum, r) => sum + r.h, 0);
      const gap = (span - totalH) / (rects.length - 1);
      let cursor = first.y;
      for (const r of rects) {
        writeXY(r.el, r.x, cursor);
        cursor += r.h + gap;
      }
    }

    if (typeof WritingCanvas !== "undefined") WritingCanvas.fitCanvasSize(getCanvas(preview));
    callbacks?.onChange?.();
    return true;
  }

  function bind(preview, changeCb) {
    previewEl = preview;
    onChange = changeCb || (() => {});
  }

  if (!global._weCanvasDragDocBound) {
    document.addEventListener("mousemove", onMouseMove);
    document.addEventListener("mouseup", onMouseUp);
    global._weCanvasDragDocBound = true;
  }

  global.WritingCanvasDrag = {
    bind,
    beginMove,
    isMoving,
    readLayout,
    writeXY,
    nudgeSelection,
    alignSelection,
    distributeSelection,
    SNAP_THRESHOLD,
    GRID_SIZE,
  };
})(window);
