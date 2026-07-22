/**
 * 自由写作：画布表格交互
 */
(function (global) {
  "use strict";

  const HANDLES = ["nw", "ne", "sw", "se"];
  const MIN_W = 120;
  const MIN_H = 72;

  let previewEl = null;
  let onChange = () => {};
  let dragState = null;

  function num(v, fallback) {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }

  function readLayout(embed) {
    return {
      x: num(embed.dataset.x, 0),
      y: num(embed.dataset.y, 0),
      w: num(embed.dataset.w, 360),
      h: num(embed.dataset.h, 132),
    };
  }

  function writeLayout(embed, layout) {
    embed.dataset.x = String(Math.round(layout.x));
    embed.dataset.y = String(Math.round(layout.y));
    embed.dataset.w = String(Math.round(layout.w));
    embed.dataset.h = String(Math.round(layout.h));
    embed.style.left = `${Math.round(layout.x)}px`;
    embed.style.top = `${Math.round(layout.y)}px`;
    embed.style.width = `${Math.round(layout.w)}px`;
    embed.style.height = `${Math.round(layout.h)}px`;
    const body = embed.querySelector(".we-table-body");
    if (body) body.style.height = `${Math.max(48, Math.round(layout.h) - 12)}px`;
  }

  function selectTable(embed, e) {
    if (!previewEl) return;
    if (typeof WritingCanvasActions !== "undefined") {
      if (embed) {
        WritingCanvasActions.selectItemUnlessMultiKeep(previewEl, embed, e);
      } else {
        WritingCanvasActions.clearSelections(previewEl);
      }
      return;
    }
    previewEl.querySelectorAll(".we-embed-table.is-selected").forEach((el) => {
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
    document.body.classList.remove("we-img-dragging");
    if (previewEl) previewEl.classList.remove("we-img-dragging");
    onChange();
  }

  function collectTableData(embed) {
    const rows = [];
    embed.querySelectorAll(".we-table-grid tbody tr").forEach((tr) => {
      const row = [];
      tr.querySelectorAll(".we-table-cell").forEach((cell) => {
        row.push(
          typeof WritingFormat !== "undefined"
            ? WritingFormat.serializeEditableHtml(cell.innerHTML)
            : (cell.textContent || "").replace(/\r/g, "").trim(),
        );
      });
      if (row.length) rows.push(row);
    });
    const cols = rows[0]?.length || WritingTable.MIN_COLS;
    return WritingTable.normalizeTableData({
      rows: rows.length || WritingTable.MIN_ROWS,
      cols,
      cells: rows,
    });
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
    return { x: Math.max(0, x), y: Math.max(0, y), w, h };
  }

  function focusCellAt(embed, row, col) {
    const cell = embed.querySelector(
      `.we-table-cell[data-row="${row}"][data-col="${col}"]`,
    );
    if (!cell) return;
    selectTable(embed);
    cell.focus();
    const range = document.createRange();
    range.selectNodeContents(cell);
    range.collapse(false);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  }

  function focusNextCell(embed, row, col, forward) {
    const data = collectTableData(embed);
    let nextRow = row;
    let nextCol = col + (forward ? 1 : -1);
    if (nextCol >= data.cols) {
      nextCol = 0;
      nextRow += 1;
    } else if (nextCol < 0) {
      nextCol = data.cols - 1;
      nextRow -= 1;
    }
    if (nextRow < 0 || nextRow >= data.rows) return;
    focusCellAt(embed, nextRow, nextCol);
  }

  function addRow(embed) {
    const data = collectTableData(embed);
    if (data.rows >= WritingTable.MAX_ROWS) return;
    data.rows += 1;
    data.cells.push(Array.from({ length: data.cols }, () => ""));
    rerenderTable(embed, data);
    onChange();
    focusCellAt(embed, data.rows - 1, 0);
  }

  function addCol(embed) {
    const data = collectTableData(embed);
    if (data.cols >= WritingTable.MAX_COLS) return;
    data.cols += 1;
    data.cells = data.cells.map((row) => [...row, ""]);
    rerenderTable(embed, data);
    onChange();
    focusCellAt(embed, 0, data.cols - 1);
  }

  function rerenderTable(embed, data) {
    const normalized = WritingTable.normalizeTableData(data);
    const tbody = embed.querySelector(".we-table-grid tbody");
    if (!tbody) return;
    tbody.innerHTML = normalized.cells
      .map(
        (row, ri) =>
          `<tr>${row
            .map((text, ci) => {
              const rich =
                typeof WritingFormat !== "undefined" ? WritingFormat.renderRichContent(text) : null;
              const inner = rich || (text ? WritingEmbed.escapeHtml(text) : "<br>");
              return `<td class="we-table-td"><div class="we-table-cell" contenteditable="true" data-row="${ri}" data-col="${ci}">${inner}</div></td>`;
            })
            .join("")}</tr>`,
      )
      .join("");
    bindCells(embed);
  }

  function bindCells(embed) {
    embed.querySelectorAll(".we-table-cell").forEach((cell) => {
      if (cell.dataset.tableCellBound === "1") return;
      cell.dataset.tableCellBound = "1";
      cell.addEventListener("mousedown", (e) => {
        e.stopPropagation();
        selectTable(embed, e);
      });
      cell.addEventListener("focus", () => selectTable(embed));
      cell.addEventListener("input", () => onChange());
      cell.addEventListener("keydown", (e) => {
        if (e.key === "Tab") {
          e.preventDefault();
          focusNextCell(
            embed,
            num(cell.dataset.row, 0),
            num(cell.dataset.col, 0),
            !e.shiftKey,
          );
        }
      });
    });
  }

  function setupTable(embed) {
    if (embed.dataset.tableBound === "1") return;
    embed.dataset.tableBound = "1";

    const dragBar = embed.querySelector(".we-table-drag-bar");
    dragBar?.addEventListener("mousedown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      selectTable(embed, e);
      if (typeof WritingCanvasActions !== "undefined" && WritingCanvasActions.isAdditiveSelectEvent(e)) {
        return;
      }
      if (typeof WritingCanvasDrag !== "undefined") {
        WritingCanvasDrag.beginMove(previewEl, embed, e);
      } else {
        beginDrag({
          mode: "move",
          embed,
          startX: e.clientX,
          startY: e.clientY,
          origin: readLayout(embed),
        });
      }
    });

    embed.querySelectorAll(".we-table-handle").forEach((handle) => {
      handle.addEventListener("mousedown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        selectTable(embed, e);
        beginDrag({
          mode: "resize",
          embed,
          handle: handle.dataset.handle,
          startX: e.clientX,
          startY: e.clientY,
          origin: readLayout(embed),
        });
      });
    });

    embed.querySelector(".we-table-add-row")?.addEventListener("mousedown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      selectTable(embed);
      addRow(embed);
    });

    embed.querySelector(".we-table-add-col")?.addEventListener("mousedown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      selectTable(embed);
      addCol(embed);
    });

    embed.addEventListener("mousedown", (e) => {
      if (e.target.closest(".we-table-cell, .we-table-add-row, .we-table-add-col, .we-table-handle")) {
        return;
      }
      e.stopPropagation();
      selectTable(embed);
    });

    bindCells(embed);
  }

  function onMouseMove(e) {
    if (!dragState || dragState.mode !== "resize") return;
    e.preventDefault();
    if (previewEl) {
      if (dragState.lockScrollTop != null) previewEl.scrollTop = dragState.lockScrollTop;
      if (dragState.lockScrollLeft != null) previewEl.scrollLeft = dragState.lockScrollLeft;
    }
    const dx = e.clientX - dragState.startX;
    const dy = e.clientY - dragState.startY;
    const layout = resizeWithHandle(dragState.origin, dragState.handle, dx, dy);
    writeLayout(dragState.embed, layout);
  }

  function onMouseUp() {
    endDrag();
  }

  function onPreviewClick(e) {
    if (typeof WritingCanvas !== "undefined" && WritingCanvas.consumeClickSuppress()) return;
  }

  function bind(preview, changeCb) {
    previewEl = preview;
    onChange = changeCb || (() => {});
    if (typeof WritingCanvasDrag !== "undefined") {
      WritingCanvasDrag.bind(preview, onChange);
    }
    if (!preview._weTableClickBound) {
      preview._weTableClickBound = true;
      preview.addEventListener("click", onPreviewClick);
    }
    preview.querySelectorAll(".we-embed-table").forEach(setupTable);
  }

  function focusTable(tableId, row, col) {
    const scope = previewEl?.querySelector(".we-canvas") || previewEl;
    if (!scope) return;
    const embed = scope.querySelector(`.we-embed-table[data-id="${CSS.escape(tableId)}"]`);
    if (!embed) return;
    focusCellAt(embed, row || 0, col || 0);
  }

  if (!global._weTableInteractDocBound) {
    document.addEventListener("mousemove", onMouseMove);
    document.addEventListener("mouseup", onMouseUp);
    global._weTableInteractDocBound = true;
  }

  global.WritingTableInteract = {
    bind,
    focusTable,
    collectTableData,
    deleteRow,
    deleteCol,
  };
})(window);
