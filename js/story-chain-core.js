/**
 * 故事链：剧本导图编辑器层的节点分组（主线/支线等），不参与运行时。
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.StoryChainCore = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const START_ID = "__start__";
  const END_ID = "__end__";

  /** 从起始节点 BFS 遍历连通分量，返回节点与连线 ID 集合 */
  function collectConnectedNodes(startNodeId, nodes, connections) {
    const visitedNodeIds = new Set();
    const visitedConnIds = new Set();
    const queue = [String(startNodeId)];
    const nodeIdSet = new Set((nodes || []).map((n) => String(n.id)));

    while (queue.length > 0) {
      const currentId = queue.shift();
      if (visitedNodeIds.has(currentId)) continue;
      if (!nodeIdSet.has(currentId)) continue;
      visitedNodeIds.add(currentId);

      for (const conn of connections || []) {
        const fromId = String(conn.fromNodeId);
        const toId = String(conn.toNodeId);
        let neighborId = null;

        if (fromId === currentId) neighborId = toId;
        else if (toId === currentId) neighborId = fromId;

        if (!neighborId) continue;
        if (conn.id != null) visitedConnIds.add(String(conn.id));
        if (!visitedNodeIds.has(neighborId)) queue.push(neighborId);
      }
    }

    return { nodeIds: visitedNodeIds, connIds: visitedConnIds };
  }

  /** 检查节点集合是否与已有故事链冲突 */
  function findConflictingChain(nodeIds, chains, excludeChainId) {
    const nodeIdSet =
      nodeIds instanceof Set ? nodeIds : new Set([...(nodeIds || [])].map(String));
    for (const chain of chains || []) {
      if (excludeChainId && String(chain.id) === String(excludeChainId)) continue;
      for (const nid of chain.nodeIds || []) {
        if (nodeIdSet.has(String(nid))) return chain;
      }
    }
    return null;
  }

  /** 同时包含开始与结束节点时视为主链 */
  function detectMainChain(nodeIds) {
    const set = new Set([...(nodeIds || [])].map(String));
    return set.has(START_ID) && set.has(END_ID);
  }

  function newChainId() {
    return `chain_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  }

  /** 基于起始节点创建故事链对象；冲突时返回 { ok: false, conflict } */
  function buildChainFromNode(name, startNodeId, nodes, connections, existingChains) {
    const trimmed = String(name ?? "").trim();
    if (!trimmed) return { ok: false, reason: "empty_name" };

    const result = collectConnectedNodes(startNodeId, nodes, connections);
    if (!result.nodeIds.size) return { ok: false, reason: "no_nodes" };

    const conflict = findConflictingChain(result.nodeIds, existingChains);
    if (conflict) return { ok: false, conflict };

    const chain = {
      id: newChainId(),
      name: trimmed,
      nodeIds: Array.from(result.nodeIds).map(String),
      connIds: Array.from(result.connIds).map(String),
      isMainChain: detectMainChain(result.nodeIds),
    };
    return { ok: true, chain, preview: result };
  }

  /** 保存前剔除无效引用，并移除空链 */
  function sanitizeStoryChains(chains, nodes, connections) {
    const nodeSet = new Set((nodes || []).map((n) => String(n.id)));
    const connSet = new Set((connections || []).map((c) => String(c.id)));

    return (chains || [])
      .filter((c) => c && typeof c === "object" && c.id != null)
      .map((c) => {
        const nodeIds = (c.nodeIds || []).map(String).filter((id) => nodeSet.has(id));
        const connIds = (c.connIds || []).map(String).filter((id) => connSet.has(id));
        return {
          id: String(c.id),
          name: String(c.name ?? "").trim() || "未命名",
          nodeIds,
          connIds,
          isMainChain: detectMainChain(nodeIds),
        };
      })
      .filter((c) => c.nodeIds.length > 0);
  }

  /** 删除节点时：若链包含该节点则移除整条故事链（与 LTW 一致，仅删分组） */
  function removeChainsForDeletedNode(chains, nodeId) {
    const nid = String(nodeId);
    return (chains || []).filter(
      (c) => !(c.nodeIds || []).map(String).includes(nid),
    );
  }

  /** 主链置顶展示 */
  function sortChainsForDisplay(chains) {
    return [...(chains || [])].sort((a, b) => {
      if (a.isMainChain && !b.isMainChain) return -1;
      if (!a.isMainChain && b.isMainChain) return 1;
      return 0;
    });
  }

  /** 计算故事链包围盒，供画布居中 */
  function chainBounds(chain, nodes, nodeSizeFn) {
    const sizeFn = typeof nodeSizeFn === "function" ? nodeSizeFn : () => ({ w: 160, h: 72 });
    const idSet = new Set((chain?.nodeIds || []).map(String));
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const node of nodes || []) {
      if (!idSet.has(String(node.id))) continue;
      const { w, h } = sizeFn(node);
      minX = Math.min(minX, node.x);
      minY = Math.min(minY, node.y);
      maxX = Math.max(maxX, node.x + w);
      maxY = Math.max(maxY, node.y + h);
    }

    if (!Number.isFinite(minX)) return null;
    return { minX, minY, maxX, maxY };
  }

  function isSystemNodeId(nodeId) {
    const id = String(nodeId);
    return id === START_ID || id === END_ID;
  }

  return {
    START_ID,
    END_ID,
    collectConnectedNodes,
    findConflictingChain,
    detectMainChain,
    newChainId,
    buildChainFromNode,
    sanitizeStoryChains,
    removeChainsForDeletedNode,
    sortChainsForDisplay,
    chainBounds,
    isSystemNodeId,
  };
});
