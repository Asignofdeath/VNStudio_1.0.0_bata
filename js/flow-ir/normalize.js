/**
 * flow.json 图数据 → AI 友好 Flow IR（边、故事链、入口出口、统计）。
 */
(function (root, factory) {
  const Resolve = (function () {
    if (typeof module === "object" && module.exports && typeof require === "function") {
      try {
        return require("./resolve.js");
      } catch {
        /* fall through */
      }
    }
    return typeof globalThis !== "undefined" ? globalThis.FlowIrResolve : null;
  })();

  const Warnings = (function () {
    if (typeof module === "object" && module.exports && typeof require === "function") {
      try {
        return require("./warnings.js");
      } catch {
        /* fall through */
      }
    }
    return typeof globalThis !== "undefined" ? globalThis.FlowIrWarnings : null;
  })();

  const Branches = (function () {
    if (typeof module === "object" && module.exports && typeof require === "function") {
      try {
        return require("./branches.js");
      } catch {
        /* fall through */
      }
    }
    return typeof globalThis !== "undefined" ? globalThis.FlowIrBranches : null;
  })();

  if (!Resolve || !Warnings || !Branches) {
    throw new Error("FlowIrNormalize requires FlowIrResolve, FlowIrWarnings and FlowIrBranches");
  }

  const api = factory(Resolve, Warnings, Branches);
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.FlowIrNormalize = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (Resolve, Warnings, Branches) {
  "use strict";

  const { START_REF, END_REF, buildNodeIndex, refFromNodeId } = Resolve;

  function connectionKind(conn) {
    const type = conn?.type || "normal";
    if (type === "jump") return "jump";
    if (type === "route") return "route";
    return "normal";
  }

  function normalizeEdges(nodes, connections, byId) {
    const edges = [];
    let branchRouteCount = 0;

    for (const conn of connections || []) {
      if (!conn?.fromNodeId || !conn?.toNodeId) continue;
      const kind = connectionKind(conn);
      if (kind === "route") {
        branchRouteCount++;
        continue;
      }

      const from = refFromNodeId(conn.fromNodeId, byId);
      const to = refFromNodeId(conn.toNodeId, byId);

      const edge = {
        from,
        to,
        kind,
      };

      if (kind === "jump") {
        edge.onGraph = true;
        if (conn.source) edge.source = conn.source;
        if (conn.caption) edge.caption = String(conn.caption);
      }

      edges.push(edge);
    }

    edges.sort((a, b) => {
      const ka = `${a.kind}|${a.from}|${a.to}`;
      const kb = `${b.kind}|${b.from}|${b.to}`;
      return ka.localeCompare(kb, "zh-CN");
    });

    return { edges, branchRouteCount };
  }

  function findEntryExit(edges) {
    const entryTargets = edges
      .filter((e) => e.kind === "normal" && e.from === START_REF)
      .map((e) => e.to);
    const exitSources = edges
      .filter((e) => e.kind === "normal" && e.to === END_REF)
      .map((e) => e.from);

    return {
      entry: entryTargets.length ? { to: entryTargets[0], all: entryTargets } : null,
      exit: exitSources.length ? { from: exitSources[0], all: exitSources } : null,
    };
  }

  function normalizeStoryChains(storyChains, nodes, byId) {
    const nodeById = new Map((nodes || []).map((n) => [Resolve.nodeIdKey(n.id), n]));

    return (storyChains || []).map((chain) => {
      const refs = (chain.nodeIds || []).map((id) =>
        refFromNodeId(id, byId),
      );
      const scripts = refs.filter(
        (r) =>
          r !== START_REF &&
          r !== END_REF &&
          !String(r).startsWith("branch:") &&
          !String(r).startsWith("sticky:"),
      );
      return {
        id: String(chain.id),
        name: String(chain.name || "").trim() || "未命名",
        isMainChain: Boolean(chain.isMainChain),
        refs,
        scripts,
      };
    });
  }

  function countNodes(nodes) {
    let scriptNodes = 0;
    let branchNodes = 0;
    let stickyNodes = 0;

    for (const node of nodes || []) {
      if (node.systemNode) continue;
      const type = String(node.type || "");
      if (type === "script") scriptNodes++;
      else if (type === "branch") branchNodes++;
      else if (type === "sticky") stickyNodes++;
    }

    return { scriptNodes, branchNodes, stickyNodes };
  }

  /**
   * @param {object} options
   * @param {object} options.graph normalize 后的 flow 图
   * @param {string[]} [options.scripts]
   * @param {string[]} [options.diskScripts]
   * @param {object} [options.jumpMap]
   * @param {string[]} [options.declaredVariableNames] 已声明变量名，供分支表达式校验
   */
  function normalizeFlowGraph(options) {
    const graph = options?.graph || {};
    const nodes = Array.isArray(graph.nodes) ? graph.nodes : [];
    const connections = Array.isArray(graph.connections) ? graph.connections : [];
    const storyChains = Array.isArray(graph.storyChains) ? graph.storyChains : [];

    const { byId, byScript } = buildNodeIndex(nodes);
    const graphScripts = new Set([...byScript.keys()]);

    const { edges, branchRouteCount } = normalizeEdges(nodes, connections, byId);
    const jumpEdges = edges.filter((e) => e.kind === "jump");
    const { entry, exit } = findEntryExit(edges);
    const chains = normalizeStoryChains(storyChains, nodes, byId);
    const counts = countNodes(nodes);

    const scripts = [
      ...new Set(
        (options?.scripts || [])
          .map((s) => String(s).trim())
          .filter(Boolean),
      ),
    ].sort((a, b) => a.localeCompare(b, "zh-CN"));

    const jumpsFromScripts = options?.jumpMap && typeof options.jumpMap === "object"
      ? { ...options.jumpMap }
      : {};

    const { branches, branchWarnings } = Branches.normalizeBranches({
      nodes,
      connections,
      byId,
      declaredVariableNames: options?.declaredVariableNames || [],
    });

    const warnings = [
      ...Warnings.buildWarnings({
        scripts,
        diskScripts: options?.diskScripts || [],
        graphScripts,
        byScript,
        jumpMap: jumpsFromScripts,
        jumpEdges,
      }),
      ...branchWarnings,
    ];

    const branchNodeCount = branches.length;

    return {
      version: graph.version ?? 2,
      scripts,
      graphScripts: [...graphScripts].sort((a, b) => a.localeCompare(b, "zh-CN")),
      entry,
      exit,
      edges,
      jumpsFromScripts,
      storyChains: chains,
      branches,
      warnings,
      stats: {
        nodeCount: nodes.length,
        edgeCount: edges.length,
        scriptNodes: counts.scriptNodes,
        branchNodes: counts.branchNodes,
        stickyNodes: counts.stickyNodes,
        branchRouteCount,
        storyChainCount: chains.length,
      },
      limits: {
        branchesIncluded: branchNodeCount > 0,
        branchNodeCount,
        hint: null,
      },
    };
  }

  return {
    normalizeFlowGraph,
    normalizeEdges,
    findEntryExit,
    normalizeStoryChains,
  };
});
