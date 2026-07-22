/**
 * 自由写作：画布思维导图交互
 */
(function (global) {
  "use strict";

  const MIN_W = 80;
  const MIN_H = 32;
  const MAX_W = 320;
  const MAX_H = 200;
  const PAD_X = 20;
  const PAD_Y = 16;
  const BASE_FONT = 14;
  const MIN_FONT = 10;

  let previewEl = null;
  let onChange = () => {};
  let dragState = null;

  function num(v, fallback) {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }

  function getNodes(embed) {
    return Array.from(embed.querySelectorAll(".we-mm-node")).map((el) => ({
      el,
      id: el.dataset.nodeId,
      parentId: el.dataset.parentId || null,
      x: num(el.dataset.x, 0),
      y: num(el.dataset.y, 0),
      w: num(el.dataset.w, 160),
      h: num(el.dataset.h, 44),
    }));
  }

  function writeNodeLayout(el, layout) {
    el.dataset.x = String(Math.round(layout.x));
    el.dataset.y = String(Math.round(layout.y));
    el.dataset.w = String(Math.round(layout.w));
    el.dataset.h = String(Math.round(layout.h));
    el.style.left = `${Math.round(layout.x)}px`;
    el.style.top = `${Math.round(layout.y)}px`;
    el.style.width = `${Math.round(layout.w)}px`;
    el.style.height = `${Math.round(layout.h)}px`;
  }

  function finishAutoFit(nodeEl, embed) {
    const textEl = nodeEl.querySelector(".we-mm-node-text");
    if (textEl) {
      textEl.style.width = "";
      textEl.style.maxWidth = "";
    }
    if (embed) {
      fitEmbedSize(embed);
      drawEdges(embed);
    }
  }

  function autoFitNode(nodeEl, embed, preserveSize = false) {
    const textEl = nodeEl.querySelector(".we-mm-node-text");
    if (!textEl) return;

    const x = num(nodeEl.dataset.x, 0);
    const y = num(nodeEl.dataset.y, 0);
    const plain = (textEl.innerText || "").replace(/\r/g, "");
    const hasContent = plain.trim().length > 0;
    const curW = num(nodeEl.dataset.w, 140);
    const curH = num(nodeEl.dataset.h, MIN_H);

    textEl.style.fontSize = `${BASE_FONT}px`;
    delete nodeEl.dataset.fontSize;

    if (!hasContent) {
      writeNodeLayout(nodeEl, { x, y, w: preserveSize ? curW : Math.max(MIN_W, curW), h: MIN_H });
      textEl.style.fontSize = "";
      finishAutoFit(nodeEl, embed);
      return;
    }

    textEl.style.whiteSpace = "pre-wrap";
    textEl.style.wordBreak = "break-word";
    textEl.style.boxSizing = "border-box";

    let w;
    let h;
    let fontSize = BASE_FONT;

    if (preserveSize) {
      w = Math.max(MIN_W, curW);
      h = Math.max(MIN_H, curH);
      textEl.style.width = `${w - PAD_X}px`;
      textEl.style.fontSize = `${fontSize}px`;
      while (fontSize > MIN_FONT && textEl.scrollHeight > h - PAD_Y) {
        fontSize -= 1;
        textEl.style.fontSize = `${fontSize}px`;
      }
      if (textEl.scrollHeight > h - PAD_Y) {
        h = Math.min(MAX_H, Math.max(MIN_H, textEl.scrollHeight + PAD_Y));
      }
    } else {
      textEl.style.fontSize = `${fontSize}px`;
      textEl.style.width = "max-content";
      textEl.style.maxWidth = `${MAX_W - PAD_X}px`;
      w = Math.min(MAX_W, Math.max(MIN_W, textEl.scrollWidth + PAD_X));
      textEl.style.width = `${w - PAD_X}px`;
      textEl.style.maxWidth = "";
      h = Math.max(MIN_H, textEl.scrollHeight + PAD_Y);
      while (fontSize > MIN_FONT && h > MAX_H) {
        fontSize -= 1;
        textEl.style.fontSize = `${fontSize}px`;
        h = Math.max(MIN_H, textEl.scrollHeight + PAD_Y);
      }
      if (h > MAX_H) h = MAX_H;
    }

    if (fontSize < BASE_FONT) {
      nodeEl.dataset.fontSize = String(fontSize);
      textEl.style.fontSize = `${fontSize}px`;
    } else {
      textEl.style.fontSize = "";
    }

    writeNodeLayout(nodeEl, { x, y, w, h });
    finishAutoFit(nodeEl, embed);
  }

  function fitEmbedSize(embed) {
    const nodes = getNodes(embed);
    const bounds = WritingCore.mindmapBounds(nodes.map((n) => ({ x: n.x, y: n.y, w: n.w, h: n.h })));
    embed.dataset.w = String(bounds.w);
    embed.dataset.h = String(bounds.h);
    embed.style.width = `${bounds.w}px`;
    embed.style.height = `${bounds.h}px`;
  }

  function nodeCenter(node, side) {
    if (side === "right") return { x: node.x + node.w, y: node.y + node.h / 2 };
    if (side === "left") return { x: node.x, y: node.y + node.h / 2 };
    return { x: node.x + node.w / 2, y: node.y + node.h / 2 };
  }

  function drawEdges(embed) {
    const svg = embed.querySelector(".we-mm-edges");
    if (!svg) return;
    const nodes = getNodes(embed);
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const paths = [];
    for (const node of nodes) {
      if (!node.parentId || !byId.has(node.parentId)) continue;
      const parent = byId.get(node.parentId);
      const from = nodeCenter(parent, "right");
      const to = nodeCenter(node, "left");
      const midX = (from.x + to.x) / 2;
      const d = `M ${from.x} ${from.y} C ${midX} ${from.y}, ${midX} ${to.y}, ${to.x} ${to.y}`;
      paths.push(`<path class="we-mm-edge" d="${d}"></path>`);
    }
    svg.setAttribute("width", embed.dataset.w || embed.style.width);
    svg.setAttribute("height", embed.dataset.h || embed.style.height);
    svg.innerHTML = paths.join("");
  }

  function selectNode(embed, nodeEl, e) {
    if (typeof WritingCanvasActions !== "undefined") {
      WritingCanvasActions.selectItem(previewEl, nodeEl, WritingCanvasActions.selectOptionsFromEvent(e));
      return;
    }
    embed.querySelectorAll(".we-mm-node.is-selected").forEach((el) => el.classList.remove("is-selected"));
    if (nodeEl) nodeEl.classList.add("is-selected");
  }

  function deleteNode(embed, nodeId) {
    if (!embed || !nodeId) return;
    const nodes = getNodes(embed);
    const toRemove = new Set([nodeId, ...descendantIds(embed, nodeId)]);
    const remaining = nodes.filter((n) => !toRemove.has(n.id));
    if (!remaining.length) {
      embed.remove();
      onChange();
      return;
    }
    for (const id of toRemove) {
      embed.querySelector(`.we-mm-node[data-node-id="${CSS.escape(id)}"]`)?.remove();
    }
    fitEmbedSize(embed);
    drawEdges(embed);
    onChange();
  }

  function exitNodeEdit(embed) {
    if (!embed) return;
    embed.querySelectorAll(".we-mm-node.is-editing").forEach((el) => {
      el.classList.remove("is-editing");
      const text = el.querySelector(".we-mm-node-text");
      if (text) {
        text.contentEditable = "false";
        text.blur();
      }
    });
  }

  function enterNodeEdit(nodeEl) {
    const text = nodeEl.querySelector(".we-mm-node-text");
    if (!text) return;
    nodeEl.classList.add("is-editing");
    text.contentEditable = "true";
    text.focus();
    const range = document.createRange();
    range.selectNodeContents(text);
    range.collapse(false);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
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
    const embed = dragState.embed;
    const mode = dragState.mode;
    const nodeEl = dragState.nodeEl;
    dragState = null;
    document.body.classList.remove("we-img-dragging");
    if (previewEl) previewEl.classList.remove("we-img-dragging");
    if (embed) {
      if (mode === "resize-node" && nodeEl) autoFitNode(nodeEl, embed, true);
      else {
        fitEmbedSize(embed);
        drawEdges(embed);
      }
    }
    onChange();
  }

  function descendantIds(embed, nodeId) {
    const nodes = getNodes(embed);
    return WritingCore.mindmapDescendants(
      nodes.map((n) => ({ id: n.id, parentId: n.parentId })),
      nodeId,
    );
  }

  function resizeWithHandle(origin, handle, dx, dy) {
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
    if (w < MIN_W) {
      if (handle === "nw" || handle === "sw") x -= MIN_W - w;
      w = MIN_W;
    }
    if (h < MIN_H) {
      if (handle === "nw" || handle === "ne") y -= MIN_H - h;
      h = MIN_H;
    }
    x = Math.max(0, x);
    y = Math.max(0, y);
    return { x, y, w, h };
  }

  function startNodeDrag(embed, nodeEl, e) {
    e.preventDefault();
    const origin = {
      x: num(nodeEl.dataset.x, 0),
      y: num(nodeEl.dataset.y, 0),
      w: num(nodeEl.dataset.w, 160),
      h: num(nodeEl.dataset.h, 44),
    };
    const moveIds = [nodeEl.dataset.nodeId, ...descendantIds(embed, nodeEl.dataset.nodeId)];
    const origins = new Map();
    for (const id of moveIds) {
      const el = embed.querySelector(`.we-mm-node[data-node-id="${CSS.escape(id)}"]`);
      if (!el) continue;
      origins.set(id, {
        el,
        x: num(el.dataset.x, 0),
        y: num(el.dataset.y, 0),
      });
    }
    beginDrag({
      mode: "move-node",
      embed,
      startX: e.clientX,
      startY: e.clientY,
      origins,
      origin,
    });
  }

  function addChildNode(embed, parentId) {
    const nodes = getNodes(embed);
    const parent = nodes.find((n) => n.id === parentId);
    if (!parent) return null;
    const siblings = nodes.filter((n) => n.parentId === parentId);
    const childId = WritingCore.newId("mn");
    const layout = {
      x: parent.x + parent.w + 48,
      y: parent.y + siblings.length * (parent.h + 16),
      w: 140,
      h: 40,
    };
    const container = embed.querySelector(".we-mm-nodes");
    if (!container) return null;
    const wrapper = document.createElement("div");
    wrapper.innerHTML = `<div class="we-mm-node" data-node-id="${childId}" data-parent-id="${parentId}" data-x="${layout.x}" data-y="${layout.y}" data-w="${layout.w}" data-h="${layout.h}" style="left:${layout.x}px;top:${layout.y}px;width:${layout.w}px;height:${layout.h}px">
      <div class="we-mm-node-text" contenteditable="false"><br></div>
      <span class="we-mm-handle" data-handle="nw" contenteditable="false"></span>
      <span class="we-mm-handle" data-handle="ne" contenteditable="false"></span>
      <span class="we-mm-handle" data-handle="sw" contenteditable="false"></span>
      <span class="we-mm-handle" data-handle="se" contenteditable="false"></span>
    </div>`;
    const nodeEl = wrapper.firstElementChild;
    container.appendChild(nodeEl);
    setupNode(embed, nodeEl);
    autoFitNode(nodeEl, embed);
    selectNode(embed, nodeEl);
    onChange();
    return nodeEl;
  }

  function setupNode(embed, nodeEl) {
    if (nodeEl.dataset.mmBound === "1") return;
    nodeEl.dataset.mmBound = "1";

    nodeEl.querySelectorAll(".we-mm-handle").forEach((handle) => {
      handle.addEventListener("mousedown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        selectNode(embed, nodeEl, e);
        beginDrag({
          mode: "resize-node",
          embed,
          nodeEl,
          handle: handle.dataset.handle,
          startX: e.clientX,
          startY: e.clientY,
          origin: {
            x: num(nodeEl.dataset.x, 0),
            y: num(nodeEl.dataset.y, 0),
            w: num(nodeEl.dataset.w, 160),
            h: num(nodeEl.dataset.h, 44),
          },
        });
      });
    });

    nodeEl.addEventListener("mousedown", (e) => {
      if (e.target.closest(".we-mm-handle")) return;
      e.stopPropagation();
      if (nodeEl.classList.contains("is-editing") && e.target.closest(".we-mm-node-text")) {
        selectNode(embed, nodeEl, e);
        return;
      }
      if (typeof WritingCanvasActions !== "undefined" && WritingCanvasActions.isAdditiveSelectEvent(e)) {
        exitNodeEdit(embed);
        selectNode(embed, nodeEl, e);
        return;
      }
      const wasSelected = nodeEl.classList.contains("is-selected");
      if (!wasSelected) {
        exitNodeEdit(embed);
        selectNode(embed, nodeEl, e);
        return;
      }
      startNodeDrag(embed, nodeEl, e);
    });

    nodeEl.addEventListener("dblclick", (e) => {
      if (e.target.closest(".we-mm-handle")) return;
      e.preventDefault();
      e.stopPropagation();
      exitNodeEdit(embed);
      selectNode(embed, nodeEl);
      enterNodeEdit(nodeEl);
    });

    nodeEl.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      e.stopPropagation();
      addChildNode(embed, nodeEl.dataset.nodeId);
    });

    const textEl = nodeEl.querySelector(".we-mm-node-text");
    let fitTimer = null;
    textEl?.addEventListener("input", () => {
      clearTimeout(fitTimer);
      fitTimer = setTimeout(() => {
        autoFitNode(nodeEl, embed);
        onChange();
      }, 16);
    });
    textEl?.addEventListener("blur", () => {
      clearTimeout(fitTimer);
      nodeEl.classList.remove("is-editing");
      if (textEl) textEl.contentEditable = "false";
      autoFitNode(nodeEl, embed);
      onChange();
    });
  }

  function setupMindmap(embed) {
    if (embed.dataset.mmBound === "1") return;
    embed.dataset.mmBound = "1";
    embed.addEventListener("mousedown", (e) => {
      if (e.target === embed || e.target.classList.contains("we-mm-edges") || e.target.classList.contains("we-mm-nodes")) {
        exitNodeEdit(embed);
        embed.querySelectorAll(".we-mm-node.is-selected").forEach((el) => el.classList.remove("is-selected"));
      }
    });
    embed.querySelectorAll(".we-mm-node").forEach((nodeEl) => {
      setupNode(embed, nodeEl);
      autoFitNode(nodeEl, embed);
    });
  }

  function onMouseMove(e) {
    if (!dragState) return;
    e.preventDefault();
    if (previewEl) {
      if (dragState.lockScrollTop != null) previewEl.scrollTop = dragState.lockScrollTop;
      if (dragState.lockScrollLeft != null) previewEl.scrollLeft = dragState.lockScrollLeft;
    }
    const dx = e.clientX - dragState.startX;
    const dy = e.clientY - dragState.startY;
    if (dragState.mode === "move-node") {
      const nx = Math.max(0, dragState.origin.x + dx);
      const ny = Math.max(0, dragState.origin.y + dy);
      const ox = nx - dragState.origin.x;
      const oy = ny - dragState.origin.y;
      for (const { el, x, y } of dragState.origins.values()) {
        writeNodeLayout(el, { x: x + ox, y: y + oy, w: num(el.dataset.w, 160), h: num(el.dataset.h, 44) });
      }
      drawEdges(dragState.embed);
    } else if (dragState.mode === "resize-node") {
      const layout = resizeWithHandle(dragState.origin, dragState.handle, dx, dy);
      writeNodeLayout(dragState.nodeEl, layout);
      drawEdges(dragState.embed);
    }
  }

  function onMouseUp() {
    endDrag();
  }

  function bind(preview, changeCb) {
    previewEl = preview;
    onChange = changeCb || (() => {});
    const scope = previewEl?.querySelector(".we-canvas") || previewEl;
    if (!scope) return;
    scope.querySelectorAll(".we-embed-mindmap").forEach(setupMindmap);
  }

  function selectRootNode(mindmapId) {
    const scope = previewEl?.querySelector(".we-canvas") || previewEl;
    if (!scope) return;
    const embed = scope.querySelector(`.we-embed-mindmap[data-id="${CSS.escape(mindmapId)}"]`);
    const root = embed?.querySelector('.we-mm-node[data-parent-id=""]') || embed?.querySelector(".we-mm-node");
    if (!embed || !root) return;
    exitNodeEdit(embed);
    selectNode(embed, root);
  }

  function focusRootNode(mindmapId) {
    const scope = previewEl?.querySelector(".we-canvas") || previewEl;
    if (!scope) return;
    const embed = scope.querySelector(`.we-embed-mindmap[data-id="${CSS.escape(mindmapId)}"]`);
    const root = embed?.querySelector('.we-mm-node[data-parent-id=""]') || embed?.querySelector(".we-mm-node");
    if (!embed || !root) return;
    exitNodeEdit(embed);
    selectNode(embed, root);
    enterNodeEdit(root);
  }

  if (!global._weMindmapInteractDocBound) {
    document.addEventListener("mousemove", onMouseMove);
    document.addEventListener("mouseup", onMouseUp);
    global._weMindmapInteractDocBound = true;
  }

  global.WritingMindmapInteract = {
    bind,
    selectRootNode,
    focusRootNode,
    addChildNode,
    deleteNode,
    selectNode,
    drawEdges,
  };
})(window);
