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
  if (typeof module === "object" && module.exports) {
    try {
      BranchCore = require("./branch-core.js");
    } catch (_) {
      /* browser bundle */
    }
  } else if (typeof globalThis !== "undefined" && globalThis.BranchCore) {
    BranchCore = globalThis.BranchCore;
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
    return {
      version: FLOW_VERSION,
      nodes,
      connections,
      viewport: data?.viewport ?? { scale: 1, offsetX: 0, offsetY: 0 },
    };
  }

  function normalizeGraphPayload(input) {
    if (!input || typeof input !== "object") return defaultGraph();
    return sanitizeGraph({
      version: input.version ?? FLOW_VERSION,
      nodes: Array.isArray(input.nodes) ? input.nodes : defaultGraph().nodes,
      connections: Array.isArray(input.connections) ? input.connections : [],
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
  };
});
