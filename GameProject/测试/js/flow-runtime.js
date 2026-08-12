/**
 * Flow 运行时：剧本自然结束后的导图遍历 + Branch 求值
 * 浏览器端（游戏项目）
 */
(function (root, factory) {
  const api = factory(
    root.FlowGraphCore,
    root.BranchCore,
  );
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.FlowRuntime = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (FlowGraphCore, BranchCore) {
  "use strict";

  const MAX_BRANCH_CASCADE = BranchCore?.BRANCH_CASCADE_MAX ?? 8;

  function scriptBinding(node) {
    return FlowGraphCore?.scriptBinding(node) || String(node?.config?.script || "").trim();
  }

  function isEndNode(node) {
    return node?.type === "end" || node?.id === "__end__";
  }

  function isStartNode(node) {
    return node?.type === "start" || node?.id === "__start__";
  }

  function normalizeGraph(graph) {
    return FlowGraphCore.normalizeGraphPayload(graph);
  }

  function findNode(graph, nodeId) {
    return graph.nodes.find((n) => String(n.id) === String(nodeId));
  }

  function findScriptNode(graph, scriptName) {
    const name = String(scriptName || "").trim();
    return graph.nodes.find(
      (n) => n.type === "script" && scriptBinding(n) === name,
    );
  }

  function outgoingNormal(graph, nodeId) {
    return graph.connections.filter(
      (c) =>
        String(c.fromNodeId) === String(nodeId) &&
        BranchCore.isNormalConnection(c),
    );
  }

  function outgoingRoute(graph, nodeId, routeConnId) {
    return graph.connections.find(
      (c) =>
        String(c.id) === String(routeConnId) &&
        String(c.fromNodeId) === String(nodeId) &&
        BranchCore.isRouteConnection(c),
    );
  }

  function resolveTarget(graph, conn) {
    if (!conn) return null;
    const node = findNode(graph, conn.toNodeId);
    if (!node) return null;
    if (node.type === "script") {
      return {
        kind: "script",
        scriptId: scriptBinding(node),
        flowNodeId: node.id,
        prevConnId: conn.id,
      };
    }
    if (isEndNode(node)) {
      return { kind: "end", flowNodeId: node.id, prevConnId: conn.id };
    }
    if (BranchCore.isBranchNode(node)) {
      return { kind: "branch", flowNodeId: node.id, prevConnId: conn.id };
    }
    return null;
  }

  /** 从 start 节点解析首个可玩目标（可穿过级联分支） */
  function resolveEntryScript(graph, stateOrKeys = {}) {
    const g = normalizeGraph(graph);
    const start = g.nodes.find((n) => isStartNode(n));
    if (!start) return null;
    const conns = outgoingNormal(g, start.id);
    if (!conns.length) return null;
    return advanceFromConnection(g, conns[0], stateOrKeys, 0);
  }

  /**
   * 当前剧本自然播完后的下一跳
   * @param {object} graph flow.json
   * @param {object} state { scriptId, keys, vars, flowNodeId, prevConnId }
   */
  function resolveAfterScriptEnd(graph, state) {
    const g = normalizeGraph(graph);
    let node = null;

    if (state?.flowNodeId) {
      node = findNode(g, state.flowNodeId);
    }
    if (!node && state?.scriptId) {
      node = findScriptNode(g, state.scriptId);
    }
    if (!node || node.type !== "script") {
      return { kind: "error", message: "导图找不到当前剧本节点" };
    }

    const outs = outgoingNormal(g, node.id);
    if (!outs.length) {
      return { kind: "error", message: `剧本「${scriptBinding(node)}」没有自然过渡出边` };
    }
    if (outs.length > 1) {
      return { kind: "error", message: `剧本「${scriptBinding(node)}」有多条自然过渡出边` };
    }

    return advanceFromConnection(g, outs[0], state, 0);
  }

  function advanceFromConnection(graph, conn, stateOrKeys, branchDepth = 0) {
    const target = resolveTarget(graph, conn);
    if (!target) return { kind: "error", message: "无效连线目标" };
    if (target.kind === "script" || target.kind === "end") return target;
    if (target.kind === "branch") {
      return advanceThroughBranch(
        graph,
        target.flowNodeId,
        target.prevConnId,
        stateOrKeys,
        branchDepth,
      );
    }
    return { kind: "error", message: "未知目标类型" };
  }

  function advanceThroughBranch(graph, branchNodeId, prevConnId, stateOrKeys, branchDepth = 0) {
    if (branchDepth >= MAX_BRANCH_CASCADE) {
      return {
        kind: "error",
        message: `分支级联超过 ${MAX_BRANCH_CASCADE} 层，请检查导图是否有环`,
      };
    }

    const node = findNode(graph, branchNodeId);
    if (!node || !BranchCore.isBranchNode(node)) {
      return { kind: "error", message: "Branch 节点无效" };
    }

    const routeConnId = BranchCore.evaluateBranch(
      node,
      prevConnId,
      stateOrKeys,
      graph.connections,
    );
    if (!routeConnId) {
      return { kind: "error", message: `Branch「${node.title || node.id}」未匹配任何出口` };
    }

    const routeConn = outgoingRoute(graph, branchNodeId, routeConnId);
    if (!routeConn) {
      return { kind: "error", message: "Branch 规则指向不存在的 route 连线" };
    }

    return advanceFromConnection(graph, routeConn, stateOrKeys, branchDepth + 1);
  }

  return {
    MAX_BRANCH_CASCADE,
    normalizeGraph,
    resolveEntryScript,
    resolveAfterScriptEnd,
    advanceThroughBranch,
    findScriptNode,
    scriptBinding,
  };
});
