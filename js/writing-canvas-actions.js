/**
 * 自由写作：画布元素删除、复制、选中、层级
 */
(function (global) {
  "use strict";

  const DUPLICATE_OFFSET = 24;
  const CLIPBOARD_MAGIC = "<<<vn-writing-canvas>>>";
  const CANVAS_ITEM_SELECTOR =
    ".we-text-block, .we-embed-image, .we-embed-audio, .we-embed-shape, .we-embed-table, .we-embed-task, .we-embed-link, .we-embed-mindmap";
  const CANVAS_ITEM_SELECTED_SELECTOR = CANVAS_ITEM_SELECTOR.split(",")
    .map((sel) => `${sel.trim()}.is-selected`)
    .join(", ");

  let internalClipboard = { snippets: [], pasteCount: 0 };

  function getPreviewCanvas(preview) {
    return preview?.querySelector(".we-canvas") || preview;
  }

  function getCanvasItems(canvas) {
    if (!canvas) return [];
    return Array.from(canvas.children).filter(
      (el) =>
        el.classList.contains("we-canvas-item") ||
        el.classList.contains("we-text-block") ||
        el.dataset.canvasItem,
    );
  }

  function readItemRect(el) {
    const x = Number(el.dataset.x) || 0;
    const y = Number(el.dataset.y) || 0;
    if (el.classList.contains("we-embed-image")) {
      return { x, y, w: Number(el.dataset.w) || 360, h: Number(el.dataset.h) || 240 };
    }
    if (el.classList.contains("we-embed-audio")) {
      return { x, y, w: Number(el.dataset.w) || 320, h: Number(el.dataset.h) || 72 };
    }
    if (el.classList.contains("we-embed-shape")) {
      return { x, y, w: Number(el.dataset.w) || 120, h: Number(el.dataset.h) || 120 };
    }
    const w = el.offsetWidth || Number(el.dataset.w) || 48;
    const h = el.offsetHeight || Number(el.dataset.h) || 48;
    return { x, y, w, h };
  }

  function rectsIntersect(a, b) {
    return !(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y);
  }

  function clearSelections(preview) {
    if (!preview) return;
    preview.querySelectorAll(
      ".we-text-block.is-selected, .we-embed-image.is-selected, .we-embed-audio.is-selected, .we-embed-shape.is-selected, .we-embed-table.is-selected, .we-embed-task.is-selected, .we-embed-link.is-selected, .we-embed-mindmap.is-selected, .we-mm-node.is-selected",
    ).forEach((el) => el.classList.remove("is-selected"));
  }

  function selectItem(preview, el, options = {}) {
    if (!preview || !el) return;
    const { additive = false, toggle = false } = options;

    if (el.classList.contains("we-mm-node")) {
      if (toggle && additive && el.classList.contains("is-selected")) {
        el.classList.remove("is-selected");
        return;
      }
      if (!additive) clearSelections(preview);
      else getSelectedCanvasItems(preview).forEach((item) => item.classList.remove("is-selected"));
      if (!additive) {
        preview.querySelectorAll(".we-mm-node.is-selected").forEach((node) => node.classList.remove("is-selected"));
      }
      el.classList.add("is-selected");
      return;
    }

    if (!el.matches(CANVAS_ITEM_SELECTOR)) return;

    if (toggle && additive && el.classList.contains("is-selected")) {
      el.classList.remove("is-selected");
      return;
    }

    if (!additive) clearSelections(preview);
    else preview.querySelectorAll(".we-mm-node.is-selected").forEach((node) => node.classList.remove("is-selected"));

    el.classList.add("is-selected");
  }

  function getSelectedCanvasItems(preview) {
    if (!preview) return [];
    return Array.from(preview.querySelectorAll(CANVAS_ITEM_SELECTED_SELECTOR));
  }

  function isAdditiveSelectEvent(e) {
    return !!(e?.shiftKey || e?.ctrlKey || e?.metaKey);
  }

  function selectOptionsFromEvent(e) {
    const additive = isAdditiveSelectEvent(e);
    return { additive, toggle: additive };
  }

  function shouldKeepMultiSelection(preview, el, e) {
    if (!preview || !el || isAdditiveSelectEvent(e)) return false;
    const selected = getSelectedCanvasItems(preview);
    return selected.length > 1 && selected.includes(el);
  }

  function selectItemUnlessMultiKeep(preview, el, e) {
    if (shouldKeepMultiSelection(preview, el, e)) return;
    selectItem(preview, el, selectOptionsFromEvent(e));
  }

  function selectItemsInRect(preview, rect, options = {}) {
    if (!preview || !rect) return;
    if (!options.additive) clearSelections(preview);
    const canvas = getPreviewCanvas(preview);
    getCanvasItems(canvas).forEach((el) => {
      if (rectsIntersect(readItemRect(el), rect)) {
        el.classList.add("is-selected");
      }
    });
  }

  function isEditingText(preview) {
    const active = document.activeElement;
    if (!active || !preview?.contains(active)) return false;
    if (active.closest(".we-text-block.is-editing, .we-mm-node.is-editing")) return true;
    if (active.classList.contains("we-table-cell") && active.isContentEditable) return true;
    return false;
  }

  function getFocusedTableCell(preview) {
    const active = document.activeElement;
    if (!active?.classList?.contains("we-table-cell") || !preview?.contains(active)) return null;
    const embed = active.closest(".we-embed-table");
    if (!embed) return null;
    return {
      embed,
      row: Number(active.dataset.row) || 0,
      col: Number(active.dataset.col) || 0,
    };
  }

  function getSelectionTarget(preview) {
    if (!preview) return null;

    const mmNode = preview.querySelector(".we-mm-node.is-selected");
    if (mmNode && !mmNode.classList.contains("is-editing")) {
      return { kind: "mindmap-node", el: mmNode, embed: mmNode.closest(".we-embed-mindmap") };
    }

    const selected = getSelectedCanvasItems(preview);
    if (selected.length === 1) {
      const el = selected[0];
      if (el.classList.contains("we-text-block") && !el.classList.contains("is-editing")) {
        return { kind: "text", el };
      }
      if (el.classList.contains("we-embed-image") || el.classList.contains("we-embed-audio") || el.classList.contains("we-embed-shape")) {
        return { kind: "embed", el };
      }
      if (el.classList.contains("we-embed-table")) return { kind: "table", el };
      if (el.classList.contains("we-embed-task")) return { kind: "task", el };
      if (el.classList.contains("we-embed-link")) return { kind: "link", el };
      if (el.classList.contains("we-embed-mindmap")) return { kind: "mindmap", el };
    }

    if (selected.length > 1) {
      return { kind: "multi", items: selected };
    }

    return null;
  }

  function resolveContextTarget(targetEl, preview) {
    if (!targetEl || !preview) return null;

    const mmNode = targetEl.closest(".we-mm-node");
    if (mmNode && preview.contains(mmNode)) {
      return { kind: "mindmap-node", el: mmNode, embed: mmNode.closest(".we-embed-mindmap") };
    }

    const textBlock = targetEl.closest(".we-text-block");
    if (textBlock && preview.contains(textBlock)) return { kind: "text", el: textBlock };

    const media = targetEl.closest(".we-embed-image, .we-embed-audio, .we-embed-shape");
    if (media && preview.contains(media)) return { kind: "embed", el: media };

    const table = targetEl.closest(".we-embed-table");
    if (table && preview.contains(table)) return { kind: "table", el: table };

    const link = targetEl.closest(".we-embed-link");
    if (link && preview.contains(link)) return { kind: "link", el: link };

    const task = targetEl.closest(".we-embed-task");
    if (task && preview.contains(task)) return { kind: "task", el: task };

    const mindmap = targetEl.closest(".we-embed-mindmap");
    if (mindmap && preview.contains(mindmap) && !mmNode) {
      return { kind: "mindmap", el: mindmap };
    }

    return null;
  }

  function offsetSnippet(snippet, dx, dy) {
    return String(snippet || "").replace(/\b(x|y)="(-?\d+)"/g, (match, key, val) => {
      const n = Number(val) || 0;
      if (key === "x") return `x="${n + dx}"`;
      if (key === "y") return `y="${n + dy}"`;
      return match;
    });
  }

  function regenSnippetIds(snippet) {
    let s = String(snippet || "").trim();
    if (!s) return "";

    if (s.startsWith(":::text{")) {
      return s.replace(/\bid="[^"]*"/, `id="${WritingCore.newId("tb")}"`);
    }
    if (s.startsWith(":::table{")) {
      return s.replace(/\bid="[^"]*"/, `id="${WritingCore.newId("tbl")}"`);
    }
    if (s.startsWith(":::mindmap{")) {
      const openMatch = s.match(/^:::mindmap\{([^}]*)\}:::/);
      if (!openMatch) return s;
      const attrs = WritingCore.parseEmbedAttrs(openMatch[1]);
      attrs.id = WritingCore.newId("mm");
      const jsonStart = s.indexOf("\n") + 1;
      const jsonEnd = s.lastIndexOf("\n:::end:::");
      const jsonText = jsonEnd > jsonStart ? s.slice(jsonStart, jsonEnd) : "{}";
      let graph;
      try {
        graph = WritingCore.normalizeMindmapGraph(JSON.parse(jsonText));
      } catch (_) {
        graph = WritingCore.defaultMindmapGraph();
      }
      const idMap = new Map();
      for (const node of graph.nodes) {
        idMap.set(node.id, WritingCore.newId("mn"));
      }
      graph.nodes = graph.nodes.map((node) => ({
        ...node,
        id: idMap.get(node.id),
        parentId: node.parentId ? idMap.get(node.parentId) || null : null,
      }));
      return WritingEmbed.buildMindmapSnippet(attrs, graph);
    }

    const embedMatch = s.match(/^:::(image|audio|task|shape|link)\{([^}]*)\}:::/);
    if (embedMatch) {
      const type = embedMatch[1];
      const attrs = WritingCore.parseEmbedAttrs(embedMatch[2]);
      const prefix = type === "task" ? "task" : type === "shape" ? "sh" : type === "link" ? "ln" : type;
      attrs.id = WritingCore.newId(prefix);
      return WritingEmbed.buildEmbedSnippet(type, attrs);
    }
    return s;
  }

  function duplicateSnippet(snippet) {
    const base = regenSnippetIds(snippet);
    if (!base) return "";
    return offsetSnippet(base, DUPLICATE_OFFSET, DUPLICATE_OFFSET);
  }

  function removeCanvasItem(el) {
    if (!el) return;
    if (el.classList.contains("we-text-block") && typeof WritingCanvas !== "undefined") {
      el.remove();
      return;
    }
    el.remove();
  }

  function deleteTarget(preview, target, callbacks) {
    if (!preview || !target) return false;

    if (target.kind === "mindmap-node") {
      if (typeof WritingMindmapInteract !== "undefined") {
        WritingMindmapInteract.deleteNode(target.embed, target.el.dataset.nodeId);
        callbacks?.onChange?.();
      }
      return true;
    }

    const items = target.kind === "multi" ? target.items : [target.el];
    if (!items.length) return false;

    const keys = items.map((el) => WritingEmbed.canvasItemKey(el)).filter(Boolean);
    const removedFromSource = callbacks?.removeFromEditor?.(keys);

    for (const el of items) {
      removeCanvasItem(el);
    }
    if (typeof WritingCanvas !== "undefined") WritingCanvas.fitCanvasSize(getPreviewCanvas(preview));
    if (!removedFromSource) {
      callbacks?.sync?.();
      callbacks?.notifyEdit?.();
    }
    return true;
  }

  function deleteSelection(preview, callbacks) {
    return deleteTarget(preview, getSelectionTarget(preview), callbacks);
  }

  function duplicateSelection(preview, callbacks) {
    const target = getSelectionTarget(preview);
    if (!target || target.kind === "mindmap-node") return false;

    const items = target.kind === "multi" ? target.items : [target.el];
    if (!items.length) return false;

    callbacks?.sync?.();
    const snippets = items
      .map((el) => WritingEmbed.serializeCanvasItem(el))
      .filter((s) => s && s.trim());
    if (!snippets.length) return false;

    const dup = snippets.map((s) => duplicateSnippet(s)).join("\n\n");
    callbacks?.insertSnippet?.(dup);
    return true;
  }

  function getLayerTargets(preview) {
    const target = getSelectionTarget(preview);
    if (!target) return [];
    if (target.kind === "mindmap-node") return [];
    if (target.kind === "multi") return target.items;
    return [target.el];
  }

  function insertAfterHint(canvas, el, ref) {
    const hint = canvas.querySelector(".we-canvas-hint");
    if (hint && hint.nextSibling) {
      canvas.insertBefore(el, hint.nextSibling);
      return;
    }
    if (ref) canvas.insertBefore(el, ref);
    else canvas.appendChild(el);
  }

  function reorderLayer(preview, mode, callbacks) {
    const items = getLayerTargets(preview);
    if (!items.length) return false;

    const canvas = getPreviewCanvas(preview);
    const ordered = getCanvasItems(canvas);
    const selectedSet = new Set(items);
    const sorted = ordered.filter((el) => selectedSet.has(el));

    if (mode === "front") {
      sorted.forEach((el) => canvas.appendChild(el));
    } else if (mode === "back") {
      const hint = canvas.querySelector(".we-canvas-hint");
      const ref = hint ? hint.nextSibling : canvas.firstChild;
      for (let i = sorted.length - 1; i >= 0; i -= 1) {
        insertAfterHint(canvas, sorted[i], ref);
      }
    } else if (mode === "forward") {
      for (let i = sorted.length - 1; i >= 0; i -= 1) {
        const el = sorted[i];
        let next = el.nextElementSibling;
        while (next && (next.classList.contains("we-canvas-hint") || selectedSet.has(next))) {
          next = next.nextElementSibling;
        }
        if (next) canvas.insertBefore(next, el);
      }
    } else if (mode === "backward") {
      for (const el of sorted) {
        let prev = el.previousElementSibling;
        while (prev && (prev.classList.contains("we-canvas-hint") || selectedSet.has(prev))) {
          prev = prev.previousElementSibling;
        }
        if (prev) canvas.insertBefore(el, prev);
      }
    }

    callbacks?.onChange?.();
    return true;
  }

  function snippetsFromClipboardText(text) {
    const raw = String(text || "");
    if (!raw.startsWith(CLIPBOARD_MAGIC)) return null;
    const body = raw.slice(CLIPBOARD_MAGIC.length).replace(/^\s+/, "");
    if (!body.trim()) return [];
    return body
      .split(/\n\n+/)
      .map((part) => part.trim())
      .filter((part) => part.startsWith(":::"));
  }

  function clipboardPayload(snippets) {
    return `${CLIPBOARD_MAGIC}\n${snippets.join("\n\n")}`;
  }

  function copySnippets(snippets) {
    if (!snippets.length) return false;
    internalClipboard = { snippets: [...snippets], pasteCount: 0 };
    const payload = clipboardPayload(snippets);
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(payload).catch(() => {});
    }
    return true;
  }

  function copySelection(preview, callbacks) {
    const target = getSelectionTarget(preview);
    if (!target || target.kind === "mindmap-node") return false;

    callbacks?.sync?.();
    const items = target.kind === "multi" ? target.items : [target.el];
    const snippets = items
      .map((el) => WritingEmbed.serializeCanvasItem(el))
      .filter((s) => s && s.trim());
    return copySnippets(snippets);
  }

  function pasteSnippets(snippets, callbacks, pastePoint) {
    if (!snippets.length) return false;
    internalClipboard.pasteCount += 1;
    const offset = DUPLICATE_OFFSET * internalClipboard.pasteCount;
    let dup = snippets.map((s) => duplicateSnippet(s)).join("\n\n");

    if (pastePoint && Number.isFinite(pastePoint.x) && Number.isFinite(pastePoint.y)) {
      dup = snippets
        .map((snippet, index) => {
          const regen = regenSnippetIds(snippet);
          const openMatch = regen.match(/\b(x|y)="(-?\d+)"/g) || [];
          let baseX = 0;
          let baseY = 0;
          for (const part of openMatch) {
            const m = part.match(/(x|y)="(-?\d+)"/);
            if (!m) continue;
            if (m[1] === "x") baseX = Number(m[2]) || 0;
            if (m[1] === "y") baseY = Number(m[2]) || 0;
          }
          const dx = pastePoint.x - baseX + index * 8;
          const dy = pastePoint.y - baseY + index * 8;
          return offsetSnippet(regen, dx, dy);
        })
        .join("\n\n");
    } else {
      dup = snippets.map((s) => offsetSnippet(regenSnippetIds(s), offset, offset)).join("\n\n");
    }

    callbacks?.insertSnippet?.(dup);
    return true;
  }

  function pasteClipboard(preview, callbacks, pastePoint) {
    if (internalClipboard.snippets.length) {
      return pasteSnippets(internalClipboard.snippets, callbacks, pastePoint);
    }
    return false;
  }

  async function pasteFromSystemClipboard(preview, callbacks, pastePoint) {
    if (!navigator.clipboard?.readText) return false;
    try {
      const text = await navigator.clipboard.readText();
      const snippets = snippetsFromClipboardText(text);
      if (!snippets?.length) return false;
      internalClipboard = { snippets, pasteCount: 0 };
      return pasteSnippets(snippets, callbacks, pastePoint);
    } catch (_) {
      return false;
    }
  }

  function cutSelection(preview, callbacks) {
    if (!copySelection(preview, callbacks)) return false;
    return deleteSelection(preview, callbacks);
  }

  function handleCopyKey(preview, callbacks) {
    if (isEditingText(preview)) return false;
    return copySelection(preview, callbacks);
  }

  function handlePasteKey(preview, callbacks, pastePoint) {
    if (isEditingText(preview)) return false;
    return pasteClipboard(preview, callbacks, pastePoint);
  }

  function handleCutKey(preview, callbacks) {
    if (isEditingText(preview)) return false;
    return cutSelection(preview, callbacks);
  }

  function pasteFromText(text, callbacks, pastePoint) {
    const snippets = snippetsFromClipboardText(text);
    if (!snippets?.length) return false;
    internalClipboard = { snippets, pasteCount: 0 };
    return pasteSnippets(snippets, callbacks, pastePoint);
  }

  function handleDeleteKey(preview, callbacks) {
    if (isEditingText(preview)) return false;
    const target = getSelectionTarget(preview);
    if (!target) return false;
    return deleteTarget(preview, target, callbacks);
  }

  function selectAllCanvasItems(preview) {
    if (!preview) return false;
    const canvas = getPreviewCanvas(preview);
    const items = getCanvasItems(canvas);
    if (!items.length) return false;
    clearSelections(preview);
    for (const el of items) el.classList.add("is-selected");
    return true;
  }

  function handleSelectAllKey(preview) {
    if (isEditingText(preview)) return false;
    return selectAllCanvasItems(preview);
  }

  global.WritingCanvasActions = {
    DUPLICATE_OFFSET,
    CLIPBOARD_MAGIC,
    CANVAS_ITEM_SELECTOR,
    CANVAS_ITEM_SELECTED_SELECTOR,
    clearSelections,
    selectItem,
    getSelectedCanvasItems,
    isAdditiveSelectEvent,
    selectOptionsFromEvent,
    shouldKeepMultiSelection,
    selectItemUnlessMultiKeep,
    selectItemsInRect,
    getSelectionTarget,
    resolveContextTarget,
    deleteSelection,
    deleteTarget,
    duplicateSelection,
    copySelection,
    pasteClipboard,
    pasteFromSystemClipboard,
    pasteFromText,
    pasteSnippets,
    cutSelection,
    reorderLayer,
    handleCopyKey,
    handlePasteKey,
    handleCutKey,
    handleDeleteKey,
    isEditingText,
    getFocusedTableCell,
    duplicateSnippet,
    snippetsFromClipboardText,
    selectAllCanvasItems,
    handleSelectAllKey,
  };
})(window);
