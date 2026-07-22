/**
 * 剧本导图数据（浏览器 + Node 共用）
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.FlowGraphCore = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  let BranchCore = null;
  let StoryChainCore = null;
  if (typeof module === "object" && module.exports) {
    try {
      BranchCore = require("./branch-core.js");
    } catch (_) {
      /* browser bundle */
    }
    try {
      StoryChainCore = require("./story-chain-core.js");
    } catch (_) {
      /* browser bundle */
    }
  } else {
    if (typeof globalThis !== "undefined" && globalThis.BranchCore) {
      BranchCore = globalThis.BranchCore;
    }
    if (typeof globalThis !== "undefined" && globalThis.StoryChainCore) {
      StoryChainCore = globalThis.StoryChainCore;
    }
  }

  const FLOW_VERSION = 2;

  function defaultGraph() {
    return {
      version: FLOW_VERSION,
      nodes: [
        { id: "__start__", type: "start", x: -80, y: 0, title: "开始", systemNode: true },
        { id: "__end__", type: "end", x: 400, y: 0, title: "结束", systemNode: true },
      ],
      connections: [],
      storyChains: [],
      viewport: { scale: 1, offsetX: 0, offsetY: 0 },
    };
  }

  function sanitizeGraph(data) {
    const nodes = (data?.nodes || []).filter((n) => n && typeof n === "object");
    const nodeIds = new Set(nodes.map((n) => n.id));
    const connections = (data?.connections || []).filter(
      (c) =>
        c &&
        typeof c === "object" &&
        c.type !== "branch" &&
        nodeIds.has(c.fromNodeId) &&
        nodeIds.has(c.toNodeId),
    );
    if (BranchCore) {
      BranchCore.normalizeAllBranchNodes(nodes, connections);
    }
    const storyChains = StoryChainCore
      ? StoryChainCore.sanitizeStoryChains(data?.storyChains, nodes, connections)
      : [];
    return {
      version: FLOW_VERSION,
      nodes,
      connections,
      storyChains,
      viewport: data?.viewport ?? { scale: 1, offsetX: 0, offsetY: 0 },
    };
  }

  function normalizeGraphPayload(input) {
    if (!input || typeof input !== "object") return defaultGraph();
    return sanitizeGraph({
      version: input.version ?? FLOW_VERSION,
      nodes: Array.isArray(input.nodes) ? input.nodes : defaultGraph().nodes,
      connections: Array.isArray(input.connections) ? input.connections : [],
      storyChains: Array.isArray(input.storyChains) ? input.storyChains : [],
      viewport: input.viewport ?? { scale: 1, offsetX: 0, offsetY: 0 },
    });
  }

  function graphHasUserContent(graph) {
    const g = normalizeGraphPayload(graph);
    if (g.connections.length > 0) return true;
    if (g.nodes.length > 2) return true;
    return g.nodes.some((n) => !n.systemNode);
  }

  function isScriptNode(node) {
    return node?.type === "script" && !node.systemNode;
  }

  function scriptBinding(node) {
    return String(node?.config?.script ?? "").trim();
  }

  function listScriptBindings(graph) {
    const g = normalizeGraphPayload(graph);
    return g.nodes.filter(isScriptNode).map(scriptBinding).filter(Boolean);
  }

  function defaultScriptNodePosition(graph) {
    const g = normalizeGraphPayload(graph);
    const scriptNodes = g.nodes.filter(isScriptNode);
    const index = scriptNodes.length;
    return { x: 120, y: 80 + index * 96 };
  }

  function ensureScriptNode(graph, scriptName) {
    const name = String(scriptName ?? "").trim();
    if (!name) return normalizeGraphPayload(graph);

    let g = normalizeGraphPayload(graph);
    const matches = g.nodes.filter((n) => isScriptNode(n) && scriptBinding(n) === name);
    if (matches.length > 0) {
      if (matches.length === 1) return g;
      const keepId = matches[0].id;
      const drop = new Set(matches.slice(1).map((n) => n.id));
      g.nodes = g.nodes.filter((n) => !drop.has(n.id));
      g.connections = g.connections.filter(
        (c) => !drop.has(c.fromNodeId) && !drop.has(c.toNodeId),
      );
      return sanitizeGraph(g);
    }

    const pos = defaultScriptNodePosition(g);
    g.nodes.push({
      id: `script_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      type: "script",
      x: pos.x,
      y: pos.y,
      title: name,
      config: { script: name },
    });
    return sanitizeGraph(g);
  }

  function removeScriptNode(graph, scriptName) {
    const name = String(scriptName ?? "").trim();
    if (!name) return normalizeGraphPayload(graph);

    let g = normalizeGraphPayload(graph);
    const drop = new Set(
      g.nodes.filter((n) => isScriptNode(n) && scriptBinding(n) === name).map((n) => n.id),
    );
    if (!drop.size) return g;
    g.nodes = g.nodes.filter((n) => !drop.has(n.id));
    g.connections = g.connections.filter(
      (c) => !drop.has(c.fromNodeId) && !drop.has(c.toNodeId),
    );
    return sanitizeGraph(g);
  }

  function renameScriptBinding(graph, oldName, newName) {
    const oldN = String(oldName ?? "").trim();
    const newN = String(newName ?? "").trim();
    if (!oldN || !newN || oldN === newN) return normalizeGraphPayload(graph);

    const g = normalizeGraphPayload(graph);
    for (const node of g.nodes) {
      if (!isScriptNode(node) || scriptBinding(node) !== oldN) continue;
      node.config = { ...node.config, script: newN };
      if (!node.title || node.title === oldN || node.title === "剧本") {
        node.title = newN;
      }
    }
    return sanitizeGraph(g);
  }

  function syncGraphWithScriptList(graph, scriptList) {
    const names = [
      ...new Set(
        (Array.isArray(scriptList) ? scriptList : [])
          .map((s) => String(s).trim())
          .filter(Boolean),
      ),
    ];

    let g = normalizeGraphPayload(graph);
    for (const name of names) {
      g = ensureScriptNode(g, name);
    }

    const allowed = new Set(names);
    const drop = new Set(
      g.nodes
        .filter((n) => isScriptNode(n))
        .filter((n) => {
          const binding = scriptBinding(n);
          return binding && !allowed.has(binding);
        })
        .map((n) => n.id),
    );

    if (drop.size) {
      g.nodes = g.nodes.filter((n) => !drop.has(n.id));
      g.connections = g.connections.filter(
        (c) => !drop.has(c.fromNodeId) && !drop.has(c.toNodeId),
      );
      g = sanitizeGraph(g);
    }

    return g;
  }

  function reconcileScriptsAndGraph(graph, scriptList) {
    let list = [
      ...new Set(
        (Array.isArray(scriptList) ? scriptList : [])
          .map((s) => String(s).trim())
          .filter(Boolean),
      ),
    ];
    let g = normalizeGraphPayload(graph);

    for (const node of g.nodes.filter(isScriptNode)) {
      const binding = scriptBinding(node);
      if (binding && !list.includes(binding)) list.push(binding);
    }

    g = syncGraphWithScriptList(g, list);
    return { graph: g, scripts: list };
  }

  function jumpConnId(fromScript, toScript) {
    return `jump_${fromScript}__${toScript}`.replace(/[^\w\u4e00-\u9fff-]+/g, "_");
  }

  function syncJumpConnections(graph, jumpMap) {
    let g = normalizeGraphPayload(graph);
    const map = jumpMap && typeof jumpMap === "object" ? jumpMap : {};

    for (const targets of Object.values(map)) {
      for (const name of targets || []) {
        if (name) g = ensureScriptNode(g, String(name).trim());
      }
    }

    g.connections = g.connections.filter(
      (c) => !(c.type === "jump" && c.source === "script"),
    );

    const nodeByScript = new Map();
    for (const node of g.nodes.filter(isScriptNode)) {
      const name = scriptBinding(node);
      if (name && !nodeByScript.has(name)) nodeByScript.set(name, node.id);
    }

    for (const [fromScript, targets] of Object.entries(map)) {
      const fromId = nodeByScript.get(String(fromScript).trim());
      if (!fromId) continue;

      const uniqueTargets = [
        ...new Set((targets || []).map((t) => String(t).trim()).filter(Boolean)),
      ];

      for (const toScript of uniqueTargets) {
        const toId = nodeByScript.get(toScript);
        if (!toId || toId === fromId) continue;

        g.connections.push({
          id: jumpConnId(fromScript, toScript),
          type: "jump",
          source: "script",
          fromNodeId: fromId,
          toNodeId: toId,
          fromSide: "right",
          toSide: "left",
          caption: toScript,
        });
      }
    }

    return sanitizeGraph(g);
  }

  function isBranchNode(node) {
    return BranchCore ? BranchCore.isBranchNode(node) : node?.type === "branch";
  }

  function newNodeId(prefix) {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function isStartNodeId(nodeId) {
    return String(nodeId) === "__start__";
  }

  function isEndNodeId(nodeId) {
    return String(nodeId) === "__end__";
  }

  function isStickyNode(node) {
    return node?.type === "sticky";
  }

  function isJumpConnection(conn) {
    return conn?.type === "jump";
  }

  function connectionKind(conn) {
    if (isJumpConnection(conn)) return "jump";
    return conn?.type || "normal";
  }

  function defaultBranchNodePosition(graph) {
    const g = normalizeGraphPayload(graph);
    const branchNodes = g.nodes.filter((n) => isBranchNode(n));
    const index = branchNodes.length;
    return { x: 320, y: 80 + index * 96 };
  }

  /** 统计节点端口占用，与 flow-editor 连线规则对齐 */
  function getNodePortInfo(graph, nodeId) {
    const g = normalizeGraphPayload(graph);
    let lockedIn = null;
    let lockedOut = null;
    let inNormalCount = 0;
    let inJumpCount = 0;
    let inRouteCount = 0;
    let outNormalCount = 0;
    let outRouteCount = 0;
    const nid = String(nodeId);

    for (const raw of g.connections) {
      const c = {
        ...raw,
        fromSide: raw.fromSide || "right",
        toSide: raw.toSide || "left",
      };
      const cType = connectionKind(c);
      if (String(c.toNodeId) === nid) {
        if (!lockedIn) lockedIn = c.toSide;
        if (cType === "normal") inNormalCount++;
        else if (cType === "jump") inJumpCount++;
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

  function canStartConnectionFrom(graph, nodeId, side) {
    const g = normalizeGraphPayload(graph);
    const node = g.nodes.find((n) => String(n.id) === String(nodeId));
    if (!node || isStickyNode(node) || isEndNodeId(nodeId)) return false;

    const info = getNodePortInfo(g, nodeId);
    if (info.lockedOut && info.lockedOut !== side) return false;
    if (info.lockedIn && info.lockedIn === side) return false;
    if (isBranchNode(node)) return true;
    if (isStartNodeId(nodeId)) return info.outNormalCount < 1;
    return info.outNormalCount < 1;
  }

  function canAcceptConnectionAt(graph, nodeId, side, fromNodeId, connType = "normal") {
    const g = normalizeGraphPayload(graph);
    const node = g.nodes.find((n) => String(n.id) === String(nodeId));
    if (!node || isStickyNode(node) || isStartNodeId(nodeId)) return false;
    if (String(nodeId) === String(fromNodeId)) return false;

    const info = getNodePortInfo(g, nodeId);
    if (info.lockedIn && info.lockedIn !== side) return false;
    if (info.lockedOut && info.lockedOut === side) return false;

    if (isBranchNode(node)) {
      return connType === "normal" || connType === "route";
    }

    if (connType === "route") {
      return (node.type === "script" || isEndNodeId(nodeId)) && info.inRouteCount < 1;
    }

    if (isEndNodeId(nodeId)) return true;
    if (connType === "normal") return info.inNormalCount < 1;
    return true;
  }

  function canConnect(graph, fromNodeId, toNodeId, connType = "normal", fromSide, toSide) {
    const cType = connType === "route" ? "route" : "normal";
    const fromSideVal = fromSide || "right";
    const toSideVal = toSide || "left";
    const g = normalizeGraphPayload(graph);
    const fromNode = g.nodes.find((n) => String(n.id) === String(fromNodeId));

    if (!fromNode) return false;
    if (isBranchNode(fromNode) && cType !== "route") return false;
    if (!isBranchNode(fromNode) && cType === "route") return false;
    if (!canStartConnectionFrom(g, fromNodeId, fromSideVal)) return false;
    if (!canAcceptConnectionAt(g, toNodeId, toSideVal, fromNodeId, cType)) return false;
    return true;
  }

  function findBranchNodeByTitle(graph, title) {
    const name = String(title || "").trim();
    if (!name) return null;
    return (
      normalizeGraphPayload(graph).nodes.find(
        (n) => isBranchNode(n) && String(n.title || "").trim() === name,
      ) || null
    );
  }

  /**
   * 在导图上添加 script 节点（章名唯一）。
   * @throws 章名已存在对应节点时
   */
  function addScriptNode(graph, options = {}) {
    const name = String(options.script ?? "").trim();
    if (!name) throw new Error("script 节点需要 script 章名");

    let g = normalizeGraphPayload(graph);
    const dup = g.nodes.filter((n) => isScriptNode(n) && scriptBinding(n) === name);
    if (dup.length) {
      throw new Error(`章名「${name}」已有 script 节点`);
    }

    const pos =
      options.x != null && options.y != null
        ? { x: Number(options.x), y: Number(options.y) }
        : defaultScriptNodePosition(g);

    g.nodes.push({
      id: newNodeId("script"),
      type: "script",
      x: pos.x,
      y: pos.y,
      title: String(options.title || name).trim() || name,
      config: { script: name },
    });
    return sanitizeGraph(g);
  }

  /**
   * 在导图上添加 branch 节点（标题唯一）。
   * @throws 分支标题重复时
   */
  function addBranchNode(graph, options = {}) {
    const title = String(options.title || "").trim() || "未命名分支";
    let g = normalizeGraphPayload(graph);

    if (findBranchNodeByTitle(g, title)) {
      throw new Error(`分支标题重复: ${title}`);
    }

    const pos =
      options.x != null && options.y != null
        ? { x: Number(options.x), y: Number(options.y) }
        : defaultBranchNodePosition(g);

    g.nodes.push({
      id: newNodeId("branch"),
      type: "branch",
      x: pos.x,
      y: pos.y,
      title,
      config: BranchCore ? BranchCore.defaultBranchConfig() : { inputs: {} },
    });
    return sanitizeGraph(g);
  }

  /**
   * 创建 normal / route 连线（不含 jump；jump 由编译 sync 维护）。
   */
  function connectNodes(graph, options = {}) {
    const fromNodeId = String(options.fromNodeId || "").trim();
    const toNodeId = String(options.toNodeId || "").trim();
    const connType = options.connType === "route" ? "route" : "normal";
    const fromSide = options.fromSide || "right";
    const toSide = options.toSide || "left";

    if (!fromNodeId || !toNodeId) throw new Error("connect 需要 fromNodeId 与 toNodeId");
    if (fromNodeId === toNodeId) throw new Error("不能连接同一节点");

    let g = normalizeGraphPayload(graph);
    if (!g.nodes.some((n) => String(n.id) === fromNodeId)) {
      throw new Error(`找不到源节点: ${fromNodeId}`);
    }
    if (!g.nodes.some((n) => String(n.id) === toNodeId)) {
      throw new Error(`找不到目标节点: ${toNodeId}`);
    }
    if (!canConnect(g, fromNodeId, toNodeId, connType, fromSide, toSide)) {
      throw new Error(`不允许的连线: ${fromNodeId} → ${toNodeId}（${connType}）`);
    }

    const exists = g.connections.some(
      (c) =>
        String(c.fromNodeId) === fromNodeId &&
        String(c.toNodeId) === toNodeId &&
        connectionKind(c) === connType,
    );
    if (exists) {
      throw new Error(`连线已存在: ${fromNodeId} → ${toNodeId}（${connType}）`);
    }

    g.connections.push({
      id: newNodeId("conn"),
      type: connType,
      fromNodeId,
      fromSide,
      toNodeId,
      toSide,
      caption: "",
    });

    if (BranchCore) {
      BranchCore.normalizeAllBranchNodes(g.nodes, g.connections);
    }
    return sanitizeGraph(g);
  }

  /** 删除 normal / route 连线（按端点匹配；connType 省略则删全部类型） */
  function disconnectNodes(graph, options = {}) {
    const fromNodeId = String(options.fromNodeId || "").trim();
    const toNodeId = String(options.toNodeId || "").trim();
    const connType = options.connType;

    if (!fromNodeId || !toNodeId) throw new Error("disconnect 需要 fromNodeId 与 toNodeId");

    let g = normalizeGraphPayload(graph);
    const before = g.connections.length;
    g.connections = g.connections.filter((c) => {
      if (String(c.fromNodeId) !== fromNodeId || String(c.toNodeId) !== toNodeId) {
        return true;
      }
      const kind = connectionKind(c);
      if (kind === "jump") return true;
      if (connType && kind !== connType) return true;
      return false;
    });

    if (g.connections.length === before) {
      throw new Error(`找不到连线: ${fromNodeId} → ${toNodeId}`);
    }

    if (BranchCore) {
      BranchCore.normalizeAllBranchNodes(g.nodes, g.connections);
    }
    return sanitizeGraph(g);
  }

  return {
    FLOW_VERSION,
    defaultGraph,
    sanitizeGraph,
    normalizeGraphPayload,
    graphHasUserContent,
    isScriptNode,
    scriptBinding,
    listScriptBindings,
    ensureScriptNode,
    removeScriptNode,
    renameScriptBinding,
    syncGraphWithScriptList,
    reconcileScriptsAndGraph,
    syncJumpConnections,
    jumpConnId,
    isBranchNode,
    newNodeId,
    isStartNodeId,
    isEndNodeId,
    isStickyNode,
    isJumpConnection,
    connectionKind,
    defaultBranchNodePosition,
    getNodePortInfo,
    canStartConnectionFrom,
    canAcceptConnectionAt,
    canConnect,
    findBranchNodeByTitle,
    addScriptNode,
    addBranchNode,
    connectNodes,
    disconnectNodes,
  };
});
