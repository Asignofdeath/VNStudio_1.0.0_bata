(function () {
  "use strict";

  const NODE_TYPES = {
    start: { color: "#888", system: true },
    end: { color: "#888", system: true },
    script: { color: "#c47a5a", w: 160, h: 72 },
    branch: { color: "#7a6ac4", w: 160, h: 72 },
    sticky: { color: "#b8a848", w: 160, h: 56 },
  };

  const params = new URLSearchParams(location.search);
  let game = null;
  let gameId = params.get("game") || "default";
  let pendingNodeId = params.get("node") || null;
  let storageKey = `vn_flow_${gameId}`;

  const els = {
    container: document.getElementById("canvas-container"),
    gridCanvas: document.getElementById("grid-canvas"),
    nodesLayer: document.getElementById("nodes-layer"),
    connLayer: document.getElementById("connections-layer"),
    flowStats: document.getElementById("flow-stats"),
    zoomLevel: document.getElementById("zoom-level"),
    editModal: document.getElementById("edit-modal"),
    modalBackdrop: document.getElementById("modal-backdrop"),
    panelClose: document.getElementById("panel-close"),
    panelHeading: document.getElementById("panel-heading"),
    panelContent: document.getElementById("panel-content"),
    flowTitle: document.getElementById("flow-title"),
    btnBack: document.getElementById("btn-back"),
    btnFit: document.getElementById("btn-fit"),
    btnReset: document.getElementById("btn-reset-view"),
    canvasMenu: document.getElementById("canvas-menu"),
    nodeMenu: document.getElementById("node-menu"),
    chainSidebarEmpty: document.getElementById("chain-sidebar-empty"),
    chainSidebarList: document.getElementById("chain-sidebar-list"),
    flowSidebar: document.getElementById("flow-sidebar"),
    btnSidebarToggle: document.getElementById("btn-sidebar-toggle"),
    modalCreateChain: document.getElementById("modal-create-chain"),
    modalDeleteChain: document.getElementById("modal-delete-chain"),
    modalRenameChain: document.getElementById("modal-rename-chain"),
    chainNameInput: document.getElementById("chain-name-input"),
    chainCreatePreview: document.getElementById("chain-create-preview"),
    chainCreateConfirm: document.getElementById("chain-create-confirm"),
    chainDeleteText: document.getElementById("chain-delete-text"),
    chainDeleteCascade: document.getElementById("chain-delete-cascade"),
    chainDeleteCascadeLabel: document.getElementById("chain-delete-cascade-label"),
    chainDeleteConfirm: document.getElementById("chain-delete-confirm"),
    chainRenameInput: document.getElementById("chain-rename-input"),
    chainRenameConfirm: document.getElementById("chain-rename-confirm"),
  };

  function t(key, vars) {
    if (typeof StudioLocale === "undefined") return "";
    const path = key.startsWith("flow.") ? key : `flow.${key}`;
    return StudioLocale.getText(path, vars);
  }

  function listSep() {
    const locale = typeof StudioLocale !== "undefined" ? StudioLocale.getActiveLocale() : "zh";
    return locale === "en" ? ", " : "、";
  }

  function getTypeDef(type) {
    const base = NODE_TYPES[type] || NODE_TYPES.script;
    return { ...base, label: t(`nodeTypes.${type}`) || t("nodeTypes.generic") };
  }

  function branchInTag(index) {
    return t("branchTag.in", { letter: branchLetter(index) });
  }

  function branchOutTag(index) {
    return t("branchTag.out", { letter: branchLetter(index) });
  }

  function isOutBranchTag(tag) {
    return /^出/.test(tag) || /^Out /i.test(tag);
  }

  function applyFlowLabels() {
    if (typeof StudioLocale === "undefined") return;
    StudioLocale.syncActiveLocale();
    if (typeof ScriptCommands !== "undefined") {
      ScriptCommands.setActiveLocale(StudioLocale.getActiveLocale());
    }
    StudioLocale.applyDomLabels();
    if (game) {
      document.title = t("pageTitle", { name: game.name });
      els.flowTitle.textContent = t("pageTitle", { name: game.name });
    } else {
      document.title = t("documentTitle");
    }
    updateStats();
    renderAllNodes();
    renderConnections();
    renderChainSidebar();
    updateSidebarToggleLabel();
    if (state.editingNodeId) {
      const node = getNode(state.editingNodeId);
      if (node) renderNodePanel(node);
    }
  }

  function bindLocaleSync() {
    window.addEventListener("storage", (e) => {
      if (e.key !== "vn_script_locale") return;
      applyFlowLabels();
    });
  }

  const state = {
    nodes: [],
    connections: [],
    storyChains: [],
    activeChainId: null,
    selectedNodeId: null,
    selectedConnId: null,
    editingNodeId: null,
    draggingNode: null,
    connecting: null,
    menuAt: null,
  };

  // 故事链弹窗暂存
  let pendingChainStartId = null;
  let pendingDeleteChainId = null;
  let pendingRenameChainId = null;
  let nodeMenuNodeId = null;

  let canvas;
  let saveTimer = null;
  let serverMode = false;
  let saveErrorShown = false;
  let scriptDefaults = [];
  let keyVariables = [];
  let declaredVariables = [];

  function declaredVarNames() {
    return declaredVariables.map((v) => String(v.name || "").trim()).filter(Boolean);
  }

  function resolveWhenTarget(rule, fromEl) {
    let when = rule.when;
    const chain = [];
    let el = fromEl.closest(".flow-branch-logic-item");
    while (el) {
      chain.unshift(Number(el.dataset.itemIndex));
      el = el.parentElement?.closest(".flow-branch-logic-item");
    }
    for (const idx of chain) {
      when = when?.items?.[idx];
    }
    return when;
  }

  function escapeHtml(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function uid() {
    return `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  }

  function getNode(id) {
    return state.nodes.find((n) => n.id === id);
  }

  function defaultGraph() {
    return FlowGraphCore.defaultGraph();
  }

  function sanitizeGraph(data) {
    return FlowGraphCore.normalizeGraphPayload(data);
  }

  function loadGraphFromLocalStorage() {
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return defaultGraph();
      return sanitizeGraph(JSON.parse(raw));
    } catch {
      return defaultGraph();
    }
  }

  function cacheGraphLocally(graph) {
    localStorage.setItem(storageKey, JSON.stringify(graph));
  }

  let needsGraphCleanup = false;

  async function loadGraphForGame() {
    const folder = game?.folder;
    if (!folder) return loadGraphFromLocalStorage();

    try {
      const result = await ProjectLoader.getFlow(folder);
      if (result?.graph) {
        let graph = sanitizeGraph(result.graph);
        if (!result.exists) {
          const local = loadGraphFromLocalStorage();
          if (FlowGraphCore.graphHasUserContent(local)) {
            graph = local;
            if (serverMode) {
              try {
                await ProjectLoader.saveFlow(folder, graph);
              } catch (e) {
                console.warn("[flow] localStorage 迁移上传失败:", e);
              }
            }
          }
        }
        cacheGraphLocally(graph);
        return graph;
      }
    } catch (e) {
      console.warn("[flow] 读取 flow.json 失败，回退 localStorage:", e);
    }

    return loadGraphFromLocalStorage();
  }

  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      persistGraph();
    }, 400);
  }

  async function persistGraph() {
    if (!canvas) return;

    const data = sanitizeGraph({
      nodes: state.nodes,
      connections: state.connections,
      storyChains: state.storyChains,
      viewport: canvas.getViewport(),
    });
    cacheGraphLocally(data);

    const folder = game?.folder;
    if (!folder || !serverMode) return;

    try {
      await ProjectLoader.saveFlow(folder, data);
      saveErrorShown = false;
    } catch (e) {
      console.warn("[flow] 写入 flow.json 失败:", e);
      if (!saveErrorShown) {
        saveErrorShown = true;
        console.warn("[flow] 导图已缓存于浏览器，请确认 studio-server 已启动");
      }
    }
  }

  function updateStats() {
    if (els.flowStats) {
      els.flowStats.textContent = t("stats", {
        nodes: state.nodes.length,
        connections: state.connections.length,
      });
    }
  }

  function updateZoomLabel(vp) {
    els.zoomLevel.textContent = `${Math.round((vp?.scale ?? 1) * 100)}%`;
  }

  function nodeSize(node) {
    if (node.systemNode) return { w: 100, h: 40 };
    const def = NODE_TYPES[node.type] || NODE_TYPES.script;
    return { w: def.w, h: def.h };
  }

  const SNAP_DISTANCE = 20;
  const ANCHOR_SIDES = ["top", "right", "bottom", "left"];

  function anchorTitle(side) {
    return t(`anchors.${side}`);
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function isStartNode(nodeId) {
    return nodeId === "__start__";
  }

  function isEndNode(nodeId) {
    return nodeId === "__end__";
  }

  function isStickyNode(node) {
    return node?.type === "sticky";
  }

  function normalizeConnection(conn) {
    return {
      ...conn,
      fromSide: conn.fromSide || "right",
      toSide: conn.toSide || "left",
    };
  }

  function isBranchNode(node) {
    return BranchCore.isBranchNode(node);
  }

  function connectionType(conn) {
    return BranchCore.connectionType(conn);
  }

  function isRouteConnection(conn) {
    return BranchCore.isRouteConnection(conn);
  }

  function getNodePortInfo(nodeId) {
    let lockedIn = null;
    let lockedOut = null;
    let inNormalCount = 0;
    let inJumpCount = 0;
    let inRouteCount = 0;
    let outNormalCount = 0;
    let outRouteCount = 0;
    const nid = String(nodeId);

    for (const raw of state.connections) {
      const c = normalizeConnection(raw);
      const cType = connectionType(c);
      if (String(c.toNodeId) === nid) {
        if (!lockedIn) lockedIn = c.toSide;
        if (cType === "normal") inNormalCount++;
        else if (isJumpConnection(c)) inJumpCount++;
        else if (cType === "route") inRouteCount++;
      }
      if (String(c.fromNodeId) === nid) {
        if (!lockedOut) lockedOut = c.fromSide;
        if (cType === "normal") outNormalCount++;
        else if (cType === "route") outRouteCount++;
      }
    }

    return {
      lockedIn,
      lockedOut,
      inNormalCount,
      inJumpCount,
      inRouteCount,
      outNormalCount,
      outRouteCount,
    };
  }

  function getVisibleAnchors(nodeId) {
    const node = getNode(nodeId);
    if (!node || isStickyNode(node)) return [];

    const info = getNodePortInfo(nodeId);
    if (isStartNode(nodeId)) return info.lockedOut ? [info.lockedOut] : ANCHOR_SIDES;
    if (isEndNode(nodeId)) return info.lockedIn ? [info.lockedIn] : ANCHOR_SIDES;
    if (info.lockedIn && info.lockedOut) {
      return [...new Set([info.lockedIn, info.lockedOut])];
    }
    return ANCHOR_SIDES;
  }

  function canStartConnectionFrom(nodeId, side) {
    const node = getNode(nodeId);
    if (!node || isStickyNode(node) || isEndNode(nodeId)) return false;

    const info = getNodePortInfo(nodeId);
    if (info.lockedOut && info.lockedOut !== side) return false;
    if (info.lockedIn && info.lockedIn === side) return false;
    if (isBranchNode(node)) return true;
    if (isStartNode(nodeId)) return info.outNormalCount < 1;
    return info.outNormalCount < 1;
  }

  function canAcceptConnectionAt(nodeId, side, fromNodeId, connType = "normal") {
    const node = getNode(nodeId);
    if (!node || isStickyNode(node) || isStartNode(nodeId)) return false;
    if (String(nodeId) === String(fromNodeId)) return false;

    const info = getNodePortInfo(nodeId);
    if (info.lockedIn && info.lockedIn !== side) return false;
    if (info.lockedOut && info.lockedOut === side) return false;

    if (isBranchNode(node)) {
      return connType === "normal" || connType === "route";
    }

    if (connType === "route") {
      if (isBranchNode(node)) return true;
      return (node.type === "script" || isEndNode(nodeId)) && info.inRouteCount < 1;
    }

    if (isEndNode(nodeId)) return true;
    if (connType === "normal") return info.inNormalCount < 1;
    return true;
  }

  function refreshNodeAnchors(nodeId) {
    if (!nodeId) return;
    const nodeEl = els.nodesLayer.querySelector(`[data-id="${nodeId}"]`);
    if (!nodeEl) return;

    const visible = new Set(getVisibleAnchors(nodeId));
    nodeEl.querySelectorAll(".flow-anchor").forEach((anchor) => {
      anchor.classList.toggle("flow-anchor-hidden", !visible.has(anchor.dataset.side));
    });
  }

  function refreshAllNodeAnchors() {
    state.nodes.forEach((n) => refreshNodeAnchors(n.id));
  }

  function anchorPoint(node, side) {
    const el = els.nodesLayer.querySelector(`[data-id="${node.id}"]`);
    const fallback = nodeSize(node);
    const w = el ? el.offsetWidth : fallback.w;
    const h = el ? el.offsetHeight : fallback.h;

    if (side === "top") return { x: node.x + w / 2, y: node.y };
    if (side === "bottom") return { x: node.x + w / 2, y: node.y + h };
    if (side === "left") return { x: node.x, y: node.y + h / 2 };
    return { x: node.x + w, y: node.y + h / 2 };
  }

  function findEdgeSnapTarget(worldX, worldY, excludeNodeId, connType = "normal") {
    let best = null;

    for (const node of state.nodes) {
      if (String(node.id) === String(excludeNodeId) || isStickyNode(node)) continue;

      const el = els.nodesLayer.querySelector(`[data-id="${node.id}"]`);
      const fallback = nodeSize(node);
      const w = el ? el.offsetWidth : fallback.w;
      const h = el ? el.offsetHeight : fallback.h;
      const left = node.x;
      const right = node.x + w;
      const top = node.y;
      const bottom = node.y + h;
      const sd = SNAP_DISTANCE;

      if (worldX < left - sd || worldX > right + sd || worldY < top - sd || worldY > bottom + sd) {
        continue;
      }

      const candidates = [
        { side: "top", point: { x: clamp(worldX, left, right), y: top } },
        { side: "right", point: { x: right, y: clamp(worldY, top, bottom) } },
        { side: "bottom", point: { x: clamp(worldX, left, right), y: bottom } },
        { side: "left", point: { x: left, y: clamp(worldY, top, bottom) } },
      ];

      for (const { side, point } of candidates) {
        if (!canAcceptConnectionAt(node.id, side, excludeNodeId, connType)) continue;
        const distance = Math.hypot(point.x - worldX, point.y - worldY);
        if (distance > sd) continue;
        if (!best || distance < best.distance) {
          best = { nodeId: node.id, side, point, distance };
        }
      }
    }

    return best;
  }

  function appendNodeAnchors(el, node) {
    if (isStickyNode(node)) return;

    for (const side of ANCHOR_SIDES) {
      const anchor = document.createElement("div");
      anchor.className = "flow-anchor";
      anchor.dataset.side = side;
      anchor.dataset.nodeId = node.id;
      anchor.title = anchorTitle(side);
      anchor.addEventListener("mousedown", (e) => {
        e.stopPropagation();
        e.preventDefault();
        startConnect(node.id, side, e);
      });
      el.appendChild(anchor);
    }

    refreshNodeAnchors(node.id);
  }

  function getNodeRect(node) {
    const el = els.nodesLayer.querySelector(`[data-id="${node.id}"]`);
    const fallback = nodeSize(node);
    const w = el ? el.offsetWidth : fallback.w;
    const h = el ? el.offsetHeight : fallback.h;
    return { left: node.x, top: node.y, right: node.x + w, bottom: node.y + h };
  }

  function getObstacles() {
    return FlowRouter.collectObstacles(state.nodes.map(getNodeRect));
  }

  function isJumpConnection(conn) {
    return conn?.type === "jump";
  }

  function lineKindForConnection(conn) {
    if (isJumpConnection(conn)) return "jump";
    if (isRouteConnection(conn)) return "route";
    return "normal";
  }

  function buildConnectionPoints(from, to, conn) {
    const kind = lineKindForConnection(conn);
    const normalized = normalizeConnection(conn);
    const start = anchorPoint(from, normalized.fromSide);
    const end = anchorPoint(to, normalized.toSide);
    if (kind === "jump") {
      return {
        pathD: FlowRouter.buildBezierPathD(
          start,
          end,
          normalized.fromSide,
          normalized.toSide,
        ),
      };
    }
    if (kind === "route") {
      return {
        points: FlowRouter.buildStraightPoints(start, end),
      };
    }
    return {
      points: FlowRouter.buildManhattanPath(
        start,
        end,
        normalized.fromSide,
        normalized.toSide,
        getObstacles(),
      ),
    };
  }

  function appendConnectionPath(parent, route, className, connId, lineKind) {
    const d = route.pathD || FlowRouter.buildPathD(route.points);
    if (!d) return null;

    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", d);
    path.setAttribute("class", className);
    path.setAttribute("marker-end", `url(#arrow-${lineKind})`);
    if (connId) {
      path.dataset.id = connId;
      path.style.pointerEvents = "stroke";
    }
    parent.appendChild(path);
    return path;
  }

  function buildPreviewPoints(fromNode, fromSide, worldPoint, toSide = null, connType = "normal") {
    const start = anchorPoint(fromNode, fromSide);
    if (connType === "route") {
      return { points: FlowRouter.buildStraightPoints(start, worldPoint) };
    }
    return {
      points: FlowRouter.buildManhattanPath(
        start,
        worldPoint,
        fromSide,
        toSide,
        getObstacles(),
      ),
    };
  }

  function isCanvasBlankTarget(target) {
    return (
      target === els.container ||
      target === els.gridCanvas ||
      target === els.connLayer ||
      target.classList?.contains("flow-connections-layer")
    );
  }

  function updateNodeSelectionClass(prevId, nextId) {
    if (prevId) {
      els.nodesLayer.querySelector(`[data-id="${prevId}"]`)?.classList.remove("selected");
    }
    if (nextId) {
      els.nodesLayer.querySelector(`[data-id="${nextId}"]`)?.classList.add("selected");
    }
  }

  function closeCanvasMenu() {
    els.canvasMenu.hidden = true;
    state.menuAt = null;
  }

  function closeNodeMenu() {
    if (els.nodeMenu) els.nodeMenu.hidden = true;
    nodeMenuNodeId = null;
  }

  function openNodeMenu(clientX, clientY, node) {
    if (!els.nodeMenu || !node) return;
    closeCanvasMenu();
    nodeMenuNodeId = node.id;

    const items = [];
    if (!node.systemNode) {
      items.push(`<button type="button" class="flow-context-item" data-node-action="edit">${escapeHtml(t("storyChain.nodeMenu.edit"))}</button>`);
      if (node.type !== "sticky") {
        items.push(`<div class="flow-context-divider"></div>`);
      }
    }
    items.push(`<button type="button" class="flow-context-item" data-node-action="create-chain">${escapeHtml(t("storyChain.nodeMenu.createChain"))}</button>`);
    if (!node.systemNode) {
      items.push(`<div class="flow-context-divider"></div>`);
      items.push(`<button type="button" class="flow-context-item flow-context-item--danger" data-node-action="delete">${escapeHtml(t("storyChain.nodeMenu.delete"))}</button>`);
    }

    els.nodeMenu.innerHTML = items.join("");
    els.nodeMenu.hidden = false;
    els.nodeMenu.style.visibility = "hidden";
    els.nodeMenu.style.left = "0px";
    els.nodeMenu.style.top = "0px";

    const pad = 8;
    const rect = els.nodeMenu.getBoundingClientRect();
    let x = clientX;
    let y = clientY;
    if (x + rect.width + pad > window.innerWidth) x = window.innerWidth - rect.width - pad;
    if (y + rect.height + pad > window.innerHeight) y = window.innerHeight - rect.height - pad;

    els.nodeMenu.style.left = `${Math.max(pad, x)}px`;
    els.nodeMenu.style.top = `${Math.max(pad, y)}px`;
    els.nodeMenu.style.visibility = "";
  }

  // ============================================================
  // 故事链（编辑器分组，不参与运行时）
  // ============================================================

  function getChainById(chainId) {
    return state.storyChains.find((c) => String(c.id) === String(chainId));
  }

  // 故事链侧栏收起状态（仅 UI，不入 flow.json）
  const SIDEBAR_COLLAPSED_KEY = "vn_flow_chain_sidebar_collapsed";

  function isSidebarCollapsed() {
    return !!els.flowSidebar?.classList.contains("is-collapsed");
  }

  function updateSidebarToggleLabel() {
    if (!els.btnSidebarToggle) return;
    const collapsed = isSidebarCollapsed();
    els.btnSidebarToggle.setAttribute("aria-expanded", collapsed ? "false" : "true");
    els.btnSidebarToggle.textContent = collapsed ? "›" : "‹";
    els.btnSidebarToggle.title = collapsed
      ? t("storyChain.sidebarExpand")
      : t("storyChain.sidebarCollapse");
  }

  function setSidebarCollapsed(collapsed) {
    if (!els.flowSidebar) return;
    els.flowSidebar.classList.toggle("is-collapsed", collapsed);
    updateSidebarToggleLabel();
    try {
      localStorage.setItem(SIDEBAR_COLLAPSED_KEY, collapsed ? "1" : "0");
    } catch (_) {
      /* ignore */
    }
  }

  function bindSidebarToggle() {
    let collapsed = false;
    try {
      collapsed = localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "1";
    } catch (_) {
      /* ignore */
    }
    setSidebarCollapsed(collapsed);
    els.btnSidebarToggle?.addEventListener("click", () => {
      setSidebarCollapsed(!isSidebarCollapsed());
    });
  }

  function renderChainSidebar() {
    if (!els.chainSidebarEmpty || !els.chainSidebarList) return;

    if (!state.storyChains.length) {
      els.chainSidebarEmpty.style.display = "";
      els.chainSidebarList.hidden = true;
      els.chainSidebarList.innerHTML = "";
      return;
    }

    els.chainSidebarEmpty.style.display = "none";
    els.chainSidebarList.hidden = false;

    const sorted = StoryChainCore.sortChainsForDisplay(state.storyChains);
    els.chainSidebarList.innerHTML = sorted
      .map((chain) => {
        const isActive = String(state.activeChainId) === String(chain.id);
        return `
          <div class="flow-chain-card${isActive ? " active" : ""}" data-chain-id="${escapeHtml(String(chain.id))}">
            <div class="flow-chain-name-row">
              ${chain.isMainChain ? `<span class="flow-chain-main-tag">${escapeHtml(t("storyChain.mainTag"))}</span>` : ""}
              <div class="flow-chain-name">${escapeHtml(chain.name)}</div>
            </div>
            <div class="flow-chain-stats">
              <span><span class="flow-chain-stat-num">${chain.nodeIds.length}</span> ${escapeHtml(t("storyChain.nodeUnit"))}</span>
              <span><span class="flow-chain-stat-num">${chain.connIds.length}</span> ${escapeHtml(t("storyChain.connUnit"))}</span>
            </div>
            <div class="flow-chain-actions">
              <button type="button" class="flow-chain-action-btn" data-chain-action="rename">${escapeHtml(t("storyChain.rename"))}</button>
              <button type="button" class="flow-chain-action-btn flow-chain-action-btn--danger" data-chain-action="delete">${escapeHtml(t("storyChain.delete"))}</button>
            </div>
          </div>`;
      })
      .join("");
  }

  function applyChainHighlight() {
    const chain = state.activeChainId ? getChainById(state.activeChainId) : null;
    const nodeSet = chain ? new Set(chain.nodeIds.map(String)) : null;
    const connSet = chain ? new Set(chain.connIds.map(String)) : null;

    els.nodesLayer.classList.toggle("flow-highlight-mode", !!chain);
    els.connLayer.classList.toggle("flow-highlight-mode", !!chain);

    els.nodesLayer.querySelectorAll(".flow-node").forEach((el) => {
      el.classList.toggle("flow-in-chain", !!(nodeSet && nodeSet.has(el.dataset.id)));
    });

    els.connLayer.querySelectorAll("path[data-id]").forEach((el) => {
      el.classList.toggle("flow-conn-in-chain", !!(connSet && connSet.has(el.dataset.id)));
    });
  }

  function clearChainHighlight() {
    state.activeChainId = null;
    applyChainHighlight();
    renderChainSidebar();
  }

  function focusOnChain(chain) {
    if (!chain || !canvas) return;
    const bounds = StoryChainCore.chainBounds(chain, state.nodes, nodeSize);
    if (bounds) canvas.fitBounds(bounds, 80);
  }

  function highlightChain(chainId) {
    const chain = getChainById(chainId);
    if (!chain) {
      clearChainHighlight();
      return;
    }
    if (String(state.activeChainId) === String(chainId)) {
      clearChainHighlight();
      return;
    }
    state.activeChainId = chainId;
    applyChainHighlight();
    renderChainSidebar();
    focusOnChain(chain);
  }

  function openCreateChainModal(startNode) {
    if (!startNode || !els.modalCreateChain) return;
    const preview = StoryChainCore.collectConnectedNodes(
      startNode.id,
      state.nodes,
      state.connections,
    );
    pendingChainStartId = startNode.id;
    if (els.chainCreatePreview) {
      els.chainCreatePreview.textContent = t("storyChain.createPreview", {
        nodes: preview.nodeIds.size,
        conns: preview.connIds.size,
      });
    }
    if (els.chainNameInput) {
      els.chainNameInput.value = "";
    }
    els.modalCreateChain.hidden = false;
    els.chainNameInput?.focus();
  }

  function closeCreateChainModal() {
    if (els.modalCreateChain) els.modalCreateChain.hidden = true;
    pendingChainStartId = null;
  }

  function confirmCreateChain() {
    if (!pendingChainStartId) {
      closeCreateChainModal();
      return;
    }
    const name = els.chainNameInput?.value ?? "";
    const result = StoryChainCore.buildChainFromNode(
      name,
      pendingChainStartId,
      state.nodes,
      state.connections,
      state.storyChains,
    );
    if (!result.ok) {
      if (result.conflict) {
        alert(t("storyChain.conflict", { name: result.conflict.name }));
      }
      closeCreateChainModal();
      return;
    }
    state.storyChains.push(result.chain);
    closeCreateChainModal();
    scheduleSave();
    renderChainSidebar();
    highlightChain(result.chain.id);
  }

  function openDeleteChainModal(chainId) {
    const chain = getChainById(chainId);
    if (!chain || !els.modalDeleteChain) return;
    pendingDeleteChainId = chainId;
    const deletableCount = chain.nodeIds.filter((id) => !StoryChainCore.isSystemNodeId(id)).length;
    if (els.chainDeleteText) {
      els.chainDeleteText.textContent = t("storyChain.deletePrompt", { name: chain.name });
    }
    if (els.chainDeleteCascade) els.chainDeleteCascade.checked = false;
    if (els.chainDeleteCascadeLabel) {
      els.chainDeleteCascadeLabel.textContent = t("storyChain.deleteCascade", { count: deletableCount });
    }
    els.modalDeleteChain.hidden = false;
  }

  function closeDeleteChainModal() {
    if (els.modalDeleteChain) els.modalDeleteChain.hidden = true;
    pendingDeleteChainId = null;
  }

  function confirmDeleteChain() {
    if (!pendingDeleteChainId) {
      closeDeleteChainModal();
      return;
    }
    const chain = getChainById(pendingDeleteChainId);
    if (!chain) {
      closeDeleteChainModal();
      return;
    }

    const shouldCascade = !!els.chainDeleteCascade?.checked;
    const chainId = pendingDeleteChainId;
    closeDeleteChainModal();

    if (shouldCascade) {
      const nodeIdsToDelete = chain.nodeIds.filter((id) => !StoryChainCore.isSystemNodeId(id));
      for (const nodeId of nodeIdsToDelete) {
        if (!getNode(nodeId)) continue;
        deleteNode(nodeId);
      }
      if (getChainById(chainId)) {
        state.storyChains = state.storyChains.filter((c) => String(c.id) !== String(chainId));
      }
    } else {
      state.storyChains = state.storyChains.filter((c) => String(c.id) !== String(chainId));
    }

    if (String(state.activeChainId) === String(chainId)) clearChainHighlight();
    scheduleSave();
    renderChainSidebar();
  }

  function openRenameChainModal(chainId) {
    const chain = getChainById(chainId);
    if (!chain || !els.modalRenameChain) return;
    pendingRenameChainId = chainId;
    if (els.chainRenameInput) {
      els.chainRenameInput.value = chain.name;
      els.chainRenameInput.focus();
      els.chainRenameInput.select();
    }
    els.modalRenameChain.hidden = false;
  }

  function closeRenameChainModal() {
    if (els.modalRenameChain) els.modalRenameChain.hidden = true;
    pendingRenameChainId = null;
  }

  function confirmRenameChain() {
    if (!pendingRenameChainId) {
      closeRenameChainModal();
      return;
    }
    const chain = getChainById(pendingRenameChainId);
    const newName = els.chainRenameInput?.value?.trim() ?? "";
    if (!chain || !newName) {
      closeRenameChainModal();
      return;
    }
    chain.name = newName;
    closeRenameChainModal();
    scheduleSave();
    renderChainSidebar();
  }

  function bindStoryChainUi() {
    els.chainCreateConfirm?.addEventListener("click", confirmCreateChain);
    els.chainDeleteConfirm?.addEventListener("click", confirmDeleteChain);
    els.chainRenameConfirm?.addEventListener("click", confirmRenameChain);

    els.chainNameInput?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") confirmCreateChain();
    });
    els.chainRenameInput?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") confirmRenameChain();
    });

    document.querySelectorAll("[data-chain-modal-close]").forEach((el) => {
      el.addEventListener("click", () => {
        closeCreateChainModal();
        closeDeleteChainModal();
        closeRenameChainModal();
      });
    });

    els.chainSidebarList?.addEventListener("click", (e) => {
      const actionBtn = e.target.closest("[data-chain-action]");
      const card = e.target.closest(".flow-chain-card");
      if (!card) return;
      const chainId = card.dataset.chainId;
      if (actionBtn) {
        e.stopPropagation();
        const action = actionBtn.dataset.chainAction;
        if (action === "rename") openRenameChainModal(chainId);
        else if (action === "delete") openDeleteChainModal(chainId);
        return;
      }
      highlightChain(chainId);
    });

    els.nodeMenu?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-node-action]");
      if (!btn || !nodeMenuNodeId) return;
      const node = getNode(nodeMenuNodeId);
      closeNodeMenu();
      if (!node) return;
      const action = btn.dataset.nodeAction;
      if (action === "edit") openNodeEditor(node.id);
      else if (action === "create-chain") openCreateChainModal(node);
      else if (action === "delete") deleteNode(node.id);
    });
  }

  function openCanvasMenu(clientX, clientY) {
    els.canvasMenu.hidden = false;
    els.canvasMenu.style.visibility = "hidden";
    els.canvasMenu.style.left = "0px";
    els.canvasMenu.style.top = "0px";

    const pad = 8;
    const rect = els.canvasMenu.getBoundingClientRect();
    let x = clientX;
    let y = clientY;
    if (x + rect.width + pad > window.innerWidth) x = window.innerWidth - rect.width - pad;
    if (y + rect.height + pad > window.innerHeight) y = window.innerHeight - rect.height - pad;

    els.canvasMenu.style.left = `${Math.max(pad, x)}px`;
    els.canvasMenu.style.top = `${Math.max(pad, y)}px`;
    els.canvasMenu.style.visibility = "";
    state.menuAt = { x: clientX, y: clientY };
  }

  function branchLetter(index) {
    return String.fromCharCode(65 + index);
  }

  /** 分支节点相关连线 → 「入A」「出B」标签 */
  function buildBranchConnLabelMap() {
    const map = new Map();
    for (const node of state.nodes) {
      if (!isBranchNode(node)) continue;
      const inputs = BranchCore.listBranchInputConns(state.connections, node.id);
      const outputs = BranchCore.listBranchRouteConns(state.connections, node.id);
      inputs.forEach((c, i) => map.set(c.id, branchInTag(i)));
      outputs.forEach((c, i) => map.set(c.id, branchOutTag(i)));
    }
    return map;
  }

  function appendConnLabel(text, x, y, kind) {
    const label = document.createElementNS("http://www.w3.org/2000/svg", "text");
    label.setAttribute("x", x);
    label.setAttribute("y", y);
    label.setAttribute("text-anchor", "middle");
    label.setAttribute("dominant-baseline", "middle");
    label.setAttribute("class", `flow-conn-label flow-conn-label--${kind}`);
    label.textContent = text;
    els.connLayer.appendChild(label);
  }

  function renderConnections(preview) {
    els.connLayer.innerHTML = "";
    const defs = document.createElementNS("http://www.w3.org/2000/svg", "defs");
    defs.innerHTML = `
      <marker id="arrow-normal" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
        <path d="M 0 0 L 10 5 L 0 10 z" fill="#6a7588"/>
      </marker>
      <marker id="arrow-jump" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
        <path d="M 0 0 L 10 5 L 0 10 z" fill="#5a8ab0"/>
      </marker>
      <marker id="arrow-route" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
        <path d="M 0 0 L 10 5 L 0 10 z" fill="#9a7ac8"/>
      </marker>`;
    els.connLayer.appendChild(defs);

    const branchLabels = buildBranchConnLabelMap();

    for (const raw of state.connections) {
      const conn = normalizeConnection(raw);
      const from = getNode(conn.fromNodeId);
      const to = getNode(conn.toNodeId);
      if (!from || !to) continue;

      const kind = lineKindForConnection(conn);
      const route = buildConnectionPoints(from, to, conn);
      const path = appendConnectionPath(
        els.connLayer,
        route,
        `flow-conn-${kind}${conn.id === state.selectedConnId ? " flow-conn-selected" : ""}`,
        conn.id,
        kind,
      );
      if (!path) continue;

      path.addEventListener("mousedown", (e) => {
        e.stopPropagation();
        closeCanvasMenu();
        selectConnection(conn.id);
      });

      if (conn.caption) {
        const anchor = FlowRouter.getCaptionAnchor(path);
        const mx = anchor?.x ?? 0;
        const my = anchor?.y ?? 0;
        const text = document.createElementNS("http://www.w3.org/2000/svg", "text");
        text.setAttribute("x", mx);
        text.setAttribute("y", my);
        text.setAttribute("text-anchor", "middle");
        text.setAttribute("dominant-baseline", "middle");
        text.setAttribute("fill", "#8a9aaa");
        text.setAttribute("font-size", "11");
        text.textContent = conn.caption;
        els.connLayer.appendChild(text);
      }

      const branchTag = branchLabels.get(conn.id);
      if (branchTag) {
        const anchor = FlowRouter.getCaptionAnchor(path);
        if (anchor) {
          const tagKind = isOutBranchTag(branchTag) ? "out" : "in";
          appendConnLabel(branchTag, anchor.x, anchor.y, tagKind);
        }
      }
    }

    if (preview) {
      const previewKind = preview.connType === "route" ? "route" : "normal";
      const route = buildPreviewPoints(
        preview.fromNode,
        preview.fromSide,
        preview.to,
        preview.toSide ?? null,
        preview.connType || "normal",
      );
      appendConnectionPath(
        els.connLayer,
        route,
        `flow-conn-preview flow-conn-${previewKind}`,
        null,
        previewKind,
      );
    }

    applyChainHighlight();
  }

  function renderNode(node) {
    const existing = els.nodesLayer.querySelector(`[data-id="${node.id}"]`);
    if (existing) existing.remove();

    const typeDef = getTypeDef(node.type);
    const el = document.createElement("div");
    el.className = "flow-node";
    el.dataset.id = node.id;
    el.dataset.type = node.type;
    el.style.left = `${node.x}px`;
    el.style.top = `${node.y}px`;

    if (node.systemNode) {
      el.classList.add("flow-node--system");
      el.style.borderColor = typeDef.color;
      el.innerHTML = `<div class="flow-node-title">${escapeHtml(typeDef.label)}</div>`;
      appendNodeAnchors(el, node);
    } else if (node.type === "sticky") {
      el.style.borderColor = typeDef.color;
      el.style.background = "rgba(184, 168, 72, 0.12)";
      el.innerHTML = `
        <div class="flow-node-header">
          <span class="flow-node-type-dot" style="background:${typeDef.color}"></span>
          <span class="flow-node-title">${escapeHtml(node.title || t("node.stickyDefault"))}</span>
        </div>
        <div class="flow-node-body">${escapeHtml(node.content || "")}</div>`;
    } else {
      let sub = "";
      if (node.type === "script") {
        sub = node.config?.script || t("node.unboundScript");
      } else if (isBranchNode(node)) {
        const ins = BranchCore.listBranchInputConns(state.connections, node.id).length;
        const outs = BranchCore.listBranchRouteConns(state.connections, node.id).length;
        sub = t("node.branchIO", { ins, outs });
      }
      el.innerHTML = `
        <div class="flow-node-header">
          <span class="flow-node-type-dot" style="background:${typeDef.color}"></span>
          <span class="flow-node-title">${escapeHtml(node.title || typeDef.label)}</span>
        </div>
        <div class="flow-node-body">${escapeHtml(sub)}</div>`;
      appendNodeAnchors(el, node);
    }

    if (node.id === state.selectedNodeId) el.classList.add("selected");

    el.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;
      if (e.target.closest(".flow-anchor")) return;
      e.stopPropagation();
      closeCanvasMenu();
      closeNodeMenu();
      selectNode(node.id);
      // 起点/终点为 systemNode，但仍允许拖动位置
      startNodeDrag(node.id, e);
    });

    el.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      e.stopPropagation();
      closeCanvasMenu();
      selectNode(node.id);
      openNodeMenu(e.clientX, e.clientY, node);
    });

    els.nodesLayer.appendChild(el);
  }

  function renderAllNodes() {
    els.nodesLayer.innerHTML = "";
    state.nodes.forEach(renderNode);
    applyChainHighlight();
  }

  function selectNode(id) {
    if (state.selectedConnId) {
      state.selectedConnId = null;
      renderConnections();
    }
    const prevId = state.selectedNodeId;
    if (prevId === id) return;
    state.selectedNodeId = id;
    updateNodeSelectionClass(prevId, id);
    refreshNodeAnchors(prevId);
    refreshNodeAnchors(id);
  }

  function focusNodeFromLink(nodeId) {
    if (!nodeId || !canvas) return;
    const node = getNode(nodeId);
    if (!node) return;
    selectNode(nodeId);
    const size = nodeSize(node);
    canvas.fitBounds(
      {
        minX: node.x,
        minY: node.y,
        maxX: node.x + size.w,
        maxY: node.y + size.h,
      },
      120,
    );
    const el = els.nodesLayer.querySelector(`[data-id="${CSS.escape(nodeId)}"]`);
    if (el) {
      el.classList.add("flow-node--highlighted");
      window.setTimeout(() => el.classList.remove("flow-node--highlighted"), 2500);
    }
  }

  function selectConnection(id) {
    const prevNode = state.selectedNodeId;
    state.selectedConnId = id;
    state.selectedNodeId = null;
    updateNodeSelectionClass(prevNode, null);
    closeNodeEditor();
    closeCanvasMenu();
    renderConnections();
  }

  function clearSelection() {
    const prevNode = state.selectedNodeId;
    state.selectedNodeId = null;
    state.selectedConnId = null;
    updateNodeSelectionClass(prevNode, null);
    closeNodeEditor();
    renderConnections();
  }

  function openNodeEditor(id) {
    const node = getNode(id);
    if (!node || node.systemNode) return;

    closeCanvasMenu();
    state.editingNodeId = id;

    if (state.selectedConnId) {
      state.selectedConnId = null;
      renderConnections();
    }
    const prevNode = state.selectedNodeId;
    state.selectedNodeId = id;
    if (prevNode !== id) updateNodeSelectionClass(prevNode, id);

    renderNodePanel(node);
    els.editModal.hidden = false;
  }

  function closeNodeEditor() {
    if (!state.editingNodeId) return;
    state.editingNodeId = null;
    els.editModal.hidden = true;
    els.panelContent.innerHTML = "";
  }

  function renderNodePanel(node) {
    const typeDef = getTypeDef(node.type);
    els.panelHeading.textContent = t("modal.editNodeType", { type: typeDef.label });

    let extra = "";
    if (node.type === "script") {
      node._syncBinding = FlowGraphCore.scriptBinding(node);
      const binding = node.config?.script || "";
      const scripts = ScriptFlowSync.readScriptList(gameId, scriptDefaults);
      const names =
        binding && !scripts.includes(binding) ? [binding, ...scripts] : scripts;
      const options = names
        .map(
          (name) =>
            `<option value="${escapeHtml(name)}"${name === binding ? " selected" : ""}>${escapeHtml(name)}</option>`,
        )
        .join("");
      extra = `
        <label>${escapeHtml(t("panel.bindScript"))}</label>
        <select id="panel-script">${options}</select>
        <p class="flow-panel-hint">${escapeHtml(t("panel.bindScriptHint"))}</p>`;
    } else if (node.type === "sticky") {
      extra = `
        <label>${escapeHtml(t("panel.stickyContent"))}</label>
        <textarea id="panel-content-text" rows="4">${escapeHtml(node.content || "")}</textarea>`;
    } else if (isBranchNode(node)) {
      extra = renderBranchPanelContent(node);
    }

    els.panelContent.innerHTML = `
      <label>${escapeHtml(t("panel.title"))}</label>
      <input type="text" id="panel-title" value="${escapeHtml(node.title || "")}">
      ${extra}
      <button type="button" class="flow-panel-delete" id="panel-delete-node">${escapeHtml(t("panel.deleteNode"))}</button>`;

    document.getElementById("panel-title").oninput = (e) => {
      node.title = e.target.value;
      scheduleSave();
      renderNode(node);
    };

    const scriptEl = document.getElementById("panel-script");
    if (scriptEl) {
      scriptEl.onchange = (e) => {
        const newName = e.target.value.trim();
        const oldName = node._syncBinding ?? FlowGraphCore.scriptBinding(node);
        node._syncBinding = newName;
        node.config = { ...node.config, script: newName };
        if (newName) node.title = newName;
        scheduleSave();
        renderNode(node);
        ScriptFlowSync.onNodeBindingChanged(gameId, game?.folder, oldName, newName);
      };
    }

    const contentEl = document.getElementById("panel-content-text");
    if (contentEl) {
      contentEl.oninput = (e) => {
        node.content = e.target.value;
        scheduleSave();
        renderNode(node);
      };
    }

    document.getElementById("panel-delete-node").onclick = () => {
      deleteNode(node.id);
      closeNodeEditor();
    };

    if (isBranchNode(node)) {
      bindBranchPanelEvents(node);
    }
  }

  function refreshOpenBranchPanel() {
    if (!state.editingNodeId) return;
    const node = getNode(state.editingNodeId);
    if (node && isBranchNode(node)) renderNodePanel(node);
  }

  function branchValidationHtml(node) {
    const warnings = BranchCore.validateBranchNode(
      node,
      state.connections,
      state.nodes,
      FlowGraphCore.scriptBinding,
      declaredVarNames(),
    );
    if (!warnings.length) {
      return `<p class="flow-branch-ok">${escapeHtml(t("panel.configOk"))}</p>`;
    }
    return warnings
      .map((w) => {
        const cls = w.level === "error" ? "flow-branch-warn--error" : "flow-branch-warn--warn";
        return `<p class="flow-branch-warn ${cls}">${escapeHtml(w.text)}</p>`;
      })
      .join("");
  }

  function keyModeOptionsHtml(when) {
    const normalized = BranchCore.normalizeWhen(when || { kind: "key", mode: "has", names: [""] });
    const count = normalized.names.filter(Boolean).length;
    const modes = BranchCore.modeOptionsForNameCount(count);
    let current = normalized.mode;
    if (!modes.some((m) => m.id === current)) current = modes[0].id;
    return modes
      .map((m) => {
        const sel = m.id === current ? " selected" : "";
        return `<option value="${m.id}"${sel}>${escapeHtml(t(`keyModes.${m.id}`) || m.label)}</option>`;
      })
      .join("");
  }

  function whenKindOptionsHtml(selectedKind) {
    return Object.values(BranchCore.WHEN_KINDS)
      .map((k) => {
        const sel = k.id === selectedKind ? " selected" : "";
        return `<option value="${k.id}"${sel}>${escapeHtml(t(`whenKinds.${k.id}`))}</option>`;
      })
      .join("");
  }

  function ruleKeyListHtml(when) {
    const w = BranchCore.normalizeWhen(when);
    const names = w.names.filter(Boolean);
    const chips = names
      .map(
        (name) => `
        <span class="flow-branch-key-chip" data-name="${escapeHtml(name)}">
          <span>${escapeHtml(name)}</span>
          <button type="button" class="flow-branch-key-remove" title="${escapeHtml(t("panel.remove"))}">×</button>
        </span>`,
      )
      .join("");

    const available = keyVariables
      .map((v) => String(v.name || "").trim())
      .filter(Boolean)
      .filter((name) => !names.includes(name));

    let addHtml = "";
    if (names.length < BranchCore.MAX_KEY_NAMES_PER_RULE) {
      if (available.length) {
        const opts = available
          .map((name) => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`)
          .join("");
        addHtml = `
          <select class="flow-branch-key-add">
            <option value="">${escapeHtml(t("panel.addKey"))}</option>
            ${opts}
          </select>`;
      } else if (!names.length) {
        addHtml = `<span class="flow-branch-key-empty">${escapeHtml(t("panel.declareKeysFirst"))}</span>`;
      }
    }

    return `
      <div class="flow-branch-key-list">
        ${chips || `<span class="flow-branch-key-empty">${escapeHtml(t("panel.noKeysSelected"))}</span>`}
        ${addHtml}
      </div>`;
  }

  function renderKeyWhenBody(when) {
    const w = BranchCore.normalizeWhen(when);
    return `
      <div class="flow-branch-key-when">
        <select class="flow-branch-rule-mode">${keyModeOptionsHtml(w)}</select>
        ${ruleKeyListHtml(w)}
      </div>`;
  }

  function renderExprWhenBody(when) {
    const w = BranchCore.normalizeWhen(when);
    const names = declaredVarNames();
    const hint = names.length
      ? t("panel.availableVars", {
          names: `${names.slice(0, 8).join(listSep())}${names.length > 8 ? "…" : ""}`,
        })
      : t("panel.declareVarsFirst");
    return `
      <div class="flow-branch-expr-when">
        <textarea class="flow-branch-expr-input" rows="2" placeholder="${escapeHtml(t("panel.exprPlaceholder"))}">${escapeHtml(w.expression || "")}</textarea>
        <p class="flow-panel-hint flow-branch-expr-hint">${escapeHtml(hint)} · ${escapeHtml(t("panel.exprOperators"))}</p>
      </div>`;
  }

  function renderLogicWhenBody(when) {
    const w = BranchCore.normalizeWhen(when);
    const itemsHtml = w.items
      .map(
        (item, i) => `
        <div class="flow-branch-logic-item" data-item-index="${i}">
          <div class="flow-branch-logic-item-head">
            <span class="flow-branch-logic-index">${i + 1}.</span>
            <select class="flow-branch-when-kind">${whenKindOptionsHtml(item.kind || "key")}</select>
            <button type="button" class="flow-branch-logic-item-del" title="${escapeHtml(t("panel.removeSubCondition"))}" ${w.items.length <= 1 ? "disabled" : ""}>×</button>
          </div>
          <div class="flow-branch-logic-item-body">${renderWhenBody(item)}</div>
        </div>`,
      )
      .join("");
    return `
      <div class="flow-branch-logic-when">
        <select class="flow-branch-logic-op">
          <option value="and"${w.op === "and" ? " selected" : ""}>${escapeHtml(t("panel.logicAll"))}</option>
          <option value="or"${w.op === "or" ? " selected" : ""}>${escapeHtml(t("panel.logicAny"))}</option>
        </select>
        <div class="flow-branch-logic-items">${itemsHtml}</div>
        <div class="flow-branch-logic-add">
          <button type="button" class="flow-branch-logic-add-key">${escapeHtml(t("panel.addKeyCondition"))}</button>
          <button type="button" class="flow-branch-logic-add-expr">${escapeHtml(t("panel.addExprCondition"))}</button>
        </div>
      </div>`;
  }

  function renderWhenBody(when) {
    const w = BranchCore.normalizeWhen(when);
    if (w.kind === "expr") return renderExprWhenBody(w);
    if (w.kind === "logic") return renderLogicWhenBody(w);
    return renderKeyWhenBody(w);
  }

  function renderRuleWhenHtml(when) {
    const w = BranchCore.normalizeWhen(when);
    return `
      <div class="flow-branch-when">
        <label class="flow-branch-when-kind-label">${escapeHtml(t("panel.whenKind"))}</label>
        <select class="flow-branch-when-kind">${whenKindOptionsHtml(w.kind)}</select>
        <div class="flow-branch-when-body">${renderWhenBody(w)}</div>
      </div>`;
  }

  function routeOptionsHtml(node, selectedId) {
    const routes = BranchCore.listBranchRouteConns(state.connections, node.id);
    const opts = [`<option value="">${escapeHtml(t("panel.notSelected"))}</option>`];
    routes.forEach((conn, i) => {
      const label = BranchCore.targetLabelForRoute(conn, state.nodes, FlowGraphCore.scriptBinding);
      const tag = branchOutTag(i);
      const sel = String(conn.id) === String(selectedId) ? " selected" : "";
      opts.push(
        `<option value="${escapeHtml(conn.id)}"${sel}>${escapeHtml(tag)} → ${escapeHtml(label)}</option>`,
      );
    });
    return opts.join("");
  }

  function keyOptionsHtml(selectedName) {
    const names = keyVariables.map((v) => String(v.name || "").trim()).filter(Boolean);
    const opts = [`<option value="">${escapeHtml(t("panel.selectKey"))}</option>`];
    for (const name of names) {
      const sel = name === selectedName ? " selected" : "";
      opts.push(`<option value="${escapeHtml(name)}"${sel}>${escapeHtml(name)}</option>`);
    }
    if (selectedName && !names.includes(selectedName)) {
      opts.push(
        `<option value="${escapeHtml(selectedName)}" selected>${escapeHtml(t("panel.undeclaredKey", { name: selectedName }))}</option>`,
      );
    }
    return opts.join("");
  }

  function renderBranchPanelContent(node) {
    BranchCore.normalizeBranchConfig(node, state.connections);
    const routes = BranchCore.listBranchRouteConns(state.connections, node.id);
    const inputs = BranchCore.listBranchInputConns(state.connections, node.id);

    let outHtml = "";
    if (!routes.length) {
      outHtml = `<p class="flow-panel-hint">${escapeHtml(t("panel.noOutRoutes"))}</p>`;
    } else {
      outHtml = routes
        .map((conn, i) => {
          const label = BranchCore.targetLabelForRoute(
            conn,
            state.nodes,
            FlowGraphCore.scriptBinding,
          );
          return `<div class="flow-branch-route-item"><span class="flow-branch-tag">${escapeHtml(branchOutTag(i))}</span>→ ${escapeHtml(label)}</div>`;
        })
        .join("");
    }

    let inHtml = "";
    if (!inputs.length) {
      inHtml = `<p class="flow-panel-hint">${escapeHtml(t("panel.noInRoutes"))}</p>`;
    } else {
      inHtml = inputs
        .map((conn, i) => {
          const letter = branchLetter(i);
          const src = BranchCore.describeBranchInputConn(
            conn,
            state.nodes,
            state.connections,
            FlowGraphCore.scriptBinding,
          );
          const badge = src.badge
            ? `<span class="flow-branch-src-badge">${escapeHtml(src.badge)}</span>`
            : "";
          const cfg = BranchCore.inputConfigFor(node, conn.id);
          const rulesHtml = (cfg.rules || [])
            .map(
              (rule, ri) => `
              <div class="flow-branch-rule" data-input="${escapeHtml(conn.id)}" data-rule="${escapeHtml(rule.id)}">
                <div class="flow-branch-rule-head">
                  <div class="flow-branch-rule-order">
                    <button type="button" class="flow-branch-rule-move" data-dir="up" title="${escapeHtml(t("panel.moveUp"))}" ${ri === 0 ? "disabled" : ""}>↑</button>
                    <button type="button" class="flow-branch-rule-move" data-dir="down" title="${escapeHtml(t("panel.moveDown"))}" ${ri === (cfg.rules.length - 1) ? "disabled" : ""}>↓</button>
                  </div>
                  <input type="text" class="flow-branch-rule-name" value="${escapeHtml(rule.name)}" placeholder="${escapeHtml(t("panel.ruleName"))}">
                  <button type="button" class="flow-branch-rule-del" title="${escapeHtml(t("panel.deleteRule"))}">×</button>
                </div>
                <div class="flow-branch-rule-row">
                  ${renderRuleWhenHtml(rule.when)}
                  <span class="flow-branch-arrow">→</span>
                  <select class="flow-branch-rule-out">${routeOptionsHtml(node, rule.outputConnId)}</select>
                </div>
              </div>`,
            )
            .join("");
          return `
            <div class="flow-branch-in-block" data-input="${escapeHtml(conn.id)}">
              <div class="flow-branch-in-head">
                <span class="flow-branch-tag">${escapeHtml(branchInTag(i))}</span>
                <span>← ${escapeHtml(src.text)}</span>
                ${badge}
                <button type="button" class="flow-branch-add-rule" data-input="${escapeHtml(conn.id)}">${escapeHtml(t("panel.addRule"))}</button>
              </div>
              <div class="flow-branch-rules">${rulesHtml || `<p class="flow-panel-hint">${escapeHtml(t("panel.noRules"))}</p>`}</div>
              <label class="flow-branch-default-label">${escapeHtml(t("panel.defaultOut"))}</label>
              <select class="flow-branch-default-out" data-input="${escapeHtml(conn.id)}">${routeOptionsHtml(node, cfg.defaultOutputConnId)}</select>
            </div>`;
        })
        .join("");
    }

    return `
      <section class="flow-branch-section">
        <h3 class="flow-branch-section-title">${escapeHtml(t("panel.sectionValidation"))}</h3>
        <div class="flow-branch-validation">${branchValidationHtml(node)}</div>
      </section>
      <section class="flow-branch-section">
        <h3 class="flow-branch-section-title">${escapeHtml(t("panel.sectionOutRoutes"))}</h3>
        ${outHtml}
      </section>
      <section class="flow-branch-section">
        <h3 class="flow-branch-section-title">${escapeHtml(t("panel.sectionInRules"))}</h3>
        ${inHtml}
      </section>
      <p class="flow-panel-hint">${escapeHtml(t("panel.branchHint"))}</p>`;
  }

  function bindBranchPanelEvents(node) {
    els.panelContent.querySelectorAll(".flow-branch-add-rule").forEach((btn) => {
      btn.onclick = () => {
        const inputId = btn.dataset.input;
        const cfg = BranchCore.inputConfigFor(node, inputId);
        const routes = BranchCore.listBranchRouteConns(state.connections, node.id);
        const firstRoute = routes[0]?.id || "";
        const firstKey = keyVariables[0]?.name || "";
        cfg.rules.push(BranchCore.newRule(t("messages.newRule"), firstKey, "has", firstRoute));
        if (!node.config.inputs) node.config.inputs = {};
        node.config.inputs[inputId] = cfg;
        scheduleSave();
        renderNodePanel(node);
      };
    });

    els.panelContent.querySelectorAll(".flow-branch-rule-del").forEach((btn) => {
      btn.onclick = () => {
        const block = btn.closest(".flow-branch-rule");
        const inputId = block.dataset.input;
        const ruleId = block.dataset.rule;
        const cfg = BranchCore.inputConfigFor(node, inputId);
        cfg.rules = cfg.rules.filter((r) => r.id !== ruleId);
        node.config.inputs[inputId] = cfg;
        scheduleSave();
        renderNodePanel(node);
      };
    });

    els.panelContent.querySelectorAll(".flow-branch-rule-move").forEach((btn) => {
      btn.onclick = () => {
        const block = btn.closest(".flow-branch-rule");
        const inputId = block.dataset.input;
        const ruleId = block.dataset.rule;
        const cfg = BranchCore.inputConfigFor(node, inputId);
        const idx = cfg.rules.findIndex((r) => r.id === ruleId);
        if (idx < 0) return;
        const dir = btn.dataset.dir === "up" ? -1 : 1;
        const next = idx + dir;
        if (next < 0 || next >= cfg.rules.length) return;
        const tmp = cfg.rules[idx];
        cfg.rules[idx] = cfg.rules[next];
        cfg.rules[next] = tmp;
        node.config.inputs[inputId] = cfg;
        scheduleSave();
        renderNodePanel(node);
      };
    });

    els.panelContent.querySelectorAll(".flow-branch-rule").forEach((block) => {
      const inputId = block.dataset.input;
      const ruleId = block.dataset.rule;
      const cfg = BranchCore.inputConfigFor(node, inputId);
      const rule = cfg.rules.find((r) => r.id === ruleId);
      if (!rule) return;

      block.querySelector(".flow-branch-rule-name").oninput = (e) => {
        rule.name = e.target.value;
        node.config.inputs[inputId] = cfg;
        scheduleSave();
      };

      const rootKind = block.querySelector(":scope > .flow-branch-rule-row .flow-branch-when-kind");
      if (rootKind) {
        rootKind.onchange = (e) => {
          const kind = e.target.value;
          if (kind === "expr") rule.when = BranchCore.defaultExprWhen();
          else if (kind === "logic") rule.when = BranchCore.defaultLogicWhen("and");
          else rule.when = BranchCore.defaultKeyWhen();
          node.config.inputs[inputId] = cfg;
          scheduleSave();
          renderNodePanel(node);
        };
      }

      block.querySelectorAll(".flow-branch-when-kind").forEach((sel) => {
        if (sel === rootKind) return;
        sel.onchange = (e) => {
          const target = resolveWhenTarget(rule, sel);
          if (!target) return;
          const kind = e.target.value;
          if (kind === "expr") Object.assign(target, BranchCore.defaultExprWhen());
          else if (kind === "logic") Object.assign(target, BranchCore.defaultLogicWhen("and"));
          else Object.assign(target, BranchCore.defaultKeyWhen());
          rule.when = BranchCore.normalizeWhen(rule.when);
          node.config.inputs[inputId] = cfg;
          scheduleSave();
          renderNodePanel(node);
        };
      });

      block.querySelectorAll(".flow-branch-rule-mode").forEach((sel) => {
        sel.onchange = (e) => {
          const target = resolveWhenTarget(rule, sel);
          if (!target) return;
          target.mode = e.target.value;
          rule.when = BranchCore.normalizeWhen(rule.when);
          node.config.inputs[inputId] = cfg;
          scheduleSave();
          refreshBranchValidation(node);
        };
      });

      block.querySelectorAll(".flow-branch-key-remove").forEach((btn) => {
        btn.onclick = () => {
          const target = resolveWhenTarget(rule, btn);
          if (!target) return;
          const removeName = btn.closest(".flow-branch-key-chip")?.dataset.name;
          const nextNames = BranchCore.normalizeKeyNames(target.names).filter((n) => n !== removeName);
          target.names = nextNames.length ? nextNames : [""];
          rule.when = BranchCore.normalizeWhen(rule.when);
          node.config.inputs[inputId] = cfg;
          scheduleSave();
          renderNodePanel(node);
        };
      });

      block.querySelectorAll(".flow-branch-key-add").forEach((sel) => {
        sel.onchange = (e) => {
          const target = resolveWhenTarget(rule, sel);
          if (!target) return;
          const picked = e.target.value.trim();
          if (!picked) return;
          target.names = BranchCore.normalizeKeyNames([...(target.names || []), picked]);
          rule.when = BranchCore.normalizeWhen(rule.when);
          node.config.inputs[inputId] = cfg;
          scheduleSave();
          renderNodePanel(node);
        };
      });

      block.querySelectorAll(".flow-branch-expr-input").forEach((ta) => {
        ta.oninput = (e) => {
          const target = resolveWhenTarget(rule, ta);
          if (!target) return;
          target.expression = e.target.value;
          rule.when = BranchCore.normalizeWhen(rule.when);
          node.config.inputs[inputId] = cfg;
          scheduleSave();
          refreshBranchValidation(node);
        };
      });

      block.querySelectorAll(".flow-branch-logic-op").forEach((sel) => {
        sel.onchange = (e) => {
          const target = resolveWhenTarget(rule, sel);
          if (!target) return;
          target.op = e.target.value === "or" ? "or" : "and";
          rule.when = BranchCore.normalizeWhen(rule.when);
          node.config.inputs[inputId] = cfg;
          scheduleSave();
          refreshBranchValidation(node);
        };
      });

      block.querySelectorAll(".flow-branch-logic-item-del").forEach((btn) => {
        btn.onclick = () => {
          const itemEl = btn.closest(".flow-branch-logic-item");
          const logicEl = itemEl?.parentElement?.closest(".flow-branch-logic-when");
          const target = resolveWhenTarget(rule, btn);
          if (!target?.items || target.items.length <= 1) return;
          const idx = Number(itemEl.dataset.itemIndex);
          target.items = target.items.filter((_, i) => i !== idx);
          rule.when = BranchCore.normalizeWhen(rule.when);
          node.config.inputs[inputId] = cfg;
          scheduleSave();
          renderNodePanel(node);
        };
      });

      block.querySelectorAll(".flow-branch-logic-add-key").forEach((btn) => {
        btn.onclick = () => {
          const target = resolveWhenTarget(rule, btn);
          if (!target?.items) return;
          target.items.push(BranchCore.defaultKeyWhen());
          rule.when = BranchCore.normalizeWhen(rule.when);
          node.config.inputs[inputId] = cfg;
          scheduleSave();
          renderNodePanel(node);
        };
      });

      block.querySelectorAll(".flow-branch-logic-add-expr").forEach((btn) => {
        btn.onclick = () => {
          const target = resolveWhenTarget(rule, btn);
          if (!target?.items) return;
          target.items.push(BranchCore.defaultExprWhen());
          rule.when = BranchCore.normalizeWhen(rule.when);
          node.config.inputs[inputId] = cfg;
          scheduleSave();
          renderNodePanel(node);
        };
      });

      block.querySelector(".flow-branch-rule-out").onchange = (e) => {
        rule.outputConnId = e.target.value;
        node.config.inputs[inputId] = cfg;
        scheduleSave();
        refreshBranchValidation(node);
      };
    });

    els.panelContent.querySelectorAll(".flow-branch-default-out").forEach((sel) => {
      sel.onchange = (e) => {
        const inputId = sel.dataset.input;
        const cfg = BranchCore.inputConfigFor(node, inputId);
        cfg.defaultOutputConnId = e.target.value;
        node.config.inputs[inputId] = cfg;
        scheduleSave();
        refreshBranchValidation(node);
      };
    });
  }

  function refreshBranchValidation(node) {
    const box = els.panelContent.querySelector(".flow-branch-validation");
    if (box) box.innerHTML = branchValidationHtml(node);
  }

  function deleteNode(id) {
    if (id === "__start__" || id === "__end__") return;
    const node = getNode(id);
    if (node?.type === "script") {
      const binding = FlowGraphCore.scriptBinding(node);
      if (binding) {
        const scripts = ScriptFlowSync.readScriptList(gameId, scriptDefaults);
        if (scripts.length <= 1) {
          alert(t("messages.keepOneScript"));
          return;
        }
      }
    }
    if (state.editingNodeId === id) closeNodeEditor();
    const deletedBinding =
      node?.type === "script" ? FlowGraphCore.scriptBinding(node) : "";
    state.nodes = state.nodes.filter((n) => n.id !== id);
    state.connections = state.connections.filter(
      (c) => c.fromNodeId !== id && c.toNodeId !== id,
    );
    BranchCore.normalizeAllBranchNodes(state.nodes, state.connections);
    state.storyChains = StoryChainCore.removeChainsForDeletedNode(state.storyChains, id);
    if (state.activeChainId && !getChainById(state.activeChainId)) {
      state.activeChainId = null;
    }
    if (state.selectedNodeId === id) state.selectedNodeId = null;
    updateStats();
    scheduleSave();
    renderAllNodes();
    renderConnections();
    renderChainSidebar();
    refreshAllNodeAnchors();
    if (deletedBinding) {
      ScriptFlowSync.onScriptNodeDeleted(gameId, game?.folder, deletedBinding);
    }
  }

  function addNode(type, screenX, screenY) {
    let world;
    if (screenX != null && screenY != null) {
      world = canvas.screenToWorld(screenX, screenY);
    } else {
      const rect = els.container.getBoundingClientRect();
      world = canvas.screenToWorld(rect.left + rect.width / 2, rect.top + rect.height / 2);
    }

    const typeDef = getTypeDef(type);
    const node = {
      id: uid(),
      type,
      x: world.x - (typeDef?.w || 140) / 2,
      y: world.y - (typeDef?.h || 64) / 2,
      title: typeDef?.label || t("nodeTypes.generic"),
      config:
        type === "script"
          ? { script: "" }
          : type === "branch"
            ? BranchCore.defaultBranchConfig()
            : {},
      content: type === "sticky" ? "" : undefined,
    };
    if (type === "script") {
      const scripts = ScriptFlowSync.readScriptList(gameId, scriptDefaults);
      const name = ScriptFlowSync.uniqueScriptName(scripts);
      node.config = { script: name };
      node.title = name;
      node._syncBinding = name;
    }
    state.nodes.push(node);
    selectNode(node.id);
    updateStats();
    scheduleSave();
    renderNode(node);
    renderConnections();
    if (type === "script" && node.config?.script) {
      ScriptFlowSync.onScriptNodeAdded(gameId, game?.folder, node.config.script);
    }
  }

  function startNodeDrag(nodeId, e) {
    const node = getNode(nodeId);
    if (!node) return;

    const startX = e.clientX;
    const startY = e.clientY;
    const ox = node.x;
    const oy = node.y;
    let dragging = false;

    state.draggingNode = nodeId;

    function onMove(ev) {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (!dragging) {
        if (Math.hypot(dx, dy) < 5) return;
        dragging = true;
      }

      const scale = canvas.getViewport().scale;
      node.x = ox + dx / scale;
      node.y = oy + dy / scale;
      const el = els.nodesLayer.querySelector(`[data-id="${nodeId}"]`);
      if (el) {
        el.style.left = `${node.x}px`;
        el.style.top = `${node.y}px`;
      }
      renderConnections(
        state.connecting
          ? {
              fromNode: getNode(state.connecting.fromId),
              fromSide: state.connecting.fromSide,
              to: state.connecting.world,
              toSide: state.connecting.toSide,
              connType: state.connecting.type,
            }
          : null,
      );
    }

    function onUp() {
      state.draggingNode = null;
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
      if (dragging) scheduleSave();
    }

    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
  }

  function startConnect(fromId, fromSide, e) {
    if (!canStartConnectionFrom(fromId, fromSide)) return;

    const fromNode = getNode(fromId);
    if (!fromNode) return;

    const connType = isBranchNode(fromNode) ? "route" : "normal";
    state.connecting = {
      fromId,
      fromSide,
      type: connType,
      world: anchorPoint(fromNode, fromSide),
      toSide: null,
    };
    els.container.classList.add("is-connecting");

    function onMove(ev) {
      const world = canvas.screenToWorld(ev.clientX, ev.clientY);
      state.connecting.world = world;

      const snap = findEdgeSnapTarget(world.x, world.y, fromId, state.connecting.type);
      state.connecting.toSide = snap?.side ?? null;
      if (snap) state.connecting.world = snap.point;

      renderConnections({
        fromNode,
        fromSide,
        to: state.connecting.world,
        toSide: state.connecting.toSide,
        connType: state.connecting.type,
      });
      highlightAnchorUnder(ev.clientX, ev.clientY);
    }

    function onUp(ev) {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
      els.container.classList.remove("is-connecting");
      clearAnchorHot();

      let target = null;
      const anchor = document.elementFromPoint(ev.clientX, ev.clientY)?.closest?.(".flow-anchor");
      if (anchor?.dataset.nodeId) {
        const toId = anchor.dataset.nodeId;
        const toSide = anchor.dataset.side;
        if (canAcceptConnectionAt(toId, toSide, fromId, state.connecting.type)) {
          target = { nodeId: toId, side: toSide };
        }
      }

      if (!target) {
        const world = canvas.screenToWorld(ev.clientX, ev.clientY);
        const snap = findEdgeSnapTarget(world.x, world.y, fromId, state.connecting.type);
        if (snap) target = { nodeId: snap.nodeId, side: snap.side };
      }

      if (target && target.nodeId !== fromId) {
        const connType = state.connecting.type || "normal";
        const exists = state.connections.some(
          (c) =>
            c.fromNodeId === fromId &&
            c.toNodeId === target.nodeId &&
            connectionType(c) === connType,
        );
        if (!exists) {
          state.connections.push({
            id: uid(),
            type: connType,
            fromNodeId: fromId,
            fromSide,
            toNodeId: target.nodeId,
            toSide: target.side,
            caption: "",
          });
          BranchCore.normalizeAllBranchNodes(state.nodes, state.connections);
          updateStats();
          scheduleSave();
          refreshOpenBranchPanel();
        }
      }

      state.connecting = null;
      renderConnections();
      renderAllNodes();
      refreshAllNodeAnchors();
      refreshOpenBranchPanel();
    }

    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
  }

  function highlightAnchorUnder(cx, cy) {
    clearAnchorHot();
    const anchor = document.elementFromPoint(cx, cy)?.closest?.(".flow-anchor:not(.flow-anchor-hidden)");
    if (!anchor?.dataset.nodeId) return;
    if (canAcceptConnectionAt(anchor.dataset.nodeId, anchor.dataset.side, state.connecting?.fromId, state.connecting?.type || "normal")) {
      anchor.classList.add("is-hot");
    }
  }

  function clearAnchorHot() {
    document.querySelectorAll(".flow-anchor.is-hot").forEach((a) => a.classList.remove("is-hot"));
  }

  function calcBounds() {
    if (state.nodes.length === 0) return null;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const n of state.nodes) {
      const { w, h } = nodeSize(n);
      minX = Math.min(minX, n.x);
      minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x + w);
      maxY = Math.max(maxY, n.y + h);
    }
    return { minX, minY, maxX, maxY };
  }

  function loadGameName() {
    if (game) {
      els.flowTitle.textContent = t("pageTitle", { name: game.name });
      document.title = t("pageTitle", { name: game.name });
    }
  }

  function initWithGraph(graph) {
    const raw = graph || defaultGraph();
    const sanitized = sanitizeGraph(raw);
    needsGraphCleanup =
      sanitized.nodes.length !== (raw.nodes || []).length ||
      sanitized.connections.length !== (raw.connections || []).length;

    state.nodes = sanitized.nodes;
    state.connections = (sanitized.connections || []).map(normalizeConnection);
    state.storyChains = sanitized.storyChains || [];

    canvas = new InfiniteCanvas({
      container: els.container,
      gridCanvas: els.gridCanvas,
      layers: [els.connLayer, els.nodesLayer],
      onChange: updateZoomLabel,
      onBlankClick: () => {
        if (!state.draggingNode && !state.connecting) {
          closeCanvasMenu();
          clearSelection();
        }
      },
    });

    if (sanitized.viewport) canvas.setViewport(sanitized.viewport);

    renderAllNodes();
    renderConnections();
    renderChainSidebar();
    refreshAllNodeAnchors();
    updateStats();
    updateZoomLabel(canvas.getViewport());
    if (needsGraphCleanup) persistGraph();

    if (pendingNodeId) {
      const nodeId = pendingNodeId;
      pendingNodeId = null;
      requestAnimationFrame(() => focusNodeFromLink(nodeId));
    }

    els.nodesLayer.addEventListener("dblclick", (e) => {
      const nodeEl = e.target.closest(".flow-node");
      if (!nodeEl || nodeEl.classList.contains("flow-node--system")) return;
      if (e.target.closest(".flow-anchor")) return;
      e.stopPropagation();
      e.preventDefault();
      openNodeEditor(nodeEl.dataset.id);
    });

    els.container.addEventListener("contextmenu", (e) => {
      if (!isCanvasBlankTarget(e.target)) return;
      e.preventDefault();
      closeCanvasMenu();
      closeNodeMenu();
      openCanvasMenu(e.clientX, e.clientY);
    });

    els.canvasMenu.querySelectorAll("[data-add-type]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const at = state.menuAt;
        closeCanvasMenu();
        addNode(btn.dataset.addType, at?.x, at?.y);
      });
    });

    document.addEventListener("mousedown", (e) => {
      if (!els.canvasMenu.hidden && !e.target.closest("#canvas-menu")) {
        closeCanvasMenu();
      }
      if (els.nodeMenu && !els.nodeMenu.hidden && !e.target.closest("#node-menu")) {
        closeNodeMenu();
      }
    });

    bindSidebarToggle();
    window.VnFlowSidebar = { ensureOpen: () => setSidebarCollapsed(false) };
    bindStoryChainUi();

    els.btnReset.addEventListener("click", () => {
      canvas.resetView();
      scheduleSave();
    });

    els.btnFit.addEventListener("click", () => {
      canvas.fitBounds(calcBounds());
      scheduleSave();
    });

    els.panelClose.addEventListener("click", closeNodeEditor);
    els.modalBackdrop.addEventListener("click", closeNodeEditor);

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if (!els.canvasMenu.hidden) {
          closeCanvasMenu();
          return;
        }
        if (els.nodeMenu && !els.nodeMenu.hidden) {
          closeNodeMenu();
          return;
        }
        if (els.modalCreateChain && !els.modalCreateChain.hidden) {
          closeCreateChainModal();
          return;
        }
        if (els.modalDeleteChain && !els.modalDeleteChain.hidden) {
          closeDeleteChainModal();
          return;
        }
        if (els.modalRenameChain && !els.modalRenameChain.hidden) {
          closeRenameChainModal();
          return;
        }
        if (state.editingNodeId) {
          closeNodeEditor();
        }
        return;
      }
      if (e.key === "Delete" || e.key === "Backspace") {
        if (document.activeElement?.matches("input, textarea, select")) return;
        if (state.selectedConnId) {
          const conn = state.connections.find((c) => c.id === state.selectedConnId);
          if (isJumpConnection(conn) || conn?.source === "script") return;
          const removedId = state.selectedConnId;
          state.connections = state.connections.filter((c) => c.id !== removedId);
          BranchCore.pruneBranchConfigsAfterConnectionRemoved(
            state.nodes,
            removedId,
            state.connections,
          );
          BranchCore.normalizeAllBranchNodes(state.nodes, state.connections);
          clearSelection();
          updateStats();
          scheduleSave();
          renderConnections();
          renderAllNodes();
          refreshAllNodeAnchors();
          refreshOpenBranchPanel();
        } else if (state.selectedNodeId) {
          deleteNode(state.selectedNodeId);
        }
      }
    });
  }

  async function bootstrap() {
    const diskGames = await ProjectLoader.loadFromGameProject();
    if (diskGames.length) {
      GameStore.saveRegistry(ProjectLoader.mergeWithStored(diskGames, GameStore.loadRegistry()));
    }

    game = GameStore.resolveGame(params.get("game"));
    gameId = game?.id || params.get("game") || "default";
    storageKey = `vn_flow_${gameId}`;
    serverMode = await ProjectLoader.isServerMode();

    if (!game) {
      document.body.innerHTML =
        `<p style="padding:20px;color:#8a9aaa">${t("messages.gameNotFound")}</p>`;
      applyFlowLabels();
      return;
    }

    GameStore.setNavGame(game);
    els.btnBack.href = `game-hub.html?game=${encodeURIComponent(gameId)}`;
    if (typeof WritingReturn !== "undefined") {
      WritingReturn.bindModuleBackButton(els.btnBack, gameId);
    }
    bindLocaleSync();
    applyFlowLabels();

    const scripts = await ScriptFlowSync.loadScriptRegistry(gameId, game);
    scriptDefaults = scripts.length ? scripts : [];

    if (game?.folder) {
      try {
        const vars = await ProjectLoader.getVariables(game.folder);
        declaredVariables = vars?.variables || [];
        keyVariables = declaredVariables.filter((v) => v.type === "key");
      } catch {
        declaredVariables = [];
        keyVariables = [];
      }
    }

    const reconciled = await ScriptFlowSync.reconcile(gameId, game?.folder, scripts, game);
    initWithGraph(reconciled.graph);
  }

  bootstrap();
})();
