(function () {
  "use strict";

  const params = new URLSearchParams(location.search);
  let game = null;
  let folder = "";

  const els = {
    app: document.getElementById("we-app"),
    btnBack: document.getElementById("btn-back"),
    pageTitle: document.getElementById("page-title"),
    currentChapter: document.getElementById("current-chapter"),
    wordCount: document.getElementById("word-count"),
    bookList: document.getElementById("book-list"),
    sectionBar: document.getElementById("we-section-bar"),
    sectionTrailing: document.getElementById("section-trailing"),
    sectionOverflow: document.getElementById("section-overflow"),
    sectionOverflowBtn: document.getElementById("section-overflow-btn"),
    sectionOverflowMenu: document.getElementById("section-overflow-menu"),
    weMain: document.getElementById("we-main"),
    chapterList: document.getElementById("chapter-list"),
    taskList: document.getElementById("task-list"),
    editor: document.getElementById("editor"),
    editorPane: document.getElementById("editor-pane"),
    preview: document.getElementById("preview"),
    previewPane: document.getElementById("preview-pane"),
    btnToggleSource: document.getElementById("btn-toggle-source"),
    statusText: document.getElementById("status-text"),
    selStatus: document.getElementById("sel-status"),
    btnUndo: document.getElementById("btn-undo"),
    btnRedo: document.getElementById("btn-redo"),
    btnSaveDisk: document.getElementById("btn-save-disk"),
    btnReloadDisk: document.getElementById("btn-reload-disk"),
    btnExport: document.getElementById("btn-export"),
    btnFocus: document.getElementById("btn-focus"),
    btnNewBook: document.getElementById("btn-new-book"),
    btnNewChapter: document.getElementById("btn-new-chapter"),
    btnNewTask: document.getElementById("btn-new-task"),
    fileImage: document.getElementById("file-image"),
    fileAudio: document.getElementById("file-audio"),
    toolbar: document.getElementById("toolbar"),
    fmtFontSize: document.getElementById("fmt-font-size"),
    fmtColor: document.getElementById("fmt-color"),
    fmtBold: document.getElementById("fmt-bold"),
    fmtItalic: document.getElementById("fmt-italic"),
    fmtStrike: document.getElementById("fmt-strike"),
  };

  let canvasContextMenu = null;
  let pendingInsertPoint = null;
  let lastCanvasPoint = null;

  const state = {
    index: null,
    book: null,
    activeBookId: null,
    currentChapterId: null,
    tasks: { tasks: [] },
    dirty: false,
    unsavedOnDisk: false,
    saveTimer: null,
    diskSaveTimer: null,
    focusMode: false,
    sourceVisible: false,
    previewSyncTimer: null,
    resourcesRegistry: null,
    flowNodes: null,
  };

  const histories = {};
  const HISTORY_MAX = 50;
  const HISTORY_DEBOUNCE_MS = 400;
  const SECTION_TAB_COLORS = ["#5c7fa3", "#9a8a4a", "#6a9a5c", "#9a5c7a", "#4a9a9a", "#8a6a9a", "#7a6a4a"];

  function t(key, vars) {
    if (typeof StudioLocale === "undefined") return key;
    const path = key.startsWith("writingEditor.") ? key : `writingEditor.${key}`;
    return StudioLocale.getText(path, vars);
  }

  function draftKey(chapterId) {
    return `vn_writing_draft_${gameId()}_${state.activeBookId}_${chapterId}`;
  }

  function gameId() {
    return game?.id || "default";
  }

  function escapeHtml(str) {
    return WritingEmbed.escapeHtml(str);
  }

  function setStatus(key, vars) {
    els.statusText.textContent = t(key, vars);
  }

  function taskStatusMap() {
    const map = {};
    for (const task of state.tasks.tasks || []) {
      map[task.id] = task.status;
    }
    return map;
  }

  function previewContext() {
    const moduleLabels = {};
    if (typeof WritingReturn !== "undefined") {
      for (const mod of WritingReturn.listModules()) {
        moduleLabels[mod.id] = t(`modules.${mod.id}`);
      }
    }
    return {
      gameFolder: folder,
      bookId: state.activeBookId,
      book: state.book,
      writingBooks: state.index?.books || [],
      moduleLabels,
      saveSlotLabels: buildSaveSlotLabels(),
      resourcesRegistry: state.resourcesRegistry,
      resourceLinkLabels: buildResourceLinkLabels(),
      uiLinkLabels: buildUiLinkLabels(),
      flowLinkLabels: buildFlowLinkLabels(),
      taskStatus: taskStatusMap(),
      emptyHint: t("editorPlaceholder"),
    };
  }

  function formatSaveSlotLabel(item) {
    if (!item) return "";
    const slotLabel =
      item.slot === (typeof VNSave !== "undefined" ? VNSave.DEFAULT_AUTO_SLOT : 0)
        ? t("linkPicker.autoSave")
        : t("linkPicker.slotLabel", { slot: item.slot });
    const parts = [slotLabel];
    if (item.label) parts.push(item.label);
    else if (item.chapterId) parts.push(item.chapterId);
    if (item.savedAt) {
      try {
        const d = new Date(item.savedAt);
        if (!Number.isNaN(d.getTime())) {
          parts.push(
            d.toLocaleString(undefined, {
              month: "numeric",
              day: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            }),
          );
        }
      } catch {
        /* ignore */
      }
    }
    return parts.join(" · ");
  }

  function buildSaveSlotLabels() {
    const labels = { latest: t("linkPicker.latestSave") };
    if (typeof VNSave === "undefined") return labels;
    for (const item of VNSave.listSlots()) {
      if (!item.hasData) continue;
      labels[String(item.slot)] = formatSaveSlotLabel(item);
    }
    return labels;
  }

  function resourceTabLabel(tab) {
    if (typeof StudioLocale !== "undefined") {
      const text = StudioLocale.getText(`resources.tabs.${tab}`);
      if (text) return text;
    }
    return tab;
  }

  function formatResourceLinkTitle(tab, resourceId, item) {
    const tabName = resourceTabLabel(tab);
    if (!resourceId) return t("linkPicker.resourceTabOnly", { tab: tabName });
    const name = item ? WritingEmbed.formatResourceItemLabel(tab, item) : resourceId;
    return t("linkPicker.resourceItemTitle", { tab: tabName, name });
  }

  function buildResourceLinkLabels() {
    const labels = {};
    if (!state.resourcesRegistry) return labels;
    for (const tab of WritingEmbed.RESOURCE_TABS) {
      labels[tab] = formatResourceLinkTitle(tab, null, null);
      for (const item of WritingEmbed.listResourcesForTab(state.resourcesRegistry, tab)) {
        labels[`${tab}/${item.id}`] = formatResourceLinkTitle(tab, item.id, item);
      }
    }
    return labels;
  }

  function uiScreenLabel(screenId) {
    if (typeof StudioLocale !== "undefined") {
      const text = StudioLocale.getText(`uiEditor.screens.${screenId}`);
      if (text) return text;
    }
    return screenId;
  }

  function formatUiLinkTitle(screenId) {
    return t("linkPicker.uiScreenTitle", { screen: uiScreenLabel(screenId) });
  }

  function buildUiLinkLabels() {
    const labels = {};
    for (const screenId of WritingEmbed.UI_SCREEN_IDS) {
      labels[screenId] = formatUiLinkTitle(screenId);
    }
    return labels;
  }

  function flowNodeTypeLabel(type) {
    if (typeof StudioLocale !== "undefined") {
      const text = StudioLocale.getText(`flow.nodeTypes.${type}`);
      if (text) return text;
    }
    return type || "";
  }

  function formatFlowNodePickerLabel(node) {
    if (!node) return "";
    const title = String(node.title || "").trim();
    if (title) return title;
    return flowNodeTypeLabel(node.type) || node.id || "";
  }

  function formatFlowLinkTitle(nodeId, node) {
    const name = formatFlowNodePickerLabel(node) || nodeId;
    return t("linkPicker.flowNodeTitle", { name });
  }

  function buildFlowLinkLabels() {
    const labels = {};
    for (const node of state.flowNodes || []) {
      if (!node?.id) continue;
      labels[node.id] = formatFlowLinkTitle(node.id, node);
    }
    return labels;
  }

  async function ensureFlowNodesLoaded() {
    if (state.flowNodes) return state.flowNodes;
    let graph = null;
    try {
      const result = await ProjectLoader.getFlow(folder);
      graph = result?.graph;
    } catch {
      /* ignore */
    }
    if (!graph?.nodes?.length) {
      try {
        const raw = localStorage.getItem(`vn_flow_${game?.id || "default"}`);
        if (raw) graph = JSON.parse(raw);
      } catch {
        /* ignore */
      }
    }
    state.flowNodes = Array.isArray(graph?.nodes) ? graph.nodes : [];
    return state.flowNodes;
  }

  async function ensureResourcesLoaded() {
    if (state.resourcesRegistry) return state.resourcesRegistry;
    if (typeof ResourceCore === "undefined") return null;
    try {
      const data = await ProjectLoader.getResources(folder);
      state.resourcesRegistry = ResourceCore.normalizeRegistry(data?.resources);
    } catch {
      state.resourcesRegistry = ResourceCore.defaultRegistry();
    }
    return state.resourcesRegistry;
  }

  async function refreshResourcesPreview() {
    state.resourcesRegistry = null;
    await ensureResourcesLoaded();
    updatePreview();
  }

  function saveReturnContext() {
    if (typeof WritingReturn === "undefined" || !game?.id) return;
    const ch = state.book?.chapters?.find((c) => c.id === state.currentChapterId);
    WritingReturn.save({
      gameId: game.id,
      bookId: state.activeBookId,
      chapterId: state.currentChapterId,
      bookTitle: state.book?.title || "",
      chapterTitle: ch?.title || "",
      scrollLeft: els.preview?.scrollLeft || 0,
      scrollTop: els.preview?.scrollTop || 0,
    });
  }

  function restoreScrollFromParams() {
    const x = params.get("scrollX");
    const y = params.get("scrollY");
    if (x == null && y == null) return;
    requestAnimationFrame(() => {
      if (x != null) els.preview.scrollLeft = Number(x) || 0;
      if (y != null) els.preview.scrollTop = Number(y) || 0;
    });
  }

  function highlightLinkFromParams() {
    const id = params.get("highlight");
    if (!id || !els.preview) return;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const el = els.preview.querySelector(`.we-embed-link[data-id="${CSS.escape(id)}"]`);
        if (!el) return;
        const x = Number(el.dataset.x) || 0;
        const y = Number(el.dataset.y) || 0;
        if (!params.get("scrollX") && !params.get("scrollY")) {
          els.preview.scrollLeft = Math.max(0, x - 80);
          els.preview.scrollTop = Math.max(0, y - 80);
        }
        el.classList.add("we-embed-link--highlight");
        if (typeof WritingCardInteract !== "undefined") {
          WritingCardInteract.selectCard(el);
        }
        setTimeout(() => el.classList.remove("we-embed-link--highlight"), 1600);
      });
    });
  }

  function formatScriptLinkTitle(script, line) {
    const name = `${script}.script.txt`;
    const n = Number(line);
    if (Number.isInteger(n) && n > 0) {
      return t("linkPicker.scriptLineTitle", { script: name, line: n });
    }
    return name;
  }

  async function loadScriptNames() {
    try {
      const result = await ProjectLoader.getScripts(folder);
      if (Array.isArray(result?.scripts) && result.scripts.length) return result.scripts;
    } catch {
      /* ignore */
    }
    try {
      const raw = localStorage.getItem(`vn_scripts_list_${game?.id || "default"}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length) return parsed;
      }
    } catch {
      /* ignore */
    }
    return [];
  }

  function syncPreviewToSource() {
    const { frontmatter, body } = WritingCore.parseFrontmatter(els.editor.value);
    const newBody = WritingEmbed.serializePreviewBody(els.preview);
    const normalizedBody = String(body ?? "").trim();
    const normalizedNew = newBody.trim();
    if (normalizedNew === normalizedBody) return;
    els.editor.value = WritingCore.buildChapterFile(frontmatter, newBody);
  }

  function getCanvasInsertPoint(fallback) {
    if (fallback) return fallback;
    const scrollEl = els.preview;
    const zoom = typeof WritingCanvasZoom !== "undefined" ? WritingCanvasZoom.getScale() : 1;
    return {
      x: Math.max(48, (scrollEl?.scrollLeft || 0) / zoom + 120),
      y: Math.max(48, (scrollEl?.scrollTop || 0) / zoom + 120),
    };
  }

  function canvasPointFromClient(clientX, clientY) {
    if (typeof WritingCanvasZoom !== "undefined") {
      return WritingCanvasZoom.clientToCanvasPoint(clientX, clientY);
    }
    const canvas = els.preview.querySelector(".we-canvas");
    if (!canvas) return getCanvasInsertPoint();
    const rect = canvas.getBoundingClientRect();
    return {
      x: Math.max(0, Math.round(clientX - rect.left)),
      y: Math.max(0, Math.round(clientY - rect.top)),
    };
  }

  function closeCanvasContextMenu() {
    if (canvasContextMenu) {
      canvasContextMenu.remove();
      canvasContextMenu = null;
    }
  }

  function notifyCanvasEdit() {
    state.dirty = true;
    state.unsavedOnDisk = true;
    updateWordCount();
    scheduleDraftSave();
    scheduleDiskSave();
    scheduleHistory();
    syncStatusFromEditor();
  }

  function removeItemsFromEditor(keys) {
    const keySet = new Set((keys || []).filter(Boolean));
    if (!keySet.size) return false;
    const { frontmatter, body } = WritingCore.parseFrontmatter(els.editor.value);
    const parsed = WritingEmbed.parseCanvasBody(body);
    const next = parsed.filter((item) => !keySet.has(WritingEmbed.canvasItemKey(item)));
    if (next.length === parsed.length) return false;
    const newBody = WritingEmbed.buildCanvasBodyFromItems(next);
    els.editor.value = WritingCore.buildChapterFile(frontmatter, newBody);
    notifyCanvasEdit();
    return true;
  }

  function canvasActionCallbacks() {
    return {
      sync: syncPreviewToSource,
      insertSnippet: (snippet) => insertSnippet(snippet),
      onChange: () => schedulePreviewSync(),
      removeFromEditor: (keys) => removeItemsFromEditor(keys),
      notifyEdit: () => notifyCanvasEdit(),
    };
  }

  function selectContextTarget(ctxTarget) {
    if (!ctxTarget || typeof WritingCanvasActions === "undefined") return;
    const selected = WritingCanvasActions.getSelectedCanvasItems(els.preview);
    if (selected.length > 1 && selected.includes(ctxTarget.el)) return;

    WritingCanvasActions.selectItem(els.preview, ctxTarget.el);
    if (ctxTarget.kind === "mindmap-node" && typeof WritingMindmapInteract !== "undefined") {
      WritingMindmapInteract.selectNode(ctxTarget.embed, ctxTarget.el);
    }
  }

  function buildAlignMenuButtons() {
    const count = WritingCanvasActions.getSelectedCanvasItems(els.preview).length;
    if (count < 2) return [];
    return [
      { separator: true },
      { action: "align-left", label: t("contextMenu.alignLeft") },
      { action: "align-center-h", label: t("contextMenu.alignCenterH") },
      { action: "align-right", label: t("contextMenu.alignRight") },
      { action: "align-top", label: t("contextMenu.alignTop") },
      { action: "align-center-v", label: t("contextMenu.alignCenterV") },
      { action: "align-bottom", label: t("contextMenu.alignBottom") },
      { action: "distribute-h", label: t("contextMenu.distributeH") },
      { action: "distribute-v", label: t("contextMenu.distributeV") },
    ];
  }

  function showElementContextMenu(clientX, clientY, targetEl) {
    if (typeof WritingCanvasActions === "undefined") return;
    closeCanvasContextMenu();

    const ctxTarget = WritingCanvasActions.resolveContextTarget(targetEl, els.preview);
    if (!ctxTarget) return;
    selectContextTarget(ctxTarget);

    const tableCell = targetEl.closest(".we-table-cell");
    const buttons = [];

    if (ctxTarget.kind === "mindmap-node") {
      buttons.push({ action: "mm-add-child", label: t("contextMenu.addChild") });
      buttons.push({ action: "delete", label: t("contextMenu.delete"), danger: true });
    } else if (ctxTarget.kind === "table" && tableCell) {
      const row = Number(tableCell.dataset.row) || 0;
      const col = Number(tableCell.dataset.col) || 0;
      buttons.push({ action: "table-delete-row", label: t("contextMenu.deleteRow"), row });
      buttons.push({ action: "table-delete-col", label: t("contextMenu.deleteCol"), col });
      buttons.push({ action: "duplicate", label: t("contextMenu.duplicate") });
      buttons.push({ separator: true });
      buttons.push({ action: "layer-front", label: t("contextMenu.bringToFront") });
      buttons.push({ action: "layer-forward", label: t("contextMenu.bringForward") });
      buttons.push({ action: "layer-backward", label: t("contextMenu.sendBackward") });
      buttons.push({ action: "layer-back", label: t("contextMenu.sendToBack") });
      buttons.push(...buildAlignMenuButtons());
      buttons.push({ separator: true });
      buttons.push({ action: "delete", label: t("contextMenu.deleteTable"), danger: true });
    } else {
      if (ctxTarget.kind !== "mindmap-node") {
        const isRotatableEmbed =
          ctxTarget.el?.classList?.contains("we-embed-image") ||
          ctxTarget.el?.classList?.contains("we-embed-shape");
        if (isRotatableEmbed) {
          buttons.push({ action: "rotate-cw", label: t("contextMenu.rotateCw") });
          buttons.push({ action: "rotate-ccw", label: t("contextMenu.rotateCcw") });
          buttons.push({ separator: true });
        }
        buttons.push({ action: "duplicate", label: t("contextMenu.duplicate") });
        buttons.push({ separator: true });
        buttons.push({ action: "layer-front", label: t("contextMenu.bringToFront") });
        buttons.push({ action: "layer-forward", label: t("contextMenu.bringForward") });
        buttons.push({ action: "layer-backward", label: t("contextMenu.sendBackward") });
        buttons.push({ action: "layer-back", label: t("contextMenu.sendToBack") });
        buttons.push(...buildAlignMenuButtons());
        buttons.push({ separator: true });
      }
      buttons.push({ action: "delete", label: t("contextMenu.delete"), danger: true });
    }

    const menu = document.createElement("div");
    menu.className = "we-context-menu";
    menu.innerHTML = buttons
      .map((btn) => {
        if (btn.separator) return `<div class="we-context-sep"></div>`;
        return `<button type="button" class="we-context-item${btn.danger ? " we-context-item--danger" : ""}" data-action="${escapeHtml(btn.action)}"${btn.row != null ? ` data-row="${btn.row}"` : ""}${btn.col != null ? ` data-col="${btn.col}"` : ""}>${escapeHtml(btn.label)}</button>`;
      })
      .join("");

    menu.style.left = `${clientX}px`;
    menu.style.top = `${clientY}px`;

    menu.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-action]");
      if (!btn) return;
      const action = btn.dataset.action;
      closeCanvasContextMenu();
      const cb = canvasActionCallbacks();

      if (action === "delete") {
        WritingCanvasActions.deleteTarget(els.preview, ctxTarget, cb);
      } else if (action === "duplicate") {
        WritingCanvasActions.duplicateSelection(els.preview, cb);
      } else if (action === "mm-add-child" && ctxTarget.kind === "mindmap-node") {
        const child = WritingMindmapInteract.addChildNode(ctxTarget.embed, ctxTarget.el.dataset.nodeId);
        if (child) schedulePreviewSync();
      } else if (action === "table-delete-row" && ctxTarget.kind === "table") {
        WritingTableInteract.deleteRow(ctxTarget.el, Number(btn.dataset.row) || 0);
        schedulePreviewSync();
      } else if (action === "table-delete-col" && ctxTarget.kind === "table") {
        WritingTableInteract.deleteCol(ctxTarget.el, Number(btn.dataset.col) || 0);
        schedulePreviewSync();
      } else if (action === "rotate-cw" && ctxTarget.el && typeof WritingImageInteract !== "undefined") {
        WritingImageInteract.rotateMedia(ctxTarget.el, 90);
      } else if (action === "rotate-ccw" && ctxTarget.el && typeof WritingImageInteract !== "undefined") {
        WritingImageInteract.rotateMedia(ctxTarget.el, -90);
      } else if (action.startsWith("layer-")) {
        WritingCanvasActions.reorderLayer(els.preview, action.slice(6), cb);
      } else if (action.startsWith("align-") && typeof WritingCanvasDrag !== "undefined") {
        WritingCanvasDrag.alignSelection(els.preview, action.slice(6), cb);
      } else if (action === "distribute-h" && typeof WritingCanvasDrag !== "undefined") {
        WritingCanvasDrag.distributeSelection(els.preview, "h", cb);
      } else if (action === "distribute-v" && typeof WritingCanvasDrag !== "undefined") {
        WritingCanvasDrag.distributeSelection(els.preview, "v", cb);
      }
    });

    document.body.appendChild(menu);
    canvasContextMenu = menu;

    const rect = menu.getBoundingClientRect();
    if (rect.right > window.innerWidth) {
      menu.style.left = `${Math.max(8, clientX - rect.width)}px`;
    }
    if (rect.bottom > window.innerHeight) {
      menu.style.top = `${Math.max(8, clientY - rect.height)}px`;
    }
  }

  function positionContextSubmenu(subRow, subMenu) {
    const margin = 8;
    subRow.classList.remove("we-context-item--sub-left");
    subMenu.style.top = "0";
    subMenu.style.maxHeight = "";
    subMenu.style.overflowY = "";

    requestAnimationFrame(() => {
      if (subMenu.getBoundingClientRect().right > window.innerWidth - margin) {
        subRow.classList.add("we-context-item--sub-left");
      }

      const rowRect = subRow.getBoundingClientRect();
      const viewTop = margin;
      const viewBottom = window.innerHeight - margin;
      const subHeight = subMenu.scrollHeight;
      let top = 0;

      if (rowRect.top + subHeight > viewBottom) {
        top = viewBottom - subHeight - rowRect.top;
      }
      if (rowRect.top + top < viewTop) {
        top = viewTop - rowRect.top;
      }

      subMenu.style.top = `${top}px`;

      const subTop = Math.max(rowRect.top + top, viewTop);
      const available = viewBottom - subTop;
      if (subHeight > available && available > 0) {
        subMenu.style.maxHeight = `${Math.max(120, available)}px`;
        subMenu.style.overflowY = "auto";
      }
    });
  }

  function bindContextSubmenus(menu) {
    menu.querySelectorAll(".we-context-item--sub").forEach((subRow) => {
      const subMenu = subRow.querySelector(".we-context-submenu");
      if (!subMenu) return;
      subRow.addEventListener("mouseenter", () => {
        positionContextSubmenu(subRow, subMenu);
      });
      subRow.addEventListener("mouseleave", () => {
        subMenu.style.top = "";
        subMenu.style.maxHeight = "";
        subMenu.style.overflowY = "";
        subRow.classList.remove("we-context-item--sub-left");
      });
    });
  }

  function showCanvasContextMenu(clientX, clientY, canvasPoint) {
    closeCanvasContextMenu();
    pendingInsertPoint = canvasPoint;

    const menu = document.createElement("div");
    menu.className = "we-context-menu";
    menu.innerHTML = `
      <div class="we-context-label">${escapeHtml(t("contextMenu.insert"))}</div>
      <button type="button" class="we-context-item" data-action="text">${escapeHtml(t("toolbar.text"))}</button>
      <button type="button" class="we-context-item" data-action="image">${escapeHtml(t("toolbar.image"))}</button>
      <button type="button" class="we-context-item" data-action="audio">${escapeHtml(t("toolbar.audio"))}</button>
      <button type="button" class="we-context-item" data-action="mindmap">${escapeHtml(t("toolbar.mindmap"))}</button>
      <button type="button" class="we-context-item" data-action="task">${escapeHtml(t("toolbar.task"))}</button>
      <div class="we-context-item we-context-item--sub" tabindex="0">
        <span class="we-context-item-label">${escapeHtml(t("contextMenu.links"))}</span>
        <span class="we-context-arrow">›</span>
        <div class="we-context-submenu">
          <button type="button" class="we-context-item" data-action="link-external">${escapeHtml(t("contextMenu.linkExternal"))}</button>
          <button type="button" class="we-context-item" data-action="link-page">${escapeHtml(t("contextMenu.linkPage"))}</button>
          <button type="button" class="we-context-item" data-action="link-book">${escapeHtml(t("contextMenu.linkBook"))}</button>
          <button type="button" class="we-context-item" data-action="link-module">${escapeHtml(t("contextMenu.linkModule"))}</button>
          <button type="button" class="we-context-item" data-action="link-save">${escapeHtml(t("contextMenu.linkSave"))}</button>
          <button type="button" class="we-context-item" data-action="link-script">${escapeHtml(t("contextMenu.linkScript"))}</button>
        </div>
      </div>
      <button type="button" class="we-context-item" data-action="table">${escapeHtml(t("toolbar.table"))}</button>
      <div class="we-context-item we-context-item--sub" tabindex="0">
        <span class="we-context-item-label">${escapeHtml(t("contextMenu.shapes"))}</span>
        <span class="we-context-arrow">›</span>
        <div class="we-context-submenu">
          ${WritingShapes.KINDS.map(
            (kind) =>
              `<button type="button" class="we-context-item" data-action="shape" data-kind="${kind}">${escapeHtml(t(`shapes.${kind}`))}</button>`,
          ).join("")}
        </div>
      </div>
    `;
    menu.style.left = `${clientX}px`;
    menu.style.top = `${clientY}px`;

    menu.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-action]");
      if (!btn) return;
      const action = btn.dataset.action;
      const pt = pendingInsertPoint;
      closeCanvasContextMenu();
      if (action === "text" && pt) addTextBlockAt(pt.x, pt.y);
      else if (action === "image" && pt) {
        pendingInsertPoint = pt;
        els.fileImage.click();
      } else if (action === "audio" && pt) {
        pendingInsertPoint = pt;
        els.fileAudio.click();
      } else if (action === "mindmap") insertMindmap(pt);
      else if (action === "task") insertTask(pt).catch((err) => alert(err.message));
      else if (action === "link-external") insertExternalLink(pt);
      else if (action === "link-page") showInternalLinkPicker("page", pt);
      else if (action === "link-book") showInternalLinkPicker("book", pt);
      else if (action === "link-module") showModuleLinkPicker(pt).catch((err) => alert(err.message));
      else if (action === "link-save") showSaveLinkPicker(pt);
      else if (action === "link-script") showScriptLinkPicker(pt);
      else if (action === "table") insertTable(pt);
      else if (action === "shape" && btn.dataset.kind) insertShape(btn.dataset.kind, pt);
    });

    document.body.appendChild(menu);
    canvasContextMenu = menu;

    const rect = menu.getBoundingClientRect();
    if (rect.right > window.innerWidth) {
      menu.style.left = `${Math.max(8, clientX - rect.width)}px`;
    }
    if (rect.bottom > window.innerHeight) {
      menu.style.top = `${Math.max(8, clientY - rect.height)}px`;
    }

    bindContextSubmenus(menu);
  }

  function bindCanvasContextMenu() {
    els.preview.addEventListener("contextmenu", (e) => {
      if (!e.target.closest(".we-canvas")) return;
      const itemTarget = e.target.closest(".we-canvas-item, .we-text-block, .we-mm-node");
      if (itemTarget) {
        e.preventDefault();
        showElementContextMenu(e.clientX, e.clientY, itemTarget);
        return;
      }
      e.preventDefault();
      showCanvasContextMenu(e.clientX, e.clientY, canvasPointFromClient(e.clientX, e.clientY));
    });
    document.addEventListener("click", (e) => {
      if (!e.target.closest(".we-context-menu")) closeCanvasContextMenu();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeCanvasContextMenu();
    });
    els.preview.addEventListener("scroll", closeCanvasContextMenu, { passive: true });
  }

  function bindCanvasKeyActions() {
    document.addEventListener("keydown", (e) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && (e.key === "c" || e.key === "C")) {
        if (typeof WritingFormat !== "undefined" && WritingFormat.isEditable(document.activeElement)) return;
        if (document.activeElement === els.editor) return;
        if (typeof WritingCanvasActions === "undefined") return;
        if (WritingCanvasActions.handleCopyKey(els.preview, canvasActionCallbacks())) {
          e.preventDefault();
        }
        return;
      }
      if (mod && (e.key === "x" || e.key === "X")) {
        if (typeof WritingFormat !== "undefined" && WritingFormat.isEditable(document.activeElement)) return;
        if (document.activeElement === els.editor) return;
        if (typeof WritingCanvasActions === "undefined") return;
        if (WritingCanvasActions.handleCutKey(els.preview, canvasActionCallbacks())) {
          e.preventDefault();
        }
        return;
      }
      if (mod && (e.key === "v" || e.key === "V")) {
        if (typeof WritingFormat !== "undefined" && WritingFormat.isEditable(document.activeElement)) return;
        if (document.activeElement === els.editor) return;
        if (typeof WritingCanvasActions === "undefined") return;
        const point = lastCanvasPoint || getCanvasInsertPoint();
        if (WritingCanvasActions.handlePasteKey(els.preview, canvasActionCallbacks(), point)) {
          e.preventDefault();
        }
        return;
      }
      if (mod && (e.key === "a" || e.key === "A")) {
        if (document.activeElement === els.editor) return;
        if (typeof WritingFormat !== "undefined" && WritingFormat.isEditable(document.activeElement)) return;
        if (typeof WritingCanvasActions === "undefined") return;
        if (WritingCanvasActions.handleSelectAllKey(els.preview)) {
          e.preventDefault();
        }
        return;
      }
      if (
        !mod &&
        !e.altKey &&
        (e.key === "ArrowUp" || e.key === "ArrowDown" || e.key === "ArrowLeft" || e.key === "ArrowRight")
      ) {
        if (typeof WritingFormat !== "undefined" && WritingFormat.isEditable(document.activeElement)) return;
        if (document.activeElement === els.editor) return;
        if (typeof WritingCanvasDrag === "undefined") return;
        const step = e.shiftKey ? 10 : 1;
        const delta = {
          ArrowUp: [0, -step],
          ArrowDown: [0, step],
          ArrowLeft: [-step, 0],
          ArrowRight: [step, 0],
        }[e.key];
        if (
          WritingCanvasDrag.nudgeSelection(els.preview, delta[0], delta[1], canvasActionCallbacks())
        ) {
          e.preventDefault();
        }
        return;
      }
      if (e.key !== "Delete" && e.key !== "Backspace") return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (document.activeElement === els.editor) return;
      if (typeof WritingCanvasActions === "undefined") return;
      if (WritingCanvasActions.isEditingText(els.preview)) return;
      const selectionTarget = WritingCanvasActions.getSelectionTarget(els.preview);
      if (!selectionTarget) {
        if (els.preview.contains(document.activeElement) || document.activeElement === els.preview) {
          e.preventDefault();
        }
        return;
      }
      if (WritingCanvasActions.deleteTarget(els.preview, selectionTarget, canvasActionCallbacks())) {
        e.preventDefault();
      }
    });

    els.preview.addEventListener("paste", (e) => {
      if (typeof WritingFormat !== "undefined" && WritingFormat.isEditable(document.activeElement)) return;
      const text = e.clipboardData?.getData("text/plain") || "";
      const snippets = WritingCanvasActions?.snippetsFromClipboardText?.(text);
      if (!snippets?.length) return;
      e.preventDefault();
      const point = lastCanvasPoint || getCanvasInsertPoint();
      WritingCanvasActions.pasteFromText(text, canvasActionCallbacks(), point);
    });
  }

  function trackCanvasPointer() {
    els.preview.addEventListener("mousemove", (e) => {
      if (!e.target.closest(".we-canvas")) return;
      lastCanvasPoint = canvasPointFromClient(e.clientX, e.clientY);
    });
  }

  function addTextBlockAt(x, y) {
    syncPreviewToSource();
    const id = WritingCore.newId("tb");
    const snippet = WritingEmbed.buildTextBlockSnippet(
      { id, x, y, w: WritingCanvas.TEXT_DEFAULT_W },
      "",
    );
    els.editor.value = WritingEmbed.appendSnippetToBody(els.editor.value, snippet);
    onContentChange(true);
    WritingCanvas.focusTextBlock(id);
  }

  function bindCanvas() {
    const canvas = els.preview.querySelector(".we-canvas");
    if (!canvas || typeof WritingCanvas === "undefined") return;
    WritingCanvas.bind(els.preview, canvas, {
      onChange: schedulePreviewSync,
      onCreateText: addTextBlockAt,
    });
  }

  function updatePreview() {
    els.preview.innerHTML = WritingEmbed.renderPreview(els.editor.value, previewContext());
    bindPreviewClicks();
    if (typeof WritingImageInteract !== "undefined") {
      WritingImageInteract.bind(els.preview, schedulePreviewSync);
    }
    bindCanvas();
    if (typeof WritingMindmapInteract !== "undefined") {
      WritingMindmapInteract.bind(els.preview, schedulePreviewSync);
    }
    if (typeof WritingTableInteract !== "undefined") {
      WritingTableInteract.bind(els.preview, schedulePreviewSync);
    }
    if (typeof WritingCardInteract !== "undefined") {
      WritingCardInteract.bind(els.preview, schedulePreviewSync);
    }
    if (typeof WritingCanvasDrag !== "undefined") {
      WritingCanvasDrag.bind(els.preview, schedulePreviewSync);
    }
    if (typeof WritingCanvasZoom !== "undefined") {
      const canvas = els.preview.querySelector(".we-canvas");
      if (canvas) WritingCanvasZoom.bind(els.preview, canvas);
    }
    if (typeof WritingCanvasSearch !== "undefined") {
      WritingCanvasSearch.onPreviewUpdated();
    }
  }

  function editLinkEmbed(embed) {
    const attrs = WritingEmbed.mergeLinkAttrsFromDom(embed);
    if (WritingEmbed.parseWritingLinkUrl(attrs.url)) {
      alert(t("editLinkInternalHint"));
      return;
    }
    const urlRaw = prompt(t("promptLinkUrl"), attrs.url || "");
    if (urlRaw == null || !urlRaw.trim()) return;
    const url = WritingEmbed.normalizeLinkUrl(urlRaw.trim());
    const title = prompt(t("promptLinkTitle"), attrs.title || urlRaw.trim())?.trim() || urlRaw.trim();
    embed.dataset.url = url;
    embed.dataset.title = title;
    const anchor = embed.querySelector(".we-link-anchor");
    if (anchor) {
      anchor.href = url;
      anchor.textContent = title;
    }
    schedulePreviewSync();
  }

  function editImageEmbed(embed) {
    const attrs = WritingEmbed.mergeImageAttrsFromDom(embed);
    const caption = prompt(t("promptImageCaption"), attrs.caption || attrs.title || "");
    if (caption == null) return;
    let capEl = embed.querySelector(".we-embed-caption");
    const text = caption.trim();
    if (text) {
      if (!capEl) {
        capEl = document.createElement("div");
        capEl.className = "we-embed-caption";
        embed.appendChild(capEl);
      }
      capEl.textContent = text;
    } else if (capEl) {
      capEl.remove();
    }
    schedulePreviewSync();
  }

  function editAudioEmbed(embed) {
    const attrs = WritingEmbed.mergeAudioAttrsFromDom(embed);
    const title = prompt(t("promptAudioTitle"), attrs.title || "");
    if (title == null) return;
    const text = title.trim() || "音频";
    let capEl = embed.querySelector(".we-embed-caption");
    if (!capEl) {
      capEl = document.createElement("div");
      capEl.className = "we-embed-caption";
      embed.appendChild(capEl);
    }
    capEl.textContent = text;
    schedulePreviewSync();
  }

  async function editTaskEmbed(embed) {
    const taskId = embed.dataset.id;
    const task = state.tasks.tasks.find((x) => x.id === taskId);
    const current = task?.title || embed.querySelector(".we-embed-label")?.textContent || "";
    const title = prompt(t("promptTaskTitle"), current);
    if (title == null || !title.trim()) return;
    if (task) {
      task.title = title.trim();
      await ProjectLoader.saveWritingTasks(folder, state.activeBookId, state.tasks);
      renderTasks();
    }
    const label = embed.querySelector(".we-embed-label");
    if (label) label.textContent = title.trim();
    schedulePreviewSync();
  }

  function editShapeEmbed(embed) {
    const kind = embed.dataset.kind || "rect";
    const current = embed.dataset.color || WritingShapes.defaultColor(kind);
    const color = prompt(t("promptShapeColor"), current);
    if (color == null || !color.trim()) return;
    embed.dataset.color = color.trim();
    const body = embed.querySelector(".we-img-body");
    if (body && typeof WritingShapes !== "undefined") {
      const handles = body.querySelectorAll(".we-img-handle");
      const handleHtml = Array.from(handles)
        .map((h) => h.outerHTML)
        .join("");
      body.innerHTML = `${WritingShapes.renderSvg(WritingShapes.normalizeKind(kind), color.trim())}${handleHtml}`;
    }
    schedulePreviewSync();
  }

  function bindCanvasDblClick() {
    if (els.preview._weDblClickBound) return;
    els.preview._weDblClickBound = true;
    els.preview.addEventListener("dblclick", (e) => {
      if (e.target.closest(".we-img-handle, .we-table-handle, .we-mm-handle, .we-text-inner, .we-table-cell")) {
        return;
      }
      const link = e.target.closest(".we-embed-link");
      if (link) {
        e.preventDefault();
        e.stopPropagation();
        editLinkEmbed(link);
        return;
      }
      const image = e.target.closest(".we-embed-image");
      if (image) {
        e.preventDefault();
        e.stopPropagation();
        editImageEmbed(image);
        return;
      }
      const audio = e.target.closest(".we-embed-audio");
      if (audio && !e.target.closest("audio")) {
        e.preventDefault();
        e.stopPropagation();
        editAudioEmbed(audio);
        return;
      }
      const task = e.target.closest(".we-embed-task");
      if (task) {
        e.preventDefault();
        e.stopPropagation();
        editTaskEmbed(task).catch((err) => alert(err.message));
        return;
      }
      const shape = e.target.closest(".we-embed-shape");
      if (shape) {
        e.preventDefault();
        e.stopPropagation();
        editShapeEmbed(shape);
      }
    });
  }

  function initFormatToolbar() {
    if (typeof WritingFormat === "undefined" || !els.fmtFontSize) return;
    els.fmtFontSize.innerHTML = WritingFormat.FONT_SIZES.map(
      (size) => `<option value="${size}">${size}px</option>`,
    ).join("");
    WritingFormat.bindToolbar(
      {
        toolbar: els.toolbar,
        fontSize: els.fmtFontSize,
        color: els.fmtColor,
        bold: els.fmtBold,
        italic: els.fmtItalic,
        strike: els.fmtStrike,
      },
      schedulePreviewSync,
    );
    WritingFormat.bindPreview(els.preview, schedulePreviewSync);
  }

  function handleToolbarInsert(action) {
    const point = lastCanvasPoint || getCanvasInsertPoint();
    if (action === "text") addTextBlockAt(point.x, point.y);
    else if (action === "image") {
      pendingInsertPoint = point;
      els.fileImage.click();
    } else if (action === "audio") {
      pendingInsertPoint = point;
      els.fileAudio.click();
    } else if (action === "mindmap") insertMindmap(point);
    else if (action === "task") insertTask(point).catch((err) => alert(err.message));
    else if (action === "table") insertTable(point);
  }

  function bindInsertToolbar() {
    els.toolbar?.querySelectorAll("[data-insert]").forEach((btn) => {
      btn.addEventListener("click", () => handleToolbarInsert(btn.dataset.insert));
    });
  }

  function initCanvasSearch() {
    if (typeof WritingCanvasSearch === "undefined") return;
    WritingCanvasSearch.init({
      preview: els.preview,
      previewPane: els.previewPane,
      t,
      isSourceFocused: () =>
        state.sourceVisible && (document.activeElement === els.editor || els.editor.contains(document.activeElement)),
    });
  }

  function updateWordCount() {
    const count = WritingCore.countWords(els.editor.value);
    els.wordCount.textContent = t("wordCount", { count });
  }

  function syncStatusFromEditor() {
    const { frontmatter } = WritingCore.parseFrontmatter(els.editor.value);
    if (frontmatter.status && WritingCore.CHAPTER_STATUSES.includes(frontmatter.status)) {
      els.selStatus.value = frontmatter.status;
    }
  }

  function onContentChange(refreshPreview) {
    state.dirty = true;
    state.unsavedOnDisk = true;
    if (refreshPreview) updatePreview();
    updateWordCount();
    scheduleDraftSave();
    scheduleDiskSave();
    scheduleHistory();
    syncStatusFromEditor();
  }

  function onSourceInput() {
    onContentChange(true);
  }

  function schedulePreviewSync() {
    clearTimeout(state.previewSyncTimer);
    state.previewSyncTimer = setTimeout(() => {
      syncPreviewToSource();
      onContentChange(false);
    }, 300);
  }

  function onPreviewInput() {
    schedulePreviewSync();
  }

  function insertSnippet(snippet) {
    if (state.sourceVisible && document.activeElement === els.editor) {
      els.editor.value = WritingEmbed.insertAtCursor(els.editor, snippet);
    } else {
      syncPreviewToSource();
      els.editor.value = WritingEmbed.appendSnippetToBody(els.editor.value, snippet);
    }
    onContentChange(true);
  }

  function bindPreviewClicks() {
    els.preview.querySelectorAll('[data-embed="task"] input').forEach((input) => {
      input.addEventListener("click", (e) => e.stopPropagation());
    });
    els.preview.querySelectorAll('[data-embed="task"]').forEach((el) => {
      el.addEventListener("click", (e) => {
        if (e.target.tagName === "INPUT") {
          toggleTaskFromEmbed(el.dataset.id);
        }
      });
    });
    els.preview.querySelectorAll('[data-embed="link"] .we-link-anchor').forEach((anchor) => {
      anchor.addEventListener("click", (e) => {
        const embed = e.target.closest(".we-embed-link");
        const url = embed?.dataset.url || "";
        if (typeof WritingCanvasActions !== "undefined" && WritingCanvasActions.isAdditiveSelectEvent(e)) {
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        if (WritingEmbed.isWritingLinkUrl(url)) {
          e.preventDefault();
          e.stopPropagation();
          followWritingLink(url).catch((err) => alert(err.message));
          return;
        }
        e.stopPropagation();
      });
    });
  }

  function getHistoryKey() {
    return `${state.activeBookId}:${state.currentChapterId}`;
  }

  function ensureHistory() {
    const key = getHistoryKey();
    if (!histories[key]) histories[key] = { stack: [""], index: 0 };
  }

  function pushHistory(text) {
    const key = getHistoryKey();
    ensureHistory();
    const h = histories[key];
    if (h.stack[h.index] === text) return;
    h.stack = h.stack.slice(0, h.index + 1);
    h.stack.push(text);
    if (h.stack.length > HISTORY_MAX) h.stack.shift();
    h.index = h.stack.length - 1;
    updateUndoRedo();
  }

  function scheduleHistory() {
    const key = getHistoryKey();
    ensureHistory();
    clearTimeout(histories[key]._timer);
    histories[key]._timer = setTimeout(() => {
      syncPreviewToSource();
      pushHistory(els.editor.value);
    }, HISTORY_DEBOUNCE_MS);
  }

  function updateUndoRedo() {
    const key = getHistoryKey();
    const h = histories[key];
    if (!h) {
      els.btnUndo.disabled = true;
      els.btnRedo.disabled = true;
      return;
    }
    els.btnUndo.disabled = h.index <= 0;
    els.btnRedo.disabled = h.index >= h.stack.length - 1;
  }

  function undo() {
    const key = getHistoryKey();
    const h = histories[key];
    if (!h || h.index <= 0) return;
    h.index -= 1;
    els.editor.value = h.stack[h.index];
    onContentChange(true);
    updateUndoRedo();
  }

  function redo() {
    const key = getHistoryKey();
    const h = histories[key];
    if (!h || h.index >= h.stack.length - 1) return;
    h.index += 1;
    els.editor.value = h.stack[h.index];
    onContentChange(true);
    updateUndoRedo();
  }

  function saveDraft() {
    if (!state.currentChapterId) return;
    localStorage.setItem(draftKey(state.currentChapterId), els.editor.value);
    const time = new Date().toLocaleTimeString();
    setStatus(state.unsavedOnDisk ? "draftSavedUnsaved" : "draftSaved", { time });
  }

  function scheduleDraftSave() {
    clearTimeout(state.saveTimer);
    state.saveTimer = setTimeout(saveDraft, 600);
  }

  function scheduleDiskSave() {
    clearTimeout(state.diskSaveTimer);
    state.diskSaveTimer = setTimeout(() => {
      saveToDisk(true).catch(() => {});
    }, 3000);
  }

  function applyStatusToEditor(status) {
    syncPreviewToSource();
    const { frontmatter, body } = WritingCore.parseFrontmatter(els.editor.value);
    frontmatter.status = status;
    if (!frontmatter.title && state.book) {
      const ch = state.book.chapters.find((c) => c.id === state.currentChapterId);
      if (ch) frontmatter.title = ch.title;
    }
    els.editor.value = WritingCore.buildChapterFile(frontmatter, body);
    onContentChange(true);
  }

  function setSourceVisible(visible) {
    state.sourceVisible = visible;
    els.app.classList.toggle("we-source-hidden", !visible);
    els.btnToggleSource.textContent = visible ? t("preview.hideSource") : t("preview.showSource");
    if (visible) {
      syncPreviewToSource();
      els.editor.focus();
    } else {
      updatePreview();
      els.preview.focus();
    }
  }

  function toggleSource() {
    setSourceVisible(!state.sourceVisible);
  }

  async function loadOverview(bookId) {
    const deepBook = params.get("book");
    const deepChapter = params.get("chapter");
    const targetBookId = deepBook || bookId || undefined;
    const data = await ProjectLoader.getWritingOverview(folder, targetBookId);
    state.index = data.index;
    state.book = data.book;
    state.activeBookId = deepBook || data.activeBookId || data.index?.activeBookId;
    if (deepBook && deepBook !== data.activeBookId) {
      const bookData = await ProjectLoader.getWritingOverview(folder, deepBook);
      state.book = bookData.book;
      state.activeBookId = deepBook;
    }
    if (deepChapter) {
      state.currentChapterId = deepChapter;
    } else if (state.book?.chapters?.length && !state.currentChapterId) {
      state.currentChapterId = state.book.chapters[0].id;
    }
    await loadTasks();
    await ensureResourcesLoaded();
    renderSidebar();
    if (state.currentChapterId) await loadChapter(state.currentChapterId);
  }

  async function loadTasks() {
    if (!state.activeBookId) return;
    const data = await ProjectLoader.getWritingTasks(folder, state.activeBookId);
    state.tasks = data.tasks || WritingCore.defaultTasks();
    renderTasks();
  }

  function getBookTabColor(bookId) {
    const books = state.index?.books || [];
    const i = books.findIndex((b) => b.id === bookId);
    if (i < 0) return SECTION_TAB_COLORS[0];
    return SECTION_TAB_COLORS[i % SECTION_TAB_COLORS.length];
  }

  function updateActiveSectionAccent() {
    const color = getBookTabColor(state.activeBookId);
    els.sectionBar?.style.setProperty("--we-active-section-color", color);
    els.weMain?.style.setProperty("--we-active-section-color", color);
  }

  function closeSectionOverflowMenu() {
    if (!els.sectionOverflowMenu) return;
    els.sectionOverflowMenu.hidden = true;
    els.sectionOverflowBtn?.setAttribute("aria-expanded", "false");
  }

  function positionSectionOverflowMenu() {
    const btn = els.sectionOverflowBtn;
    const menu = els.sectionOverflowMenu;
    if (!btn || !menu || menu.hidden) return;
    const rect = btn.getBoundingClientRect();
    menu.style.top = `${Math.round(rect.bottom + 2)}px`;
    menu.style.left = `${Math.round(rect.right - menu.offsetWidth)}px`;
  }

  function openSectionOverflowMenu() {
    if (!els.sectionOverflowMenu) return;
    els.sectionOverflowMenu.hidden = false;
    els.sectionOverflowBtn?.setAttribute("aria-expanded", "true");
    requestAnimationFrame(() => positionSectionOverflowMenu());
  }

  function toggleSectionOverflowMenu() {
    if (!els.sectionOverflowMenu) return;
    if (!els.sectionOverflowMenu.hidden) {
      closeSectionOverflowMenu();
      return;
    }
    openSectionOverflowMenu();
  }

  function renderSectionOverflowMenu(hiddenItems) {
    if (!els.sectionOverflowMenu) return;
    els.sectionOverflowMenu.innerHTML = hiddenItems
      .map(
        ({ bookId, title, color, active }) => `
      <li role="none">
        <button type="button" class="we-section-overflow-item ${active ? "active" : ""}" role="menuitem" data-book-id="${escapeHtml(bookId)}">
          <span class="we-section-overflow-swatch" style="background:${escapeHtml(color)}"></span>
          <span class="we-section-overflow-label">${escapeHtml(title)}</span>
        </button>
      </li>`,
      )
      .join("");
    els.sectionOverflowMenu.querySelectorAll(".we-section-overflow-item").forEach((btn) => {
      btn.addEventListener("click", () => {
        closeSectionOverflowMenu();
        switchBook(btn.dataset.bookId);
      });
    });
  }

  function layoutSectionTabs() {
    const bar = els.sectionBar;
    const list = els.bookList;
    const overflow = els.sectionOverflow;
    const trailing = els.sectionTrailing;
    if (!bar || !list || !trailing) return;

    const menuWasOpen = els.sectionOverflowMenu && !els.sectionOverflowMenu.hidden;

    const tabLis = [...list.querySelectorAll("li[data-book-tab]")];
    tabLis.forEach((li) => {
      li.hidden = false;
    });
    if (overflow) overflow.hidden = true;
    if (!menuWasOpen) closeSectionOverflowMenu();

    if (!tabLis.length) {
      updateActiveSectionAccent();
      return;
    }

    const barStyle = getComputedStyle(bar);
    const barPaddingX = parseFloat(barStyle.paddingLeft) + parseFloat(barStyle.paddingRight);

    const measureTrailing = (withOverflow) => {
      if (overflow) overflow.hidden = !withOverflow;
      return trailing.offsetWidth;
    };

    let trailingWidth = measureTrailing(false);
    let available = bar.clientWidth - trailingWidth - barPaddingX;
    let totalWidth = tabLis.reduce((sum, li) => sum + li.offsetWidth, 0);

    if (totalWidth <= available) {
      updateActiveSectionAccent();
      return;
    }

    trailingWidth = measureTrailing(true);
    available = bar.clientWidth - trailingWidth - barPaddingX;

    const activeId = state.activeBookId;
    const activeLi = tabLis.find((li) => li.dataset.bookId === activeId);
    const visible = new Set();
    let usedWidth = 0;

    if (activeLi) {
      visible.add(activeLi);
      usedWidth += activeLi.offsetWidth;
    }

    for (const li of tabLis) {
      if (visible.has(li)) continue;
      const w = li.offsetWidth;
      if (usedWidth + w <= available) {
        visible.add(li);
        usedWidth += w;
      }
    }

    const hiddenItems = [];
    for (const li of tabLis) {
      if (visible.has(li)) continue;
      li.hidden = true;
      const bookId = li.dataset.bookId;
      const book = state.index?.books?.find((b) => b.id === bookId);
      hiddenItems.push({
        bookId,
        title: book?.title || "",
        color: getBookTabColor(bookId),
        active: bookId === activeId,
      });
    }

    if (hiddenItems.length && overflow) {
      overflow.hidden = false;
      renderSectionOverflowMenu(hiddenItems);
      if (menuWasOpen) openSectionOverflowMenu();
    }

    updateActiveSectionAccent();
  }

  function bindSectionBar() {
    if (!els.sectionBar || els.sectionBar._weSectionBarBound) return;
    els.sectionBar._weSectionBarBound = true;

    els.sectionOverflowBtn?.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      toggleSectionOverflowMenu();
    });

    document.addEventListener("click", (e) => {
      if (e.target.closest(".we-section-overflow")) return;
      closeSectionOverflowMenu();
    });

    window.addEventListener("resize", () => {
      positionSectionOverflowMenu();
    });

    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(() => layoutSectionTabs());
      observer.observe(els.sectionBar);
    } else {
      window.addEventListener("resize", layoutSectionTabs);
    }
  }

  function renderBooks() {
    const books = state.index?.books || [];
    els.bookList.innerHTML = books
      .map(
        (b, i) => `
      <li data-book-tab="1" data-book-id="${escapeHtml(b.id)}">
        <div class="we-book-item ${b.id === state.activeBookId ? "active" : ""}" data-book-id="${escapeHtml(b.id)}" style="--we-tab-color: ${SECTION_TAB_COLORS[i % SECTION_TAB_COLORS.length]}">
          <span>${escapeHtml(b.title)}</span>
        </div>
      </li>`,
      )
      .join("");
    els.bookList.querySelectorAll(".we-book-item").forEach((el) => {
      el.addEventListener("click", () => switchBook(el.dataset.bookId));
      el.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        bookContextMenu(el.dataset.bookId);
      });
    });
    requestAnimationFrame(() => layoutSectionTabs());
  }

  function renderChapters() {
    const chapters = state.book?.chapters || [];
    els.chapterList.innerHTML = chapters
      .map((ch) => {
        const statusLabel = t(`status.${ch.status}`);
        return `
      <li>
        <div class="we-chapter-item ${ch.id === state.currentChapterId ? "active" : ""}" data-chapter-id="${escapeHtml(ch.id)}">
          <span class="we-chapter-title">${escapeHtml(ch.title)}</span>
          <span class="we-chapter-status ${escapeHtml(ch.status)}">${escapeHtml(statusLabel)}</span>
        </div>
      </li>`;
      })
      .join("");
    els.chapterList.querySelectorAll(".we-chapter-item").forEach((el) => {
      el.addEventListener("click", () => loadChapter(el.dataset.chapterId));
      el.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        chapterContextMenu(el.dataset.chapterId);
      });
    });
  }

  function renderTasks() {
    const tasks = state.tasks.tasks || [];
    els.taskList.innerHTML = tasks
      .map(
        (task) => `
      <li class="we-task-item ${task.status === "done" ? "done" : ""}" data-task-id="${escapeHtml(task.id)}">
        <input type="checkbox" ${task.status === "done" ? "checked" : ""}>
        <span>${escapeHtml(task.title)}</span>
      </li>`,
      )
      .join("");
    els.taskList.querySelectorAll(".we-task-item input").forEach((input) => {
      input.addEventListener("change", async (e) => {
        const li = e.target.closest(".we-task-item");
        const id = li?.dataset.taskId;
        const task = state.tasks.tasks.find((x) => x.id === id);
        if (!task) return;
        task.status = e.target.checked ? "done" : "todo";
        li.classList.toggle("done", task.status === "done");
        await ProjectLoader.saveWritingTasks(folder, state.activeBookId, state.tasks);
        updatePreview();
      });
    });
  }

  function renderSidebar() {
    renderBooks();
    renderChapters();
    if (state.book) {
      document.title = t("pageTitle", { name: game.name, book: state.book.title });
      els.pageTitle.textContent = t("pageTitle", { name: game.name, book: state.book.title });
    }
  }

  async function switchBook(bookId) {
    if (bookId === state.activeBookId) return;
    if (state.unsavedOnDisk && state.currentChapterId) {
      await saveToDisk(true).catch(() => {});
    }
    state.currentChapterId = null;
    state.activeBookId = bookId;
    state.index.activeBookId = bookId;
    await ProjectLoader.saveWritingIndex(folder, state.index);
    const data = await ProjectLoader.getWritingOverview(folder, bookId);
    state.book = data.book;
    state.currentChapterId = state.book?.chapters?.[0]?.id ?? null;
    await loadTasks();
    renderSidebar();
    if (state.currentChapterId) await loadChapter(state.currentChapterId);
  }

  async function loadChapter(chapterId) {
    if (!chapterId || !state.activeBookId) return;
    if (state.unsavedOnDisk && state.currentChapterId && state.currentChapterId !== chapterId) {
      await saveToDisk(true).catch(() => {});
    }
    state.currentChapterId = chapterId;
    renderChapters();

    const ch = state.book.chapters.find((c) => c.id === chapterId);
    els.currentChapter.textContent = ch ? ch.title : "";

    let text = localStorage.getItem(draftKey(chapterId));
    if (!text) {
      const data = await ProjectLoader.getChapterSource(folder, state.activeBookId, chapterId);
      text = data.exists ? data.text : WritingCore.defaultChapterMarkdown(ch?.title);
    }

    const parsed = WritingCore.parseFrontmatter(text);
    if (
      parsed.body.trim() &&
      !parsed.body.includes(":::text{") &&
      !parsed.body.includes(":::mindmap{") &&
      !parsed.body.includes(":::table{")
    ) {
      const migratedBody = WritingEmbed.canonicalizeCanvasBody(parsed.body);
      text = WritingCore.buildChapterFile(parsed.frontmatter, migratedBody);
    }

    els.editor.value = text;
    histories[`${state.activeBookId}:${chapterId}`] = { stack: [text], index: 0 };
    state.dirty = false;
    state.unsavedOnDisk = false;
    updatePreview();
    updateWordCount();
    syncStatusFromEditor();
    updateUndoRedo();
    setStatus("ready");
    if (!state.sourceVisible) {
      els.preview.focus();
    }
    restoreScrollFromParams();
    highlightLinkFromParams();
    if (typeof WritingReturn !== "undefined") {
      const ctx = WritingReturn.read();
      if (
        ctx &&
        ctx.gameId === game?.id &&
        ctx.bookId === state.activeBookId &&
        ctx.chapterId === chapterId
      ) {
        WritingReturn.clear();
      }
    }
  }

  async function saveToDisk(silent) {
    if (!state.currentChapterId || !state.activeBookId) return;
    syncPreviewToSource();
    const text = els.editor.value;
    const result = await ProjectLoader.saveChapterSource(
      folder,
      state.activeBookId,
      state.currentChapterId,
      text,
    );
    state.unsavedOnDisk = false;
    state.dirty = false;
    localStorage.setItem(draftKey(state.currentChapterId), text);
    const data = await ProjectLoader.getWritingOverview(folder, state.activeBookId);
    state.book = data.book;
    renderChapters();
    if (!silent) setStatus("savedToDisk", { path: result.path });
    else setStatus("autoSaved");
  }

  async function createBook() {
    const title = prompt(t("promptNewBook"));
    if (!title?.trim()) return;
    try {
      const result = await ProjectLoader.createWritingBook(folder, title.trim());
      state.index = (await ProjectLoader.getWritingOverview(folder)).index;
      state.book = result.book;
      state.activeBookId = result.book.id;
      state.currentChapterId = result.book.chapters[0]?.id;
      await loadTasks();
      renderSidebar();
      if (state.currentChapterId) await loadChapter(state.currentChapterId);
    } catch (e) {
      alert(t("createFailed", { message: e.message }));
    }
  }

  async function createChapter() {
    const title = prompt(t("promptNewChapter"));
    if (!title?.trim()) return;
    try {
      const result = await ProjectLoader.createWritingChapter(folder, state.activeBookId, title.trim());
      state.book = result.book;
      state.currentChapterId = result.chapter.id;
      renderSidebar();
      await loadChapter(state.currentChapterId);
    } catch (e) {
      alert(t("createFailed", { message: e.message }));
    }
  }

  async function bookContextMenu(bookId) {
    const action = prompt(t("bookContextPrompt"), "rename");
    if (!action) return;
    if (action === "rename") {
      const book = state.index.books.find((b) => b.id === bookId);
      const title = prompt(t("promptRename"), book?.title);
      if (!title?.trim()) return;
      try {
        await ProjectLoader.renameWritingBook(folder, bookId, title.trim());
        await loadOverview(bookId);
      } catch (e) {
        alert(e.message);
      }
    } else if (action === "delete") {
      if (!confirm(t("deleteBookConfirm"))) return;
      try {
        await ProjectLoader.deleteWritingBook(folder, bookId);
        state.currentChapterId = null;
        await loadOverview();
      } catch (e) {
        alert(e.message);
      }
    }
  }

  async function chapterContextMenu(chapterId) {
    const action = prompt(t("chapterContextPrompt"), "rename");
    if (!action) return;
    const ch = state.book.chapters.find((c) => c.id === chapterId);
    if (action === "rename") {
      const title = prompt(t("promptRename"), ch?.title);
      if (!title?.trim()) return;
      try {
        await ProjectLoader.renameWritingChapter(folder, state.activeBookId, chapterId, title.trim());
        const data = await ProjectLoader.getWritingOverview(folder, state.activeBookId);
        state.book = data.book;
        if (state.currentChapterId === chapterId) {
          els.currentChapter.textContent = title.trim();
          syncPreviewToSource();
          const { frontmatter, body } = WritingCore.parseFrontmatter(els.editor.value);
          frontmatter.title = title.trim();
          els.editor.value = WritingCore.buildChapterFile(frontmatter, body);
          onContentChange(true);
        }
        renderChapters();
      } catch (e) {
        alert(e.message);
      }
    } else if (action === "delete") {
      if (!confirm(t("deleteChapterConfirm", { name: ch?.title }))) return;
      try {
        await ProjectLoader.deleteWritingChapter(folder, state.activeBookId, chapterId);
        const data = await ProjectLoader.getWritingOverview(folder, state.activeBookId);
        state.book = data.book;
        if (state.currentChapterId === chapterId) {
          state.currentChapterId = state.book.chapters[0]?.id;
          if (state.currentChapterId) await loadChapter(state.currentChapterId);
        }
        renderChapters();
      } catch (e) {
        alert(e.message);
      }
    }
  }

  function readFileAsBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = reader.result;
        const base64 = String(dataUrl).split(",")[1] || "";
        resolve(base64);
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  async function insertImage(file, pt) {
    if (!file || !state.activeBookId) return;
    const point = getCanvasInsertPoint(pt);
    const base64 = await readFileAsBase64(file);
    const result = await ProjectLoader.uploadWritingAsset(folder, state.activeBookId, {
      kind: "image",
      fileName: file.name,
      base64,
    });
    const caption = prompt(t("promptImageCaption"), file.name) || "";
    const src = WritingEmbed.assetUrl(folder, result.path);
    const img = new Image();
    img.onload = () => {
      const maxW = 420;
      const natW = img.naturalWidth || 360;
      const natH = img.naturalHeight || 240;
      const w = Math.min(maxW, natW);
      const h = Math.max(48, Math.round((w * natH) / natW));
      const snippet = WritingEmbed.buildEmbedSnippet("image", {
        id: result.id,
        path: result.path,
        caption,
        x: point.x,
        y: point.y,
        w,
        h,
      });
      insertSnippet(snippet);
    };
    img.onerror = () => {
      const snippet = WritingEmbed.buildEmbedSnippet("image", {
        id: result.id,
        path: result.path,
        caption,
        x: point.x,
        y: point.y,
        w: 360,
        h: 240,
      });
      insertSnippet(snippet);
    };
    img.src = src;
  }

  async function insertAudio(file, pt) {
    if (!file || !state.activeBookId) return;
    const base64 = await readFileAsBase64(file);
    const result = await ProjectLoader.uploadWritingAsset(folder, state.activeBookId, {
      kind: "audio",
      fileName: file.name,
      base64,
    });
    const title = prompt(t("promptAudioTitle"), file.name) || file.name;
    const point = getCanvasInsertPoint(pt);
    const snippet = WritingEmbed.buildEmbedSnippet("audio", {
      id: result.id,
      path: result.path,
      title,
      x: point.x,
      y: point.y,
      w: 320,
      h: 72,
    });
    insertSnippet(snippet);
  }

  function insertMindmap(pt) {
    const point = getCanvasInsertPoint(pt);
    const id = WritingCore.newId("mm");
    const graph = WritingCore.defaultMindmapGraph();
    const snippet = WritingEmbed.buildMindmapSnippet({ id, x: point.x, y: point.y }, graph);
    insertSnippet(snippet);
    requestAnimationFrame(() => WritingMindmapInteract.selectRootNode(id));
  }

  function insertShape(kind, pt) {
    const normalizedKind = WritingShapes.normalizeKind(kind);
    const point = getCanvasInsertPoint(pt);
    const size = WritingShapes.defaultSize(normalizedKind);
    const id = WritingCore.newId("sh");
    const snippet = WritingEmbed.buildEmbedSnippet("shape", {
      id,
      kind: normalizedKind,
      color: WritingShapes.defaultColor(normalizedKind),
      x: point.x,
      y: point.y,
      w: size.w,
      h: size.h,
    });
    insertSnippet(snippet);
    requestAnimationFrame(() => {
      const embed = els.preview.querySelector(`.we-embed-shape[data-id="${CSS.escape(id)}"]`);
      if (embed && typeof WritingImageInteract !== "undefined") {
        WritingImageInteract.selectMedia(embed);
      }
    });
  }

  function insertTable(pt) {
    const point = getCanvasInsertPoint(pt);
    const id = WritingCore.newId("tbl");
    const data = WritingTable.defaultTableData();
    const size = WritingTable.defaultTableSize(data);
    const snippet = WritingEmbed.buildTableSnippet(
      { id, x: point.x, y: point.y, w: size.w, h: size.h },
      data,
    );
    insertSnippet(snippet);
    requestAnimationFrame(() => WritingTableInteract.focusTable(id, 0, 0));
  }

  async function getBookChapters(bookId) {
    if (bookId === state.activeBookId) return state.book?.chapters || [];
    const data = await ProjectLoader.getWritingOverview(folder, bookId);
    return data.book?.chapters || [];
  }

  async function navigateToWritingPage(bookId, chapterId) {
    if (!bookId || !chapterId) return;
    if (state.unsavedOnDisk && state.currentChapterId) {
      await saveToDisk(true).catch(() => {});
    }
    if (bookId !== state.activeBookId) {
      state.currentChapterId = null;
      state.activeBookId = bookId;
      state.index.activeBookId = bookId;
      await ProjectLoader.saveWritingIndex(folder, state.index);
      const data = await ProjectLoader.getWritingOverview(folder, bookId);
      state.book = data.book;
      await loadTasks();
      renderSidebar();
    }
    await loadChapter(chapterId);
  }

  async function followWritingLink(url) {
    const target = WritingEmbed.parseWritingLinkUrl(url);
    if (!target) return;
    if (target.kind === "module") {
      if (state.unsavedOnDisk && state.currentChapterId) {
        await saveToDisk(true).catch(() => {});
      }
      saveReturnContext();
      if (typeof WritingReturn !== "undefined") {
        WritingReturn.navigateToModule(game.id, target.moduleId);
      }
      return;
    }
    if (target.kind === "save") {
      if (typeof VNSave === "undefined" || typeof WritingReturn === "undefined") return;
      let slot = target.slot;
      if (slot === "latest") {
        const latest = VNSave.getLatestSlot();
        if (!latest) {
          alert(t("linkPicker.noSaves"));
          return;
        }
        slot = latest.slot;
      } else if (!VNSave.hasSlot(slot)) {
        alert(t("linkPicker.noSaves"));
        return;
      }
      if (state.unsavedOnDisk && state.currentChapterId) {
        await saveToDisk(true).catch(() => {});
      }
      saveReturnContext();
      WritingReturn.navigateToGameSave(game, slot);
      return;
    }
    if (target.kind === "script") {
      if (typeof WritingReturn === "undefined") return;
      if (state.unsavedOnDisk && state.currentChapterId) {
        await saveToDisk(true).catch(() => {});
      }
      saveReturnContext();
      WritingReturn.navigateToScript(game, target.script, target.line);
      return;
    }
    if (target.kind === "resource") {
      if (typeof WritingReturn === "undefined") return;
      if (state.unsavedOnDisk && state.currentChapterId) {
        await saveToDisk(true).catch(() => {});
      }
      saveReturnContext();
      WritingReturn.navigateToResource(game, target.tab, target.resourceId);
      return;
    }
    if (target.kind === "ui") {
      if (typeof WritingReturn === "undefined") return;
      if (state.unsavedOnDisk && state.currentChapterId) {
        await saveToDisk(true).catch(() => {});
      }
      saveReturnContext();
      WritingReturn.navigateToUi(game, target.screenId);
      return;
    }
    if (target.kind === "flow") {
      if (typeof WritingReturn === "undefined") return;
      if (state.unsavedOnDisk && state.currentChapterId) {
        await saveToDisk(true).catch(() => {});
      }
      saveReturnContext();
      WritingReturn.navigateToFlow(game, target.nodeId);
      return;
    }
    if (target.kind === "page") {
      await navigateToWritingPage(target.bookId, target.chapterId);
      return;
    }
    if (target.kind === "book") {
      await switchBook(target.bookId);
    }
  }

  function closeLinkPicker() {
    document.getElementById("we-link-picker")?.remove();
  }

  async function showInternalLinkPicker(mode, pt) {
    closeLinkPicker();
    pendingInsertPoint = pt || pendingInsertPoint;

    const books = state.index?.books || [];
    if (!books.length) {
      alert(t("linkPicker.noBooks"));
      return;
    }

    const defaultBookId = state.activeBookId || books[0].id;
    const chapters = mode === "page" ? await getBookChapters(defaultBookId) : [];

    const modal = document.createElement("div");
    modal.className = "we-modal";
    modal.id = "we-link-picker";
    modal.innerHTML = `
      <div class="we-modal-backdrop" data-close="1"></div>
      <div class="we-modal-panel">
        <div class="we-modal-header">
          <h3>${escapeHtml(mode === "page" ? t("linkPicker.titlePage") : t("linkPicker.titleBook"))}</h3>
        </div>
        <div class="we-modal-body">
          <label class="we-link-picker-field">
            <span>${escapeHtml(t("linkPicker.book"))}</span>
            <select id="we-link-picker-book" class="we-select">
              ${books.map((b) => `<option value="${escapeHtml(b.id)}"${b.id === defaultBookId ? " selected" : ""}>${escapeHtml(b.title)}</option>`).join("")}
            </select>
          </label>
          ${
            mode === "page"
              ? `<label class="we-link-picker-field">
            <span>${escapeHtml(t("linkPicker.chapter"))}</span>
            <select id="we-link-picker-chapter" class="we-select">
              ${chapters.map((ch) => `<option value="${escapeHtml(ch.id)}">${escapeHtml(ch.title)}</option>`).join("")}
            </select>
          </label>`
              : ""
          }
        </div>
        <div class="we-modal-footer">
          <button type="button" class="we-btn we-btn-sm" data-close="1">${escapeHtml(t("linkPicker.cancel"))}</button>
          <button type="button" class="we-btn we-btn-sm we-btn-accent" id="we-link-picker-confirm">${escapeHtml(t("linkPicker.confirm"))}</button>
        </div>
      </div>
    `;

    document.body.appendChild(modal);

    const bookSel = modal.querySelector("#we-link-picker-book");
    const chapterSel = modal.querySelector("#we-link-picker-chapter");

    async function refreshChapters() {
      if (!chapterSel) return;
      const list = await getBookChapters(bookSel.value);
      chapterSel.innerHTML = list
        .map((ch) => `<option value="${escapeHtml(ch.id)}">${escapeHtml(ch.title)}</option>`)
        .join("");
    }

    bookSel?.addEventListener("change", () => {
      refreshChapters().catch(() => {});
    });

    modal.addEventListener("click", (e) => {
      if (e.target.closest("[data-close='1']")) closeLinkPicker();
    });

    modal.querySelector("#we-link-picker-confirm")?.addEventListener("click", () => {
      const bookId = bookSel?.value;
      const book = books.find((b) => b.id === bookId);
      if (!book) return;

      if (mode === "book") {
        insertInternalLink(pendingInsertPoint, {
          kind: "book",
          bookId,
          title: book.title,
        });
        closeLinkPicker();
        return;
      }

      const chapterId = chapterSel?.value;
      if (!chapterId) return;
      getBookChapters(bookId).then((list) => {
        const chapter = list.find((ch) => ch.id === chapterId);
        insertInternalLink(pendingInsertPoint, {
          kind: "page",
          bookId,
          chapterId,
          title: `${book.title} › ${chapter?.title || ""}`,
        });
        closeLinkPicker();
      });
    });
  }

  async function showModuleLinkPicker(pt) {
    closeLinkPicker();
    pendingInsertPoint = pt || pendingInsertPoint;
    if (typeof WritingReturn === "undefined") return;

    await ensureResourcesLoaded();
    const flowNodes = await ensureFlowNodesLoaded();
    const registry = state.resourcesRegistry;

    const modules = WritingReturn.listModules();
    const defaultTab = WritingEmbed.RESOURCE_TABS[1] || "image";
    const tabOptions = WritingEmbed.RESOURCE_TABS.map(
      (tab) =>
        `<option value="${escapeHtml(tab)}"${tab === defaultTab ? " selected" : ""}>${escapeHtml(resourceTabLabel(tab))}</option>`,
    ).join("");
    const uiScreenOptions = [
      `<option value="">${escapeHtml(t("linkPicker.uiScreenOnlyOption"))}</option>`,
      ...WritingEmbed.UI_SCREEN_IDS.map(
        (screenId) =>
          `<option value="${escapeHtml(screenId)}">${escapeHtml(uiScreenLabel(screenId))}</option>`,
      ),
    ].join("");
    const flowNodeOptions = [
      `<option value="">${escapeHtml(t("linkPicker.flowNodeOnlyOption"))}</option>`,
      ...flowNodes.map((node) => {
        const label = formatFlowNodePickerLabel(node);
        return `<option value="${escapeHtml(node.id)}">${escapeHtml(label)}</option>`;
      }),
    ].join("");

    const modal = document.createElement("div");
    modal.className = "we-modal";
    modal.id = "we-link-picker";
    modal.innerHTML = `
      <div class="we-modal-backdrop" data-close="1"></div>
      <div class="we-modal-panel">
        <div class="we-modal-header">
          <h3>${escapeHtml(t("linkPicker.titleModule"))}</h3>
        </div>
        <div class="we-modal-body">
          <label class="we-link-picker-field">
            <span>${escapeHtml(t("linkPicker.module"))}</span>
            <select id="we-link-picker-module" class="we-select">
              ${modules
                .map(
                  (mod) =>
                    `<option value="${escapeHtml(mod.id)}">${escapeHtml(t(`modules.${mod.id}`))}</option>`,
                )
                .join("")}
            </select>
          </label>
          <div id="we-link-picker-resource-fields" class="we-link-picker-resource-fields" hidden>
            <label class="we-link-picker-field">
              <span>${escapeHtml(t("linkPicker.resourceTab"))}</span>
              <select id="we-link-picker-resource-tab" class="we-select">${tabOptions}</select>
            </label>
            <label class="we-link-picker-field">
              <span>${escapeHtml(t("linkPicker.resourceItem"))}</span>
              <select id="we-link-picker-resource-item" class="we-select"></select>
            </label>
          </div>
          <div id="we-link-picker-ui-fields" class="we-link-picker-ui-fields" hidden>
            <label class="we-link-picker-field">
              <span>${escapeHtml(t("linkPicker.uiScreen"))}</span>
              <select id="we-link-picker-ui-screen" class="we-select">${uiScreenOptions}</select>
            </label>
          </div>
          <div id="we-link-picker-flow-fields" class="we-link-picker-flow-fields" hidden>
            <label class="we-link-picker-field">
              <span>${escapeHtml(t("linkPicker.flowNode"))}</span>
              <select id="we-link-picker-flow-node" class="we-select">${flowNodeOptions}</select>
            </label>
          </div>
        </div>
        <div class="we-modal-footer">
          <button type="button" class="we-btn we-btn-sm" data-close="1">${escapeHtml(t("linkPicker.cancel"))}</button>
          <button type="button" class="we-btn we-btn-sm we-btn-accent" id="we-link-picker-confirm">${escapeHtml(t("linkPicker.confirm"))}</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    const moduleSel = modal.querySelector("#we-link-picker-module");
    const resourceFields = modal.querySelector("#we-link-picker-resource-fields");
    const uiFields = modal.querySelector("#we-link-picker-ui-fields");
    const flowFields = modal.querySelector("#we-link-picker-flow-fields");
    const tabSel = modal.querySelector("#we-link-picker-resource-tab");
    const itemSel = modal.querySelector("#we-link-picker-resource-item");
    const uiScreenSel = modal.querySelector("#we-link-picker-ui-screen");
    const flowNodeSel = modal.querySelector("#we-link-picker-flow-node");

    function refreshResourceItems() {
      if (!registry || !itemSel) return;
      const tab = tabSel?.value || defaultTab;
      const items = WritingEmbed.listResourcesForTab(registry, tab);
      const opts = [
        `<option value="">${escapeHtml(t("linkPicker.resourceTabOnlyOption"))}</option>`,
        ...items.map((item) => {
          const label = WritingEmbed.formatResourceItemLabel(tab, item);
          return `<option value="${escapeHtml(item.id)}">${escapeHtml(label)}</option>`;
        }),
      ];
      itemSel.innerHTML = opts.join("");
    }

    function syncModuleDetailFields() {
      const moduleId = moduleSel?.value;
      if (resourceFields) resourceFields.hidden = moduleId !== "resources";
      if (uiFields) uiFields.hidden = moduleId !== "ui";
      if (flowFields) flowFields.hidden = moduleId !== "flow";
      if (moduleId === "resources") refreshResourceItems();
    }

    syncModuleDetailFields();
    moduleSel?.addEventListener("change", syncModuleDetailFields);
    tabSel?.addEventListener("change", refreshResourceItems);

    modal.addEventListener("click", (e) => {
      if (e.target.closest("[data-close='1']")) closeLinkPicker();
    });

    modal.querySelector("#we-link-picker-confirm")?.addEventListener("click", () => {
      const moduleId = moduleSel?.value;
      if (!moduleId) return;

      if (moduleId === "resources") {
        if (!registry) {
          alert(t("linkPicker.noResources"));
          return;
        }
        const tab = tabSel?.value;
        if (!tab) return;
        const resourceId = itemSel?.value || null;
        const item = resourceId
          ? WritingEmbed.resolveResourceItem(registry, tab, resourceId)
          : null;
        insertInternalLink(pendingInsertPoint, {
          kind: "resource",
          tab,
          resourceId: resourceId || null,
          title: formatResourceLinkTitle(tab, resourceId, item),
        });
        closeLinkPicker();
        return;
      }

      if (moduleId === "ui") {
        const screenId = uiScreenSel?.value || null;
        if (screenId) {
          insertInternalLink(pendingInsertPoint, {
            kind: "ui",
            screenId,
            title: formatUiLinkTitle(screenId),
          });
        } else {
          insertInternalLink(pendingInsertPoint, {
            kind: "module",
            moduleId: "ui",
            title: t("modules.ui"),
          });
        }
        closeLinkPicker();
        return;
      }

      if (moduleId === "flow") {
        const nodeId = flowNodeSel?.value || null;
        if (nodeId) {
          const node = flowNodes.find((n) => n.id === nodeId);
          insertInternalLink(pendingInsertPoint, {
            kind: "flow",
            nodeId,
            title: formatFlowLinkTitle(nodeId, node),
          });
        } else {
          insertInternalLink(pendingInsertPoint, {
            kind: "module",
            moduleId: "flow",
            title: t("modules.flow"),
          });
        }
        closeLinkPicker();
        return;
      }

      insertInternalLink(pendingInsertPoint, {
        kind: "module",
        moduleId,
        title: t(`modules.${moduleId}`),
      });
      closeLinkPicker();
    });
  }

  function showSaveLinkPicker(pt) {
    closeLinkPicker();
    pendingInsertPoint = pt || pendingInsertPoint;
    if (typeof VNSave === "undefined") return;

    const slots = VNSave.listSlots().filter((s) => s.hasData);
    if (!slots.length) {
      alert(t("linkPicker.noSaves"));
      return;
    }

    const options = [
      `<option value="latest">${escapeHtml(t("linkPicker.latestSave"))}</option>`,
      ...slots.map(
        (item) =>
          `<option value="${item.slot}">${escapeHtml(formatSaveSlotLabel(item))}</option>`,
      ),
    ];

    const modal = document.createElement("div");
    modal.className = "we-modal";
    modal.id = "we-link-picker";
    modal.innerHTML = `
      <div class="we-modal-backdrop" data-close="1"></div>
      <div class="we-modal-panel">
        <div class="we-modal-header">
          <h3>${escapeHtml(t("linkPicker.titleSave"))}</h3>
        </div>
        <div class="we-modal-body">
          <label class="we-link-picker-field">
            <span>${escapeHtml(t("linkPicker.saveSlot"))}</span>
            <select id="we-link-picker-save" class="we-select">
              ${options.join("")}
            </select>
          </label>
        </div>
        <div class="we-modal-footer">
          <button type="button" class="we-btn we-btn-sm" data-close="1">${escapeHtml(t("linkPicker.cancel"))}</button>
          <button type="button" class="we-btn we-btn-sm we-btn-accent" id="we-link-picker-confirm">${escapeHtml(t("linkPicker.confirm"))}</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    modal.addEventListener("click", (e) => {
      if (e.target.closest("[data-close='1']")) closeLinkPicker();
    });

    modal.querySelector("#we-link-picker-confirm")?.addEventListener("click", () => {
      const raw = modal.querySelector("#we-link-picker-save")?.value;
      if (!raw) return;
      const slot = raw === "latest" ? "latest" : Number(raw);
      const title =
        slot === "latest"
          ? t("linkPicker.latestSave")
          : formatSaveSlotLabel(slots.find((s) => s.slot === slot));
      insertInternalLink(pendingInsertPoint, { kind: "save", slot, title });
      closeLinkPicker();
    });
  }

  async function showScriptLinkPicker(pt) {
    closeLinkPicker();
    pendingInsertPoint = pt || pendingInsertPoint;

    const scripts = await loadScriptNames();
    if (!scripts.length) {
      alert(t("linkPicker.noScripts"));
      return;
    }

    const modal = document.createElement("div");
    modal.className = "we-modal";
    modal.id = "we-link-picker";
    modal.innerHTML = `
      <div class="we-modal-backdrop" data-close="1"></div>
      <div class="we-modal-panel">
        <div class="we-modal-header">
          <h3>${escapeHtml(t("linkPicker.titleScript"))}</h3>
        </div>
        <div class="we-modal-body">
          <label class="we-link-picker-field">
            <span>${escapeHtml(t("linkPicker.script"))}</span>
            <select id="we-link-picker-script" class="we-select">
              ${scripts.map((name) => `<option value="${escapeHtml(name)}">${escapeHtml(name)}.script.txt</option>`).join("")}
            </select>
          </label>
          <label class="we-link-picker-field">
            <span>${escapeHtml(t("linkPicker.scriptLine"))}</span>
            <input type="number" id="we-link-picker-script-line" class="we-input" min="1" placeholder="${escapeHtml(t("linkPicker.scriptLinePlaceholder"))}">
          </label>
        </div>
        <div class="we-modal-footer">
          <button type="button" class="we-btn we-btn-sm" data-close="1">${escapeHtml(t("linkPicker.cancel"))}</button>
          <button type="button" class="we-btn we-btn-sm we-btn-accent" id="we-link-picker-confirm">${escapeHtml(t("linkPicker.confirm"))}</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    modal.addEventListener("click", (e) => {
      if (e.target.closest("[data-close='1']")) closeLinkPicker();
    });

    modal.querySelector("#we-link-picker-confirm")?.addEventListener("click", () => {
      const script = modal.querySelector("#we-link-picker-script")?.value;
      if (!script) return;
      const lineRaw = modal.querySelector("#we-link-picker-script-line")?.value;
      const line = lineRaw ? Number(lineRaw) : null;
      insertInternalLink(pendingInsertPoint, {
        kind: "script",
        script,
        line: Number.isInteger(line) && line > 0 ? line : null,
        title: formatScriptLinkTitle(script, line),
      });
      closeLinkPicker();
    });
  }

  function insertInternalLink(pt, target) {
    const point = getCanvasInsertPoint(pt);
    const id = WritingCore.newId("ln");
    let url;
    if (target.kind === "page") {
      url = WritingEmbed.buildWritingPageLink(target.bookId, target.chapterId);
    } else if (target.kind === "module") {
      url = WritingEmbed.buildWritingModuleLink(target.moduleId);
    } else if (target.kind === "save") {
      url = WritingEmbed.buildWritingSaveLink(target.slot);
    } else if (target.kind === "script") {
      url = WritingEmbed.buildWritingScriptLink(target.script, target.line);
    } else if (target.kind === "resource") {
      url = WritingEmbed.buildWritingResourceLink(target.tab, target.resourceId);
    } else if (target.kind === "ui") {
      url = WritingEmbed.buildWritingUiLink(target.screenId);
    } else if (target.kind === "flow") {
      url = WritingEmbed.buildWritingFlowLink(target.nodeId);
    } else {
      url = WritingEmbed.buildWritingBookLink(target.bookId);
    }
    const snippet = WritingEmbed.buildEmbedSnippet("link", {
      id,
      url,
      title: target.title,
      x: point.x,
      y: point.y,
      w: 280,
    });
    insertSnippet(snippet);
    requestAnimationFrame(() => {
      const embed = els.preview.querySelector(`.we-embed-link[data-id="${CSS.escape(id)}"]`);
      if (embed && typeof WritingCardInteract !== "undefined") {
        WritingCardInteract.selectCard(embed);
      }
    });
  }

  function insertExternalLink(pt) {
    const urlRaw = prompt(t("promptLinkUrl"));
    if (!urlRaw?.trim()) return;
    const url = WritingEmbed.normalizeLinkUrl(urlRaw.trim());
    const titleDefault = urlRaw.trim();
    const title = prompt(t("promptLinkTitle"), titleDefault)?.trim() || titleDefault;
    const point = getCanvasInsertPoint(pt);
    const id = WritingCore.newId("ln");
    const snippet = WritingEmbed.buildEmbedSnippet("link", {
      id,
      url,
      title,
      x: point.x,
      y: point.y,
      w: 280,
    });
    insertSnippet(snippet);
    requestAnimationFrame(() => {
      const embed = els.preview.querySelector(`.we-embed-link[data-id="${CSS.escape(id)}"]`);
      if (embed && typeof WritingCardInteract !== "undefined") {
        WritingCardInteract.selectCard(embed);
      }
    });
  }

  async function insertTask(pt) {
    const title = prompt(t("promptTaskTitle"));
    if (!title?.trim()) return;
    const task = {
      id: WritingCore.newId("task"),
      title: title.trim(),
      status: "todo",
      priority: "normal",
      chapterId: state.currentChapterId,
      dueDate: null,
      createdAt: WritingCore.todayStr(),
    };
    state.tasks.tasks.push(task);
    await ProjectLoader.saveWritingTasks(folder, state.activeBookId, state.tasks);
    renderTasks();
    const point = getCanvasInsertPoint(pt);
    const snippet = WritingEmbed.buildEmbedSnippet("task", {
      id: task.id,
      title: task.title,
      x: point.x,
      y: point.y,
      w: 280,
    });
    insertSnippet(snippet);
  }

  async function createTaskFromSidebar() {
    const title = prompt(t("promptTaskTitle"));
    if (!title?.trim()) return;
    const task = {
      id: WritingCore.newId("task"),
      title: title.trim(),
      status: "todo",
      priority: "normal",
      chapterId: state.currentChapterId,
      dueDate: null,
      createdAt: WritingCore.todayStr(),
    };
    state.tasks.tasks.push(task);
    await ProjectLoader.saveWritingTasks(folder, state.activeBookId, state.tasks);
    renderTasks();
  }

  async function toggleTaskFromEmbed(taskId) {
    const task = state.tasks.tasks.find((x) => x.id === taskId);
    if (!task) return;
    task.status = task.status === "done" ? "todo" : "done";
    await ProjectLoader.saveWritingTasks(folder, state.activeBookId, state.tasks);
    renderTasks();
    const checkbox = els.preview.querySelector(`[data-embed="task"][data-id="${taskId}"] input`);
    if (checkbox) checkbox.checked = task.status === "done";
  }

  function exportChapter() {
    if (!state.currentChapterId) return;
    syncPreviewToSource();
    const ch = state.book?.chapters?.find((c) => c.id === state.currentChapterId);
    const name = (ch?.title || "page").replace(/[<>:"/\\|?*]/g, "_");
    const blob = new Blob([els.editor.value], { type: "text/markdown;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${name}.md`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function toggleFocus() {
    state.focusMode = !state.focusMode;
    els.app.classList.toggle("we-focus", state.focusMode);
    els.btnFocus.textContent = state.focusMode ? t("header.exitFocus") : t("header.focus");
  }

  function applyLabels() {
    if (typeof StudioLocale === "undefined") return;
    StudioLocale.syncActiveLocale();
    StudioLocale.applyDomLabels();
    els.btnToggleSource.textContent = state.sourceVisible
      ? t("preview.hideSource")
      : t("preview.showSource");
    renderSidebar();
    renderTasks();
    updatePreview();
    if (typeof WritingCanvasSearch !== "undefined") WritingCanvasSearch.refreshLabels();
  }

  function bindEvents() {
    els.btnBack.href = `game-hub.html?game=${encodeURIComponent(game.id)}`;
    els.btnBack.textContent = "‹";
    els.btnBack.removeAttribute("data-writing-return");
    if (typeof WritingReturn !== "undefined") {
      WritingReturn.clearReturnLabel(els.btnBack);
    }
    els.editor.addEventListener("input", onSourceInput);
    els.preview.addEventListener("input", onPreviewInput);
    els.btnToggleSource.addEventListener("click", toggleSource);
    els.btnUndo.addEventListener("click", undo);
    els.btnRedo.addEventListener("click", redo);
    els.btnSaveDisk.addEventListener("click", () => saveToDisk(false).catch((e) => alert(e.message)));
    els.btnReloadDisk.addEventListener("click", async () => {
      if (!confirm(t("reloadConfirm"))) return;
      localStorage.removeItem(draftKey(state.currentChapterId));
      await loadChapter(state.currentChapterId);
    });
    els.btnExport.addEventListener("click", exportChapter);
    els.btnFocus.addEventListener("click", toggleFocus);
    els.btnNewBook.addEventListener("click", createBook);
    els.btnNewChapter.addEventListener("click", createChapter);
    els.btnNewTask.addEventListener("click", createTaskFromSidebar);
    els.selStatus.addEventListener("change", () => applyStatusToEditor(els.selStatus.value));

    bindSectionBar();
    bindCanvasContextMenu();
    bindCanvasKeyActions();
    bindCanvasDblClick();
    trackCanvasPointer();
    initFormatToolbar();
    bindInsertToolbar();
    initCanvasSearch();

    els.fileImage.addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      const pt = pendingInsertPoint;
      pendingInsertPoint = null;
      if (file) insertImage(file, pt).catch((err) => alert(err.message));
      e.target.value = "";
    });
    els.fileAudio.addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      const pt = pendingInsertPoint;
      pendingInsertPoint = null;
      if (file) insertAudio(file, pt).catch((err) => alert(err.message));
      e.target.value = "";
    });

    window.addEventListener("keydown", (e) => {
      if (e.ctrlKey && e.key === "z") {
        if (typeof WritingFormat !== "undefined" && WritingFormat.isEditable(document.activeElement)) {
          return;
        }
        e.preventDefault();
        undo();
      }
      if (e.ctrlKey && e.key === "y") {
        if (typeof WritingFormat !== "undefined" && WritingFormat.isEditable(document.activeElement)) {
          return;
        }
        e.preventDefault();
        redo();
      }
      if (e.ctrlKey && e.key === "s") {
        e.preventDefault();
        saveToDisk(false).catch((err) => alert(err.message));
      }
    });

    window.addEventListener("storage", (e) => {
      if (e.key === "vn_script_locale") applyLabels();
    });

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState !== "visible") return;
      refreshResourcesPreview().catch(() => {});
    });
  }

  async function init() {
    game = GameStore.resolveGame(params.get("game"));
    if (!game) {
      document.body.innerHTML = `<p style="padding:20px;color:#8a9aaa">${t("gameNotFound")}</p>`;
      return;
    }
    GameStore.setNavGame(game);
    folder = game.folder || game.name;

    const serverOk = await ProjectLoader.isServerMode();
    if (!serverOk) {
      document.body.innerHTML = `<p style="padding:20px;color:#8a9aaa">${t("needServer")}</p>`;
      return;
    }

    applyLabels();
    bindEvents();
    await loadOverview();

    if (typeof StudioModuleTabs !== "undefined") {
      StudioModuleTabs.setUnsavedChecker(() => !!(state.dirty || state.unsavedOnDisk));
    }
  }

  init().catch((e) => {
    console.error(e);
    alert(e.message);
  });
})();
