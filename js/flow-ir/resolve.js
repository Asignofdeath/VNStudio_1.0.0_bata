/**
 * 导图节点 id → AI 可读语义引用（章名 / __start__ / branch:标题 等）。
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.FlowIrResolve = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const START_REF = "__start__";
  const END_REF = "__end__";

  /**
   * 将单个节点解析为语义引用。
   * @returns {{ ref: string, type: string, script?: string, title?: string, nodeId: string } | null}
   */
  function resolveNodeRef(node) {
    if (!node || node.id == null) return null;
    const nodeId = String(node.id);

    if (nodeId === START_REF) {
      return { ref: START_REF, type: "start", nodeId };
    }
    if (nodeId === END_REF) {
      return { ref: END_REF, type: "end", nodeId };
    }

    const type = String(node.type || "");

    if (type === "script") {
      const script = String(node.config?.script ?? node.title ?? "").trim();
      return {
        ref: script || nodeId,
        type: "script",
        script: script || "",
        nodeId,
      };
    }

    if (type === "branch") {
      const title = String(node.title || "").trim() || "未命名分支";
      return {
        ref: `branch:${title}`,
        type: "branch",
        title,
        nodeId,
      };
    }

    if (type === "sticky") {
      return { ref: `sticky:${nodeId}`, type: "sticky", nodeId };
    }

    return { ref: nodeId, type: type || "unknown", nodeId };
  }

  /** 由节点列表构建 id 索引与章名 → nodeId[] 映射 */
  function buildNodeIndex(nodes) {
    const byId = new Map();
    const byScript = new Map();

    for (const node of nodes || []) {
      const resolved = resolveNodeRef(node);
      if (!resolved) continue;
      byId.set(nodeIdKey(node.id), resolved);
      if (resolved.type === "script" && resolved.script) {
        const list = byScript.get(resolved.script) || [];
        list.push(resolved.nodeId);
        byScript.set(resolved.script, list);
      }
    }

    return { byId, byScript };
  }

  function nodeIdKey(id) {
    return String(id);
  }

  function refFromNodeId(nodeId, byId) {
    const resolved = byId.get(nodeIdKey(nodeId));
    return resolved?.ref ?? String(nodeId);
  }

  return {
    START_REF,
    END_REF,
    resolveNodeRef,
    buildNodeIndex,
    refFromNodeId,
    nodeIdKey,
  };
});
